import Link from "next/link";
import {
  BookOpen,
  BookOpenCheck,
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
    step: "1",
    title: "Đọc PDF & DOCX tại trình duyệt",
    text: "Web Worker tự bóc tách từng trang PDF hoặc từng mục Word tiếng Việt và tiếng Anh chuẩn dấu NFC.",
    icon: FileUp,
  },
  {
    step: "2",
    title: "Tự động phân loại Lĩnh vực",
    text: "Mô hình AI tự động nhận diện lĩnh vực chuyên ngành (CNTT, Toán, Kinh tế, Khoa học, Luật) và cô lập tài liệu ngoài luồng.",
    icon: ShieldCheck,
  },
  {
    step: "3",
    title: "Truy hồi lai & Liên kết cùng ngành",
    text: "Kết hợp vector ngữ nghĩa 768 chiều và tìm kiếm từ khóa RRF xuyên qua các tài liệu cùng lĩnh vực chuyên ngành.",
    icon: MessageSquareQuote,
  },
  {
    step: "4",
    title: "Ôn tập ngắt quãng SM-2",
    text: "Chuyển hóa tài liệu thành Tóm tắt 3 cấp, đề Quiz tự chấm, thẻ Flashcard SM-2, Từ điển và Sơ đồ tư duy.",
    icon: BookOpenCheck,
  },
];

const FEATURES = [
  {
    icon: MessageSquareQuote,
    title: "Hỏi đáp có trích dẫn trang",
    text: "Mỗi câu trả lời đều gắn chỉ mục [Trang N] hoặc [Mục N]. Bấm vào là nhảy tới đúng vị trí và tô vàng câu gốc.",
  },
  {
    icon: ShieldCheck,
    title: "Phân loại lĩnh vực & Liên kết tri thức",
    text: "Tự động gắn lĩnh vực chuyên ngành khi tải tài liệu, kết nối kiến thức giữa các bài cùng môn và cô lập ghi chú ngoài luồng.",
  },
  {
    icon: Sparkles,
    title: "Tóm tắt 3 cấp độ có lưu đệm",
    text: "Chuyển đổi tức thì giữa Tóm tắt 30 giây, Theo chương/trang và Chi tiết học thuật mà không tốn lại lượt gọi AI.",
  },
  {
    icon: BookOpenCheck,
    title: "Quiz trắc nghiệm tự chấm",
    text: "Tùy chọn số câu và độ khó, chấm điểm ngay, lọc riêng những câu làm sai và xem lời giải thích kèm trích dẫn.",
  },
  {
    icon: Layers,
    title: "Flashcard & lịch ôn SuperMemo-2",
    text: "Lật thẻ hỏi–đáp, tự đánh giá mức độ nhớ để hệ thống tính ngày ôn tiếp theo và xuất file .csv chuẩn Anki.",
  },
  {
    icon: GitBranch,
    title: "Từ điển song ngữ & Sơ đồ tư duy",
    text: "Tra cứu nhanh thuật ngữ Việt–Anh (hỗ trợ gõ không dấu) và khám phá cây sơ đồ tư duy phân cấp theo từng chương.",
  },
];

/** F13 + F15: Studio-grade editorial landing page grounded in scholarly reading & verification. */
export default function LandingPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b bg-card/90 backdrop-blur">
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
        {/* Hero section: Editorial Typography + Live Annotated Monograph Specimen */}
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 lg:grid-cols-12 lg:py-20">
          <div className="space-y-5 lg:col-span-6">
            <p className="text-xs font-medium text-primary">
              Không gian học tập tài liệu học thuật & liên kết tri thức chuyên ngành cho sinh viên
            </p>
            <h1 className="font-serif text-4xl font-semibold leading-[1.15] tracking-tight text-foreground sm:text-5xl">
              Học nhanh hơn từ chính giáo trình của bạn.
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-muted-foreground">
              Tải giáo trình PDF hoặc báo cáo Word (tiếng Việt & tiếng Anh) lên. DocBrain tự động phân loại lĩnh vực
              chuyên ngành, đặt trang sách gốc cạnh 6 công cụ học tập AI và dẫn nguồn chính xác tới từng mục.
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

          {/* Characteristic Artifact Specimen: Split Monograph & Verification Desk */}
          <div
            className="overflow-hidden rounded-xl border bg-card shadow-sm lg:col-span-6"
            aria-label="Ví dụ minh họa bàn đọc và kiểm chứng tài liệu"
          >
            <div className="flex items-center justify-between border-b bg-muted/40 px-4 py-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                <BookOpen className="size-3.5 text-primary" aria-hidden /> Giáo trình Học máy — Chương 2.pdf
              </span>
              <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 font-mono text-[11px] font-medium text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/60 dark:text-emerald-300">
                Sẵn sàng · 3 trang
              </span>
            </div>

            <div className="grid divide-y sm:grid-cols-2 sm:divide-x sm:divide-y-0">
              {/* Left pane: Primary Document Sheet */}
              <div className="space-y-2.5 p-4">
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span className="font-mono font-medium text-primary">Trang 2 / 3</span>
                  <span>Văn bản gốc</span>
                </div>
                <h2 className="font-serif text-sm font-semibold text-foreground">
                  2.1. Hồi quy tuyến tính và hàm mất mát
                </h2>
                <p className="font-serif text-xs leading-6 text-muted-foreground">
                  Mô hình hồi quy tuyến tính tìm siêu phẳng khớp dữ liệu.{" "}
                  <mark className="rounded-sm bg-amber-200/85 px-1 py-0.5 text-slate-950 dark:bg-amber-400/30 dark:text-amber-100">
                    Sai số bình phương trung bình (MSE) được dùng làm hàm mất mát
                  </mark>{" "}
                  để đo độ lệch giữa giá trị dự đoán và thực tế.
                </p>
              </div>

              {/* Right pane: Verified Study Marginalia */}
              <div className="space-y-3 bg-muted/15 p-4 text-xs">
                <div className="ml-4 rounded-lg bg-primary px-3 py-2 text-primary-foreground shadow-2xs">
                  MSE trong hồi quy tuyến tính dùng để làm gì?
                </div>
                <div className="space-y-2 rounded-lg border bg-card p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10.5px] font-medium text-blue-800 dark:border-blue-800/60 dark:bg-blue-950/60 dark:text-blue-300">
                      💻 CNTT & Dữ liệu
                    </span>
                    <span className="rounded border border-primary/20 bg-primary/10 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-primary">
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

        {/* How it works: Single Unified Architectural Ledger (no repetitive floating cards) */}
        <section className="border-y bg-muted/25 py-14" aria-labelledby="how-it-works-heading">
          <div className="mx-auto max-w-6xl space-y-6 px-4">
            <div className="max-w-2xl space-y-1.5">
              <h2 id="how-it-works-heading" className="font-serif text-2xl font-semibold tracking-tight sm:text-3xl">
                Quy trình xử lý & kiểm chứng 4 chặng
              </h2>
              <p className="text-sm text-muted-foreground">
                Từ tệp PDF/DOCX thô trên máy bạn đến học liệu đã được đối chiếu nguồn từng câu.
              </p>
            </div>

            <ol className="grid divide-y overflow-hidden rounded-xl border bg-card shadow-2xs sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
              {STEPS.map((s) => (
                <li key={s.step} className="flex flex-col justify-between gap-3 p-5">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex size-6 items-center justify-center rounded-md bg-primary/10 font-mono text-xs font-semibold text-primary">
                        {s.step}
                      </span>
                      <s.icon className="size-4 text-muted-foreground" aria-hidden />
                    </div>
                    <h3 className="font-semibold text-foreground">{s.title}</h3>
                    <p className="text-xs leading-relaxed text-muted-foreground">{s.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* 6 study tools: Clean Hairline-Ruled Studio Grid */}
        <section className="mx-auto max-w-6xl space-y-6 px-4 py-14" aria-labelledby="features-heading">
          <div className="max-w-2xl space-y-1.5">
            <h2 id="features-heading" className="font-serif text-2xl font-semibold tracking-tight sm:text-3xl">
              Trọn bộ 6 công cụ học tập trên một bàn làm việc
            </h2>
            <p className="text-sm text-muted-foreground">
              Không cần chuyển qua lại giữa nhiều ứng dụng khi đọc giáo trình và ôn thi.
            </p>
          </div>

          <div className="grid divide-y overflow-hidden rounded-xl border bg-card shadow-2xs sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f, i) => (
              <div
                key={f.title}
                className={`space-y-2 p-5 ${i % 3 !== 0 ? "lg:border-l" : ""} ${i % 2 !== 0 ? "sm:max-lg:border-l" : ""}`}
              >
                <div className="flex items-center gap-2">
                  <f.icon className="size-4 text-primary" aria-hidden />
                  <h3 className="font-semibold text-foreground">{f.title}</h3>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">{f.text}</p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t bg-card py-6 text-center text-xs text-muted-foreground">
        <div className="mx-auto max-w-6xl px-4">
          DocBrain · Không gian học tập tài liệu học thuật & liên kết tri thức chuyên ngành (Hybrid RAG + AI Domain Classification)
        </div>
      </footer>
    </div>
  );
}
