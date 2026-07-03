import io
import json
import sys
import wave
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).parents[1]))


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("VOICE_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("VOICE_BACKEND", "mock")
    for mod in ("main",):
        sys.modules.pop(mod, None)
    import main  # noqa: PLC0415

    from fastapi.testclient import TestClient  # noqa: PLC0415

    with TestClient(main.app) as c:
        yield c


def make_reference_wav(seconds: float = 6.0, sr: int = 24000) -> bytes:
    t = np.arange(int(seconds * sr)) / sr
    audio = (0.3 * np.sin(2 * np.pi * 150 * t) * 32767).astype(np.int16)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(audio.tobytes())
    return buf.getvalue()


def enroll(client) -> str:
    r = client.post(
        "/voice/enroll",
        files={"referenceAudio": ("ref.wav", make_reference_wav(), "audio/wav")},
        data={"name": "test-voice"},
    )
    assert r.status_code == 200, r.text
    return r.json()["voiceProfileId"]


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["ready"] is True
    assert body["model"] == "mock"


def test_enroll_and_synthesize(client):
    pid = enroll(client)

    r = client.post("/voice/synthesize", json={"voiceProfileId": pid, "text": "Xin chào năm 2026."})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["durationSec"] > 0
    assert body["cached"] is False

    # Cache hit second time
    r2 = client.post("/voice/synthesize", json={"voiceProfileId": pid, "text": "Xin chào năm 2026."})
    assert r2.json()["cached"] is True
    assert r2.json()["audioUrl"] == body["audioUrl"]

    # Audio is downloadable
    r3 = client.get(body["audioUrl"])
    assert r3.status_code == 200
    assert r3.headers["content-type"] == "audio/wav"


def test_synthesize_unknown_profile(client):
    r = client.post("/voice/synthesize", json={"voiceProfileId": "nope", "text": "abc"})
    assert r.status_code == 404


def test_batch_stream(client):
    pid = enroll(client)
    cues = [{"id": f"c{i}", "text": f"Đây là câu số {i+1} trong kịch bản."} for i in range(3)]
    with client.stream(
        "POST", "/voice/synthesize-batch", json={"voiceProfileId": pid, "cues": cues}
    ) as r:
        assert r.status_code == 200
        lines = [json.loads(line) for line in r.iter_lines() if line]

    progress = [l for l in lines if l["type"] == "progress"]
    assert [p["done"] for p in progress] == [1, 2, 3]
    result = lines[-1]
    assert result["type"] == "result"
    assert len(result["items"]) == 3
    assert all(item["durationSec"] > 0 for item in result["items"])
