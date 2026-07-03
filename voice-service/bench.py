"""P0 benchmark — run this ON THE M4 before building anything else.

Measures, per candidate backend:
- synth seconds per audio second (the load-bearing number)
- warmup time, per-sentence latency
- peak RAM (RSS)

Usage:
    python bench.py --backend mock
    python bench.py --backend vieneu --reference ~/voices/me.wav
    python bench.py --backend vieneu --reference me.wav --sentences my_sentences.txt

Writes bench-<backend>.json next to this file and prints a table.
Decision rule (spec §4.1): <=1x realtime is comfortable; ~2x realtime means
~20 min of voice for a 10-min video — decide if that's acceptable.
"""

from __future__ import annotations

import argparse
import json
import resource
import sys
import time
from pathlib import Path

import numpy as np

from backends import create_backend
from loudness import normalize_loudness
from normalize_vn import normalize_text

DEFAULT_SENTENCES = [
    "Xin chào các bạn, hôm nay chúng ta sẽ khám phá một câu chuyện rất thú vị.",
    "Vào năm 1975, thành phố này chỉ có khoảng 500 nghìn dân sinh sống.",
    "Không ai ngờ rằng quyết định nhỏ đó lại thay đổi cả cuộc đời ông.",
    "Nhiệt độ ngoài trời lúc ấy lên tới 39°C, nóng như đổ lửa.",
    "Và đó chính là lý do vì sao câu chuyện này vẫn được kể lại đến tận hôm nay.",
]


def peak_rss_mb() -> float:
    ru = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    # ru_maxrss: bytes on macOS, KiB on Linux
    return ru / (1024 * 1024) if sys.platform == "darwin" else ru / 1024


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--backend", default="mock")
    ap.add_argument("--reference", help="reference wav for cloning (required for real backends)")
    ap.add_argument("--sentences", help="txt file, one sentence per line")
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()

    sentences = DEFAULT_SENTENCES
    if args.sentences:
        sentences = [s.strip() for s in Path(args.sentences).read_text().splitlines() if s.strip()]

    backend = create_backend(args.backend)

    print(f"[bench] loading backend '{args.backend}' ...")
    t0 = time.monotonic()
    backend.load()
    load_sec = time.monotonic() - t0
    print(f"[bench] loaded in {load_sec:.1f}s, device={backend.device()}")

    if args.reference:
        embedding = backend.extract_embedding(Path(args.reference).expanduser())
    elif args.backend == "mock":
        embedding = {"referenceHash": "bench"}
    else:
        ap.error("--reference is required for real backends")
        return

    # Warmup (not counted)
    t0 = time.monotonic()
    _ = backend.synthesize(embedding, normalize_text("Khởi động hệ thống."), seed=args.seed, speed=1.0)
    warmup_sec = time.monotonic() - t0
    print(f"[bench] warmup {warmup_sec:.2f}s")

    rows = []
    for i, sentence in enumerate(sentences):
        text = normalize_text(sentence)
        t0 = time.monotonic()
        audio = backend.synthesize(embedding, text, seed=args.seed, speed=1.0)
        synth_sec = time.monotonic() - t0
        audio = normalize_loudness(np.asarray(audio, dtype=np.float32), backend.sample_rate)
        audio_sec = len(audio) / backend.sample_rate
        ratio = synth_sec / audio_sec if audio_sec else float("inf")
        rows.append(
            {"i": i, "text": sentence, "synthSec": synth_sec, "audioSec": audio_sec, "ratio": ratio}
        )
        print(f"  [{i+1}/{len(sentences)}] synth {synth_sec:6.2f}s  audio {audio_sec:5.2f}s  ratio {ratio:5.2f}x")

    ratios = [r["ratio"] for r in rows]
    mean_ratio = sum(ratios) / len(ratios)
    report = {
        "backend": args.backend,
        "device": backend.device(),
        "loadSec": round(load_sec, 2),
        "warmupSec": round(warmup_sec, 2),
        "meanRatio": round(mean_ratio, 3),
        "peakRssMb": round(peak_rss_mb(), 1),
        "rows": rows,
    }
    out = Path(__file__).parent / f"bench-{args.backend}.json"
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2))

    print()
    print(f"  mean synth ratio : {mean_ratio:.2f}x realtime")
    print(f"  peak RSS         : {report['peakRssMb']:.0f} MB")
    print(f"  10-min video est : ~{mean_ratio * 10:.0f} min of synth (first build, no cache)")
    print(f"  report           : {out}")
    print()
    print("  Nghe thử chất lượng/độ trôi giọng: synth 5 câu qua API rồi nghe file trong data/cache/.")


if __name__ == "__main__":
    main()
