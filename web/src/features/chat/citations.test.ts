import { describe, expect, it } from "vitest";
import { citedSids, makeSnippet, shortCiteLabel, splitCitations, unitLabel } from "./citations";
import { buildDocumentStarterPrompts, buildQaPrompt, parseQaPrompt } from "./prompts";

describe("splitCitations", () => {
  it("splits text and keeps only valid citations", () => {
    const parts = splitCitations("MSE là sai số [S1][S9]. Xong [S2]", new Set([1, 2]));
    expect(parts).toEqual([
      { type: "text", text: "MSE là sai số " },
      { type: "cite", sid: 1 },
      { type: "text", text: ". Xong " },
      { type: "cite", sid: 2 },
    ]);
  });

  it("citedSids is unique and filtered", () => {
    expect(citedSids("[S1] a [S1] b [S3] [S7]", new Set([1, 3]))).toEqual([1, 3]);
  });
});

describe("makeSnippet", () => {
  it("cuts at a word boundary", () => {
    const s = makeSnippet("Hồi quy tuyến tính ".repeat(20), 50);
    expect(s.length).toBeLessThanOrEqual(50);
    expect(s.endsWith(" ")).toBe(false);
  });
});

describe("unitLabel & shortCiteLabel", () => {
  it("formats ranges", () => {
    expect(unitLabel("pdf", 2, 2)).toBe("Trang 2");
    expect(unitLabel("docx", 1, 3)).toBe("Mục 1–3");
  });

  it("shortens long DOCX section headings into compact badge labels", () => {
    expect(
      shortCiteLabel("Mục 3: Chẩn Đoán Kỹ Thuật: Nguyên Nhân Gốc Rễ Khiến Tính Năng Vẽ Cây Sơ Đồ Hoạt Động Kém"),
    ).toBe("Mục 3");
    expect(shortCiteLabel("Trang 12")).toBe("Trang 12");
    expect(shortCiteLabel("Chương mở đầu rất dài không có tiền tố", 4)).toBe("Mục 4");
  });
});

describe("prompt round-trip", () => {
  it("parseQaPrompt recovers passages and question", () => {
    const p = buildQaPrompt("MSE là gì?", [
      { sid: 1, label: "Trang 2", content: "MSE là sai số.\n\nDòng hai." },
      { sid: 2, label: "Trang 3", content: "Mạng nơ-ron." },
    ]);
    const parsed = parseQaPrompt(p);
    expect(parsed.question).toBe("MSE là gì?");
    expect(parsed.passages).toEqual([
      { sid: 1, label: "Trang 2", content: "MSE là sai số.\n\nDòng hai." },
      { sid: 2, label: "Trang 3", content: "Mạng nơ-ron." },
    ]);
  });
});

describe("buildDocumentStarterPrompts", () => {
  it("sanitizes DocBrain-ML highlights, skips noisy rows, truncates cleanly, and pads to 3 prompts", () => {
    const prompts = buildDocumentStarterPrompts({
      highlights: [
        { text: "||{}[]###$$$***&&&!!!", unitLabel: "Trang 1" }, // >30% symbols -> dropped
        { text: "Too short", unitLabel: "Trang 1" }, // <20 chars -> dropped
        { text: "Câu 3: Theo Luật An ninh mạng, hành vi nào sau đây bị nghiêm cấm tuyệt đối?", unitLabel: "Phần 1" }, // raw MCQ stem -> dropped
        {
          text: "Một quan hệ đạt dạng chuẩn 3NF khi đã đạt 2NF và mọi thuộc tính không khóa không phụ thuộc bắc cầu vào khóa chính.",
          unitLabel: "Mục 1",
        },
      ],
      isEnglish: false,
      fallbacks: ["Tóm tắt 3 ý chính dễ ra thi.", "Liệt kê các công thức trọng tâm."],
    });
    expect(prompts).toHaveLength(3);
    expect(prompts[0]).toContain("Mục 1");
    expect(prompts[0]).toContain("3NF");
    expect(prompts[0]).toContain("…");
    expect(prompts[1]).toBe("Tóm tắt 3 ý chính dễ ra thi.");
  });
});

