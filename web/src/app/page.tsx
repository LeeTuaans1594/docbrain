import Link from "next/link";
import { BookOpenCheck, MessageSquareQuote, ShieldCheck, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/logo";

const FEATURES = [
  { icon: MessageSquareQuote, title: "Hỏi đáp có trích dẫn", text: "Mỗi câu trả lời đều chỉ rõ trang nguồn. Bấm vào là mở đúng đoạn gốc." },
  { icon: ShieldCheck, title: "Biết câu nào đáng tin", text: "Nhãn ✅ có trong tài liệu · ⚠️ tài liệu không nói · ❌ mâu thuẫn." },
  { icon: Sparkles, title: "Tóm tắt nhiều cấp", text: "Đọc nhanh 30 giây, theo chương, hoặc chi tiết." },
  { icon: BookOpenCheck, title: "Quiz & flashcard", text: "Tự kiểm tra kiến thức, ôn tập đúng lúc sắp quên." },
];

/** Temporary landing (F13 will be designed properly after the UX research gate). */
export default function LandingPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="border-b">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
          <Logo />
          <nav className="ml-auto flex items-center gap-2">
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
        <section className="mx-auto max-w-4xl px-4 py-20 text-center">
          <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
            Học nhanh hơn từ <span className="text-primary">chính tài liệu của bạn</span>
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-lg text-muted-foreground">
            Tải giáo trình PDF hoặc Word lên. DocBrain tóm tắt, trả lời câu hỏi kèm trích dẫn trang và cho bạn biết câu
            nào đáng tin. Không bịa.
          </p>
          <div className="mt-8 flex justify-center gap-3">
            <Button asChild size="lg">
              <Link href="/signup">Bắt đầu ngay</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/login">Tôi đã có tài khoản</Link>
            </Button>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-4 px-4 pb-20 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-xl border bg-card p-5">
              <f.icon className="size-6 text-primary" aria-hidden />
              <h2 className="mt-3 font-semibold">{f.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{f.text}</p>
            </div>
          ))}
        </section>
      </main>

      <footer className="border-t py-4 text-center text-xs text-muted-foreground">
        DocBrain · Đồ án xử lý tài liệu thông minh
      </footer>
    </div>
  );
}

