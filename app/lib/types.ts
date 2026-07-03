// Domain model (spec §5). Beat -> Cue two-tier: 1 cue/beat = image changes
// every sentence; many cues/beat = one image held across sentences.

export type FocalPoint = { x: number; y: number }; // 0..1, transform origin

export type KenBurns = {
  from: number; // zoom % at beat start (100 = fit)
  to: number; // zoom % at beat end
  direction: 'none' | 'left' | 'right' | 'up' | 'down'; // optional pan
};

export type Cue = {
  id: string;
  text: string;
  audioSrc: string | null; // http URL (preview) or public-relative path (render)
  durationSec: number; // from voice clone; 0 = not synthesized yet
};

export type Beat = {
  id: string;
  image: { src: string; focalPoint: FocalPoint } | null;
  kenBurns: KenBurns;
  cues: Cue[];
};

export type SubtitleStyle = {
  fontSize: number;
  bottomOffset: number;
  show: boolean;
};

export type ProjectSettings = {
  width: number;
  height: number;
  fps: number;
  subtitle: SubtitleStyle;
  defaultZoom: KenBurns;
};

export type Project = {
  id: string;
  title: string;
  script: string;
  voiceProfileId: string | null; // REQUIRED before synth (clone-only)
  seed: number;
  speed: number;
  settings: ProjectSettings;
  beats: Beat[];
};

export const DEFAULT_SETTINGS: ProjectSettings = {
  width: 1920,
  height: 1080,
  fps: 30,
  subtitle: { fontSize: 56, bottomOffset: 72, show: true },
  defaultZoom: { from: 100, to: 112, direction: 'none' },
};

// Cue with no audio yet gets a placeholder duration so the timeline/preview
// still works before synthesis.
export const PLACEHOLDER_CUE_SEC = 3;

export function cueFrames(cue: Cue, fps: number): number {
  const sec = cue.durationSec > 0 ? cue.durationSec : PLACEHOLDER_CUE_SEC;
  return Math.max(1, Math.ceil(sec * fps));
}

export function beatFrames(beat: Beat, fps: number): number {
  // DERIVED: beat duration = sum of its cues (spec §5)
  return beat.cues.reduce((sum, c) => sum + cueFrames(c, fps), 0) || 1;
}

export function totalFrames(beats: Beat[], fps: number): number {
  return beats.reduce((sum, b) => sum + beatFrames(b, fps), 0) || 1;
}
