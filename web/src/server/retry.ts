import "server-only";

export interface RetryOptions {
  retries?: number;
  baseMs?: number;
  /** Return true if the error is transient and worth retrying. */
  isRetryable?: (err: unknown) => boolean;
  sleep?: (ms: number) => Promise<void>;
  /**
   * Wait as long as the server asks ("Please retry in 39s", capped at 65 s). Used for embeddings,
   * whose free tier allows only 100 requests/minute, so a 90-page upload needs a real pause.
   */
  honorRetryAfter?: boolean;
}

/** "Please retry in 39.06s" → 39060 ms (from Gemini 429 messages). */
export function retryAfterMs(err: unknown): number | undefined {
  const msg = err instanceof Error ? err.message : String(err ?? "");
  const m = msg.match(/retry in\s+(\d+(?:\.\d+)?)\s*s/i);
  return m ? Math.min(65_000, Math.ceil(Number(m[1]) * 1000) + 500) : undefined;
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
      const hinted = opts.honorRetryAfter ? retryAfterMs(err) : undefined;
      await sleep(hinted ?? Math.random() * baseMs * 2 ** attempt);
      attempt++;
    }
  }
}

