"""Model engine: load once, keep warm, serialize synthesis, cache by hash.

The rules that make the tool usable (spec §3.2) live here:
- ONE model instance loaded at startup, kept warm in app state
- warmup sentence at boot (first inference is always the slowest)
- ONE synthesis at a time (threading.Lock) — never call the model in parallel
- cache checked before every synth; edit one sentence -> re-synth one sentence
- text normalized (VN numbers/abbreviations) before it reaches the model
- loudness normalized to ~ -16 LUFS after the model
"""

from __future__ import annotations

import io
import threading
import time
import wave
from pathlib import Path

import numpy as np

from backends import create_backend
from cache import CacheEntry, SynthCache
from loudness import normalize_loudness
from normalize_vn import normalize_text

WARMUP_TEXT = "Xin chào, hệ thống đang khởi động."


def wav_bytes(audio: np.ndarray, sample_rate: int) -> bytes:
    pcm = (np.clip(audio, -1.0, 1.0) * 32767.0).astype(np.int16)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sample_rate)
        w.writeframes(pcm.tobytes())
    return buf.getvalue()


class Engine:
    def __init__(self, backend_name: str, cache_dir: Path):
        self.backend = create_backend(backend_name)
        self.cache = SynthCache(cache_dir)
        self._lock = threading.Lock()  # 1 model instance = 1 synth at a time
        self.ready = False
        self.warmup_sec: float | None = None

    def _warmup_embedding(self) -> dict:
        """Warmup runs before any profile exists; backends may provide a
        default speaker, mock accepts any dict."""
        if hasattr(self.backend, "default_embedding"):
            return self.backend.default_embedding()
        return {"referenceHash": "warmup", "speaker": [0.0] * 192}

    def start(self) -> None:
        """Load model once + warm the graph. Called from FastAPI startup."""
        self.backend.load()
        t0 = time.monotonic()
        _ = self.backend.synthesize(
            self._warmup_embedding(), normalize_text(WARMUP_TEXT), seed=42, speed=1.0
        )
        self.warmup_sec = time.monotonic() - t0
        self.ready = True

    def synthesize(
        self,
        voice_profile_id: str,
        reference_hash: str,
        embedding: dict,
        text: str,
        seed: int,
        speed: float,
    ) -> tuple[CacheEntry, bool]:
        """Returns (entry, was_cached). The cache key covers the raw text the
        user typed; normalization happens after a miss."""
        key = self.cache.key(voice_profile_id, reference_hash, self.backend.name, text, seed, speed)
        hit = self.cache.get(key)
        if hit is not None:
            return hit, True

        normalized = normalize_text(text)
        with self._lock:
            audio = self.backend.synthesize(embedding, normalized, seed=seed, speed=speed)
        audio = normalize_loudness(np.asarray(audio, dtype=np.float32), self.backend.sample_rate)
        duration = len(audio) / self.backend.sample_rate
        entry = self.cache.put(key, wav_bytes(audio, self.backend.sample_rate), duration)
        return entry, False
