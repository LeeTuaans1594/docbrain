import "server-only";

export interface RetryOptions {
  retries?: number;
  baseMs?: number;
  /** Return true if the error is transient and worth retrying. */
  isRetryable?: (err: unknown) => boolean;
  sleep?: (ms: number) => Promise<void>;
}

/** HTTP status from SDK errors (e.g. @google/genai ApiError has `.status`). */
export function statusOf(err: unknown): number | undefined {
  const s = (err as { status?: unknown })?.status;
  return typeof s === "number" ? s : undefined;
}

/** Per-minute 429 and 5xx are transient; daily-quota 429 is not (resets at midnight PT). */
export function isTransient(err: unknown): boolean {
  const status = statusOf(err);
  if (status === undefined) return false;
  if (status >= 500) return true;
  if (status === 429) {
    const msg = err instanceof Error ? err.message.toLowerCase() : "";
    return !/per\s*day|daily|requests_per_day|perday/.test(msg);
  }
  return false;
}

/** Exponential backoff with full jitter (ARCHITECTURE §5 rate limits). */
export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const { retries = 3, baseMs = 500, isRetryable = isTransient } = opts;
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  let attempt = 0;
  for (;;) {
    try {
      return await fn();
    } catch (err) {
      if (attempt >= retries || !isRetryable(err)) throw err;
      await sleep(Math.random() * baseMs * 2 ** attempt);
      attempt++;
    }
  }
}

