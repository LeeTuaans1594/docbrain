import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  BookOpenCheck,
  Columns3,
  FileUp,
  GitBranch,
  Layers,
  Lightbulb,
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
    title: "Bóc tách OpenXML & PDF tại trình duyệt",
    text: "Web Worker xử lý PDF, Word (.docx), Slide (.pptx), Markdown & Text ngay trên máy — giữ nguyên dấu đáp án tô màu, in đậm và tiếng Việt NFC.",
    icon: FileUp,
  },
  {
    step: "02",
    title: "Nhận diện 3 Trục & Phân loại Môn học",
    text: "Tự động phân tích ngôn ngữ (Việt/Anh), thể loại đề cương/giáo trình, liên kết tài liệu cùng môn và cô lập ghi chú ngoài luồng.",
    icon: Network,
  },
  {
    step: "03",
    title: "Giải đề Kiểm chứng Chéo & Hybrid RAG",
    text: "Kết hợp Vector 768 chiều, tìm kiếm từ khóa không dấu 2 pha và kiểm chứng đa mô hình để dẫn nguồn chính xác từng [Trang/Mục N].",
    icon: MessageSquareQuote,
  },
  {
    step: "04",
    title: "Ôn tập Chủ động & Nước rút Mùa thi",
    text: "Khép kín từ Kiến thức trọng tâm phủ 100% đề, tự giải thích Feynman, luyện xoáy vùng yếu đến Thẻ nhớ Nước rút 48h & Xuất PDF/MD.",
    icon: BookOpenCheck,
  },
];

const FEATURES = [
  {
    icon: BookOpenCheck,
    title: "Giải đề 3 tầng & Luyện xoáy vùng yếu",
    text: "Trích xuất chuẩn đáp án gốc trong đề cương .docx, giải & kiểm chứng chéo câu chưa có đáp án kèm thang điểm Tự luận và ra đề xoáy riêng phần hay sai.",
  },
  {
    icon: Lightbulb,
    title: "Kiến thức trọng tâm phủ 100% đề & Feynman",
    text: "Hệ thống hóa đầy đủ quy tắc, mốc số liệu bao phủ toàn bộ câu hỏi trong đề; hỗ trợ tự giảng lại theo phương pháp Feynman để AI chấm lỗ hổng.",
  },
  {
    icon: MessageSquareQuote,
    title: "Hỏi đáp đa lượt & Gia sư Socratic",
    text: "Mỗi câu trả lời đều gắn nút [Trang N] / [Slide N] cuộn mượt và tô vàng đoạn gốc; bôi đen đoạn bất kỳ trên khung đọc để hỏi hoặc tạo thẻ nhớ 1 chạm.",
  },
  {
    icon: Layers,
    title: "Thẻ nhớ Chủ động & Nước rút 48h",
    text: "Ẩn nút chấm điểm trước khi lật thẻ để ép truy xuất trí nhớ; linh hoạt chuyển giữa SM-2 dài hạn cả kỳ và chế độ Nước rút 48h trước giờ thi.",
  },
  {
    icon: GitBranch,
    title: "Tóm tắt 3 cấp & Sơ đồ tư duy tương tác",
    text: "Đồng nhất 100% kiến thức chuẩn với đề đã giải; chuyển tức thì giữa Tóm tắt 30 giây / Theo mục / Chi tiết và tự kiểm tra nhanh trên từng nhánh sơ đồ.",
  },
  {
    icon: Columns3,
    title: "So sánh đa tài liệu & Xuất Đề cương PDF/MD",
    text: "Đối chiếu song song 2–4 giáo trình cùng chuyên ngành và xuất trọn bộ Đề cương ôn tập (Ghi chú + Trọng tâm + Đề đã giải + Thẻ nhớ) ra Markdown hoặc PDF.",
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
              Tải đề cương Word, giáo trình PDF, Slide PowerPoint hoặc Markdown lên. DocBrain giải &amp; kiểm chứng đề
              thi 3 tầng, tổng hợp kiến thức phủ 100% câu hỏi, dẫn nguồn từng trang và khép kín lộ trình ôn tập chủ động.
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
