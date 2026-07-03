// Script -> cue-sized sentences (1 cue = 1 sentence).
// Mirrors voice-service/normalize_vn.py split_sentences — keep in sync.

export function splitSentences(script: string): string[] {
  const text = script.replace(/\s+/g, ' ').trim();
  if (!text) return [];
  return text
    .split(/(?<=[.!?…])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}
