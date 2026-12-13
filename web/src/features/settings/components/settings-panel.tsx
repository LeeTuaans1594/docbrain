"use client";

import { useActionState, useState } from "react";
import { KeyRound, Loader2, LogOut, Palette, ShieldAlert, Trash2, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ThemeGallerySelector } from "@/features/app-shell/theme-toggle";
import { signOutAction } from "@/features/auth/actions";
import { changePasswordAction, wipeMyDataAction, type SettingsActionState } from "../actions";

const initialPasswordState: SettingsActionState = {};

/** F16: Account profile, Studio Theme Gallery, password change, wipe all user data, and sign out. */
export function SettingsPanel({ email, userId }: { email: string; userId: string }) {
  const [pwState, pwAction, pwPending] = useActionState(changePasswordAction, initialPasswordState);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [wiping, setWiping] = useState(false);
  const [wipeMsg, setWipeMsg] = useState<string | null>(null);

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
      {/* Studio Theme Gallery */}
      <Card className="rounded-2xl lg:col-span-2">
        <CardContent className="space-y-4 p-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2 font-semibold text-foreground">
              <Palette className="size-5 text-primary" aria-hidden /> Giao diện &amp; Bảng màu không gian học
            </div>
            <p className="text-xs text-muted-foreground">
              Tối ưu độ êm dịu thị giác theo thời điểm học trong ngày — thay thế nền trắng chói mắt bằng bề mặt giấy ấm và sắc độ nhận thức.
            </p>
          </div>
          <ThemeGallerySelector />
        </CardContent>
      </Card>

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
                minLength={6}
                autoComplete="new-password"
                className="h-9 w-full rounded-xl border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span className="font-medium text-foreground">Xác nhận mật khẩu mới</span>
              <input
                name="confirmPassword"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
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
