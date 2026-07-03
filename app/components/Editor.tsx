'use client';

import { Player } from '@remotion/player';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { splitSentences } from '../lib/split';
import {
  DEFAULT_SETTINGS,
  totalFrames,
  type Beat,
  type Cue,
  type Project,
} from '../lib/types';
import {
  audioAbsoluteUrl,
  enroll,
  health,
  synthesize,
  synthesizeBatch,
} from '../lib/voice';
import { BeatVideo } from '../remotion/BeatVideo';
import { BeatCard } from './BeatCard';

type VoiceState = { ready: boolean; model: string } | null;
type RenderState = { state: string; progress: number; detail?: string };

let cueSeq = 0;
const newCueId = () => `cue-${Date.now().toString(36)}-${cueSeq++}`;

export const Editor: React.FC = () => {
  const [project, setProject] = useState<Project | null>(null);
  const [projects, setProjects] = useState<{ id: string; title: string }[]>([]);
  const [voice, setVoice] = useState<VoiceState>(null);
  const [synthBusy, setSynthBusy] = useState(false);
  const [synthProgress, setSynthProgress] = useState<string | null>(null);
  const [render, setRender] = useState<RenderState>({ state: 'idle', progress: 0 });
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ---- load ----
  useEffect(() => {
    void (async () => {
      setVoice(await health());
      const list: { id: string; title: string }[] = await (await fetch('/api/projects')).json();
      setProjects(list);
      const id = new URLSearchParams(window.location.search).get('p') ?? list[0]?.id;
      if (id) {
        const r = await fetch(`/api/projects/${id}`);
        if (r.ok) setProject(await r.json());
      }
    })();
  }, []);

  // ---- autosave (debounced) ----
  const update = useCallback((p: Project) => {
    setProject(p);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void fetch(`/api/projects/${p.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(p),
      });
    }, 600);
  }, []);

  // ---- render status polling while a render runs ----
  useEffect(() => {
    if (!project || render.state === 'idle' || render.state === 'done' || render.state === 'error') return;
    const t = setInterval(async () => {
      const r = await (await fetch(`/api/render?project=${project.id}`)).json();
      setRender(r);
    }, 1500);
    return () => clearInterval(t);
  }, [project, render.state]);

  const inputProps = useMemo(
    () =>
      project
        ? { beats: project.beats, settings: project.settings }
        : { beats: [], settings: DEFAULT_SETTINGS },
    [project],
  );
  const frames = useMemo(
    () => (project ? totalFrames(project.beats, project.settings.fps) : 1),
    [project],
  );

  if (!project) {
    return (
      <div style={{ padding: 32, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <h1>Long Video Edit</h1>
        <p className="muted">Chưa có project. Tạo mới hoặc chạy <code>npm run sample</code>.</p>
        <div className="row">
          <button
            onClick={async () => {
              const p = await (
                await fetch('/api/projects', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ title: 'Video mới' }),
                })
              ).json();
              setProject(p);
            }}
          >
            + Tạo project
          </button>
          {projects.map((p) => (
            <button key={p.id} className="secondary" onClick={() => (window.location.search = `?p=${p.id}`)}>
              {p.title}
            </button>
          ))}
        </div>
      </div>
    );
  }

  // ---- actions ----
  const splitScript = () => {
    const sentences = splitSentences(project.script);
    const beats: Beat[] = sentences.map((text, i) => ({
      id: `beat-${Date.now().toString(36)}-${i}`,
      image: project.beats[i]?.image ?? null, // keep already-assigned images
      kenBurns: project.beats[i]?.kenBurns ?? { ...project.settings.defaultZoom },
      cues: [{ id: newCueId(), text, audioSrc: null, durationSec: 0 }],
    }));
    update({ ...project, beats });
  };

  const enrollVoice = async (file: File) => {
    const { voiceProfileId } = await enroll(file, file.name.replace(/\.\w+$/, ''));
    update({ ...project, voiceProfileId });
    // Nghe thử ngay: synth 1 câu chào bằng giọng vừa enroll
    const probe = await synthesize(voiceProfileId, 'Xin chào, đây là giọng đọc của bạn.', project.seed, project.speed);
    new window.Audio(audioAbsoluteUrl(probe.audioUrl)).play().catch(() => {});
  };

  const applySynthResults = (p: Project, results: Map<string, { audioUrl: string; durationSec: number }>): Project => ({
    ...p,
    beats: p.beats.map((b) => ({
      ...b,
      cues: b.cues.map((c) => {
        const r = results.get(c.id);
        return r ? { ...c, audioSrc: audioAbsoluteUrl(r.audioUrl), durationSec: r.durationSec } : c;
      }),
    })),
  });

  const synthAll = async () => {
    if (!project.voiceProfileId) return;
    setSynthBusy(true);
    try {
      const cues = project.beats.flatMap((b) => b.cues).filter((c) => c.text.trim());
      const items = await synthesizeBatch(
        project.voiceProfileId,
        cues.map((c) => ({ id: c.id, text: c.text })),
        project.seed,
        project.speed,
        (p) => setSynthProgress(`${p.done}/${p.total}${p.cached ? ' (cache)' : ''}`),
      );
      update(applySynthResults(project, new Map(items.map((i) => [i.cueId, i]))));
    } finally {
      setSynthBusy(false);
      setSynthProgress(null);
    }
  };

  const resynthCue = async (cue: Cue) => {
    if (!project.voiceProfileId || !cue.text.trim()) return;
    setSynthBusy(true);
    try {
      const r = await synthesize(project.voiceProfileId, cue.text, project.seed, project.speed);
      update(applySynthResults(project, new Map([[cue.id, r]])));
    } finally {
      setSynthBusy(false);
    }
  };

  const changeBeat = (index: number, beat: Beat) => {
    const beats = project.beats.slice();
    beats[index] = beat;
    update({ ...project, beats });
  };

  const mergeUp = (index: number) => {
    if (index === 0) return;
    const beats = project.beats.slice();
    const prev = beats[index - 1];
    beats[index - 1] = { ...prev, cues: [...prev.cues, ...beats[index].cues] };
    beats.splice(index, 1);
    update({ ...project, beats });
  };

  const splitCue = (beatIndex: number, cueIndex: number) => {
    const beats = project.beats.slice();
    const beat = beats[beatIndex];
    const moved = beat.cues.slice(cueIndex);
    beats[beatIndex] = { ...beat, cues: beat.cues.slice(0, cueIndex) };
    beats.splice(beatIndex + 1, 0, {
      id: `beat-${Date.now().toString(36)}`,
      image: beat.image,
      kenBurns: { ...beat.kenBurns },
      cues: moved,
    });
    update({ ...project, beats });
  };

  const startRender = async () => {
    setRender({ state: 'synth', progress: 0 });
    await fetch('/api/render', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId: project.id }),
    });
  };

  const synthesizedCues = project.beats.flatMap((b) => b.cues).filter((c) => c.durationSec > 0).length;
  const totalCues = project.beats.flatMap((b) => b.cues).length;

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(420px, 1fr) minmax(480px, 640px)', gap: 20, padding: 20 }}>
      {/* left: script + beats */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <input
            style={{ fontSize: 18, fontWeight: 700, flex: 1 }}
            value={project.title}
            onChange={(e) => update({ ...project, title: e.target.value })}
          />
          <span className="muted">
            voice: {voice ? `${voice.model} ✅` : 'chưa chạy ❌'}
          </span>
        </div>

        <div className="panel">
          <h2>1 · Kịch bản</h2>
          <textarea
            rows={6}
            placeholder="Dán script vào đây..."
            value={project.script}
            onChange={(e) => update({ ...project, script: e.target.value })}
          />
          <div className="row" style={{ marginTop: 8 }}>
            <button onClick={splitScript} disabled={!project.script.trim()}>
              Tách câu → {splitSentences(project.script).length} beat
            </button>
            <span className="muted">1 cue = 1 câu. Gộp/tách lại được ở dưới.</span>
          </div>
        </div>

        <div className="panel">
          <h2>2 · Giọng đọc (clone)</h2>
          <div className="row">
            <input
              type="file"
              accept="audio/*"
              onChange={(e) => e.target.files?.[0] && void enrollVoice(e.target.files[0])}
            />
            <span className="muted">
              {project.voiceProfileId
                ? `profile: ${project.voiceProfileId}`
                : 'Upload 5–30s giọng mẫu (mono, sạch tạp âm)'}
            </span>
          </div>
          <div className="row" style={{ marginTop: 8 }}>
            <button onClick={synthAll} disabled={!project.voiceProfileId || synthBusy || totalCues === 0}>
              {synthBusy ? `Đang đọc... ${synthProgress ?? ''}` : `🎙 Đọc toàn bộ (${synthesizedCues}/${totalCues})`}
            </button>
            <label className="muted">
              speed
              <input
                type="number"
                step={0.05}
                min={0.5}
                max={2}
                value={project.speed}
                style={{ width: 70, marginLeft: 6 }}
                onChange={(e) => update({ ...project, speed: Number(e.target.value) })}
              />
            </label>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {project.beats.map((beat, i) => (
            <BeatCard
              key={beat.id}
              beat={beat}
              index={i}
              synthBusy={synthBusy}
              onChange={(b) => changeBeat(i, b)}
              onMergeUp={() => mergeUp(i)}
              onSplitCue={(ci) => splitCue(i, ci)}
              onResynthCue={(c) => void resynthCue(c)}
            />
          ))}
        </div>
      </div>

      {/* right: preview + render */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, position: 'sticky', top: 20, alignSelf: 'start' }}>
        <div className="panel">
          <h2>Preview</h2>
          <Player
            component={BeatVideo}
            inputProps={inputProps}
            durationInFrames={frames}
            fps={project.settings.fps}
            compositionWidth={project.settings.width}
            compositionHeight={project.settings.height}
            controls
            style={{ width: '100%', borderRadius: 8, overflow: 'hidden' }}
          />
          <div className="muted" style={{ marginTop: 6 }}>
            {(frames / project.settings.fps).toFixed(1)}s · {project.beats.length} beat · {totalCues} cue
            {synthesizedCues < totalCues && ` · ${totalCues - synthesizedCues} cue chưa có voice (placeholder 3s)`}
          </div>
        </div>

        <div className="panel">
          <h2>Render MP4</h2>
          <div className="row">
            <button onClick={startRender} disabled={render.state === 'synth' || render.state === 'render' || render.state === 'bundle'}>
              {render.state === 'idle' || render.state === 'done' || render.state === 'error'
                ? '⬇ Render video'
                : `${render.state}... ${(render.progress * 100).toFixed(0)}%`}
            </button>
            {render.state === 'done' && (
              <a href={`/api/video/${project.id}`} style={{ color: '#60a5fa' }} download={`${project.id}.mp4`}>
                Tải {project.id}.mp4
              </a>
            )}
            {render.state === 'error' && <span style={{ color: '#f87171' }}>{render.detail}</span>}
          </div>
          <p className="muted" style={{ marginBottom: 0 }}>
            Voice synth chạy trước, render chạy sau (tuần tự — an toàn cho máy 16GB RAM).
          </p>
        </div>
      </div>
    </div>
  );
};
