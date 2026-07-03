"""Loudness normalization to ~ -16 LUFS after synthesis.

Uses pyloudnorm (ITU-R BS.1770) when installed; otherwise falls back to a
gated-RMS approximation. Either way, cue volumes come out even.
"""

from __future__ import annotations

import numpy as np

TARGET_LUFS = -16.0

try:
    import pyloudnorm as _pyln  # type: ignore

    _HAS_PYLN = True
except ImportError:
    _HAS_PYLN = False


def _rms_db(audio: np.ndarray) -> float:
    # Gate out near-silence so pauses don't drag the measurement down
    frame = 2048
    n = (len(audio) // frame) * frame
    if n == 0:
        rms = float(np.sqrt(np.mean(np.square(audio)) + 1e-12))
        return 20.0 * float(np.log10(rms + 1e-12))
    frames = audio[:n].reshape(-1, frame)
    frame_rms = np.sqrt(np.mean(np.square(frames), axis=1) + 1e-12)
    peak = frame_rms.max()
    active = frame_rms[frame_rms > peak * 0.1]
    rms = float(np.mean(active)) if len(active) else float(peak)
    return 20.0 * float(np.log10(rms + 1e-12))


def normalize_loudness(audio: np.ndarray, sample_rate: int, target_lufs: float = TARGET_LUFS) -> np.ndarray:
    """audio: float32 mono in [-1, 1]. Returns gain-adjusted copy, peak-limited."""
    if len(audio) == 0:
        return audio

    if _HAS_PYLN and len(audio) >= int(sample_rate * 0.4):
        meter = _pyln.Meter(sample_rate)
        loudness = meter.integrated_loudness(audio.astype(np.float64))
        if not np.isfinite(loudness):
            loudness = _rms_db(audio)
    else:
        # RMS sits a few dB above LUFS for speech; -16 LUFS ~ -13 dB RMS (rough)
        loudness = _rms_db(audio) - 3.0

    gain_db = target_lufs - loudness
    gain = float(10.0 ** (gain_db / 20.0))
    out = audio * gain

    peak = float(np.max(np.abs(out)))
    if peak > 0.99:
        out = out * (0.99 / peak)
    return out.astype(np.float32)
