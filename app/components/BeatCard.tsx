'use client';

import React from 'react';
import type { Beat, Cue } from '../lib/types';

type Props = {
  beat: Beat;
  index: number;
  onChange: (beat: Beat) => void;
  onMergeUp: () => void;
  onSplitCue: (cueIndex: number) => void;
  onResynthCue: (cue: Cue) => void;
  synthBusy: boolean;
};

export const BeatCard: React.FC<Props> = ({
  beat,
  index,
  onChange,
  onMergeUp,
  onSplitCue,
  onResynthCue,
  synthBusy,
}) => {
  const kb = beat.kenBurns;
  const fp = beat.image?.focalPoint ?? { x: 0.5, y: 0.5 };

  const setImage = (src: string) => {
    onChange({
      ...beat,
      image: src ? { src, focalPoint: fp } : null,
    });
  };

  return (
    <div className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <strong>
          Beat {index + 1} <span className="muted">({beat.cues.length} cue)</span>
        </strong>
        {index > 0 && (
          <button className="secondary" title="Gộp các cue vào beat trước (giữ ảnh beat trước)" onClick={onMergeUp}>
            ⇧ Gộp lên
          </button>
        )}
      </div>

      {beat.cues.map((cue, ci) => (
        <div key={cue.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
          <textarea
            rows={2}
            value={cue.text}
            style={{ flex: 1 }}
            onChange={(e) => {
              const cues = beat.cues.slice();
              // Text changed -> old audio is stale; duration resets until re-synth
              cues[ci] = { ...cue, text: e.target.value, audioSrc: null, durationSec: 0 };
              onChange({ ...beat, cues });
            }}
          />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 110 }}>
            <button className="secondary" disabled={synthBusy || !cue.text.trim()} onClick={() => onResynthCue(cue)}>
              {cue.durationSec > 0 ? `🔊 ${cue.durationSec.toFixed(1)}s` : '🎙 Đọc câu'}
            </button>
            {beat.cues.length > 1 && (
              <button className="secondary" title="Tách cue này ra beat mới" onClick={() => onSplitCue(ci)}>
                ✂ Tách beat
              </button>
            )}
          </div>
        </div>
      ))}

      <div className="row">
        <label className="muted">Ảnh</label>
        <input
          style={{ flex: 1, minWidth: 200 }}
          placeholder="images/... hoặc https://..."
          value={beat.image?.src ?? ''}
          onChange={(e) => setImage(e.target.value.trim())}
        />
      </div>

      <div className="row">
        <label className="muted">
          Zoom {kb.from}% → {kb.to}%
        </label>
        <input
          type="range"
          min={80}
          max={160}
          value={kb.from}
          onChange={(e) => onChange({ ...beat, kenBurns: { ...kb, from: Number(e.target.value) } })}
        />
        <input
          type="range"
          min={80}
          max={160}
          value={kb.to}
          onChange={(e) => onChange({ ...beat, kenBurns: { ...kb, to: Number(e.target.value) } })}
        />
        <select
          value={kb.direction}
          onChange={(e) => onChange({ ...beat, kenBurns: { ...kb, direction: e.target.value as Beat['kenBurns']['direction'] } })}
        >
          <option value="none">không pan</option>
          <option value="left">← trái</option>
          <option value="right">→ phải</option>
          <option value="up">↑ lên</option>
          <option value="down">↓ xuống</option>
        </select>
      </div>

      {beat.image && (
        <div className="row">
          <label className="muted">
            Focal {Math.round(fp.x * 100)}% / {Math.round(fp.y * 100)}%
          </label>
          <input
            type="range"
            min={0}
            max={100}
            value={fp.x * 100}
            onChange={(e) =>
              onChange({ ...beat, image: { ...beat.image!, focalPoint: { ...fp, x: Number(e.target.value) / 100 } } })
            }
          />
          <input
            type="range"
            min={0}
            max={100}
            value={fp.y * 100}
            onChange={(e) =>
              onChange({ ...beat, image: { ...beat.image!, focalPoint: { ...fp, y: Number(e.target.value) / 100 } } })
            }
          />
        </div>
      )}
    </div>
  );
};
