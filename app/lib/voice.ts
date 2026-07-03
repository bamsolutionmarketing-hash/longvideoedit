// Client for the local voice service (works in browser and Node).

export const VOICE_URL =
  (typeof process !== 'undefined' && process.env.NEXT_PUBLIC_VOICE_URL) ||
  'http://localhost:8300';

export type SynthResult = { audioUrl: string; durationSec: number; cached: boolean };
export type BatchItem = { cueId: string } & SynthResult;
export type BatchProgress = { done: number; total: number; cueId: string; cached: boolean };

export async function health(): Promise<{ ready: boolean; device: string; model: string } | null> {
  try {
    const r = await fetch(`${VOICE_URL}/health`);
    return r.ok ? r.json() : null;
  } catch {
    return null;
  }
}

export async function enroll(file: Blob, name: string): Promise<{ voiceProfileId: string }> {
  const form = new FormData();
  form.append('referenceAudio', file, 'reference.wav');
  form.append('name', name);
  const r = await fetch(`${VOICE_URL}/voice/enroll`, { method: 'POST', body: form });
  if (!r.ok) throw new Error(`enroll failed: ${r.status} ${await r.text()}`);
  return r.json();
}

export async function synthesize(
  voiceProfileId: string,
  text: string,
  seed: number,
  speed: number,
): Promise<SynthResult> {
  const r = await fetch(`${VOICE_URL}/voice/synthesize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ voiceProfileId, text, seed, speed }),
  });
  if (!r.ok) throw new Error(`synthesize failed: ${r.status} ${await r.text()}`);
  return r.json();
}

export async function synthesizeBatch(
  voiceProfileId: string,
  cues: { id: string; text: string }[],
  seed: number,
  speed: number,
  onProgress?: (p: BatchProgress) => void,
): Promise<BatchItem[]> {
  const r = await fetch(`${VOICE_URL}/voice/synthesize-batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ voiceProfileId, cues, seed, speed }),
  });
  if (!r.ok || !r.body) throw new Error(`batch failed: ${r.status} ${await r.text()}`);

  const reader = r.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let items: BatchItem[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.trim()) continue;
      const msg = JSON.parse(line);
      if (msg.type === 'progress') onProgress?.(msg);
      else if (msg.type === 'result') items = msg.items;
    }
  }
  return items;
}

export function audioAbsoluteUrl(audioUrl: string): string {
  return audioUrl.startsWith('http') ? audioUrl : `${VOICE_URL}${audioUrl}`;
}
