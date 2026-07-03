"""Voice Service — local FastAPI wrapper around one warm clone-TTS model.

Run:
    cd voice-service
    pip install -r requirements.txt
    uvicorn main:app --port 8300            # VOICE_BACKEND=mock by default

Endpoints (spec §3.1):
    GET  /health
    POST /voice/enroll               multipart: referenceAudio (+ name)
    POST /voice/synthesize           { voiceProfileId, text, seed?, speed? }
    POST /voice/synthesize-batch     { voiceProfileId, cues: [{id, text, seed?}], speed? }
                                     -> NDJSON progress stream, final line = results
    GET  /audio/{key}.wav            cached synthesized audio
"""

from __future__ import annotations

import json
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from engine import Engine
from enroll import ProfileStore

DATA_DIR = Path(os.environ.get("VOICE_DATA_DIR", Path(__file__).parent / "data"))
BACKEND = os.environ.get("VOICE_BACKEND", "mock")

engine = Engine(BACKEND, cache_dir=DATA_DIR / "cache")
profiles = ProfileStore(DATA_DIR / "profiles")


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Load the model ONCE and warm it. Never per-request.
    await run_in_threadpool(engine.start)
    yield


app = FastAPI(title="voice-service", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health():
    return {
        "ready": engine.ready,
        "device": engine.backend.device() if engine.ready else None,
        "model": engine.backend.name,
        "warmupSec": engine.warmup_sec,
    }


@app.post("/voice/enroll")
async def enroll(referenceAudio: UploadFile = File(...), name: str = Form("default")):
    if not engine.ready:
        raise HTTPException(503, "model not ready")
    data = await referenceAudio.read()
    if len(data) < 1000:
        raise HTTPException(400, "reference audio too short/empty")
    profile = await run_in_threadpool(profiles.enroll, engine.backend, data, name)
    return {
        "voiceProfileId": profile.id,
        "name": profile.name,
        "referenceHash": profile.reference_hash,
        "embedding": profile.embedding,
    }


@app.get("/voice/profiles")
def list_profiles():
    return [
        {"voiceProfileId": p.id, "name": p.name, "referenceHash": p.reference_hash}
        for p in profiles.list()
    ]


class SynthesizeIn(BaseModel):
    voiceProfileId: str
    text: str
    seed: int = 42
    speed: float = Field(1.0, gt=0.25, lt=4.0)


def _synth_one(profile, text: str, seed: int, speed: float):
    entry, cached = engine.synthesize(
        voice_profile_id=profile.id,
        reference_hash=profile.reference_hash,
        embedding=profile.embedding,
        text=text,
        seed=seed,
        speed=speed,
    )
    return {
        "audioUrl": f"/audio/{entry.key}.wav",
        "durationSec": round(entry.duration_sec, 4),
        "cached": cached,
    }


@app.post("/voice/synthesize")
async def synthesize(body: SynthesizeIn):
    if not engine.ready:
        raise HTTPException(503, "model not ready")
    profile = profiles.get(body.voiceProfileId)
    if profile is None:
        raise HTTPException(404, f"voice profile {body.voiceProfileId} not found")
    return await run_in_threadpool(_synth_one, profile, body.text, body.seed, body.speed)


class BatchCue(BaseModel):
    id: str
    text: str
    seed: int | None = None


class BatchIn(BaseModel):
    voiceProfileId: str
    cues: list[BatchCue]
    seed: int = 42
    speed: float = Field(1.0, gt=0.25, lt=4.0)


@app.post("/voice/synthesize-batch")
async def synthesize_batch(body: BatchIn):
    if not engine.ready:
        raise HTTPException(503, "model not ready")
    profile = profiles.get(body.voiceProfileId)
    if profile is None:
        raise HTTPException(404, f"voice profile {body.voiceProfileId} not found")

    async def stream():
        results = []
        total = len(body.cues)
        for i, cue in enumerate(body.cues):
            out = await run_in_threadpool(
                _synth_one, profile, cue.text, cue.seed if cue.seed is not None else body.seed, body.speed
            )
            results.append({"cueId": cue.id, **out})
            yield json.dumps(
                {"type": "progress", "done": i + 1, "total": total, "cueId": cue.id, "cached": out["cached"]}
            ) + "\n"
        yield json.dumps({"type": "result", "items": results}) + "\n"

    return StreamingResponse(stream(), media_type="application/x-ndjson")


@app.get("/audio/{filename}")
def audio(filename: str):
    if "/" in filename or ".." in filename or not filename.endswith(".wav"):
        raise HTTPException(400, "bad filename")
    path = DATA_DIR / "cache" / filename
    if not path.exists():
        raise HTTPException(404, "not found")
    return FileResponse(path, media_type="audio/wav")
