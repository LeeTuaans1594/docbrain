"use client";

import { useActionState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { signInAction, signUpAction, type AuthState } from "../actions";

export function AuthForm({ mode, demo }: { mode: "login" | "signup"; demo: boolean }) {
  const action = mode === "login" ? signInAction : signUpAction;
  const [state, formAction, pending] = useActionState<AuthState, FormData>(action, undefined);
  const next = useSearchParams().get("next") ?? "";
  const isLogin = mode === "login";

  return (
    <Card className="w-full max-w-sm">
      <CardContent className="space-y-5 py-6">
        <div className="space-y-1 text-center">
          <h1 className="text-2xl font-bold">{isLogin ? "Đăng nhập" : "Tạo tài khoản"}</h1>
          <p className="text-sm text-muted-foreground">
            {isLogin ? "Chào mừng bạn quay lại DocBrain" : "Miễn phí, chỉ cần email"}
          </p>
        </div>

        {demo && (
          <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-800">
            Đang ở chế độ thử (mock): nhập email bất kỳ + mật khẩu từ 8 ký tự để vào bản demo.
          </p>
        )}

        <form action={formAction} className="space-y-3">
          <input type="hidden" name="next" value={next} />
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Email</span>
            <input
              name="email"
              type="email"
              required
              defaultValue={state?.email ?? ""}
              autoComplete="email"
              className="w-full rounded-md border bg-background px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Mật khẩu</span>
            <input
              name="password"
              type="password"
              required
              minLength={8}
              autoComplete={isLogin ? "current-password" : "new-password"}
              className="w-full rounded-md border bg-background px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </label>
          {!isLogin && (
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Xác nhận mật khẩu</span>
              <input
                name="confirmPassword"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                className="w-full rounded-md border bg-background px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>
          )}
          {state?.error && (
            <p role="alert" data-testid="auth-error" className="text-sm text-red-700">
              {state.error}
            </p>
          )}
          {state?.info && <p className="text-sm text-emerald-700">{state.info}</p>}
          <Button type="submit" className="w-full" disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            {isLogin ? "Đăng nhập" : "Đăng ký"}
          </Button>
        </form>

        <p className="text-center text-sm text-muted-foreground">
          {isLogin ? "Chưa có tài khoản? " : "Đã có tài khoản? "}
          <Link href={isLogin ? "/signup" : "/login"} className="font-medium text-primary hover:underline">
            {isLogin ? "Đăng ký" : "Đăng nhập"}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}

