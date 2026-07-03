"""VieNeu-TTS backend — adapter around the SubGlass VieNeu-TTS module.

Per spec: reuse the existing SubGlass module rather than rewriting.
Point VIENEU_PATH at the directory containing the SubGlass VieNeu-TTS
code (the folder importable as `vieneu_tts`), e.g.:

    export VOICE_BACKEND=vieneu
    export VIENEU_PATH=~/code/subglass/vieneu-tts
    uvicorn main:app

Apple Silicon rules (spec §4) are applied here:
- PYTORCH_ENABLE_MPS_FALLBACK=1 before importing torch
- float32 on MPS (only switch to fp16 if P0 confirms it is stable)
- model loaded ONCE; caller (engine.py) serializes access via a queue
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

import numpy as np

os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")


class VieNeuBackend:
    name = "vieneu"
    sample_rate = 24000  # adjust to the model's native rate after P0

    def __init__(self) -> None:
        self._model = None
        self._device = "cpu"

    def load(self) -> None:
        vieneu_path = os.environ.get("VIENEU_PATH")
        if vieneu_path:
            sys.path.insert(0, str(Path(vieneu_path).expanduser()))
        try:
            import torch  # noqa: PLC0415
            from vieneu_tts import VieNeuTTS  # type: ignore  # noqa: PLC0415
        except ImportError as e:
            raise RuntimeError(
                "VieNeu-TTS not importable. Set VIENEU_PATH to the SubGlass "
                "VieNeu-TTS module directory and install its requirements "
                "(torch etc.). Original error: " + str(e)
            ) from e

        self._device = "mps" if torch.backends.mps.is_available() else "cpu"
        # float32 on MPS — fp16 is flaky per spec §4 unless P0 proves otherwise
        self._model = VieNeuTTS(device=self._device)
        if hasattr(self._model, "sample_rate"):
            self.sample_rate = int(self._model.sample_rate)

    def device(self) -> str:
        return self._device

    def extract_embedding(self, reference_wav: Path) -> dict:
        # Extract speaker representation ONCE; reused for every cue so the
        # voice stays stable across the whole video.
        emb = self._model.extract_speaker(str(reference_wav))
        return {"speaker": np.asarray(emb, dtype=np.float32).tolist()}

    def synthesize(self, embedding: dict, text: str, seed: int, speed: float) -> np.ndarray:
        import torch  # noqa: PLC0415

        torch.manual_seed(seed)
        speaker = np.asarray(embedding["speaker"], dtype=np.float32)
        audio = self._model.synthesize(text=text, speaker=speaker, speed=speed)
        return np.asarray(audio, dtype=np.float32).reshape(-1)
