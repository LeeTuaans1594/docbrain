"use client";

import { useActionState, useState } from "react";
import { CheckCircle2, ExternalLink, KeyRound, Loader2, LogOut, ShieldAlert, Sparkles, Trash2, User } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { signOutAction } from "@/features/auth/actions";
import {
  clearPersonalGeminiKeyAction,
  savePersonalGeminiKeyAction,
  type ByokStatus,
} from "@/features/auth/byok-actions";
import { changePasswordAction, wipeMyDataAction, type SettingsActionState } from "../actions";

const initialPasswordState: SettingsActionState = {};

/** F16: Account profile, password change, personal free Gemini BYOK key, wipe user data, and sign out. */
export function SettingsPanel({
  email,
  userId,
  initialByok = { configured: false },
}: {
  email: string;
  userId: string;
  initialByok?: ByokStatus;
}) {
  const [pwState, pwAction, pwPending] = useActionState(changePasswordAction, initialPasswordState);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [wiping, setWiping] = useState(false);
  const [wipeMsg, setWipeMsg] = useState<string | null>(null);

  const [byok, setByok] = useState<ByokStatus>(initialByok);
  const [apiKeyDraft, setApiKeyDraft] = useState("");
  const [savingKey, setSavingKey] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);

  async function handleSaveByok(e: React.FormEvent) {
    e.preventDefault();
    setSavingKey(true);
    setKeyError(null);
    const res = await savePersonalGeminiKeyAction(apiKeyDraft);
    setSavingKey(false);
    if (res.ok) {
      setByok({ configured: true, masked: res.masked });
      setApiKeyDraft("");
      toast.success("Đã kích hoạt Gemini API Key cá nhân (HttpOnly Cookie an toàn)!");
    } else {
      setKeyError(res.error);
    }
  }

  async function handleClearByok() {
    setSavingKey(true);
    await clearPersonalGeminiKeyAction();
    setSavingKey(false);
    setByok({ configured: false });
    toast.success("Đã gỡ khóa cá nhân và quay về dùng hạn mức mặc định của hệ thống.");
  }

  async function handleWipe() {
    setWiping(true);
    setWipeMsg(null);
    const res = await wipeMyDataAction();
    setWiping(false);
    setConfirmWipe(false);
    if (res.ok) {
      setWipeMsg(`Đã xóa toàn bộ ${res.deletedCount} tài liệu và dữ liệu học tập của bạn.`);
    } else {
      setWipeMsg(res.error ?? "Có lỗi xảy ra.");
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-2" data-testid="settings-panel">
      <Card className="rounded-2xl">
        <CardContent className="space-y-4 p-5">
          <div className="flex items-center gap-2 font-semibold text-foreground">
            <User className="size-5 text-primary" aria-hidden /> Hồ sơ tài khoản
          </div>
          <dl className="space-y-2.5 text-sm">
            <div className="flex flex-wrap justify-between gap-2 border-b border-border/75 pb-2">
              <dt className="text-muted-foreground">Email đăng nhập</dt>
              <dd className="font-medium text-foreground" data-testid="settings-email">
                {email}
              </dd>
            </div>
            <div className="flex flex-wrap justify-between gap-2 border-b border-border/75 pb-2">
              <dt className="text-muted-foreground">Mã người dùng</dt>
              <dd className="truncate font-mono text-xs text-muted-foreground">{userId}</dd>
            </div>
          </dl>
          <form action={signOutAction}>
            <Button type="submit" variant="outline" size="sm" data-testid="settings-signout">
              <LogOut className="size-4" /> Đăng xuất khỏi thiết bị này
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card className="rounded-2xl">
        <CardContent className="space-y-4 p-5">
          <div className="flex items-center gap-2 font-semibold text-foreground">
            <KeyRound className="size-5 text-primary" aria-hidden /> Đổi mật khẩu
          </div>
          <form action={pwAction} className="space-y-3" data-testid="password-form">
            <label className="block space-y-1 text-sm">
              <span className="font-medium text-foreground">Mật khẩu mới</span>
              <input
                name="newPassword"
                type="password"
                required
                minLength={8}
                placeholder="Tối thiểu 8 ký tự"
                autoComplete="new-password"
                suppressHydrationWarning
                className="h-9 w-full rounded-xl border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span className="font-medium text-foreground">Xác nhận mật khẩu mới</span>
              <input
                name="confirmPassword"
                type="password"
                required
                minLength={8}
                placeholder="Nhập lại mật khẩu mới"
                autoComplete="new-password"
                suppressHydrationWarning
                className="h-9 w-full rounded-xl border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>
            {pwState.error && (
              <p role="alert" className="text-xs font-medium text-destructive" data-testid="password-error">
                {pwState.error}
              </p>
            )}
            {pwState.ok && (
              <p
                role="status"
                className="text-xs font-medium text-emerald-700 dark:text-emerald-300"
                data-testid="password-success"
              >
                {pwState.message}
              </p>
            )}
            <Button type="submit" size="sm" disabled={pwPending} data-testid="password-submit">
              {pwPending && <Loader2 className="size-4 animate-spin" />} Cập nhật mật khẩu
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Optional Free-Tier Quota Scaling: Personal Google AI Studio Key (BYOK) */}
      <Card className="rounded-2xl border-primary/25 bg-primary/[0.03] lg:col-span-2" data-testid="byok-card">
        <CardContent className="space-y-3.5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-foreground">
              <Sparkles className="size-5 text-primary" aria-hidden />
              <span>Gemini API Key cá nhân (Miễn phí 0đ — Tăng tốc &amp; Hạn mức riêng)</span>
            </div>
            {byok.configured ? (
              <span
                data-testid="byok-active-badge"
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-0.5 font-mono text-xs font-semibold text-emerald-800 dark:text-emerald-300"
              >
                <CheckCircle2 className="size-3.5" aria-hidden />
                Đang dùng khóa riêng: {byok.masked}
              </span>
            ) : (
              <span className="whitespace-nowrap rounded-full border border-border bg-card px-2.5 py-0.5 text-xs text-muted-foreground">
                Đang dùng hạn mức chung hệ thống
              </span>
            )}
          </div>

          <p className="text-xs leading-relaxed text-muted-foreground">
            Khi mùa thi đông sinh viên truy cập, bạn có thể gắn khóa miễn phí từ{" "}
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2"
            >
              Google AI Studio <ExternalLink className="size-3" aria-hidden />
            </a>{" "}
            (không cần thẻ ngân hàng, có riêng <b>1.500 lượt giải đề/ngày</b>). Khóa được lưu bảo mật trong{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">HttpOnly Cookie</code>, tuyệt đối không lộ ra mã JavaScript trình duyệt.
          </p>

          <form onSubmit={(e) => void handleSaveByok(e)} className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <input
              type="password"
              value={apiKeyDraft}
              onChange={(e) => setApiKeyDraft(e.target.value)}
              placeholder={byok.configured ? "Nhập khóa AIza... mới để thay thế" : "Dán khóa Gemini API miễn phí (bắt đầu bằng AIza...)"}
              aria-label="Gemini API Key cá nhân"
              data-testid="byok-input"
              autoComplete="off"
              suppressHydrationWarning
              className="h-9 min-w-0 flex-1 rounded-xl border border-input bg-background px-3 font-mono text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <div className="flex shrink-0 items-center gap-2">
              <Button
                type="submit"
                size="sm"
                disabled={savingKey || apiKeyDraft.trim().length === 0}
                data-testid="byok-save"
              >
                {savingKey && <Loader2 className="size-3.5 animate-spin" />} Lưu khóa riêng
              </Button>
              {byok.configured && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={savingKey}
                  data-testid="byok-clear"
                  onClick={() => void handleClearByok()}
                >
                  Gỡ khóa
                </Button>
              )}
            </div>
          </form>

          {keyError && (
            <p role="alert" className="text-xs font-medium text-destructive" data-testid="byok-error">
              {keyError}
            </p>
          )}
        </CardContent>
      </Card>

      <Card className="rounded-2xl border-destructive/30 bg-destructive/[0.03] lg:col-span-2">
        <CardContent className="space-y-3 p-5">
          <div className="flex items-center gap-2 font-semibold text-destructive">
            <ShieldAlert className="size-5" aria-hidden /> Vùng nguy hiểm — Xóa toàn bộ dữ liệu của tôi
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Thao tác này sẽ xóa vĩnh viễn toàn bộ tài liệu đã tải lên, đoạn trích, bản tóm tắt, đề quiz và lịch ôn tập
            Flashcard của tài khoản <b className="text-foreground">{email}</b>. Tài khoản đăng nhập của bạn vẫn được giữ nguyên.
          </p>
          {wipeMsg && (
            <p
              role="status"
              className="text-xs font-medium text-emerald-700 dark:text-emerald-300"
              data-testid="wipe-status"
            >
              {wipeMsg}
            </p>
          )}
          {!confirmWipe ? (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              data-testid="wipe-trigger"
              onClick={() => setConfirmWipe(true)}
            >
              <Trash2 className="size-4" /> Xóa toàn bộ dữ liệu của tôi
            </Button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={wiping}
                data-testid="wipe-confirm"
                onClick={() => void handleWipe()}
              >
                {wiping ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                Xác nhận xóa vĩnh viễn
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={wiping}
                onClick={() => setConfirmWipe(false)}
              >
                Hủy
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
