import { describe, expect, it, vi } from "vitest";
import { isTransient, retryAfterMs, withRetry } from "./retry";

const err = (status: number, message = "x") => Object.assign(new Error(message), { status });
const noSleep = async () => {};

describe("isTransient", () => {
  it("retries 5xx and per-minute 429, not daily quota or 4xx", () => {
    expect(isTransient(err(503))).toBe(true);
    expect(isTransient(err(429, "Quota exceeded for requests per minute"))).toBe(true);
    expect(isTransient(err(429, "Quota exceeded: GenerateRequestsPerDayPerProjectPerModel"))).toBe(false);
    expect(isTransient(err(400))).toBe(false);
    expect(isTransient(new Error("no status"))).toBe(false);
  });
});

describe("withRetry", () => {
  it("retries transient errors then succeeds", async () => {
    const fn = vi.fn().mockRejectedValueOnce(err(503)).mockResolvedValueOnce("ok");
    await expect(withRetry(fn, { sleep: noSleep })).resolves.toBe("ok");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("gives up after N retries", async () => {
    const fn = vi.fn().mockRejectedValue(err(500));
    await expect(withRetry(fn, { retries: 2, sleep: noSleep })).rejects.toThrow();
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("does not retry non-transient errors", async () => {
    const fn = vi.fn().mockRejectedValue(err(400));
    await expect(withRetry(fn, { sleep: noSleep })).rejects.toThrow();
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("waits as long as Gemini asks on per-minute embedding quota (capped)", async () => {
    const waits: number[] = [];
    const q = err(429, "Embed content requests per minute limit exceeded on Free Tier. Please retry in 39.065877256s.");
    const fn = vi.fn().mockRejectedValueOnce(q).mockResolvedValueOnce("ok");
    await expect(withRetry(fn, { honorRetryAfter: true, sleep: async (ms) => void waits.push(ms) })).resolves.toBe("ok");
    expect(waits[0]).toBe(39566);
    expect(retryAfterMs(err(429, "Please retry in 300s"))).toBe(65000);
  });
});

