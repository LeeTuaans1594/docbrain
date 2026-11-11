import { describe, expect, it } from "vitest";
import { classifyDocumentText } from "./classifier";

describe("F17 / ML04 classifyDocumentText across all 6 domains", () => {
  it("classifies mathematics textbook into `toan`", () => {
    const res = classifyDocumentText(
      "Giao-trinh-Giai-tich-va-Dai-so-tuyen-tinh.pdf",
      "Chương 1: Giới hạn, đạo hàm và tích phân của hàm số một biến. Định lý Newton-Leibniz, ma trận và không gian vectơ.",
    );
    expect(res.category).toBe("toan");
    expect(res.isNoise).toBe(false);
    expect(res.confidence).toBeGreaterThanOrEqual(0.75);
  });

  it("classifies software & AI architecture documents into `cntt`", () => {
    const res = classifyDocumentText(
      "Phân Tích Dự Án NeuroVault",
      "Báo cáo kiến trúc hệ thống, cơ sở dữ liệu vector embedding, thuật toán tìm kiếm RAG và mô hình ngôn ngữ.",
    );
    expect(res.category).toBe("cntt");
    expect(res.isNoise).toBe(false);
  });

  it("classifies economics & finance documents into `kinh-te`", () => {
    const res = classifyDocumentText(
      "Kinh-te-vi-mo-va-Tai-chinh-doanh-nghiep.docx",
      "Phân tích quy luật cung cầu trên thị trường, chỉ số GDP, lạm phát, lãi suất ngân hàng và quản trị kinh doanh.",
    );
    expect(res.category).toBe("kinh-te");
    expect(res.isNoise).toBe(false);
  });

  it("classifies natural sciences & physics/biology documents into `khoa-hoc`", () => {
    const res = classifyDocumentText(
      "Sinh-hoc-phan-tu-va-Hoa-hoc.pdf",
      "Cấu trúc tế bào, di truyền học phân tử, phản ứng hóa học và định luật nhiệt động lực học trong vật lý.",
    );
    expect(res.category).toBe("khoa-hoc");
    expect(res.isNoise).toBe(false);
  });

  it("classifies law & social sciences documents into `xa-hoi`", () => {
    const res = classifyDocumentText(
      "Dai-cuong-Phap-luat-va-Triet-hoc.docx",
      "Hiến pháp, bộ luật dân sự, quyền dân sự, lịch sử văn minh và các học thuyết triết học xã hội học.",
    );
    expect(res.category).toBe("xa-hoi");
    expect(res.isNoise).toBe(false);
  });

  it("isolates gibberish / random non-academic text into `khac` (Ngoài chuyên ngành) with isNoise=true", () => {
    const res = classifyDocumentText(
      "ghi-chu-tu-do.pdf",
      "haha hihi bla bla hôm nay đi chơi uống trà sữa vui quá không có gì hết asdf qwerty",
    );
    expect(res.category).toBe("khac");
    expect(res.isNoise).toBe(true);
  });
});
