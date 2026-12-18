import "server-only";
import { AuthError } from "@/server/dal/session";
import { statusOf } from "@/server/retry";

const BASE_ERRORS: Record<string, string> = {
  not_found: "Không tìm thấy tài liệu hoặc dữ liệu yêu cầu.",
  document_not_ready: "Tài liệu chưa xử lý xong. Hãy đợi hoàn tất hoặc kích hoạt lại công cụ AI.",
  unauthorized: "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.",
  invalid_input: "Dữ liệu đầu vào không hợp lệ.",
};

export const QUOTA_429_GUIDANCE_VI =
  "Hạn mức AI miễn phí chung đang tạm quá tải (HTTP 429). Bạn có thể thử lại sau khoảng 30 giây, hoặc vào mục Cài đặt → gắn khóa Gemini API cá nhân miễn phí (1.500 lượt/ngày, 0đ) để học không gián đoạn.";

/**
 * Translates internal/LLM errors into clear, actionable Vietnamese guidance for students,
 * surfacing the zero-cost BYOK option whenever Free-Tier HTTP 429 occurs.
 */
export function formatAiActionError(
  err: unknown,
  fallback: string,
  customCodes?: Record<string, string>,
): string {
  if (err instanceof AuthError) return BASE_ERRORS.unauthorized;

  const status = statusOf(err);
  const rawMsg = err instanceof Error ? err.message : String(err ?? "");

  if (
    status === 429 ||
    /\b429\b|RESOURCE_EXHAUSTED|quota|rate.?limit|too many requests/i.test(rawMsg)
  ) {
    return QUOTA_429_GUIDANCE_VI;
  }

  if (customCodes && customCodes[rawMsg]) return customCodes[rawMsg];
  if (BASE_ERRORS[rawMsg]) return BASE_ERRORS[rawMsg];

  return fallback;
}

