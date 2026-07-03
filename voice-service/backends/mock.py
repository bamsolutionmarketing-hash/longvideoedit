"""Mock TTS backend — no model, no GPU.

Produces deterministic pseudo-speech (filtered noise bursts, one per
syllable) with realistic Vietnamese pacing, so the entire pipeline —
cache, batch, durations, Remotion render — can be built and tested
end-to-end before the real model is chosen in P0.
"""

from __future__ import annotations

import hashlib
from pathlib import Path

import numpy as np

# Vietnamese is monosyllabic: 1 word ~ 1 syllable. Natural narration pace
# is roughly 3.5-4.5 syllables/sec; keep pacing consistent with spec math
# (8-12 words/sentence -> ~3-5s/cue including trailing pause).
_SEC_PER_SYLLABLE = 0.28
_GAP_SEC = 0.06
_TRAIL_SEC = 0.35


class MockBackend:
    name = "mock"
    sample_rate = 24000

    def load(self) -> None:
        pass  # nothing to load

    def device(self) -> str:
        return "mock"

    def extract_embedding(self, reference_wav: Path) -> dict:
        digest = hashlib.sha256(reference_wav.read_bytes()).hexdigest()
        return {"referenceHash": digest[:16]}

    def synthesize(self, embedding: dict, text: str, seed: int, speed: float) -> np.ndarray:
        words = [w for w in text.split() if any(c.isalnum() for c in w)]
        n_syllables = max(1, len(words))

        sr = self.sample_rate
        rng = np.random.default_rng(
            int.from_bytes(
                hashlib.sha256(f"{embedding.get('referenceHash')}|{text}|{seed}".encode()).digest()[:8],
                "big",
            )
        )

        syl_len = int(sr * _SEC_PER_SYLLABLE / speed)
        gap_len = int(sr * _GAP_SEC / speed)
        chunks: list[np.ndarray] = []
        # Base pitch derived from the voice profile so different references
        # sound different — a crude stand-in for "clone".
        ref = str(embedding.get("referenceHash", "0")).encode()
        base_f = 120.0 + (int.from_bytes(hashlib.sha256(ref).digest()[:2], "big") % 120)

        for _ in range(n_syllables):
            t = np.arange(syl_len) / sr
            f = base_f * (1.0 + rng.uniform(-0.15, 0.25))
            tone = 0.35 * np.sin(2 * np.pi * f * t) + 0.15 * np.sin(2 * np.pi * 2 * f * t)
            noise = rng.normal(0, 0.05, syl_len)
            env = np.hanning(syl_len)
            chunks.append(((tone + noise) * env).astype(np.float32))
            chunks.append(np.zeros(gap_len, dtype=np.float32))

        chunks.append(np.zeros(int(sr * _TRAIL_SEC), dtype=np.float32))
        return np.concatenate(chunks)
