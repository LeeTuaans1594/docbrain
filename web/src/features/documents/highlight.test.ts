import { describe, expect, it } from "vitest";
import { highlightSegments } from "./highlight";

describe("highlightSegments", () => {
  it("returns the whole text when no quote", () => {
    expect(highlightSegments("abc")).toEqual([{ text: "abc", hit: false }]);
  });

  it("marks case-insensitive, whitespace-tolerant matches", () => {
    const segs = highlightSegments("Học máy là   một nhánh của AI", "học máy là một");
    expect(segs[0]).toEqual({ text: "Học máy là   một", hit: true });
    expect(segs[1].hit).toBe(false);
  });

  it("escapes regex characters", () => {
    expect(highlightSegments("y = ax + b (1)", "ax + b (1)").some((s) => s.hit)).toBe(true);
  });

  it("matches across paragraph breaks", () => {
    const segs = highlightSegments("kết thúc đoạn một.\n\nĐầu đoạn hai", "đoạn một. Đầu đoạn");
    expect(segs.filter((s) => s.hit)).toHaveLength(1);
  });

  it("slices the NFC-normalized text (offsets stay correct for decomposed input)", () => {
    const decomposed = "Tiếng Việt rất hay".normalize("NFD");
    const segs = highlightSegments(decomposed, "Việt");
    expect(segs.map((s) => s.text).join("")).toBe("Tiếng Việt rất hay");
    expect(segs.find((s) => s.hit)?.text).toBe("Việt");
  });
});

