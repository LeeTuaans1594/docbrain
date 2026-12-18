# `ml/` — Huấn luyện Bộ Mô hình AI/ML Tự chủ & Đánh giá Truy xuất cho DocBrain

Thư mục `ml/` chứa toàn bộ pipeline huấn luyện các mô hình học máy cục bộ và chưng cất mô hình ngôn ngữ nhỏ (QLoRA SLM), giúp **DocBrain** vận hành tự chủ với độ trễ `< 1ms` và giảm tối đa sự phụ thuộc vào các API tính theo token.

## 📁 Cấu trúc thư mục

| Đường dẫn | Vai trò |
|---|---|
| `src/topic_classifier.py` | **M1 (`ML05`)** — Huấn luyện & đối sánh 4 mô hình phân loại **10 lĩnh vực thực tế** (`cntt, toan, kinh-te, khoa-hoc, xa-hoi, quoc-phong, hanh-chinh, ngoai-ngu, y-duoc, khac` — `2.000` mẫu tách gốc không chồng lấn `stem_overlap = 0`, kèm cổng lọc ngoại lai Shannon Entropy), xuất trọng số nén sang `web/src/features/classification/ml-weights.json` (`104 KB`, `Test Macro-F1 = 93.32%`). |
| `src/autonomous_study_models.py` | **M2 (`ML08`) & M3 (`ML07`)** — Huấn luyện mô hình **Chấm điểm Trọng tâm Sư phạm 6 Vai trò** (`salience-weights.json`, `51 KB`, `Test Macro-F1 = 93.40%` — bảo toàn điều luật/công thức cuối chương khi nén prompt & vận hành `AutonomousExtractiveLlm` khi `0` token) và mô hình **Xếp hạng Cặp Câu hỏi – Đoạn trích theo Kiểu Đáp án** (`reranker-weights.json`, `583 B`, nâng `Hit@1` từ `50.0% -> 100.0%`). |
| `src/qlora_slm_pipeline.py` | **M4 (`ML09`)** — Xây dựng & kiểm định tập dữ liệu chưng cất đa nhiệm ChatML JSON (`doc_overlap = 0`, `100%` hợp lệ schema) và chạy tinh chỉnh `4-bit NF4 QLoRA` cho `Qwen2.5-3B-Instruct` / `1.5B-Instruct` trên Kaggle GPU T4 miễn phí (`GGUF Q4_K_M` cắm qua `OpenAiCompatibleLlm`). |
| `src/rag_benchmark.py` | **ML06** — Đánh giá định lượng 4 kiến trúc truy xuất (Lexical Exact, Unaccented BM25, Dense Vector, Domain-Aware Hybrid RRF). |
| `artifacts/` | Toàn bộ tệp kết quả đo đạc thực nghiệm có thể tái lập (`topic_classifier/`, `autonomous/`, `rag_benchmark/`). |
| `tests/` | `6` bài kiểm thử tự động `pytest` xác minh chống rò rỉ dữ liệu, ngưỡng F1/Hit@1, tính đơn điệu trọng số và tính toàn vẹn schema xuất sang Web. |

## 🚀 Cài đặt & Chạy kiểm thử (CPU, không cần GPU)

```powershell
# Tạo môi trường ảo Python 3.11+ (1 lần)
python -m venv ml/.venv
ml\.venv\Scripts\pip install -r ml/requirements.txt

# Chạy toàn bộ 6 bài kiểm thử tự động
ml\.venv\Scripts\python -m pytest ml/tests -q

# Huấn luyện & xuất trọn bộ trọng số tự chủ sang ứng dụng Web
ml\.venv\Scripts\python ml/src/topic_classifier.py
ml\.venv\Scripts\python ml/src/autonomous_study_models.py
ml\.venv\Scripts\python ml/src/qlora_slm_pipeline.py
ml\.venv\Scripts\python ml/src/rag_benchmark.py
```
