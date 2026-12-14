import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/features/app-shell/theme-toggle";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="relative flex min-h-screen flex-col bg-background text-foreground">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-96 opacity-85"
        style={{
          background:
            "radial-gradient(ellipse 70% 50% at 50% -10%, color-mix(in srgb, var(--primary) 15%, transparent), transparent 72%)",
        }}
      />
      <header className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between px-4 sm:px-6">
        <Logo href="/" />
        <div className="flex items-center gap-2">
          <Link
            href="/"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" aria-hidden /> Trang chủ
          </Link>
          <ThemeToggle testId="auth-theme-toggle" />
        </div>
      </header>
      <main className="flex flex-1 flex-col items-center justify-center px-4 py-8">{children}</main>
    </div>
  );
}
