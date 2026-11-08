# `ml/` — Huấn luyện model kiểm chứng câu trả lời (NLI) cho DocBrain

> Model này đọc **(đoạn tài liệu, câu cần kiểm)** và trả lời: ✅ *entailment* (tài liệu có nói) ·
> ⚠️ *neutral* (tài liệu không nói) · ❌ *contradiction* (mâu thuẫn). Lý do chọn dataset/model:
> [`docs/features/ML01_ML02_nli_training.md`](../docs/features/ML01_ML02_nli_training.md).

## Thư mục

| File | Làm gì |
|---|---|
| `src/data_prep.py` | **ML01** — gộp Kaggle Watson + XNLI + ViNLI, làm sạch, bỏ trùng, chia train/val/test không rò rỉ, in thống kê |
| `src/baseline.py` | Mốc so sánh TF-IDF + Logistic Regression |
| `src/train.py` | **ML02** — fine-tune transformer (MiniLM / XLM-R / mDeBERTa), tính Accuracy, Macro-F1, theo ngôn ngữ, ma trận nhầm lẫn |
| `src/export_onnx.py` | **ML03** — xuất ONNX, nén int8, so độ chính xác + tốc độ trước/sau nén |
| `src/metrics.py` | Cách tính điểm dùng chung (mọi model được chấm giống nhau) |
| `notebooks/docbrain_nli_kaggle.ipynb` | Notebook chạy cả quy trình trên Kaggle (tạo lại bằng `notebooks/make_notebook.py`) |
| `tests/` | Test tự động + bộ dữ liệu mẫu 60 câu (`fixtures/tiny_nli.csv`) |

## Chạy trên Kaggle (từng bước, không cần biết về ML)

1. **Tài khoản Kaggle**: đăng nhập → *Settings* → xác minh **số điện thoại** (bắt buộc để dùng GPU và Internet).
2. **Tham gia cuộc thi** <https://www.kaggle.com/competitions/contradictory-my-dear-watson> → tab *Data* → bấm
   *Join Competition / I Understand and Accept* (không thì không tải được dữ liệu).
3. **Đưa code lên Kaggle** (chọn 1):
   - Nén thư mục `ml/` (bỏ `ml/.venv`, `ml/data`, `ml/outputs`) → Kaggle → *Datasets → New Dataset* → upload; hoặc
   - nếu repo đã có trên GitHub: điền `REPO_URL` trong ô đầu của notebook.
4. **Tạo notebook**: *Code → New Notebook → File → Import Notebook* → chọn `ml/notebooks/docbrain_nli_kaggle.ipynb`.
5. Bên phải: *Accelerator* = **GPU T4 x2**, *Internet* = **On**, *Add Input* = cuộc thi Watson + dataset code ở bước 3.
6. Bấm **Run All** để xem từng bước, hoặc **Save Version → Save & Run All** để chạy nền (tắt máy vẫn chạy, tối đa 12 giờ).
7. Kết quả ở tab *Output*: `out/comparison.csv` (bảng so sánh), `out/<model>/metrics.json`, `out/onnx_<best>/onnx_int8/` (model nén để deploy).

**Thời gian & quota:** Kaggle cho khoảng **30 giờ GPU/tuần** (con số có thể thay đổi theo tuần), mỗi phiên tối đa 12 giờ.
Ước tính cả notebook: 2–5 giờ GPU. Chạy thử nhanh: thêm `--max-train-samples 2000` vào lệnh train.

## Chạy thử trên máy (CPU, không cần GPU, không cần Internet)

```powershell
# 1 lần: tạo môi trường
uv venv ml/.venv --python 3.11            # hoặc: python -m venv ml/.venv
uv pip install --python ml/.venv/Scripts/python.exe torch==2.9.1 --index-url https://download.pytorch.org/whl/cpu
uv pip install --python ml/.venv/Scripts/python.exe -r ml/requirements.txt

# test + chạy toàn bộ quy trình trên 60 câu mẫu
ml\.venv\Scripts\python -m pytest ml/tests -q
ml\.venv\Scripts\python ml/src/data_prep.py --offline-fixture --out-dir ml/data/fixture
ml\.venv\Scripts\python ml/src/baseline.py  --data-dir ml/data/fixture --out-dir ml/outputs/baseline
# 3 lệnh dưới cần Internet 1 lần để tải model tí hon (~10 MB) dùng để thử ống dẫn
ml\.venv\Scripts\python ml/src/train.py --data-dir ml/data/fixture --model hf-internal-testing/tiny-xlm-roberta --out-dir ml/outputs/smoke_xlmr --epochs 1 --batch-size 8 --max-len 62
ml\.venv\Scripts\python ml/src/export_onnx.py --model-dir ml/outputs/smoke_xlmr/best_model --data-dir ml/data/fixture --out-dir ml/outputs/onnx_smoke_xlmr --max-len 62
```

> ⚠️ Model tí hon là model **ngẫu nhiên** chỉ để chứng minh code chạy được từ đầu đến cuối — điểm số của nó vô nghĩa (≈ 33%, đoán bừa).

## Giải thích nhanh các chỉ số

- **Accuracy**: tỉ lệ câu đoán đúng.
- **Macro-F1**: trung bình điểm F1 của 3 nhãn — công bằng hơn Accuracy khi các nhãn không đều nhau.
- **Theo ngôn ngữ** (`per_lang`): điểm riêng cho tiếng Việt và tiếng Anh — quan trọng vì dữ liệu tiếng Việt ít hơn.
- **Ma trận nhầm lẫn**: hàng = đáp án đúng, cột = model đoán (thứ tự E/N/C) → xem model hay nhầm nhãn nào với nhãn nào.
- **Rò rỉ dữ liệu (leakage)**: cùng một đoạn văn xuất hiện ở cả train và test → điểm ảo cao. `data_prep.py` chặn việc này
  bằng cách chia theo *câu tiền đề*, và gom bản dịch tiếng Việt với bản gốc tiếng Anh của XNLI vào cùng một nhóm.
