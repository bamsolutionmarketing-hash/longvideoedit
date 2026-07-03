"""Hash-based synthesis cache.

Key = sha256(voiceProfileId | referenceHash | backend | text | seed | speed).
HIT -> return existing wav + duration, 0 seconds of synth.
Editing one sentence only re-synthesizes that sentence.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from pathlib import Path


@dataclass
class CacheEntry:
    key: str
    wav_path: Path
    duration_sec: float


class SynthCache:
    def __init__(self, root: Path):
        self.root = root
        self.root.mkdir(parents=True, exist_ok=True)

    def key(
        self,
        voice_profile_id: str,
        reference_hash: str,
        backend: str,
        text: str,
        seed: int,
        speed: float,
    ) -> str:
        payload = "|".join(
            [voice_profile_id, reference_hash, backend, text, str(seed), f"{speed:.3f}"]
        )
        return hashlib.sha256(payload.encode("utf-8")).hexdigest()

    def _paths(self, key: str) -> tuple[Path, Path]:
        return self.root / f"{key}.wav", self.root / f"{key}.json"

    def get(self, key: str) -> CacheEntry | None:
        wav, meta = self._paths(key)
        if not (wav.exists() and meta.exists()):
            return None
        try:
            duration = float(json.loads(meta.read_text())["durationSec"])
        except (ValueError, KeyError, json.JSONDecodeError):
            return None
        return CacheEntry(key=key, wav_path=wav, duration_sec=duration)

    def put(self, key: str, wav_bytes: bytes, duration_sec: float) -> CacheEntry:
        wav, meta = self._paths(key)
        tmp = wav.with_suffix(".tmp")
        tmp.write_bytes(wav_bytes)
        tmp.rename(wav)
        meta.write_text(json.dumps({"durationSec": duration_sec}))
        return CacheEntry(key=key, wav_path=wav, duration_sec=duration_sec)
