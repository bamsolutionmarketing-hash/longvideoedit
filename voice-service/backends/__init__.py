"""TTS backend registry.

A backend wraps one clone-capable TTS model. Contract:

    class Backend:
        name: str
        sample_rate: int
        def load(self) -> None                      # called ONCE at startup
        def device(self) -> str                     # "mps" | "cpu" | "mock"
        def extract_embedding(self, reference_wav: Path) -> dict
            # called ONCE per voice profile, result is stored and reused
        def synthesize(self, embedding: dict, text: str, seed: int, speed: float)
            -> np.ndarray                           # float32 mono [-1, 1]

Backends are selected with the VOICE_BACKEND env var (default: mock).
Add a real model by dropping a module here and registering it below.
"""

from __future__ import annotations

import importlib

_REGISTRY = {
    "mock": ("backends.mock", "MockBackend"),
    "vieneu": ("backends.vieneu", "VieNeuBackend"),
}


def create_backend(name: str):
    if name not in _REGISTRY:
        raise ValueError(f"Unknown VOICE_BACKEND '{name}'. Available: {', '.join(_REGISTRY)}")
    module_name, class_name = _REGISTRY[name]
    module = importlib.import_module(module_name)
    return getattr(module, class_name)()
