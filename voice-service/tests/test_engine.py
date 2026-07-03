import sys
import wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))

from engine import Engine


def make_engine(tmp_path: Path) -> Engine:
    e = Engine("mock", cache_dir=tmp_path / "cache")
    e.start()
    return e


def test_warmup_marks_ready(tmp_path):
    e = make_engine(tmp_path)
    assert e.ready
    assert e.warmup_sec is not None


def test_synthesize_and_cache(tmp_path):
    e = make_engine(tmp_path)
    emb = {"referenceHash": "abc"}

    entry1, cached1 = e.synthesize("p1", "abc", emb, "Xin chào thế giới.", 42, 1.0)
    assert not cached1
    assert entry1.wav_path.exists()
    assert entry1.duration_sec > 0.5

    entry2, cached2 = e.synthesize("p1", "abc", emb, "Xin chào thế giới.", 42, 1.0)
    assert cached2
    assert entry2.key == entry1.key

    # Different text, seed, or speed -> different cache entry
    e3, c3 = e.synthesize("p1", "abc", emb, "Xin chào thế giới!", 42, 1.0)
    e4, c4 = e.synthesize("p1", "abc", emb, "Xin chào thế giới.", 43, 1.0)
    e5, c5 = e.synthesize("p1", "abc", emb, "Xin chào thế giới.", 42, 1.2)
    assert not (c3 or c4 or c5)
    assert len({entry1.key, e3.key, e4.key, e5.key}) == 4


def test_wav_is_valid_mono(tmp_path):
    e = make_engine(tmp_path)
    entry, _ = e.synthesize("p1", "abc", {"referenceHash": "abc"}, "Một hai ba bốn năm.", 42, 1.0)
    with wave.open(str(entry.wav_path), "rb") as w:
        assert w.getnchannels() == 1
        assert w.getframerate() == e.backend.sample_rate
        frames = w.getnframes()
    assert abs(frames / e.backend.sample_rate - entry.duration_sec) < 0.01


def test_longer_text_longer_audio(tmp_path):
    e = make_engine(tmp_path)
    emb = {"referenceHash": "abc"}
    short, _ = e.synthesize("p1", "abc", emb, "Ngắn thôi.", 42, 1.0)
    long, _ = e.synthesize("p1", "abc", emb, "Câu này dài hơn hẳn với rất nhiều từ để đọc.", 42, 1.0)
    assert long.duration_sec > short.duration_sec
