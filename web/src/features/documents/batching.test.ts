import { describe, expect, it } from "vitest";
import { makeBatches } from "./batching";

const u = (i: number, len = 10) => ({ index: i, label: `Trang ${i}`, text: "a".repeat(len) });

describe("makeBatches", () => {
  it("splits by unit count", () => {
    const b = makeBatches(Array.from({ length: 45 }, (_, i) => u(i + 1)), 20, 1e6);
    expect(b.map((x) => x.length)).toEqual([20, 20, 5]);
  });

  it("splits by char budget", () => {
    const b = makeBatches([u(1, 60), u(2, 60), u(3, 60)], 20, 100);
    expect(b.map((x) => x.length)).toEqual([1, 1, 1]);
  });

  it("truncates a single oversized unit", () => {
    const b = makeBatches([u(1, 500)], 20, 100);
    expect(b[0][0].text.length).toBe(100);
  });
});

