# `ml/` — Huấn luyện Mạng Nơ-ron Đa nhiệm Lượng tử hóa `DocBrain-Net` (`v1.0-int8`)

Thư mục `ml/` chứa toàn bộ pipeline xây dựng tập dữ liệu không rò rỉ (`overlap = 0`), huấn luyện, hiệu chuẩn nhiệt độ (*Temperature Scaling*), lượng tử hóa `Int8` và kiểm định thực nghiệm cho mô hình trung tâm của đồ án: **`DocBrain-Net` (*Hierarchical Multi-Task Academic Document & Pedagogical Salience Neural Network*)**.

## 🧠 Kiến trúc Thống nhất `DocBrain-Net` (`205.294` tham số $\to$ `332.7 KB` Int8, `< 1ms`)

Thay vì dùng nhiều mô hình rời rạc hay phụ thuộc hoàn toàn vào API tính theo token, **`DocBrain-Net`** giải quyết trọn vẹn bài toán *"Phân tích tài liệu học tập bằng Trí tuệ nhân tạo"* qua kiến trúc phân cấp 2 tầng:

1. **Tầng 1 — Thân chung Đa nhiệm Cấp độ Toàn Tài liệu (`1208 -> 96 ReLU -> [10 Chuyên ngành, 6 Thể loại]`):**
   - Kết hợp `1.200` đặc trưng từ vựng & cụm từ song ngữ (`TF-IDF sublinear`) với `8` mật độ bố cục cấu trúc, học biểu diễn ẩn chung `96` chiều (`ReLU` + `Inverted Dropout 0.20` + tối ưu `AdamW` & `Cosine Annealing`), giúp **giảm `49,67%` số tham số** so với 2 mạng đơn nhiệm độc lập.
   - Dự đoán đồng thời **10 Chuyên ngành** (`Domain Macro-F1 = 93,90%`) và **6 Thể loại cấu trúc** (`Archetype Macro-F1 = 100,0%`, `Joint Exact Match = 93,89%`), hiệu chuẩn xác suất bằng **Temperature Scaling** (giảm sai số hiệu chuẩn `ECE` **5,8 lần** từ `0,1925 -> 0,0333`) kết hợp cổng **Shannon Entropy** chặn nhiễu ngoại lai (`OOD ROC-AUC = 99,84%`).
2. **Tầng 2 — Mạng Chấm điểm Trọng tâm Sư phạm & Truy xuất Hỏi–Đáp (`806 -> 48 ReLU -> 6 Vai trò`):**
   - Phân loại từng câu trong tài liệu vào **6 vai trò sư phạm** (*Định nghĩa, Điều luật, Công thức, Bước thực hiện, Bẫy/Ngoại lệ, Câu xã giao trình bày* — `Test Accuracy = 87,50%`), giúp **nén ~60% token đầu vào** mà giữ trọn **`100%`** điều luật/công thức ở cuối trang dài (so với cắt cụt `.slice()` truyền thống chỉ giữ được **`30,0%`**).
   - Kết hợp đầu ra Salience vào tầng **Xếp hạng Kiểu Đáp án (`Hit@1: 50% -> 100%`)** và **Không gian Khái niệm Song ngữ `EN <-> VI` 768 chiều (`Recall@1: 2,78% -> 80,56%` — tăng `29 lần`)**, cho phép hệ thống vận hành độc lập ở chế độ **Tự chủ `0`-Token**.
3. **Lượng tử hóa Đối xứng Theo Kênh `Int8` (*Per-Channel Symmetric Int8 Quantization*):**
   - Nén toàn bộ ma trận trọng số mạng nơ-ron giảm **`87,17%`** dung lượng (`2.077 KB -> 266,5 KB`; tổng gói nhúng duy nhất `web/src/features/analyzer/docbrain-net-weights.json` = **`332,7 KB`**) với độ suy giảm F1 bằng **`0,00%` (`ΔF1 = 0.0000`)**.

## 📁 Cấu trúc thư mục tinh gọn

| Đường dẫn | Vai trò |
|---|---|
| `src/docbrain_corpus.py` | Xây dựng bộ ngữ liệu đa tầng tách gốc nghiêm ngặt (`2.400` tài liệu đa nhiệm, `960` câu sư phạm, `288` cặp hỏi–đáp, `36` họ khái niệm song ngữ, `30` trang dài nén ngữ cảnh) & kiểm toán `overlap === 0`. |
| `src/docbrain_net.py` | Huấn luyện mạng nơ-ron đa nhiệm `DocBrain-Net`, đối sánh **6 mô hình** (`Naive Bayes, Random Forest, Linear SVM, Logistic Regression, Single-Task MLP, DocBrain-Net`), kiểm định chéo `5-Fold GroupKFold`, `4` nghiên cứu Ablation, lượng tử hóa `Int8` & xuất sang Web. |
| `src/rag_benchmark.py` | Đánh giá định lượng 4 chiến lược truy xuất Hybrid RAG (`pgvector` + FTS + RRF). |
| `artifacts/docbrain_net/` | Lưu trữ toàn bộ số liệu thực nghiệm có thể tái lập (`docbrain_net_report.json`, `benchmark_6models.json`, `ablation_study.json`). |
| `tests/` | Kiểm thử tự động `pytest` xác minh chống rò rỉ dữ liệu, ngưỡng F1/ECE/ROC-AUC và tính toàn vẹn trọng số `Int8`. |

## 🚀 Chạy Huấn luyện & Kiểm thử (CPU, ~35 giây)

```powershell
ml\.venv\Scripts\python -m pytest ml/tests -q
ml\.venv\Scripts\python ml/src/docbrain_net.py
```
