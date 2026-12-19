# `ml/` — Pipeline Học máy Phân loại Học liệu & Lọc Câu Trọng tâm (`scikit-learn`)

Thư mục `ml/` chứa pipeline xây dựng bộ dữ liệu tách gốc (`overlap === 0`), trích xuất đặc trưng `TF-IDF` + cấu trúc trang, huấn luyện và đánh giá thực nghiệm bằng **`scikit-learn`** cho hai bài toán Học máy cục bộ cốt lõi của **DocBrain**:

1. **Bài toán 1 — Phân loại Môn học & Dạng Học liệu (`Document Routing Classifier`):**
   - Kết hợp từ vựng/cụm từ song ngữ (`TfidfVectorizer` unigram + bigram, `sublinear_tf=True`) với `8` đặc trưng bố cục (mật độ câu hỏi, lựa chọn `A/B/C/D`, tỷ lệ slide, công thức toán, mã nguồn, bước thủ tục).
   - Đối sánh công bằng **5 thuật toán Học máy kinh điển** qua **5-Fold Cross-Validation (`GroupKFold`)**: `Logistic Regression (L2)`, `Linear SVM`, `MLPClassifier`, `Random Forest` và `Multinomial Naive Bayes`.
   - Đạt **`Macro-F1 = 93,06%`** trên tập kiểm thử tách gốc và **`Macro-F1 = 88,73%`** trên **Tập kiểm thử thực tế nhiễu ngoài tự nhiên (`40` mẫu văn bản thực, viết tắt sinh viên & lỗi OCR)**, tự động chọn đúng chiến lược ôn tập cho từng loại file và cô lập tệp nhiễu ngoài luồng (`ROC-AUC >= 95%`).
2. **Bài toán 2 — Phân loại Vai trò Câu & Lọc Nội dung Phụ (`Sentence Salience Filter`):**
   - Phân loại từng câu trong học liệu vào 6 nhóm (*Định nghĩa, Quy tắc/Điều luật, Công thức, Bước thực hiện, Lưu ý/Bẫy dễ nhầm* vs *Nội dung phụ/Tiêu đề lặp* — `Test Macro-F1 = 83,70%`).
   - Giúp **lọc bỏ ~45–55% nội dung rườm rà** trước khi gửi sang LLM API mà vẫn **giữ trọn `100%` điều luật & công thức ở cuối chương dài** (so với cắt cụt `.slice()` thông thường chỉ giữ được `30%`), đồng thời vận hành chế độ dự phòng trích xuất `0`-Token khi hết hạn mức API.
3. **Xuất Trọng số Tuyến tính Sạch (`z = W·x + b`):**
   - Xuất trực tiếp ma trận trọng số `LogisticRegression` sang `web/src/features/analyzer/docbrain-net-weights.json` (`~370 KB` JSON thuần dễ đọc, không phụ thuộc thư viện nhị phân nặng, suy luận `< 1 ms` trong TypeScript).

## 📁 Cấu trúc thư mục

| Đường dẫn | Vai trò |
|---|---|
| `src/docbrain_corpus.py` | Bộ dữ liệu huấn luyện tách gốc (`overlap === 0`), bộ 40 mẫu thực tế nhiễu ngoài tự nhiên (`build_real_world_wild_holdout`) và các hàm trích xuất đặc trưng. |
| `src/docbrain_net.py` | Huấn luyện pipeline `scikit-learn`, đối sánh 5 thuật toán qua `5-Fold GroupKFold`, đánh giá trên tập thực tế và xuất trọng số JSON sang `web/`. |
| `src/rag_benchmark.py` | Đánh giá định lượng các chiến lược truy xuất Hybrid Search (`pgvector` + FTS + RRF). |
| `artifacts/docbrain_net/` | Lưu báo cáo số liệu thực nghiệm (`docbrain_net_report.json`, `benchmark_5models_sklearn.json`). |
| `tests/` | Kiểm thử tự động `pytest` xác minh không rò rỉ dữ liệu và chất lượng dự đoán. |

## 🚀 Chạy Huấn luyện & Kiểm thử

```powershell
ml\.venv\Scripts\python ml/src/docbrain_net.py
ml\.venv\Scripts\python -m pytest ml/tests -q
```
