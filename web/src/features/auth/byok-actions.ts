"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/dal/session";
import { AI_MODE_COOKIE_NAME, BYOK_COOKIE_NAME, type AiOperatingMode } from "@/server/container";

export interface ByokStatus {
  configured: boolean;
  masked?: string;
}

function maskKey(key: string): string {
  if (key.length <= 10) return "••••••••";
  return `${key.slice(0, 4)}••••••••${key.slice(-4)}`;
}

export async function getPersonalGeminiKeyStatus(): Promise<ByokStatus> {
  try {
    await requireUser();
    const jar = await cookies();
    const val = jar.get(BYOK_COOKIE_NAME)?.value?.trim();
    if (!val || val.length < 20) return { configured: false };
    return { configured: true, masked: maskKey(val) };
  } catch {
    return { configured: false };
  }
}

export async function savePersonalGeminiKeyAction(
  rawKey: string,
): Promise<{ ok: true; masked: string } | { ok: false; error: string }> {
  try {
    await requireUser();
    const trimmed = rawKey.trim();
    if (!trimmed.startsWith("AIza") || trimmed.length < 30 || trimmed.length > 120 || /\s/.test(trimmed)) {
      return {
        ok: false,
        error: "API Key không đúng định dạng Google AI Studio (phải bắt đầu bằng 'AIza' và không chứa khoảng trắng).",
      };
    }

    const jar = await cookies();
    jar.set(BYOK_COOKIE_NAME, trimmed, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 90, // 90 days
    });
    revalidatePath("/app", "layout");
    return { ok: true, masked: maskKey(trimmed) };
  } catch {
    return { ok: false, error: "Không thể lưu API Key lúc này. Vui lòng thử lại." };
  }
}

export async function clearPersonalGeminiKeyAction(): Promise<{ ok: true }> {
  try {
    await requireUser();
    const jar = await cookies();
    jar.delete(BYOK_COOKIE_NAME);
    revalidatePath("/app", "layout");
  } catch {
    // ignore
  }
  return { ok: true };
}

export async function getAiOperatingModeStatus(): Promise<AiOperatingMode> {
  try {
    await requireUser();
    const jar = await cookies();
    return jar.get(AI_MODE_COOKIE_NAME)?.value === "autonomous" ? "autonomous" : "hybrid";
  } catch {
    return "hybrid";
  }
}

export async function setAiOperatingModeAction(mode: AiOperatingMode): Promise<{ ok: true; mode: AiOperatingMode }> {
  await requireUser();
  const jar = await cookies();
  if (mode === "hybrid") {
    jar.delete(AI_MODE_COOKIE_NAME);
  } else {
    jar.set(AI_MODE_COOKIE_NAME, "autonomous", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 90,
    });
  }
  revalidatePath("/app", "layout");
  return { ok: true, mode };
}

