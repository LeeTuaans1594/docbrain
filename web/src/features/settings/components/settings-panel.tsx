"use client";

import { useActionState, useState } from "react";
import {
  CheckCircle2,
  Cpu,
  ExternalLink,
  KeyRound,
  Loader2,
  LogOut,
  ShieldAlert,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { signOutAction } from "@/features/auth/actions";
import {
  clearPersonalGeminiKeyAction,
  savePersonalGeminiKeyAction,
  setAiOperatingModeAction,
  type ByokStatus,
} from "@/features/auth/byok-actions";
import type { AiOperatingMode } from "@/server/container";
import { changePasswordAction, wipeMyDataAction, type SettingsActionState } from "../actions";

const initialPasswordState: SettingsActionState = {};

/** F16: Account profile, password change, personal free Gemini BYOK key, wipe user data, and sign out. */
export function SettingsPanel({
  email,
  userId,
  initialByok = { configured: false },
  initialAiMode = "hybrid",
}: {
  email: string;
  userId: string;
  initialByok?: ByokStatus;
  initialAiMode?: AiOperatingMode;
}) {
  const [pwState, pwAction, pwPending] = useActionState(changePasswordAction, initialPasswordState);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [wiping, setWiping] = useState(false);
  const [wipeMsg, setWipeMsg] = useState<string | null>(null);

  const [aiMode, setAiMode] = useState<AiOperatingMode>(initialAiMode);
  const [switchingMode, setSwitchingMode] = useState(false);
  const [byok, setByok] = useState<ByokStatus>(initialByok);
  const [apiKeyDraft, setApiKeyDraft] = useState("");
  const [savingKey, setSavingKey] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);

  async function handleSwitchAiMode(nextMode: AiOperatingMode) {
    if (nextMode === aiMode || switchingMode) return;
    setSwitchingMode(true);
    const res = await setAiOperatingModeAction(nextMode);
    setSwitchingMode(false);
    if (res.ok) {
      setAiMode(res.mode);
      toast.success(
        res.mode === "autonomous"
          ? "Đã bật Chế độ Tiết kiệm 0-Token: chạy hoàn toàn bằng mô hình Học máy cục bộ!"
          : "Đã bật Chế độ Tự động Thông minh: lọc nội dung thừa cục bộ kết hợp giải đề chuyên sâu!",
      );
    }
  }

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
            <input
              type="text"
              name="username"
              defaultValue={email}
              autoComplete="username"
              readOnly
              tabIndex={-1}
              aria-hidden="true"
              className="sr-only"
            />
            <label htmlFor="settings-new-password" className="block space-y-1 text-sm">
              <span className="font-medium text-foreground">Mật khẩu mới</span>
              <input
                id="settings-new-password"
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
            <label htmlFor="settings-confirm-password" className="block space-y-1 text-sm">
              <span className="font-medium text-foreground">Xác nhận mật khẩu mới</span>
              <input
                id="settings-confirm-password"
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

      {/* Autonomous Self-Trained AI Operating Mode (0-Token Independence vs Hybrid Reasoning) */}
      <Card className="rounded-2xl border-border/80 bg-card lg:col-span-2" data-testid="autonomous-ai-mode-card">
        <CardContent className="space-y-3.5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-semibold text-foreground">
              <Cpu className="size-5 text-primary" aria-hidden />
              <span>Chế độ Xử lý AI &amp; Mô hình Học máy Cục bộ</span>
            </div>
            <span
              data-testid="active-ai-mode-badge"
              className={cn(
                "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold",
                aiMode === "autonomous"
                  ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300"
                  : "border-primary/30 bg-primary/10 text-primary",
              )}
            >
              <CheckCircle2 className="size-3.5" aria-hidden />
              {aiMode === "autonomous" ? "Đang chạy: Cục bộ 0-Token (<2ms)" : "Đang chạy: Tự động Thông minh"}
            </span>
          </div>

          <p className="text-xs leading-relaxed text-muted-foreground">
            DocBrain tích hợp sẵn mô hình phân loại văn bản tự huấn luyện bằng <code>scikit-learn</code> chạy ngay trong
            hệ thống dưới <code>1ms</code> để nhận diện dạng tài liệu (Đề cương, Slide, Giáo trình) và lọc bỏ ~50% tiêu
            đề lặp/nội dung thừa trước khi gọi AI. Khi hết hạn mức API mùa thi, bạn vẫn có thể bật{" "}
            <b>Chế độ Cục bộ 0-Token</b> để trích xuất tóm tắt, thẻ nhớ và tra cứu trích dẫn ngay lập tức.
          </p>

          <div className="grid gap-2.5 sm:grid-cols-2" role="radiogroup" aria-label="Chế độ vận hành AI">
            <button
              type="button"
              role="radio"
              aria-checked={aiMode === "hybrid"}
              disabled={switchingMode}
              data-testid="ai-mode-hybrid"
              onClick={() => void handleSwitchAiMode("hybrid")}
              className={cn(
                "flex flex-col items-start gap-1 rounded-xl border p-3.5 text-left text-xs transition-colors",
                aiMode === "hybrid"
                  ? "border-primary bg-primary/8 ring-1 ring-primary/25"
                  : "border-border/80 bg-background/70 hover:bg-muted/60",
              )}
            >
              <span className="font-semibold text-foreground">⚡ Tự động Thông minh (Hybrid — Khuyên dùng)</span>
              <span className="leading-relaxed text-muted-foreground">
                ML cục bộ phân loại, xếp hạng &amp; nén giảm ~60% token rác; dùng mô hình sinh ngôn ngữ cho giải đề sâu
                và tự chuyển về ML trích xuất khi hết quota.
              </span>
            </button>

            <button
              type="button"
              role="radio"
              aria-checked={aiMode === "autonomous"}
              disabled={switchingMode}
              data-testid="ai-mode-autonomous"
              onClick={() => void handleSwitchAiMode("autonomous")}
              className={cn(
                "flex flex-col items-start gap-1 rounded-xl border p-3.5 text-left text-xs transition-colors",
                aiMode === "autonomous"
                  ? "border-emerald-600/60 bg-emerald-500/10 ring-1 ring-emerald-500/25"
                  : "border-border/80 bg-background/70 hover:bg-muted/60",
              )}
            >
              <span className="font-semibold text-foreground">🛡️ Tự chủ Hoàn toàn (0 Token API ngoài)</span>
              <span className="leading-relaxed text-muted-foreground">
                Vận hành 100% bằng mô hình ML tự train ngay trong hệ thống (<code>&lt;20ms</code>, <code>0</code> lượt
                gọi API ngoài) cho Tìm kiếm, Hỏi đáp trích dẫn, Tóm tắt, Thẻ nhớ &amp; Sơ đồ.
              </span>
            </button>
          </div>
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
              id="settings-byok-key"
              name="personalGeminiKey"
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
