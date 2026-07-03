# Auto Video Tool — Voice Clone (Local) — Spec

> Tool tạo long video kiểu "auto Ken Burns storyteller": script → tách beat/cue → mỗi cue (voice clone + sub) → mỗi beat (ảnh + zoom) → ghép MP4.
> **Nguyên tắc:** voice quyết định thời lượng · clone-only (không giọng preset) · voice chạy **local** trên Mac mini M4.

---

## 0. Nguyên tắc cốt lõi

1. **Voice-driven timing** — TTS ra bao nhiêu giây thì cue dài bấy nhiêu. User không canh giờ.
2. **Clone-only** — mọi giọng sinh từ 1 reference audio user đưa vào. Không kho giọng có sẵn.
3. **Local voice** — model chạy trên M4 → free, offline, nhưng synth là bottleneck thời gian → phải cache mạnh.
4. **Editor là sản phẩm** — click tách cue, gán ảnh, kéo zoom, thấy ngay trong `<Player>`.

---

## 1. Kiến trúc

```
┌─────────────────────────────┐     HTTP localhost     ┌──────────────────────────┐
│  Next.js + Remotion          │ ───────────────────▶  │  Voice Service (Python)   │
│  - Editor + <Player> preview │ ◀───────────────────  │  FastAPI, model warm      │
│  - renderMedia() → MP4       │   audioUrl, duration   │  chạy LOCAL trên M4       │
└──────────────┬──────────────┘                        └──────────────────────────┘
               │
               ▼
        ┌──────────────┐
        │  Supabase     │  project / voiceProfile / beat / cue / assets + Storage
        └──────────────┘
```

- **Voice tách service riêng** vì model là Python (Next.js không chạy được), nặng, và cần giữ warm.
- Khởi điểm voice service = **tái dùng module VieNeu-TTS của SubGlass** + bọc thêm enroll / cache / queue. Không viết lại từ đầu.

---

## 2. Quyết định model voice — **P0 GATE**

Model = quyết định load-bearing cho feasibility local. Phải benchmark trên chính M4 trước khi build tiếp.

**Xác nhận "Omni" là model nào.** Nếu nó:
- support tiếng Việt + zero-shot clone từ reference ngắn, và
- chạy được trên MPS/M4 với tốc độ chấp nhận được

→ dùng luôn. Nếu không đạt 1 trong 2, ứng viên VN-capable + local-clone để test song song trong P0:

| Model | Ghi chú |
|---|---|
| **VieNeu-TTS** | Đã có code trong SubGlass. Nhỏ, chạy nhẹ. Pragmatic nhất — có sẵn skeleton. |
| **viXTTS** | Fine-tune XTTS-v2 cho tiếng Việt, hỗ trợ voice clone. Chất lượng khá. |
| **F5-TTS (VN fine-tune)** | Zero-shot nhanh, có bản fine-tune tiếng Việt cộng đồng. |

P0 đo cho **mỗi ứng viên**: chất lượng giọng VN · độ trôi giọng khi text dài · **giây synth / giây audio trên M4** · RAM ngốn.

---

## 3. Voice Service (local) — chi tiết

### 3.1 Endpoints

```
GET  /health
  out: { ready: bool, device: "mps"|"cpu", model }

POST /voice/enroll
  in:  { referenceAudio }              # mono, sạch, 5–30s
  out: { voiceProfileId, embedding }   # extract speaker 1 LẦN, lưu lại

POST /voice/synthesize
  in:  { voiceProfileId | embedding, text, seed, speed }
  out: { audioUrl, durationSec }       # check cache trước khi synth

POST /voice/synthesize-batch          # dùng khi build cả video
  in:  { voiceProfileId, cues: [{id, text, seed}] }
  out: stream progress + [{cueId, audioUrl, durationSec}]
```

### 3.2 Luật bắt buộc (đây là phần quyết định tool dùng được hay không)

- **Load model 1 lần, giữ warm** trong app state (global), phục vụ nhiều request. TUYỆT ĐỐI không load per-request (cold start vài giây/lần).
- **Warmup on startup**: chạy 1 câu giả lúc boot để "hâm" graph (inference đầu luôn chậm nhất).
- **Extract embedding 1 lần / profile**, tái dùng cho mọi cue → nhanh + không trôi giọng giữa các câu.
- **Cache theo hash** `sha(voiceProfileId + text + seed + speed)`:
  - Cache HIT → trả file cũ, 0 giây.
  - Sửa 1 câu → chỉ synth lại câu đó. **Sống còn cho iteration.**
- **Chia theo câu** (1 cue = 1 câu) — clone model trôi giọng khi text dài. Trùng luôn với logic tách cue.
- **Fixed seed + cùng embedding** cho cả video → giọng ổn định.
- **Normalize text VN trước synth**: đọc số → chữ, bung viết tắt, xử lý ký tự/tiếng Anh chèn (lỗi đọc sai số hay gặp).
- **Loudness normalize (LUFS ~ -16)** sau synth → volume đều giữa cue, không câu to câu nhỏ.
- **1 model instance = 1 synth tại 1 thời điểm** → dùng queue, không gọi song song vào cùng model.

---

## 4. Apple Silicon M4 — luật riêng

```python
import torch, os
os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")  # op thiếu → fallback CPU thay vì crash

device = "mps" if torch.backends.mps.is_available() else "cpu"
model = load_model().to(device)            # LOAD 1 LẦN
_ = model.synthesize("khởi động", ...)     # warmup, bỏ output
```

- `PYTORCH_ENABLE_MPS_FALLBACK=1` — nhiều model có op chưa có trên MPS; thiếu flag này là crash.
- **float32** trên MPS (fp16 hay lỗi tùy model — chỉ bật nếu P0 xác nhận ổn).
- **RAM**: model + PyTorch ăn vài GB. M4 base 16GB đủ cho 1 model. **Đừng render (Remotion mở Chrome) và synth batch cùng lúc** trên 16GB — chạy tuần tự: synth xong hết → render. (24/32GB thì chạy song song thoải mái hơn.)
- Voice service là process chạy nền dài hạn (`uvicorn`), Next.js gọi qua `localhost`.

### 4.1 Thời gian thực tế cho 1 video 10 phút

10 phút VN ≈ 1400–1600 từ ≈ **~100–150 cue** (8–12 từ/câu, ~3–5s/cue).

| Tốc độ synth trên M4 (đo ở P0) | Tổng voice (lần đầu) |
|---|---|
| ~0.5× realtime (nhanh) | ~5 phút |
| ~1× realtime | ~10 phút |
| ~2× realtime (nhiều CPU fallback) | ~20 phút |

**Render** (đã tính ở phần trước): ~5–15 phút cho content ảnh + Ken Burns + sub trên M4.

→ **Full build lần đầu (tuần tự): ~15–30 phút** cho 1 video 10 phút. Sau đó **edit rất rẻ**: sửa text → re-synth 1 cue (~vài giây) + re-render. Cache gánh hết phần lặp.

> Khác biệt so với dùng giọng preset: mỗi giây audio đều generate on-device, nên voice cộng thẳng vào tổng thời gian. Đây là cái giá của clone-only + local.

---

## 5. Data model

```
Project {
  id, title, script,
  voiceProfileId,               # BẮT BUỘC (clone-only)
  settings: { resolution, fps, subtitle, defaultZoom }
  beats: Beat[]
}

VoiceProfile {                  # KHÔNG preset — mỗi profile từ 1 reference
  id, name,
  referenceAudioSrc,            # file giọng mẫu
  embedding,                    # extract 1 lần
  params: { seed, speed }
}

Beat {                          # = 1 cảnh ảnh
  id, order,
  image: { src, focalPoint: {x, y} },
  kenBurns: { from, to, direction },
  cues: Cue[],                  # MVP: 1 cue/beat; long-video: nhiều cue giữ 1 ảnh
  durationFrames                # = Σ cue.durationFrames — DERIVED
}

Cue {                           # = 1 dòng sub + đoạn voice của nó
  id, text,
  audioSrc, durationSec,        # từ voice clone (cache)
  durationFrames                # = ceil(durationSec × fps)
}
```

2 tầng Beat → Cue giải quyết luôn "1 ảnh/1 câu" vs "1 ảnh/nhiều câu" ở tầng **data**, không phải schema. 1 cue/beat = ảnh đổi mỗi câu. Nhiều cue/beat = ảnh giữ qua nhiều câu sub. Cùng schema, khỏi refactor.

---

## 6. Remotion render

```jsx
// Beat = 1 ảnh + Ken Burns, bên trong là các cue nối tiếp
<Series>
  {beats.map(b => (
    <Series.Sequence durationInFrames={b.durationFrames} key={b.id}>
      <AbsoluteFill>
        <KenBurnsImage image={b.image} kenBurns={b.kenBurns} />   {/* zoom span cả beat */}
        <Series>                                                    {/* cue nối trong beat */}
          {b.cues.map(c => (
            <Series.Sequence durationInFrames={c.durationFrames} key={c.id}>
              <Subtitle text={c.text} style={settings.subtitle} />
              <Audio src={c.audioSrc} />
            </Series.Sequence>
          ))}
        </Series>
      </AbsoluteFill>
    </Series.Sequence>
  ))}
</Series>
```

- Ken Burns: `scale = interpolate(frame, [0, durationInFrames], [from/100, to/100])` + `transformOrigin` = focalPoint.
- Ảnh nguồn resize ≤2× output trước render (ảnh 6000px scale mỗi frame = chậm).
- Render flags: thử tăng `--concurrency`, `--image-format=jpeg`.

---

## 7. Phased tasks

### P0 — Spike voice (LÀM TRƯỚC MỌI THỨ)
- [ ] Xác nhận "Omni" là model nào; nếu không đạt → test viXTTS / F5-VN / VieNeu-TTS
- [ ] 1 reference → đọc 5 câu VN, nghe chất lượng + độ trôi giọng
- [ ] Đo **giây synth / giây audio** trên M4 + RAM ngốn
- [ ] Test `PYTORCH_ENABLE_MPS_FALLBACK`, float32 vs fp16
- [ ] **Ra số → chốt model → mới build tiếp**

### P1 — Core pipeline (headless, chưa UI)
- [ ] Voice service: `enroll` + `synthesize` + cache theo hash + warmup + queue
- [ ] Text normalize VN (số, viết tắt) + LUFS normalize
- [ ] Script → auto-split câu → cues → synth → lấy durationSec
- [ ] Remotion comp: Beat(ảnh + Ken Burns) chứa cues(sub timed + audio)
- [ ] `renderMedia()` → MP4
- [ ] ✅ Mốc: 1 script + 1 reference + ảnh gán tay → video hoàn chỉnh

### P2 — Editor
- [ ] Onboarding tạo Voice Profile (upload reference → nghe thử ngay)
- [ ] Beat cards: text · ảnh (upload) · zoom slider + hướng · focalPoint picker · nút re-synth
- [ ] `<Player>` preview live + timeline theo duration
- [ ] Auto-split + merge/split cue bằng click
- [ ] **Background pre-synth**: cue vừa sửa → synth ngầm, cache sẵn trước khi bấm render
- [ ] Progress bar cho batch synth cả video
- [ ] ✅ Mốc: làm trọn 1 video trong UI

### P3 — Ảnh & polish
- [ ] Ảnh: Pexels stock + AI gen (prompt lấy từ cue text)
- [ ] Transition/fade giữa beat
- [ ] Nhạc nền + ducking (hạ nhạc dưới voice)
- [ ] Sub styling presets
- [ ] Multi-project

### P4 — Scale (nếu cần)
- [ ] Render queue local
- [ ] Voice batch queue nếu synth chậm
- [ ] (Chỉ khi sản xuất hàng loạt) Remotion Lambda / FFmpeg fast-path

---

## 8. Repo structure

```
/app                      # Next.js + Remotion
  /remotion               # compositions (BeatClip, KenBurnsImage, Subtitle)
  /components             # editor UI (beat cards, timeline, player)
  /lib                    # supabase client, voice-service client
/voice-service            # Python FastAPI (chạy local)
  main.py                 # endpoints
  engine.py               # model wrapper — load 1 lần, warm, synthesize
  enroll.py               # extract embedding
  cache.py                # hash cache
  normalize_vn.py         # text normalize tiếng Việt
  requirements.txt
/supabase                 # migrations
```

Chạy dev: `uvicorn voice-service.main` (nền) + `next dev`.

---

## 9. Open decisions (cần chốt)

1. **Reference audio từ đâu?** (câu chưa trả lời) — user tự thu/upload mỗi lần, hay m chuẩn bị sẵn vài giọng "nhà" (thu 1 lần) rồi clone lại dùng chung cho các project?
2. **"Omni" chính xác là model nào?** → quyết P0. Nếu không VN-ready / quá nặng cho M4 → rơi về ứng viên ở mục 2.
