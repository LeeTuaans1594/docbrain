import Link from "next/link";
import {
  ArrowRight,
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
import { LandingInteractiveDemo } from "@/features/landing/landing-interactive-demo";

const STEPS = [
  {
    step: "01",
    title: "Đọc trực tiếp Slide, Word & PDF ngay trên máy",
    text: "Tải lên PDF, đề cương Word (.docx), Slide bài giảng (.pptx) hoặc ghi chú — giữ trọn bảng biểu, công thức toán và đáp án giảng viên đánh dấu.",
    icon: FileUp,
  },
  {
    step: "02",
    title: "Tự nhận diện học liệu & Lọc nội dung thừa",
    text: "Mô hình Học máy cục bộ tự phân biệt Đề cương, Slide hay Giáo trình và loại bỏ tiêu đề/chân trang lặp lại trước khi gửi AI xử lý.",
    icon: Network,
  },
  {
    step: "03",
    title: "Giải đề kiểm chứng & Trích dẫn đúng trang gốc",
    text: "Đồng bộ một nguồn đáp án chuẩn xuyên suốt mọi công cụ; mỗi lời giải đều gắn nhãn [Trang N / Slide N] để bấm mở đối chiếu tức thì.",
    icon: MessageSquareQuote,
  },
  {
    step: "04",
    title: "Ôn tập chủ động & Nước rút trước giờ thi",
    text: "Khép kín từ Kiến thức trọng tâm phủ đủ câu hỏi, luyện xoáy phần hay sai đến Thẻ nhớ Nước rút 48h và xuất trọn bộ Đề cương PDF/MD.",
    icon: BookOpenCheck,
  },
];

const FEATURES = [
  {
    icon: BookOpenCheck,
    tintClass: "bg-primary/10 text-primary",
    title: "Giải đề 3 tầng & Chỉnh đáp án 1 chạm",
    text: "Bắt chuẩn đáp án tô màu/in đậm/gạch chân trong đề Word, tự giải & kiểm chứng câu chưa có đáp án, hỗ trợ tự chỉnh đáp án chuẩn và luyện xoáy câu sai.",
  },
  {
    icon: Lightbulb,
    tintClass: "bg-amber-500/12 text-amber-700 dark:text-amber-400",
    title: "Kiến thức trọng tâm phủ đủ đề thi",
    text: "Hệ thống hóa đầy đủ quy tắc, công thức, mốc số liệu và bẫy dễ nhầm bao phủ toàn bộ câu hỏi trong đề; hỗ trợ tự diễn đạt lại để kiểm tra độ hiểu.",
  },
  {
    icon: MessageSquareQuote,
    tintClass: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-400",
    title: "Hỏi đáp kèm dẫn chứng từng trang/slide",
    text: "Mỗi câu trả lời đều gắn nút [Trang N] / [Slide N] cuộn mượt và tô vàng đoạn gốc; bôi đen đoạn bất kỳ trên khung đọc để hỏi nhanh hoặc tạo thẻ nhớ.",
  },
  {
    icon: Layers,
    tintClass: "bg-sky-500/12 text-sky-700 dark:text-sky-400",
    title: "Thẻ nhớ Chủ động & Nước rút 48h",
    text: "Ẩn nút chấm điểm trước khi lật thẻ để rèn trí nhớ chủ động; chuyển linh hoạt giữa lịch ôn dài hạn cả học kỳ và lịch Nước rút 48h sát ngày thi.",
  },
  {
    icon: GitBranch,
    tintClass: "bg-violet-500/12 text-violet-700 dark:text-violet-400",
    title: "Tóm tắt 3 cấp độ & Sơ đồ tư duy",
    text: "Thống nhất 100% kiến thức chuẩn với đề đã giải; xem nhanh bản đọc lướt 30 giây, tóm tắt theo từng chương/slide hoặc sơ đồ cây trực quan.",
  },
  {
    icon: Columns3,
    tintClass: "bg-rose-500/12 text-rose-700 dark:text-rose-400",
    title: "Đối chiếu học liệu & Xuất Đề cương in ấn",
    text: "So sánh nhanh nhiều tài liệu cùng môn và xuất trọn bộ Đề cương ôn tập (Ghi chú + Trọng tâm + Đề đã giải + Thẻ nhớ) ra tệp Markdown hoặc bản in PDF.",
  },
];

export default function LandingPage() {
  return (
    <div className="relative flex min-h-screen flex-col overflow-x-clip bg-background text-foreground">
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
            <Button asChild variant="ghost" size="sm" className="min-h-9 px-2.5 text-xs sm:px-3 sm:text-sm">
              <Link href="/login">Đăng nhập</Link>
            </Button>
            <Button asChild size="sm" className="min-h-9 whitespace-nowrap px-3 text-xs sm:px-4 sm:text-sm">
              <Link href="/signup">Bắt đầu học</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-10 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:py-16">
          <div className="space-y-5 lg:col-span-6">
            <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-primary/20 bg-primary/8 px-3 py-1 text-xs font-medium text-primary">
              <Sparkles className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">Không gian ôn tập thông minh cho sinh viên đại học</span>
            </div>

            <h1 className="font-serif text-balance text-3xl font-semibold leading-[1.16] tracking-tight text-foreground sm:text-[46px]">
              <span>Biến Slide, Đề cương &amp; Giáo trình thành </span>
              <span className="italic text-primary">
                bộ học liệu ôn thi chuẩn xác.
              </span>
            </h1>

            <p className="max-w-xl text-sm leading-relaxed text-muted-foreground sm:text-base">
              Học Slide bài giảng nhanh hơn, bóc tách chuẩn đáp án gốc trong đề Word và tóm tắt giáo trình PDF dài có dẫn
              nguồn từng trang — tự động lọc bỏ nội dung thừa và đồng bộ kiến thức xuyên suốt mọi công cụ ôn tập.
            </p>

            <div className="flex flex-col items-stretch gap-2.5 pt-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
              <Button asChild size="lg" className="min-h-11 w-full gap-2 shadow-sm sm:w-auto">
                <Link href="/signup">
                  Bắt đầu học miễn phí <ArrowRight className="size-4" aria-hidden />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="min-h-11 w-full sm:w-auto">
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
                Dẫn nguồn từng trang &amp; slide
              </span>
            </div>
          </div>

          <LandingInteractiveDemo />
        </section>

        <section className="border-y border-border/70 bg-muted/30 py-14" aria-labelledby="how-it-works-heading">
          <div className="mx-auto max-w-6xl space-y-8 px-4 sm:px-6">
            <div className="max-w-2xl space-y-2">
              <h2 id="how-it-works-heading" className="font-serif text-2xl font-semibold tracking-tight sm:text-[30px]">
                Quy trình xử lý học liệu 4 bước tinh gọn
              </h2>
              <p className="text-sm text-muted-foreground">
                Giải quyết trọn vẹn các tệp học tập lộn xộn ngoài đời thực mà không làm sai lệch kiến thức gốc.
              </p>
            </div>

            <div className="relative">
              <div
                aria-hidden
                className="pointer-events-none absolute left-10 right-10 top-8 hidden h-px bg-border lg:block"
              />
              <ol className="relative grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {STEPS.map((s) => (
                  <li
                    key={s.step}
                    className="flex flex-col justify-between gap-3 rounded-2xl border border-border/75 bg-card p-5 studio-card transition-colors hover:border-primary/35"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="inline-flex h-7 items-center rounded-full border border-primary/20 bg-primary/8 px-2.5 font-serif text-xs font-semibold text-primary">
                          {s.step}
                        </span>
                        <s.icon className="size-4 text-muted-foreground" aria-hidden />
                      </div>
                      <h3 className="text-balance text-sm font-semibold tracking-tight text-foreground">{s.title}</h3>
                      <p className="text-xs leading-relaxed text-muted-foreground">{s.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl space-y-8 px-4 py-14 sm:px-6" aria-labelledby="features-heading">
          <div className="max-w-2xl space-y-2">
            <h2 id="features-heading" className="font-serif text-2xl font-semibold tracking-tight sm:text-[30px]">
              6 công cụ ôn thi trên một màn hình duy nhất
            </h2>
            <p className="text-sm text-muted-foreground">
              Đọc tài liệu gốc bên trái, luyện đề và ghi nhớ chủ động bên phải — không mất trạng thái khi tải lại trang.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f) => (
              <div
                key={f.title}
                className="group space-y-2.5 rounded-2xl border border-border/75 bg-card p-5 studio-card studio-card-hover hover:border-primary/35"
              >
                <div className={`flex size-9 items-center justify-center rounded-lg ${f.tintClass}`}>
                  <f.icon className="size-4" aria-hidden />
                </div>
                <h3 className="text-balance text-sm font-semibold tracking-tight text-foreground">{f.title}</h3>
                <p className="text-xs leading-relaxed text-muted-foreground">{f.text}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-border/70 bg-card/60 py-6 text-xs text-muted-foreground">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 sm:flex-row sm:px-6">
          <span>DocBrain — Hệ thống Hỗ trợ Học tập Thông minh dựa trên Phân tích Tài liệu</span>
          <div className="flex items-center gap-4">
            <Link href="/login" className="hover:text-foreground hover:underline">
              Đăng nhập
            </Link>
            <Link href="/signup" className="hover:text-foreground hover:underline">
              Tạo tài khoản miễn phí
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
