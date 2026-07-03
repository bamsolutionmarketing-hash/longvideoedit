// P1 headless pipeline: project JSON -> synth all cues (voice-driven
// timing, cache-backed) -> download audio -> renderMedia -> MP4.
//
//   npm run build-video                # renders project "sample"
//   npm run build-video -- --project my-story
//
// Requires the voice service running on localhost:8300 (VOICE_BACKEND=mock ok).
// Spec §4: on 16GB machines run this sequentially — it synthesizes ALL audio
// first, then renders, never both at once.

import { existsSync, promises as fs } from 'fs';
import path from 'path';
import { bundle } from '@remotion/bundler';
import { renderMedia, selectComposition } from '@remotion/renderer';
import { getProject, saveProject } from '../lib/projectStore';
import type { Cue, Project } from '../lib/types';
import { enroll, health, synthesizeBatch, audioAbsoluteUrl, VOICE_URL } from '../lib/voice';

const APP_DIR = process.cwd();
const PUBLIC_DIR = path.join(APP_DIR, 'public');

type RenderStatus = {
  state: 'synth' | 'bundle' | 'render' | 'done' | 'error';
  progress: number; // 0..1
  detail?: string;
  outputFile?: string;
};

async function writeStatus(projectId: string, status: RenderStatus) {
  const dir = path.join(APP_DIR, 'data', 'renders');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `${projectId}.json`), JSON.stringify(status));
}

function findBrowser(): string | undefined {
  if (process.env.REMOTION_CHROME) return process.env.REMOTION_CHROME;
  // Prefer a headless-shell build (new Chrome dropped the old headless mode
  // from the full binary); fall back to letting Remotion download its own.
  for (const candidate of [
    '/opt/pw-browsers/chromium_headless_shell-1194/chrome-linux/headless_shell',
    '/opt/pw-browsers/chromium',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome',
  ]) {
    if (existsSync(candidate)) return candidate;
  }
  return undefined;
}

// Minimal WAV so a project without a voice profile can auto-enroll a
// throwaway reference (dev convenience; real projects upload a real voice).
function sineWav(seconds: number, freq = 160, sr = 24000): Uint8Array {
  const n = Math.floor(seconds * sr);
  const data = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    data[i] = Math.round(0.3 * 32767 * Math.sin(2 * Math.PI * freq * t) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 2 * t)));
  }
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const writeStr = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  writeStr(0, 'RIFF');
  v.setUint32(4, 36 + n * 2, true);
  writeStr(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sr, true);
  v.setUint32(28, sr * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  writeStr(36, 'data');
  v.setUint32(40, n * 2, true);
  new Int16Array(buf, 44).set(data);
  return new Uint8Array(buf);
}

async function ensureVoiceProfile(project: Project): Promise<string> {
  if (project.voiceProfileId) return project.voiceProfileId;
  console.log('[voice] project has no voice profile — enrolling a generated dev reference');
  const wav = sineWav(6);
  const { voiceProfileId } = await enroll(new Blob([wav.buffer as ArrayBuffer], { type: 'audio/wav' }), `auto-${project.id}`);
  project.voiceProfileId = voiceProfileId;
  await saveProject(project);
  return voiceProfileId;
}

async function synthAllCues(project: Project): Promise<void> {
  const profileId = await ensureVoiceProfile(project);
  const allCues: Cue[] = project.beats.flatMap((b) => b.cues);
  if (allCues.length === 0) throw new Error('project has no cues — run make-sample or split the script first');

  console.log(`[voice] synthesizing ${allCues.length} cues (cache-backed) ...`);
  const items = await synthesizeBatch(
    profileId,
    allCues.map((c) => ({ id: c.id, text: c.text })),
    project.seed,
    project.speed,
    (p) => {
      process.stdout.write(`\r[voice] ${p.done}/${p.total} ${p.cached ? '(cache)' : '(synth)'}   `);
      void writeStatus(project.id, { state: 'synth', progress: p.done / p.total });
    },
  );
  console.log();

  // Download each wav into public/audio so the render bundle is self-contained.
  const audioDir = path.join(PUBLIC_DIR, 'audio');
  await fs.mkdir(audioDir, { recursive: true });
  const byId = new Map(items.map((i) => [i.cueId, i]));
  for (const cue of allCues) {
    const item = byId.get(cue.id);
    if (!item) throw new Error(`no synth result for cue ${cue.id}`);
    const filename = path.basename(new URL(audioAbsoluteUrl(item.audioUrl)).pathname);
    const target = path.join(audioDir, filename);
    if (!existsSync(target)) {
      const r = await fetch(audioAbsoluteUrl(item.audioUrl));
      if (!r.ok) throw new Error(`failed to download ${item.audioUrl}: ${r.status}`);
      await fs.writeFile(target, Buffer.from(await r.arrayBuffer()));
    }
    cue.audioSrc = `audio/${filename}`;
    cue.durationSec = item.durationSec;
  }
  await saveProject(project);
}

async function main() {
  const args = process.argv.slice(2);
  const projectId = args.includes('--project') ? args[args.indexOf('--project') + 1] : 'sample';

  const project = await getProject(projectId);
  if (!project) throw new Error(`project '${projectId}' not found — run: npm run sample`);

  const h = await health();
  if (!h?.ready) {
    throw new Error(
      `voice service not reachable at ${VOICE_URL} — start it with:\n` +
        `  cd voice-service && uvicorn main:app --port 8300`,
    );
  }
  console.log(`[voice] service ready (model=${h.model}, device=${h.device})`);

  // 1) Voice first (voice decides all durations)
  await synthAllCues(project);

  // 2) Bundle + render
  await writeStatus(projectId, { state: 'bundle', progress: 0 });
  console.log('[render] bundling remotion project ...');
  const serveUrl = await bundle({
    entryPoint: path.join(APP_DIR, 'remotion', 'index.ts'),
    publicDir: PUBLIC_DIR,
  });

  const inputProps = { beats: project.beats, settings: project.settings };
  const composition = await selectComposition({
    serveUrl,
    id: 'BeatVideo',
    inputProps,
    browserExecutable: findBrowser(),
  });
  console.log(
    `[render] ${composition.durationInFrames} frames @ ${composition.fps}fps ` +
      `(${(composition.durationInFrames / composition.fps).toFixed(1)}s)`,
  );

  const outDir = path.join(APP_DIR, 'out');
  await fs.mkdir(outDir, { recursive: true });
  const outputLocation = path.join(outDir, `${projectId}.mp4`);

  await renderMedia({
    composition,
    serveUrl,
    codec: 'h264',
    outputLocation,
    inputProps,
    browserExecutable: findBrowser(),
    onProgress: ({ progress }) => {
      process.stdout.write(`\r[render] ${(progress * 100).toFixed(0)}%   `);
      void writeStatus(projectId, { state: 'render', progress });
    },
  });
  console.log();

  await writeStatus(projectId, { state: 'done', progress: 1, outputFile: outputLocation });
  console.log(`[done] ${outputLocation}`);
}

main().catch(async (e) => {
  console.error('\n[error]', e.message ?? e);
  const args = process.argv.slice(2);
  const projectId = args.includes('--project') ? args[args.indexOf('--project') + 1] : 'sample';
  await writeStatus(projectId, { state: 'error', progress: 0, detail: String(e.message ?? e) }).catch(() => {});
  process.exit(1);
});
