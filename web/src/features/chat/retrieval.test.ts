import { describe, expect, it } from "vitest";
import { cosine, foldText, keywordScore, rrfFuse } from "./retrieval";

describe("foldText", () => {
  it("removes Vietnamese diacritics incl. đ", () => {
    expect(foldText("Hồi quy tuyến tính – Đạo hàm")).toBe("hoi quy tuyen tinh – dao ham");
  });
});

describe("keywordScore", () => {
  it("matches queries typed without diacritics", () => {
    expect(keywordScore("hoi quy tuyen tinh", "Hồi quy tuyến tính dùng MSE")).toBe(4);
    expect(keywordScore("mạng nơ-ron", "Hồi quy tuyến tính")).toBe(0);
  });

  it("ignores stopwords", () => {
    expect(keywordScore("thủ đô của Pháp là gì", "Học máy là một nhánh của AI")).toBe(0);
  });
});

describe("cosine", () => {
  it("is 1 for identical direction and 0 for orthogonal", () => {
    expect(cosine([1, 0], [2, 0])).toBeCloseTo(1);
    expect(cosine([1, 0], [0, 1])).toBeCloseTo(0);
  });
});

describe("rrfFuse", () => {
  it("rewards items ranked high in both lists", () => {
    const s = rrfFuse([{ ids: ["a", "b", "c"] }, { ids: ["b", "a"] }], 50);
    const ranked = [...s.entries()].sort((x, y) => y[1] - x[1]).map(([id]) => id);
    expect(ranked.slice(0, 2).sort()).toEqual(["a", "b"]);
    expect(ranked[2]).toBe("c");
  });
});
