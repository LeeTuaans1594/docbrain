# 🧠 DocBrain — Không gian Học tập & Giải đề AI Bám sát Nguồn Tài liệu

**DocBrain** là nền tảng học tập chủ động (Active-Learning AI Studio) giúp học sinh, sinh viên biến tài liệu gốc (**PDF, Word `.docx`, Slide `.pptx`, Markdown, TXT** — tiếng Việt & tiếng Anh) thành hệ sinh thái ôn luyện khép kín, có trích dẫn trang đối chiếu 1 chạm và đồng nhất 100% chân lý kiến thức giữa mọi công cụ.

## ✨ Tính năng cốt lõi
- **Đọc & Bóc tách Học liệu Đa định dạng trên Web Worker:** Phân tích trực tiếp PDF (kể cả bố cục 2 cột), Slide PowerPoint (`.pptx` sắp xếp khung chữ từ trên xuống, đọc SmartArt và tự khử dòng chân trang lặp), Markdown/TXT (tự phục hồi phông chữ TCVN3 `.VnTime` cũ) và Word (`.docx` giữ nguyên bảng biểu, công thức `<m:oMath>` và đáp án tô màu/in đậm/gạch chân) ngay trên trình duyệt.
- **Giải đề 3 Tầng, Chỉnh Đáp án 1 Chạm & Luyện xoáy Vùng yếu (`Quiz`):** Tự động tách câu hỏi trắc nghiệm / Đúng–Sai / Tự luận trong đề cương, giải & kiểm chứng câu chưa có đáp án, cho phép người học chỉnh lại đáp án chuẩn 1 chạm (đồng bộ sang mọi công cụ) và tạo đề xoáy riêng phần hay sai.
- **Kiến thức Trọng tâm Phủ 100% Đề (`Concepts`):** Hệ thống hóa đầy đủ quy tắc, mốc số liệu và bẫy dễ nhầm bao phủ toàn bộ câu hỏi trong đề; hỗ trợ tự diễn đạt lại để kiểm tra độ hiểu.
- **Hỏi đáp Kèm Trích dẫn Trang & Gia sư Socratic (`Chat`):** Kết hợp tìm kiếm ngữ nghĩa `pgvector` với tìm kiếm từ khóa tiếng Việt 2 pha, hỗ trợ hội thoại đa lượt, phạm vi *Chỉ bài này / Cả môn* và cuộn mượt tới đúng `[Trang N / Slide N]`.
- **Thẻ nhớ Chủ động SM-2 & Nước rút 48h (`Flashcards`):** Tự động tạo thẻ ôn tập, tạo thẻ 1 chạm khi bôi đen văn bản, ẩn nút chấm trước khi lật thẻ và hỗ trợ cả lịch **SM-2** dài hạn lẫn lịch **Nước rút 48h** sát ngày thi.
- **Tóm tắt 3 Cấp độ, Sơ đồ Tư duy, Đối chiếu Tài liệu & Xuất Đề cương:** Đồng nhất 100% kiến thức chuẩn giữa mọi màn hình và xuất trọn bộ Đề cương ôn tập (`.md` / In PDF).
- **Mô hình Học máy Cục bộ (`scikit-learn` · `< 1ms` · `0` Token) & Bền vững Mùa thi:** Huấn luyện mô hình phân loại văn bản `TfidfVectorizer + LogisticRegression` bằng `scikit-learn` (đối sánh 5 thuật toán qua `5-Fold CV` và tập kiểm thử thực tế ngoài tự nhiên) để tự nhận diện loại học liệu, lọc bỏ ~50% tiêu đề lặp/câu thừa trước khi gửi AI và duy trì chế độ trích xuất `0`-Token khi hết hạn mức API.

## 🛠️ Công nghệ
| Lớp | Công nghệ |
|---|---|
| **Frontend & Server** | Next.js 16 (App Router, React 19, Server Actions & Streaming Route Handlers), TypeScript, Tailwind CSS v4 |
| **Cơ sở dữ liệu & Auth** | Supabase (PostgreSQL + `pgvector` HNSW + Full-Text Search + Row-Level Security) |
| **Học máy & AI** | Python `scikit-learn` (`TfidfVectorizer` + đặc trưng cấu trúc + `LogisticRegression` xuất trọng số tuyến tính `< 1ms`) + Google Gemini (`LlmPort` + Circuit Breaker + `SHA-256` Cache + `HttpOnly` BYOK) |
| **Kiểm thử** | Vitest, PGlite (kiểm thử SQL/RLS thực), Playwright, Pytest |

## 📁 Cấu trúc mã nguồn
```text
web/   Ứng dụng Next.js 16 (src/app, src/features, src/server, supabase/migrations, tests)
ml/    Pipeline huấn luyện & đánh giá mô hình phân loại học liệu bằng scikit-learn
```

## 🚀 Chạy môi trường phát triển (Local)
Yêu cầu **Node.js ≥ 24** (và Python ≥ 3.11 nếu chạy lại pipeline `ml/`).

```bash
cd web
cp .env.example .env.local   # Điền khóa Supabase + GEMINI_API_KEY (để trống sẽ tự chạy chế độ local/mock)
npm install
npm run dev                  # Mở http://localhost:3000
```

### Kiểm thử chất lượng
```bash
cd web
npm run typecheck            # Kiểm tra kiểu TypeScript nghiêm ngặt
npm run lint                 # Kiểm tra ESLint
npm test                     # Vitest (Unit + PGlite DB/RLS + Stress benchmark)
npm run build                # Build sản phẩm Production
```
Cơ sở dữ liệu Supabase: chạy lần lượt các file trong `web/supabase/migrations/*.sql`.
