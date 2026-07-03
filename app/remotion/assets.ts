import { staticFile } from 'remotion';

// Assets are stored as public-relative paths ("images/x.svg", "audio/x.wav")
// or absolute http URLs (e.g. voice-service cache during preview).
export const resolveAsset = (src: string): string =>
  src.startsWith('http') || src.startsWith('data:') ? src : staticFile(src);
