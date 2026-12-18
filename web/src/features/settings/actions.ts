"use server";

import { revalidatePath } from "next/cache";
import { getDeps } from "@/server/container";
import { requireUser } from "@/server/dal/session";
import { log } from "@/server/logger";

export interface SettingsActionState {
  ok?: boolean;
  message?: string;
  error?: string;
}

export async function changePasswordAction(
  _prev: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  const newPassword = String(formData.get("newPassword") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (newPassword.length < 8) {
    return { error: "Mật khẩu mới cần ít nhất 8 ký tự." };
  }
  if (newPassword !== confirmPassword) {
    return { error: "Mật khẩu xác nhận không khớp." };
  }

  try {
    await requireUser();
    const deps = await getDeps();
    if (deps.mode === "real" && deps.supabase) {
      const { error } = await deps.supabase.auth.updateUser({ password: newPassword });
      if (error) {
        log("warn", "settings.password_failed", { code: error.code });
        return { error: "Không thể cập nhật mật khẩu, hãy thử lại." };
      }
    }
    return { ok: true, message: "Đã cập nhật mật khẩu thành công." };
  } catch {
    return { error: "Phiên đăng nhập không hợp lệ, vui lòng đăng nhập lại." };
  }
}

export async function wipeMyDataAction(): Promise<{ ok: boolean; deletedCount: number; error?: string }> {
  try {
    const user = await requireUser();
    const deps = await getDeps();
    const docs = await deps.repo.list(user.id);
    for (const d of docs) {
      await deps.repo.remove(user.id, d.id);
    }
    revalidatePath("/app");
    revalidatePath("/app/documents");
    revalidatePath("/app/review");
    return { ok: true, deletedCount: docs.length };
  } catch (err) {
    const code = err instanceof Error ? err.message : "unknown";
    log("error", "settings.wipe_failed", { code });
    return { ok: false, deletedCount: 0, error: "Không thể xóa dữ liệu, hãy thử lại." };
  }
}

