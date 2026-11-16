import { describe, expect, it } from "vitest";
import { buildUnitSources } from "./sources";
import type { ParsedUnit } from "@/features/documents/types";

const makeUnits = (n: number): ParsedUnit[] =>
  Array.from({ length: n }, (_, i) => ({
    index: i + 1,
    label: `Trang ${i + 1}`,
    text: `Nội dung trang ${i + 1} nói về chủ đề số ${i + 1}. Câu thứ hai của trang ${i + 1} mô tả chi tiết thuật ngữ alpha${i + 1}. ${"Đoạn mở rộng. ".repeat(40)}`,
  }));

describe("I01 buildUnitSources — full-document coverage", () => {
  for (const n of [9, 50, 300, 600]) {
    it(`covers 100% of ${n} pages within 1.5× the budget`, () => {
      const units = makeUnits(n);
      const { blocks, sources } = buildUnitSources(units);
      const present = units.filter((u) => blocks.includes(`Nội dung trang ${u.index} `)).length;
      expect(present / n).toBe(1);
      expect(blocks.length).toBeLessThanOrEqual(28_000 * 1.5 + n * 40);
      expect(sources.length).toBe(Math.min(24, n));
      expect(sources[sources.length - 1].unitEnd).toBe(n);
    });
  }

  it("gives short documents much more text per unit than the old 1200-char cap", () => {
    const units = makeUnits(9).map((u) => ({ ...u, text: `${u.text}${"chi tiết ".repeat(300)}` }));
    const { blocks } = buildUnitSources(units);
    expect(blocks.split("[S2]")[0].length).toBeGreaterThan(2500);
  });

  it("resolves a claim to the exact page and supporting sentence inside a grouped block", () => {
    const units = makeUnits(300);
    const { resolve } = buildUnitSources(units);
    // block 3 covers pages 26..37; the claim mentions the term defined on page 31
    const s = resolve(3, "Thuật ngữ alpha31 được mô tả chi tiết");
    expect(s.unitStart).toBe(31);
    expect(s.snippet).toContain("alpha31");
    expect(units[30].text).toContain(s.snippet);
  });

  it("falls back to the block's first page when the claim cannot be matched (e.g. other language)", () => {
    const { resolve } = buildUnitSources(makeUnits(300));
    const s = resolve(3, "Completely different English words");
    expect(s.unitStart).toBe(26);
  });
});

