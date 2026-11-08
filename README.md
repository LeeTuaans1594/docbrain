# 🧠 DocBrain

Ứng dụng web giúp sinh viên học từ chính tài liệu của mình: tải PDF/Word (tiếng Việt + tiếng Anh) lên để **tóm tắt**, **hỏi đáp có trích dẫn trang**, làm **quiz** và **flashcard**. Mỗi câu do AI viết đều được một model NLI tự huấn luyện gắn nhãn kiểm chứng độ tin cậy.

## Tính năng
- Đọc PDF/DOCX ngay trên trình duyệt, giữ đúng dấu tiếng Việt, chia theo trang/mục
- Hỏi đáp RAG: tìm kiếm lai (từ khóa không dấu + vector, RRF), trả lời dạng stream, trích dẫn bấm được
- Tóm tắt nhiều cấp, quiz, flashcard *(đang phát triển)*
- Nhãn kiểm chứng ✅ / ⚠️ / ❌ từ model NLI tự train *(đang phát triển)*

## Công nghệ
| Lớp | Công nghệ |
|---|---|
| Web | Next.js 16 (App Router), TypeScript, Tailwind CSS v4, shadcn/ui |
| Dữ liệu | Supabase (Postgres + pgvector + Auth + Storage) |
| AI | Google Gemini (`@google/genai`), model NLI (ONNX) |
| Huấn luyện | Python, Hugging Face Transformers, Kaggle |
| Kiểm thử | Vitest, PGlite, Playwright, pytest |

## Cấu trúc
```
web/   ứng dụng Next.js (src/app, src/features, src/server, supabase/migrations, tests)
ml/    pipeline huấn luyện model NLI (data_prep, train, export_onnx, notebook Kaggle)
```

## Chạy local
Yêu cầu Node.js ≥ 24.
```bash
cd web
cp .env.example .env.local   # điền key; để trống thì app chạy chế độ mock
npm install
npm run dev                  # http://localhost:3000
```
Kiểm thử: `npm test` · `npm run test:e2e` · `npm run lint` · `npm run typecheck`

Cơ sở dữ liệu: chạy `web/supabase/migrations/*.sql` trên project Supabase.

