import { describe, expect, it } from "vitest";
import { CHUNK_TARGET_CHARS, chunkUnits, splitSentences, splitText } from "./chunker";

const ids = { documentId: "d1", userId: "u1" };

describe("splitSentences", () => {
  it("splits Vietnamese sentences", () => {
    expect(splitSentences("Học máy là gì? Đó là một nhánh của AI. Rất hay!")).toEqual([
      "Học máy là gì?",
      "Đó là một nhánh của AI.",
      "Rất hay!",
    ]);
  });
});

describe("splitText", () => {
  it("keeps short text as one chunk", () => {
    expect(splitText("ngắn")).toEqual(["ngắn"]);
  });

  it("splits long text into chunks within target size, with overlap", () => {
    const sentence = "Đây là một câu tiếng Việt khá dài để kiểm tra việc chia đoạn văn bản. ";
    const text = sentence.repeat(80);
    const chunks = splitText(text);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((c) => c.length <= CHUNK_TARGET_CHARS + 50)).toBe(true);
    // overlap: the end of chunk 0 reappears at the start of chunk 1
    const tail = chunks[0].slice(-60).trim().split(" ").slice(-3).join(" ");
    expect(chunks[1].slice(0, 300)).toContain(tail);
  });
});

describe("chunkUnits", () => {
  it("is deterministic (idempotent indices) and never crosses unit boundaries", async () => {
    const units = [
      { index: 1, label: "Trang 1", text: "Ngắn." },
      { index: 2, label: "Trang 2", text: "Cũng ngắn." },
      { index: 3, label: "Trang 3", text: "Câu dài. ".repeat(400) },
    ];
    const a = await chunkUnits(units, ids);
    const b = await chunkUnits(units, ids);
    expect(a.map((c) => c.chunkIndex)).toEqual(b.map((c) => c.chunkIndex));
    // tiny pages stay separate so citations point to exactly one page
    expect(a[0]).toMatchObject({ unitStart: 1, unitEnd: 1, chunkIndex: 1000 });
    expect(a[1]).toMatchObject({ unitStart: 2, unitEnd: 2, chunkIndex: 2000 });
    expect(a.every((c) => c.unitStart === c.unitEnd)).toBe(true);
    const page3 = a.filter((c) => c.unitStart === 3);
    expect(page3.length).toBeGreaterThan(1);
    expect(page3.map((c) => c.chunkIndex)).toEqual(page3.map((_, i) => 3000 + i));
    expect(a[0].contentHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("skips empty units", async () => {
    expect(await chunkUnits([{ index: 1, label: "", text: "  " }], ids)).toEqual([]);
  });
});

