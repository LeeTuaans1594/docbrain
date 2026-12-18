# 🧠 DocBrain — Không gian Học tập & Giải đề AI Bám sát Nguồn Tài liệu

**DocBrain** là nền tảng học tập chủ động (Active-Learning AI Studio) giúp học sinh, sinh viên biến tài liệu gốc (**PDF, Word `.docx`, Slide `.pptx`, Markdown, TXT** — tiếng Việt & tiếng Anh) thành hệ sinh thái ôn luyện khép kín, có trích dẫn trang đối chiếu 1 chạm và đồng nhất 100% chân lý kiến thức giữa mọi công cụ.

## ✨ Tính năng cốt lõi
- **Đọc & Bóc tách Đa định dạng trên Web Worker:** Phân tích trực tiếp PDF, PPTX, MD/TXT và cấu trúc XML của Word (`.docx`) ngay trên trình duyệt, giữ chuẩn tiếng Việt NFC, bảng biểu, tab và dấu hiệu đáp án gốc (in đậm, gạch chân, tô màu) mà không tốn CPU server.
- **Giải đề 3 Tầng & Luyện xoáy Vùng yếu (`Quiz`):** Tự động tách ngân hàng câu hỏi trắc nghiệm / Đúng–Sai / Tự luận trong đề cương, giải và đối chiếu pháp lý/học thuật độc lập, chấm bài thi thử, sinh câu hỏi vận dụng AI và xoáy riêng các trang/mục người học hay làm sai.
- **Kiến thức Trọng tâm Phủ 100% Đề (`Concepts`):** Tổng hợp cẩm nang kiến thức theo chuyên đề kèm kiểm toán tự động phủ đủ mọi câu hỏi trong đề, hoặc chuyển thành Checklist hành động / Bộ quy tắc tiếng Anh tùy thể loại tài liệu.
- **Hỏi đáp Hybrid RAG 2 Pha & Gia sư Socratic (`Chat`):** Kết hợp tìm kiếm ngữ nghĩa `pgvector` (768 chiều) với tìm kiếm từ khóa tiếng Việt 2 pha (`ts_rank_cd` + RRF), hỗ trợ hội thoại đa lượt, phạm vi *Chỉ bài này / Cả môn* và dẫn dắt từng bước kiểu Socratic.
- **Thẻ nhớ Chủ động SM-2 & Nước rút 48h (`Flashcards`):** Tự động sinh bộ thẻ thích ứng, tạo thẻ 1 chạm khi bôi đen văn bản, bắt buộc nhớ chủ động trước khi tự chấm, hỗ trợ cả lịch ôn dài hạn **SM-2** lẫn lịch **Nước rút 48h** (`10 phút · 1 giờ · 6 giờ · 1 ngày`) trước kỳ thi và xuất CSV/Anki.
- **Tóm tắt Đa cấp, Sơ đồ Tư duy, So sánh Đa bài & Xuất Đề cương:** Tóm tắt 3 cấp độ tức thì, sơ đồ cây tương tác, đối chiếu song song 2 tài liệu cùng môn và xuất trọn bộ đề cương (`.md` / In PDF).
- **Mạng Nơ-ron Đa nhiệm Tự Huấn luyện `DocBrain-Net` (`Int8` · `< 1ms` · `0` Token) & Chi phí `$0`:** Nhúng trực tiếp mô hình mạng nơ-ron đa nhiệm lượng tử hóa `Int8` **`DocBrain-Net` (`332.7 KB`)** phân tích đồng thời 10 chuyên ngành, 6 thể loại cấu trúc, lọc nhiễu Shannon Entropy, chấm điểm 6 vai trò câu sư phạm và ánh xạ vector song ngữ 768 chiều (có cửa sổ chẩn đoán trực tiếp **`DocBrain-Net`** ngay trên từng tài liệu + chế độ **Tự chủ Hoàn toàn `0`-Token** trong Cài đặt), kết hợp phân tầng Gemini, Circuit Breaker, cache `SHA-256` và khóa cá nhân `HttpOnly` BYOK.

## 🛠️ Công nghệ
| Lớp | Công nghệ |
|---|---|
| **Frontend & Server** | Next.js 16 (App Router, React 19, Server Actions & Streaming Route Handlers), TypeScript, Tailwind CSS v4 |
| **Cơ sở dữ liệu & Auth** | Supabase (PostgreSQL + `pgvector` HNSW + Full-Text Search + Row-Level Security) |
| **Mô hình ML Tự chủ & AI** | Mạng nơ-ron đa nhiệm lượng tử hóa `Int8` **`DocBrain-Net`** (`1208 -> 96 ReLU` Macro Multi-Task + `806 -> 48 ReLU` Micro Salience + 768d Bilingual Projection) + Google Gemini / Local SLM (`LlmPort`) |
| **Kiểm thử** | Vitest, PGlite (kiểm thử SQL/RLS thực), Playwright, Pytest |

## 📁 Cấu trúc mã nguồn
```text
web/   Ứng dụng Next.js 16 (src/app, src/features, src/server, supabase/migrations, tests)
ml/    Pipeline huấn luyện, hiệu chuẩn Temperature Scaling & lượng tử hóa Int8 cho mô hình DocBrain-Net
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
