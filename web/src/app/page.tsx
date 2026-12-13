import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  BookOpenCheck,
  FileUp,
  GitBranch,
  Layers,
  MessageSquareQuote,
  Network,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/features/app-shell/theme-toggle";

const STEPS = [
  {
    step: "01",
    title: "Đọc đa định dạng tại trình duyệt",
    text: "Web Worker tự bóc tách PDF, Word (.docx), Slide (.pptx), Markdown & Text ngay trên máy — giữ trọn dấu tiếng Việt NFC.",
    icon: FileUp,
  },
  {
    step: "02",
    title: "Phân loại Lĩnh vực Mở bằng AI",
    text: "Tự động nhận diện môn học / chuyên ngành, gom nhóm tri thức liên tài liệu và cô lập ghi chú ngoài luồng.",
    icon: Network,
  },
  {
    step: "03",
    title: "Truy hồi lai Hybrid RAG (RRF)",
    text: "Kết hợp Vector 768 chiều và Tìm kiếm từ khóa không dấu để trả lời chính xác kèm chỉ mục [Trang/Mục N].",
    icon: MessageSquareQuote,
  },
  {
    step: "04",
    title: "Luyện tập chủ động & SM-2",
    text: "Biến giáo trình thành Tóm tắt 3 cấp, Quiz chẩn đoán lỗ hổng, Flashcard SuperMemo-2, Từ điển & Sơ đồ tư duy.",
    icon: BookOpenCheck,
  },
];

const FEATURES = [
  {
    icon: MessageSquareQuote,
    title: "Hỏi đáp có trích dẫn nguồn",
    text: "Mỗi câu trả lời đều gắn nút [Trang N] / [Mục N]. Bấm vào là cuộn mượt tới đúng câu gốc và tô vàng đối chiếu.",
  },
  {
    icon: Network,
    title: "Liên kết tri thức cùng môn học",
    text: "AI tự phân loại lĩnh vực chuyên ngành khi tải file, giúp hỏi đáp xuyên qua nhiều giáo trình cùng môn mà không bị nhiễu.",
  },
  {
    icon: Sparkles,
    title: "Tóm tắt 3 cấp độ siêu nhanh",
    text: "Chuyển đổi tức thì giữa Tóm tắt 30 giây, Theo chương/trang và Chi tiết ôn thi với bộ nhớ đệm JSONB tức thì.",
  },
  {
    icon: BookOpenCheck,
    title: "Quiz tự chấm & Chẩn đoán điểm yếu",
    text: "Tùy chọn số câu và độ khó, tự lưu lịch sử điểm nắm vững và chỉ ra đúng mục hay làm sai để ôn tập lại.",
  },
  {
    icon: Layers,
    title: "Flashcard lặp lại ngắt quãng SM-2",
    text: "Tự động tính ngày ôn tối ưu theo trí nhớ từng sinh viên, nhắc lịch tại trang Ôn tập và xuất file .csv chuẩn Anki.",
  },
  {
    icon: GitBranch,
    title: "Từ điển song ngữ & Sơ đồ tư duy",
    text: "Tra cứu thuật ngữ Việt–Anh hỗ trợ gõ không dấu, khám phá cây kiến thức tương tác và xuất Đề cương ôn tập (.md).",
  },
];

/** Modern 2026 AI Workspace Landing Page (mobile-first, zero horizontal overflow). */
export default function LandingPage() {
  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-background text-foreground">
      {/* Theme-adaptive ambient top glow */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[480px] opacity-90"
        style={{
          background:
            "radial-gradient(ellipse 75% 55% at 50% -10%, color-mix(in srgb, var(--primary) 16%, transparent), transparent 72%)",
        }}
      />

      <header className="sticky top-0 z-30 border-b border-border/70 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:px-6">
          <div className="shrink-0">
            <Logo />
          </div>
          <nav aria-label="Điều hướng trang giới thiệu" className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <ThemeToggle />
            <Button asChild variant="ghost" size="sm" className="px-2.5 text-xs sm:px-3 sm:text-sm">
              <Link href="/login">Đăng nhập</Link>
            </Button>
            <Button asChild size="sm" className="whitespace-nowrap px-3 text-xs sm:px-4 sm:text-sm">
              <Link href="/signup">Bắt đầu</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero */}
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:py-20">
          <div className="space-y-6 lg:col-span-6">
            <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-primary/20 bg-primary/8 px-3 py-1 text-xs font-medium text-primary">
              <Sparkles className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">AI Learning Workspace cho sinh viên đại học</span>
            </div>

            <h1 className="text-3xl font-bold leading-[1.12] tracking-tight text-foreground sm:text-5xl">
              Biến mọi giáo trình thành{" "}
              <span className="text-primary underline decoration-primary/30 decoration-2 underline-offset-6">
                không gian học tập thông minh.
              </span>
            </h1>

            <p className="max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
              Tải giáo trình PDF, Word, Slide PowerPoint hoặc Markdown lên. DocBrain phân tích nội dung bằng Hybrid RAG,
              dẫn nguồn chính xác tới từng trang và tạo ngay Tóm tắt, Quiz, Flashcard SM-2 cùng Sơ đồ tư duy.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button asChild size="lg" className="gap-2 shadow-sm">
                <Link href="/signup">
                  Bắt đầu học miễn phí <ArrowRight className="size-4" aria-hidden />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/login">Đăng nhập tài khoản</Link>
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-muted-foreground">
              <span className="whitespace-nowrap rounded-full border border-border bg-card/80 px-2.5 py-1 font-medium">
                PDF · DOCX · PPTX · MD · TXT
              </span>
              <span className="whitespace-nowrap rounded-full border border-border bg-card/80 px-2.5 py-1 font-medium">
                Tiếng Việt &amp; Tiếng Anh
              </span>
              <span className="whitespace-nowrap rounded-full border border-border bg-card/80 px-2.5 py-1 font-medium">
                Trích dẫn nguồn trực tiếp
              </span>
            </div>
          </div>

          {/* Interactive-style Product Preview Window */}
          <div
            className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-lg shadow-black/[0.03] dark:shadow-black/30 lg:col-span-6"
            aria-label="Minh họa không gian học tập DocBrain"
          >
            <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-muted/40 px-4 py-2.5 text-xs">
              <span className="inline-flex min-w-0 items-center gap-2 font-medium text-foreground">
                <BookOpen className="size-3.5 shrink-0 text-primary" aria-hidden />
                <span className="truncate">Giáo trình Học máy — Chương 2.pdf</span>
              </span>
              <span className="shrink-0 whitespace-nowrap rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                Sẵn sàng · 3 trang
              </span>
            </div>

            <div className="grid divide-y divide-border/70 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
              {/* Left pane: Source Reader */}
              <div className="space-y-2.5 p-4 sm:p-5">
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span className="font-mono font-medium text-primary">Trang 2 / 3</span>
                  <span>Văn bản gốc</span>
                </div>
                <h2 className="text-sm font-semibold tracking-tight text-foreground">
                  2.1. Hồi quy tuyến tính &amp; Hàm mất mát
                </h2>
                <p className="text-xs leading-6 text-muted-foreground">
                  Mô hình hồi quy tuyến tính tìm siêu phẳng khớp dữ liệu.{" "}
                  <mark className="rounded bg-amber-200/80 px-1 py-0.5 text-zinc-950 dark:bg-amber-400/25 dark:text-amber-100">
                    Sai số bình phương trung bình (MSE) được dùng làm hàm mất mát
                  </mark>{" "}
                  để đo độ lệch giữa giá trị dự đoán và thực tế.
                </p>
              </div>

              {/* Right pane: AI Studio Answer */}
              <div className="space-y-3 bg-muted/20 p-4 text-xs sm:p-5">
                <div className="ml-5 rounded-xl rounded-br-sm bg-primary px-3 py-2 text-primary-foreground shadow-2xs">
                  MSE trong hồi quy tuyến tính dùng để làm gì?
                </div>
                <div className="space-y-2 rounded-xl border border-border/70 bg-card p-3 shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 text-[10.5px] font-medium text-primary">
                      💻 CNTT &amp; Dữ liệu
                    </span>
                    <span className="whitespace-nowrap rounded-md border border-primary/20 bg-primary/10 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-primary">
                      Trang 2
                    </span>
                  </div>
                  <p className="leading-relaxed text-foreground/90">
                    Sai số bình phương trung bình (MSE) được dùng làm hàm mất mát để đánh giá độ lệch giữa giá trị dự
                    đoán và giá trị thực tế.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4-Step Pipeline */}
        <section className="border-y border-border/70 bg-muted/30 py-14" aria-labelledby="how-it-works-heading">
          <div className="mx-auto max-w-6xl space-y-8 px-4 sm:px-6">
            <div className="max-w-2xl space-y-2">
              <h2 id="how-it-works-heading" className="text-2xl font-bold tracking-tight sm:text-3xl">
                Quy trình phân tích tài liệu 4 bước
              </h2>
              <p className="text-sm text-muted-foreground">
                Xử lý mượt trên trình duyệt, truy hồi chính xác và bám sát nguồn gốc từng câu.
              </p>
            </div>

            <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((s) => (
                <li
                  key={s.step}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-border/70 bg-card p-5 transition-colors hover:border-primary/35"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex h-6 items-center rounded-md bg-primary/10 px-2 font-mono text-[11px] font-semibold text-primary">
                        {s.step}
                      </span>
                      <s.icon className="size-4 text-muted-foreground" aria-hidden />
                    </div>
                    <h3 className="text-sm font-semibold tracking-tight text-foreground">{s.title}</h3>
                    <p className="text-xs leading-relaxed text-muted-foreground">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* 6 Study Tools Bento Grid */}
        <section className="mx-auto max-w-6xl space-y-8 px-4 py-14 sm:px-6" aria-labelledby="features-heading">
          <div className="max-w-2xl space-y-2">
            <h2 id="features-heading" className="text-2xl font-bold tracking-tight sm:text-3xl">
              6 công cụ học tập trên một không gian duy nhất
            </h2>
            <p className="text-sm text-muted-foreground">
              Đọc hiểu, luyện thi và ghi nhớ dài hạn mà không phải chuyển qua lại giữa nhiều ứng dụng.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div
                key={f.title}
                className="group space-y-2.5 rounded-2xl border border-border/70 bg-card p-5 transition-colors hover:border-primary/35"
              >
                <div className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <f.icon className="size-4" aria-hidden />
                </div>
                <h3 className="text-sm font-semibold tracking-tight text-foreground">{f.title}</h3>
                <p className="text-xs leading-relaxed text-muted-foreground">{f.text}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-border/70 bg-card/60 py-6 text-center text-xs text-muted-foreground">
        <div className="mx-auto max-w-6xl px-4">
          DocBrain · Intelligent Learning Support System Based on AI-Powered Document Analysis
        </div>
      </footer>
    </div>
  );
}
