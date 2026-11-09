import { describe, expect, it } from "vitest";
import { classifyDocumentText } from "./classifier";

describe("F17 / ML04 classifyDocumentText", () => {
  it("classifies mathematics textbook into `toan`", () => {
    const res = classifyDocumentText(
      "Giao-trinh-Giai-tich-1.pdf",
      "Chương 1: Giới hạn, đạo hàm và tích phân của hàm số một biến. Định lý giá trị trung bình và ma trận đại số tuyến tính.",
    );
    expect(res.category).toBe("toan");
    expect(res.isNoise).toBe(false);
    expect(res.confidence).toBeGreaterThanOrEqual(0.75);
    expect(res.matchedTerms.length).toBeGreaterThan(0);
  });

  it("classifies AI / software architecture documents into `cntt`", () => {
    const res = classifyDocumentText(
      "Phân Tích Dự Án NeuroVault",
      "Báo cáo kiến trúc hệ thống, cơ sở dữ liệu vector embedding, thuật toán tìm kiếm RAG và mô hình ngôn ngữ.",
    );
    expect(res.category).toBe("cntt");
    expect(res.isNoise).toBe(false);
  });

  it("isolates gibberish / random non-academic text into `khac` with isNoise=true", () => {
    const res = classifyDocumentText(
      "file-tam-bay-test123.pdf",
      "haha hihi bla bla hôm nay đi chơi uống trà sữa vui quá không có gì hết asdf",
    );
    expect(res.category).toBe("khac");
    expect(res.isNoise).toBe(true);
  });
});

