"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { signInAction, signUpAction, type AuthState } from "../actions";

export function AuthForm({
  mode,
  demo,
  fallbackReason,
}: {
  mode: "login" | "signup";
  demo: boolean;
  fallbackReason?: "supabase_unreachable";
}) {
  const action = mode === "login" ? signInAction : signUpAction;
  const [state, formAction, pending] = useActionState<AuthState, FormData>(action, undefined);
  const [showPw, setShowPw] = useState(false);
  const [clientError, setClientError] = useState<string | null>(null);
  const next = useSearchParams().get("next") ?? "";
  const isLogin = mode === "login";

  return (
    <Card className="w-full max-w-[400px] rounded-2xl border-border/80 shadow-md">
      <CardContent className="space-y-5 p-6 sm:p-7">
        <div className="space-y-1.5 text-center">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {isLogin ? "Đăng nhập" : "Tạo tài khoản"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isLogin ? "Chào mừng bạn quay lại không gian học tập DocBrain" : "Miễn phí cho sinh viên, chỉ cần email"}
          </p>
        </div>

        {demo && (
          <p className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 dark:text-amber-200">
            {fallbackReason === "supabase_unreachable"
              ? "Dự án Supabase đang tạm dừng — hệ thống tự chuyển sang chế độ cục bộ với Gemini AI thật. Nhập email bất kỳ + mật khẩu ≥ 8 ký tự để tiếp tục học ngay."
              : "Đang ở chế độ thử (mock): nhập email bất kỳ + mật khẩu từ 8 ký tự để vào không gian học."}
          </p>
        )}

        <form
          action={formAction}
          onSubmit={(e) => {
            setClientError(null);
            if (!isLogin) {
              const fd = new FormData(e.currentTarget);
              const pw = String(fd.get("password") ?? "");
              const confirm = String(fd.get("confirmPassword") ?? "");
              if (pw !== confirm) {
                e.preventDefault();
                setClientError("Mật khẩu xác nhận chưa khớp. Vui lòng kiểm tra lại.");
              }
            }
          }}
          className="space-y-3.5"
        >
          <input type="hidden" name="next" value={next} />
          <label htmlFor="auth-email" className="block space-y-1.5 text-sm">
            <span className="font-medium text-foreground">Email</span>
            <input
              id="auth-email"
              name="email"
              type="email"
              required
              placeholder="sinhvien@vku.udn.vn"
              defaultValue={state?.email ?? ""}
              autoComplete="email"
              className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35"
            />
          </label>
          <label htmlFor="auth-password" className="block space-y-1.5 text-sm">
            <span className="font-medium text-foreground">Mật khẩu</span>
            <div className="relative">
              <input
                id="auth-password"
                name="password"
                type={showPw ? "text" : "password"}
                required
                minLength={8}
                placeholder="Tối thiểu 8 ký tự"
                autoComplete={isLogin ? "current-password" : "new-password"}
                onChange={() => clientError && setClientError(null)}
                className="h-10 w-full rounded-xl border border-input bg-background pl-3.5 pr-10 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                aria-label={showPw ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                title={showPw ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {showPw ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
              </button>
            </div>
          </label>
          {!isLogin && (
            <label htmlFor="auth-confirm-password" className="block space-y-1.5 text-sm">
              <span className="font-medium text-foreground">Xác nhận mật khẩu</span>
              <input
                id="auth-confirm-password"
                name="confirmPassword"
                type={showPw ? "text" : "password"}
                required
                minLength={8}
                placeholder="Nhập lại mật khẩu"
                autoComplete="new-password"
                onChange={() => clientError && setClientError(null)}
                className="h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground/70 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/35"
              />
            </label>
          )}
          {(clientError ?? state?.error) && (
            <p
              role="alert"
              data-testid="auth-error"
              className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive"
            >
              {clientError ?? state?.error}
            </p>
          )}
          {state?.info && (
            <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-200">
              {state.info}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            {isLogin ? "Đăng nhập" : "Đăng ký"}
          </Button>
        </form>

        <p className="text-center text-sm text-muted-foreground">
          {isLogin ? "Chưa có tài khoản? " : "Đã có tài khoản? "}
          <Link
            href={`${isLogin ? "/signup" : "/login"}${next ? `?next=${encodeURIComponent(next)}` : ""}`}
            className="inline-flex min-h-8 items-center px-1 font-semibold text-primary hover:underline"
          >
            {isLogin ? "Đăng ký" : "Đăng nhập"}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
