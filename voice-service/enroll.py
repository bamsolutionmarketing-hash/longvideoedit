"""Voice profile store — clone-only, no presets.

Each profile = one uploaded reference audio. The speaker embedding is
extracted ONCE at enroll time and reused for every cue (fast + no voice
drift between sentences).
"""

from __future__ import annotations

import json
import uuid
from dataclasses import dataclass
from pathlib import Path


@dataclass
class VoiceProfile:
    id: str
    name: str
    reference_hash: str
    embedding: dict
    seed: int = 42
    speed: float = 1.0


class ProfileStore:
    def __init__(self, root: Path):
        self.root = root
        self.root.mkdir(parents=True, exist_ok=True)

    def _dir(self, profile_id: str) -> Path:
        return self.root / profile_id

    def enroll(self, backend, reference_bytes: bytes, name: str) -> VoiceProfile:
        profile_id = uuid.uuid4().hex[:12]
        pdir = self._dir(profile_id)
        pdir.mkdir(parents=True)
        ref_path = pdir / "reference.wav"
        ref_path.write_bytes(reference_bytes)

        embedding = backend.extract_embedding(ref_path)
        reference_hash = embedding.get("referenceHash") or _sha16(reference_bytes)

        profile = VoiceProfile(
            id=profile_id, name=name, reference_hash=reference_hash, embedding=embedding
        )
        (pdir / "profile.json").write_text(
            json.dumps(
                {
                    "id": profile.id,
                    "name": profile.name,
                    "referenceHash": profile.reference_hash,
                    "embedding": profile.embedding,
                    "seed": profile.seed,
                    "speed": profile.speed,
                },
                ensure_ascii=False,
            )
        )
        return profile

    def get(self, profile_id: str) -> VoiceProfile | None:
        meta = self._dir(profile_id) / "profile.json"
        if not meta.exists():
            return None
        data = json.loads(meta.read_text())
        return VoiceProfile(
            id=data["id"],
            name=data["name"],
            reference_hash=data["referenceHash"],
            embedding=data["embedding"],
            seed=data.get("seed", 42),
            speed=data.get("speed", 1.0),
        )

    def list(self) -> list[VoiceProfile]:
        profiles = []
        for meta in sorted(self.root.glob("*/profile.json")):
            p = self.get(meta.parent.name)
            if p:
                profiles.append(p)
        return profiles


def _sha16(data: bytes) -> str:
    import hashlib

    return hashlib.sha256(data).hexdigest()[:16]
