import { describe, expect, it, vi } from "vitest";
import { isTransient, withRetry } from "./retry";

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
});

