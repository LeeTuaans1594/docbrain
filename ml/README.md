# `ml/` — Huấn luyện Mô hình AI/ML Tự chủ & Đánh giá Truy xuất cho DocBrain

Thư mục `ml/` chứa pipeline huấn luyện mô hình học máy cục bộ và đánh giá định lượng truy xuất thông tin (Information Retrieval), giúp **DocBrain** vận hành tự chủ với độ trễ `< 2ms` và giảm tối đa sự phụ thuộc vào các API tính phí/giới hạn theo token.

## 📁 Cấu trúc thư mục

| Đường dẫn | Vai trò |
|---|---|
| `src/topic_classifier.py` | Huấn luyện & đối sánh 4 mô hình phân loại tài liệu học thuật song ngữ Việt–Anh (Multinomial NB, Logistic Regression Word+Char N-gram, Calibrated Linear SVM, Random Forest) trên tập dữ liệu kiểm soát chống rò rỉ (`doc_overlap = 0`), đồng thời xuất trọng số toán học nén sang `web/src/features/classification/ml-weights.json` để suy luận trực tiếp trong Next.js (`0` token, `< 2ms`). |
| `src/rag_benchmark.py` | Đánh giá thực nghiệm 4 kiến trúc truy xuất (Lexical Exact, Unaccented BM25, Dense Vector, Domain-Aware Hybrid RRF `k=60`) trên tập truy vấn có dấu, không dấu, song ngữ và bẫy nhiễu (`Recall@1/3/5`, `MRR@5`, `NDCG@5`). |
| `artifacts/` | Các tệp kết quả đo đạc định lượng (`dataset_stats.json`, `benchmark_comparison.json`, `topic_metrics.json`, `rag_metrics.json`) và pipeline `joblib`. |
| `tests/` | Bộ kiểm thử tự động `pytest` xác minh chống rò rỉ dữ liệu, ngưỡng F1, cấu trúc trọng số xuất sang Web và thứ tự cải thiện của Hybrid RRF. |

## 🚀 Cài đặt & Chạy kiểm thử (CPU, không cần GPU)

```powershell
# Tạo môi trường ảo Python 3.11+ (1 lần)
python -m venv ml/.venv
ml\.venv\Scripts\pip install -r ml/requirements.txt

# Chạy toàn bộ kiểm thử tự động
ml\.venv\Scripts\python -m pytest ml/tests -q

# Huấn luyện lại & xuất trọng số sang ứng dụng Web
ml\.venv\Scripts\python ml/src/topic_classifier.py

# Chạy thực nghiệm đối sánh truy xuất Hybrid RRF
ml\.venv\Scripts\python ml/src/rag_benchmark.py
```
