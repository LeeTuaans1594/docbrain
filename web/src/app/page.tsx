import Link from "next/link";
import {
  BookOpen,
  BookOpenCheck,
  CheckCircle2,
  FileUp,
  GitBranch,
  Layers,
  MessageSquareQuote,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/features/app-shell/theme-toggle";

const STEPS = [
  {
    step: "01",
    title: "Tải PDF hoặc DOCX lên",
    text: "Trình duyệt tự tách chữ tiếng Việt/Anh chuẩn dấu theo từng trang trong vài giây.",
    icon: FileUp,
  },
  {
    step: "02",
    title: "Tìm kiếm lai (Hybrid RAG)",
    text: "Kết hợp vector ngữ nghĩa 768 chiều và tìm kiếm từ khóa không dấu trên Supabase pgvector.",
    icon: MessageSquareQuote,
  },
  {
    step: "03",
    title: "Kiểm chứng NLI từng câu",
    text: "Mô hình NLI đối chiếu câu trả lời với đoạn gốc để gắn nhãn ✅ Có trong bài · ⚠️ Chưa đủ căn cứ · ❌ Mâu thuẫn.",
    icon: ShieldCheck,
  },
  {
    step: "04",
    title: "Ôn thi chủ động SM-2",
    text: "Tự tạo Tóm tắt 3 cấp, Quiz trắc nghiệm, Flashcard SM-2, Từ điển thuật ngữ và Sơ đồ tư duy.",
    icon: BookOpenCheck,
  },
];

const FEATURES = [
  {
    icon: MessageSquareQuote,
    title: "Hỏi đáp có trích dẫn trang",
    text: "Mỗi câu trả lời đều gắn chip [Trang N]. Bấm vào là nhảy tới đúng trang và tô vàng đoạn gốc.",
  },
  {
    icon: ShieldCheck,
    title: "Nhãn kiểm chứng độ tin cậy NLI",
    text: "Biết ngay câu nào có trong bài (✅), câu nào suy diễn (⚠️) hay mâu thuẫn (❌) kèm % độ tin cậy.",
  },
  {
    icon: Sparkles,
    title: "Tóm tắt 3 cấp độ",
    text: "Chuyển đổi tức thì giữa Tóm tắt 30 giây, Theo chương/trang và Chi tiết học thuật.",
  },
  {
    icon: BookOpenCheck,
    title: "Quiz trắc nghiệm tự chấm",
    text: "Tùy chọn số câu & độ khó, chấm điểm ngay, lọc câu làm sai và xem giải thích kèm trích dẫn.",
  },
  {
    icon: Layers,
    title: "Flashcard & lịch ôn SM-2",
    text: "Lật thẻ hỏi–đáp, tự đánh giá mức độ nhớ theo thuật toán SuperMemo-2 và xuất file CSV chuẩn Anki.",
  },
  {
    icon: GitBranch,
    title: "Từ điển song ngữ & Sơ đồ tư duy",
    text: "Tra cứu nhanh thuật ngữ Việt–Anh và khám phá cây sơ đồ tư duy tương tác liên kết từng trang.",
  },
];

/** F13 + F15: Complete public landing page (responsive, WCAG AA, dark-mode ready). */
export default function LandingPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b bg-background/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
          <Logo />
          <nav aria-label="Điều hướng trang giới thiệu" className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <Button asChild variant="ghost" size="sm">
              <Link href="/login">Đăng nhập</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/signup">Dùng miễn phí</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero section */}
        <section className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-14 lg:grid-cols-12 lg:py-20">
          <div className="space-y-5 lg:col-span-7">
            <span className="inline-flex items-center gap-1.5 rounded-full border bg-muted px-3 py-1 text-xs font-medium">
              <CheckCircle2 className="size-3.5 text-emerald-600" aria-hidden />
              Trợ lý học tập AI chống bịa thông tin cho sinh viên
            </span>
            <h1 className="text-3xl font-bold tracking-tight sm:text-5xl">
              Học nhanh hơn từ <span className="text-primary">chính giáo trình của bạn</span>
            </h1>
            <p className="max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
              Tải giáo trình PDF hoặc Word (tiếng Việt & tiếng Anh) lên. DocBrain tóm tắt, trả lời câu hỏi kèm trích dẫn
              trang, kiểm chứng độ tin cậy bằng mô hình NLI và tạo bộ đề Quiz + Flashcard SM-2.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Button asChild size="lg">
                <Link href="/signup">Bắt đầu học miễn phí</Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/login">Tôi đã có tài khoản</Link>
              </Button>
            </div>
          </div>

          {/* Interactive-style preview card */}
          <div className="rounded-2xl border bg-card p-5 shadow-sm lg:col-span-5" aria-label="Ví dụ minh họa câu trả lời">
            <div className="mb-3 flex items-center justify-between border-b pb-2.5 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <BookOpen className="size-3.5 text-primary" aria-hidden /> Giáo trình Học máy.pdf
              </span>
              <span className="rounded bg-emerald-100 px-2 py-0.5 font-medium text-emerald-800">Sẵn sàng</span>
            </div>
            <div className="space-y-3 text-xs leading-5">
              <div className="ml-8 rounded-lg bg-primary px-3 py-2 text-primary-foreground">
                MSE trong hồi quy tuyến tính dùng để làm gì?
              </div>
              <div className="space-y-2 rounded-lg bg-muted p-3">
                <p>
                  Sai số bình phương trung bình (MSE) được dùng làm hàm mất mát để đánh giá độ lệch giữa giá trị dự đoán
                  và giá trị thực tế{" "}
                  <span className="inline-flex rounded bg-primary/15 px-1.5 py-0.5 font-semibold text-primary">
                    Trang 2
                  </span>
                  .
                </p>
                <div className="flex items-center gap-2 pt-0.5">
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
                    ✅ Có trong bài (96%)
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* How it works (4 steps) */}
        <section className="border-y bg-muted/30 py-14" aria-labelledby="how-it-works-heading">
          <div className="mx-auto max-w-6xl space-y-8 px-4">
            <div className="space-y-2 text-center">
              <h2 id="how-it-works-heading" className="text-2xl font-bold">
                Cách DocBrain hoạt động trong 4 bước
              </h2>
              <p className="text-sm text-muted-foreground">
                Kết hợp tìm kiếm lai (Hybrid RAG) và mô hình ngôn ngữ suy luận tự nhiên (NLI).
              </p>
            </div>
            <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((s) => (
                <li key={s.step} className="rounded-xl border bg-card p-5">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-muted-foreground">BƯỚC {s.step}</span>
                    <s.icon className="size-5 text-primary" aria-hidden />
                  </div>
                  <h3 className="mt-3 font-semibold">{s.title}</h3>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* 6 core features */}
        <section className="mx-auto max-w-6xl space-y-8 px-4 py-14" aria-labelledby="features-heading">
          <div className="space-y-2 text-center">
            <h2 id="features-heading" className="text-2xl font-bold">
              Trọn bộ 6 công cụ học tập trên một màn hình
            </h2>
            <p className="text-sm text-muted-foreground">
              Không cần chuyển qua lại giữa nhiều ứng dụng khi ôn thi.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="rounded-xl border bg-card p-5">
                <f.icon className="size-6 text-primary" aria-hidden />
                <h3 className="mt-3 font-semibold">{f.title}</h3>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{f.text}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        DocBrain · Hệ thống học tập tài liệu thông minh có kiểm chứng trích dẫn (RAG + NLI)
      </footer>
    </div>
  );
}
