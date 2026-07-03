# Long Video Edit — Auto Ken Burns Storyteller (Voice Clone local)

Tool tạo long video: **script → tách beat/cue → voice clone từng câu → ảnh + Ken Burns → MP4**.
Nguyên tắc: voice quyết định thời lượng · clone-only · voice chạy local (Mac mini M4). Spec đầy đủ: [`docs/SPEC.md`](docs/SPEC.md).

```
┌─────────────────────────────┐     HTTP localhost      ┌──────────────────────────┐
│  app/ — Next.js + Remotion  │ ───────────────────▶    │  voice-service/ (Python)  │
│  editor + <Player> preview  │ ◀───────────────────    │  FastAPI, model warm      │
│  renderMedia() → MP4        │   audioUrl, durationSec │  cache theo hash          │
└─────────────────────────────┘                         └──────────────────────────┘
```

## Chạy dev

**1. Voice service** (mặc định backend `mock` — chưa cần model thật):

```bash
cd voice-service
pip install -r requirements.txt
uvicorn main:app --port 8300
```

**2. App** (editor tại http://localhost:3000):

```bash
cd app
npm install
npm run dev
```

**3. Build thử video hoàn chỉnh (headless, mốc P1):**

```bash
cd app
npm run sample        # tạo project mẫu (8 câu tiếng Việt + 7 ảnh placeholder)
npm run build-video   # synth toàn bộ cue → render → out/sample.mp4
```

Đã verify: pipeline chạy end-to-end với backend mock — MP4 1080p h264+aac,
tổng thời lượng đúng bằng Σ duration của voice (voice-driven timing).

## Cấu trúc repo

```
app/                      Next.js + Remotion
  remotion/               BeatVideo (Series beat→cue), KenBurnsImage, Subtitle
  components/             Editor (beat cards, Player preview, render)
  lib/                    types + timing (durationFrames DERIVED), split câu, voice client
  scripts/                make-sample.ts · build-video.ts (P1 headless pipeline)
  app/                    pages + API routes (projects CRUD, render job, video)
voice-service/            Python FastAPI — chạy local
  main.py                 /health · /voice/enroll · /voice/synthesize(-batch) · /audio/*
  engine.py               load model 1 LẦN + warmup + queue (1 synth/lúc) + cache + LUFS
  enroll.py               extract embedding 1 lần/profile, tái dùng mọi cue
  cache.py                sha256(profile|text|seed|speed) → wav; sửa 1 câu chỉ synth lại 1 câu
  normalize_vn.py         số → chữ, viết tắt, %, đơn vị, giờ (đọc đúng tiếng Việt)
  backends/               mock (dev) · vieneu (adapter SubGlass) · thêm model mới tại đây
  bench.py                P0 benchmark chạy trên M4
supabase/migrations/      schema project / voice_profile / beat / cue
docs/SPEC.md              spec gốc
```

## P0 — chốt model voice (LÀM TRƯỚC KHI DÙNG THẬT)

Backend `mock` chỉ để dev pipeline. Trên M4, benchmark từng ứng viên
("Omni"?, VieNeu-TTS, viXTTS, F5-TTS VN — xem `docs/SPEC.md` §2):

```bash
cd voice-service
python bench.py --backend vieneu --reference ~/voices/giong-mau.wav
```

In ra: **giây synth / giây audio** (số quyết định), RAM, warmup, ước tính
thời gian voice cho video 10 phút. Nghe chất lượng + độ trôi giọng bằng cách
synth 5 câu rồi mở file trong `voice-service/data/cache/`.

Lưu ý adapter `backends/vieneu.py`: khớp lại tên hàm với API thật của module
VieNeu-TTS trong SubGlass (`extract_speaker` / `synthesize` / `sample_rate`)
trước khi chạy. Thêm backend mới: xem `voice-service/backends/README.md`.

## Luật vận hành trên M4 (16GB)

- Voice service là process nền dài hạn; model load 1 lần, giữ warm.
- **Không synth batch và render cùng lúc** — `build-video.ts` đã chạy tuần tự:
  synth xong hết → mới render.
- Sửa 1 câu → cache miss đúng 1 câu → re-synth vài giây. Cache gánh phần lặp.

## Trạng thái theo phase

- ✅ **P1 core pipeline**: voice service (enroll/synthesize/batch/cache/queue/warmup,
  normalize VN + LUFS) · script → cues → synth → duration · Remotion comp · renderMedia → MP4
- 🔶 **P2 editor**: đã có bản đầu — tách câu, upload reference (nghe thử ngay), synth
  toàn bộ + progress, beat card (ảnh, zoom, hướng pan, focal point, re-synth từng câu,
  gộp/tách cue), Player preview live, render + tải MP4. Persist hiện là JSON local
  (`app/data/projects/`), migrations Supabase đã sẵn để chuyển sau.
- ⬜ **P0 gate**: cần chạy bench trên M4 thật để chốt model (không làm được trên máy khác).
- ⬜ **P3**: Pexels/AI gen ảnh, transition, nhạc nền + ducking, sub presets, multi-project UI.

## Quyết định còn mở (spec §9)

1. **Reference audio từ đâu?** — user tự thu mỗi lần hay chuẩn bị sẵn vài giọng "nhà"?
   (Hiện tại: upload trong editor, mỗi profile 1 reference.)
2. **"Omni" là model nào?** — quyết ở P0; không đạt thì rơi về VieNeu-TTS / viXTTS / F5-VN.
