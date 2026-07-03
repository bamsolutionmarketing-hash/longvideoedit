# Backends

| Backend | Env | Trạng thái |
|---|---|---|
| `mock` | `VOICE_BACKEND=mock` (mặc định) | Chạy được ngay, không cần model — dùng để dev pipeline/editor. |
| `vieneu` | `VOICE_BACKEND=vieneu` + `VIENEU_PATH=...` | Adapter tái dùng module VieNeu-TTS của SubGlass. **P0: khớp lại tên hàm** (`extract_speaker`, `synthesize`, `sample_rate`) với API thật của module trước khi chạy. |

## Thêm backend mới (viXTTS / F5-TTS VN / "Omni")

1. Tạo `backends/<ten>.py` implement contract trong `backends/__init__.py`
   (`load` / `device` / `extract_embedding` / `synthesize`).
2. Đăng ký vào `_REGISTRY` trong `backends/__init__.py`.
3. Chạy P0 benchmark: `python bench.py --backend <ten> --reference ref.wav`

Luật chung cho backend thật trên M4:
- `PYTORCH_ENABLE_MPS_FALLBACK=1` **trước khi** import torch.
- float32 trên MPS; chỉ thử fp16 nếu P0 xác nhận ổn.
- Không tự quản lý concurrency — `engine.py` đã serialize mọi lệnh synth.
