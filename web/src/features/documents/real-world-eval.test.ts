import { describe, expect, it } from "vitest";
import { isNotFoundAnswer, makeSnippet, plainifyAnswer } from "@/features/chat/citations";
import { questionLanguage } from "@/features/chat/prompts";
import { dropTitleOnlyUnit, splitMarkdownText } from "@/features/documents/parsing/parsers";
import { chunkUnits } from "@/features/documents/chunker";
import { classifyDocumentText } from "@/features/classification/classifier";

/** Regressions found by the live real-world evaluation (docs/evaluation/E01_REAL_WORLD_EVAL.md). */
describe("E01 real-world evaluation fixes", () => {
  it("prefixes chunks with the section heading but keeps snippets inside the unit body", async () => {
    const [c] = await chunkUnits(
      [{ index: 8, label: "Mục 8: Các ảnh hưởng tích cực", text: "Tiền lương danh nghĩa chậm điều chỉnh." }],
      { documentId: "d", userId: "u" },
    );
    expect(c.content.startsWith("§ Các ảnh hưởng tích cực\n\n")).toBe(true);
    expect(makeSnippet(c.content)).toBe("Tiền lương danh nghĩa chậm điều chỉnh.");
    const [p] = await chunkUnits([{ index: 2, label: "Trang 2", text: "Nội dung trang." }], { documentId: "d", userId: "u" });
    expect(p.content).toBe("Nội dung trang.");
  });

  it("drops a leading title-only unit and renumbers labels", () => {
    const out = dropTitleOnlyUnit([
      { index: 1, label: "Phần 1", text: "Lạm phát" },
      { index: 2, label: "Mục 2: Giới thiệu", text: "Lạm phát là sự tăng mức giá chung." },
    ]);
    expect(out).toEqual([{ index: 1, label: "Mục 1: Giới thiệu", text: "Lạm phát là sự tăng mức giá chung." }]);
  });

  it("detects numbered headings in plain .txt notes, but not short lists", () => {
    const body = "Noi dung giai thich kha dai ve khai niem nay. ".repeat(6);
    const units = splitMarkdownText(`DAO HAM\n\n1. Gioi thieu\n${body}\n\n2. Dinh nghia\n${body}\n\n3. Vi du\n${body}`);
    expect(units.map((u) => u.label)).toEqual(["Phần 1", "Mục 2: 1. Gioi thieu", "Mục 3: 2. Dinh nghia", "Mục 4: 3. Vi du"]);
    const list = splitMarkdownText("Viec can lam:\n1. Mua sach\n2. Hoc bai\n3. Ngu som");
    expect(list).toHaveLength(1);
  });

  it("detects the answer language (English vs Vietnamese incl. no-diacritic)", () => {
    expect(questionLanguage("What is the typical photosynthetic efficiency of plants?")).toBe("English");
    expect(questionLanguage("Who first drew demand curves?")).toBe("English");
    expect(questionLanguage("lam phat co anh huong tich cuc gi")).toBe("tiếng Việt");
    expect(questionLanguage("phuong trinh tiep tuyen cua do thi ham so tai diem A la gi")).toBe("tiếng Việt");
    expect(questionLanguage("bo khung te bao gom nhung thanh phan nao")).toBe("tiếng Việt");
    expect(questionLanguage("Lạm phát là gì?")).toBe("tiếng Việt");
  });

  it("strips Markdown and LaTeX leftovers from answers", () => {
    expect(plainifyAnswer("* **Hệ số góc** là $\\beta_1$ [S1]")).toBe("• Hệ số góc là β_1 [S1]");
  });

  it("recognises NOT_FOUND even with stray citations", () => {
    expect(isNotFoundAnswer("NOT_FOUND [S1]")).toBe(true);
    expect(isNotFoundAnswer("NOT_FOUND")).toBe(true);
    expect(isNotFoundAnswer("RuBisCO bắt giữ CO2 [S2]")).toBe(false);
  });

  it("does not let one repeated generic keyword decide a core field with high confidence", () => {
    const gym = classifyDocumentText(
      "the-hinh-lich-su",
      "Thể hình là việc sử dụng các bài tập tăng cường sức đề kháng để phát triển cơ bắp. Lịch sử ban đầu: truyền thống nâng đá ở Ai Cập. Lịch sử thể hình những năm 1950. Lịch sử các cuộc thi vóc dáng và vận động viên.",
    );
    expect(gym.category === "xa-hoi" ? gym.confidence : 0).toBeLessThan(0.7);
  });
});

