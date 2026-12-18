"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getDeps } from "@/server/container";
import { env } from "@/server/env";
import { createSupabaseAdminClient } from "@/server/adapters/supabase/server-client";
import { log } from "@/server/logger";

export type AuthState = { error?: string; info?: string; email?: string } | undefined;

const credentials = z.object({
  email: z.email("Email không hợp lệ").max(254),
  password: z.string().min(8, "Mật khẩu tối thiểu 8 ký tự").max(72),
});

/** Only allow same-site relative redirects after login (prevents open redirects). */
function safeNext(raw: FormDataEntryValue | null): string {
  const next = typeof raw === "string" ? raw : "";
  return next.startsWith("/app") && !next.startsWith("//") ? next : "/app";
}

const AUTH_ERRORS: Record<string, string> = {
  invalid_credentials: "Email hoặc mật khẩu không đúng.",
  email_not_confirmed: "Bạn cần xác nhận email trước khi đăng nhập.",
  user_already_exists: "Email này đã được đăng ký. Hãy chuyển sang trang Đăng nhập.",
  email_exists: "Email này đã được đăng ký. Hãy chuyển sang trang Đăng nhập.",
  weak_password: "Mật khẩu quá yếu.",
  over_email_send_rate_limit: "Gửi email quá nhiều lần, hãy thử lại sau ít phút.",
};

function message(code: string | undefined, fallback: string) {
  return (code && AUTH_ERRORS[code]) || fallback;
}

export async function signInAction(_prev: AuthState, form: FormData): Promise<AuthState> {
  const email = typeof form.get("email") === "string" ? String(form.get("email")) : "";
  const parsed = credentials.safeParse({ email, password: form.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message, email };
  const deps = await getDeps();
  if (deps.mode === "mock") redirect(safeNext(form.get("next")));
  const { error } = await deps.supabase!.auth.signInWithPassword(parsed.data);
  if (error) {
    log("warn", "auth.sign_in_failed", { code: error.code });
    return { error: message(error.code, "Đăng nhập thất bại, hãy thử lại."), email };
  }
  redirect(safeNext(form.get("next")));
}

export async function signUpAction(_prev: AuthState, form: FormData): Promise<AuthState> {
  const email = typeof form.get("email") === "string" ? String(form.get("email")) : "";
  const parsed = credentials.safeParse({ email, password: form.get("password") });
  if (!parsed.success) return { error: parsed.error.issues[0].message, email };
  if (form.get("confirmPassword") !== parsed.data.password) {
    return { error: "Mật khẩu xác nhận không khớp.", email };
  }
  const nextDest = safeNext(form.get("next"));
  const deps = await getDeps();
  if (deps.mode === "mock") redirect(nextDest);

  if (env.SUPABASE_SECRET_KEY) {
    const admin = createSupabaseAdminClient();
    const { error: createErr } = await admin.auth.admin.createUser({
      ...parsed.data,
      email_confirm: true,
    });
    if (createErr) {
      log("warn", "auth.sign_up_failed", { code: createErr.code, msg: createErr.message });
      return { error: message(createErr.code, "Đăng ký thất bại, hãy thử lại."), email };
    }
    const { error: signInErr } = await deps.supabase!.auth.signInWithPassword(parsed.data);
    if (signInErr) {
      log("warn", "auth.sign_in_after_signup_failed", { code: signInErr.code });
      return { error: message(signInErr.code, "Tài khoản đã tạo, hãy đăng nhập."), email };
    }
    redirect(nextDest);
  }

  const { data, error } = await deps.supabase!.auth.signUp(parsed.data);
  if (error) {
    log("warn", "auth.sign_up_failed", { code: error.code });
    return { error: message(error.code, "Đăng ký thất bại, hãy thử lại."), email };
  }
  if (!data.session) return { info: "Đã gửi email xác nhận. Hãy mở email và bấm vào liên kết để kích hoạt tài khoản.", email };
  redirect(nextDest);
}

export async function signOutAction(): Promise<void> {
  const deps = await getDeps();
  if (deps.mode === "real") await deps.supabase!.auth.signOut();
  redirect("/login");
}

