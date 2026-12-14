import "server-only";

const g = globalThis as unknown as { __docbrainInFlight?: Map<string, Promise<unknown>> };
const inFlight: Map<string, Promise<unknown>> = (g.__docbrainInFlight ??= new Map());

/**
 * Coalesces concurrent identical async operations (e.g. duplicate mount fetches or double clicks
 * on the same `(userId, docId, artifactKey)`) so only 1 upstream Gemini call executes.
 */
export function singleFlight<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const existing = inFlight.get(key) as Promise<T> | undefined;
  if (existing) return existing;

  const promise = fn().finally(() => {
    if (inFlight.get(key) === promise) {
      inFlight.delete(key);
    }
  });
  inFlight.set(key, promise);
  return promise;
}

