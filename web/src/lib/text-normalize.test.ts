import { describe, expect, it } from "vitest";
import { basicClean, meaningfulCharCount, reflowLines } from "./text-normalize";

describe("basicClean", () => {
  it("normalizes decomposed Vietnamese to NFC", () => {
    const decomposed = "Tiếng Việt".normalize("NFD");
    expect(decomposed).not.toBe("Tiếng Việt");
    expect(basicClean(decomposed)).toBe("Tiếng Việt");
  });

  it("removes soft hyphens and zero-width chars, collapses spaces", () => {
    expect(basicClean("Hoc\u00ADmay\u200B  la\u00A0\u00A0gi")).toBe("Hocmay la gi");
  });
});

describe("reflowLines", () => {
  it("joins lines broken mid-sentence (spike finding)", () => {
    const input =
      "Chương 1: Giới thiệu về Học máy\nHọc máy là một nhánh của trí tuệ nhân tạo, cho phép máy tính học từ\ndữ liệu mà không cần lập trình tường minh.";
    expect(reflowLines(input)).toBe(
      "Chương 1: Giới thiệu về Học máy\n\nHọc máy là một nhánh của trí tuệ nhân tạo, cho phép máy tính học từ dữ liệu mà không cần lập trình tường minh.",
    );
  });

  it("keeps bullets as separate blocks", () => {
    const out = reflowLines("Các bước:\n- Bước một rất dài để kiểm tra\n- Bước hai");
    expect(out.split("\n\n")).toEqual(["Các bước:", "- Bước một rất dài để kiểm tra", "- Bước hai"]);
  });

  it("merges English hyphenation across lines", () => {
    expect(reflowLines("Gradients are computed by back-\npropagation in the network layers.")).toBe(
      "Gradients are computed by backpropagation in the network layers.",
    );
  });

  it("starts a new paragraph after a sentence end followed by a capital", () => {
    const out = reflowLines(
      "This is the first sentence of a long paragraph that ends here.\nSecond paragraph starts with a capital letter.",
    );
    expect(out.split("\n\n")).toHaveLength(2);
  });
});

describe("meaningfulCharCount", () => {
  it("counts letters and digits including Vietnamese", () => {
    expect(meaningfulCharCount("Đ ă 1 . , !")).toBe(3);
  });
});

