import { describe, expect, it } from "vitest";
import fs from "node:fs";
import JSZip from "jszip";
import { parseDocx } from "./parsers";
import { extractExamBankFromPlainUnits } from "./exam-parser";
import { analyzeDocumentProfile } from "@/features/study/doc-profile";
import { classifyDocumentText } from "@/features/classification/classifier";

async function buildTestDocxBuffer(documentXmlBody: string): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
     <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
       <w:body>${documentXmlBody}</w:body>
     </w:document>`,
  );
  const buf = await zip.generateAsync({ type: "nodebuffer" });
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

describe("OpenXML format-aware exam parser & 3-axis profiler", () => {
  it("preserves tabs, avoids bold option prefix traps, detects multi-red answers, unlettered options, and essays", async () => {
    const xml = `
      <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>BÀI 4: TRẬT TỰ AN TOÀN GIAO THÔNG ĐƯỜNG BỘ</w:t></w:r></w:p>
      <w:p><w:r><w:t>Câu 1. Người đủ bao nhiêu tuổi trở lên bị xử phạt vi phạm hành chính về mọi vi phạm hành chính do mình gây ra?</w:t></w:r></w:p>
      <w:p>
        <w:r><w:t>A. 14 tuổi</w:t><w:tab/><w:t>B. 16 tuổi</w:t><w:tab/><w:t>C. 18 tuổi</w:t><w:tab/><w:t>D. 20 tuổi</w:t></w:r>
      </w:p>

      <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>BÀI 5: BẢO VỆ AN NINH QUỐC GIA</w:t></w:r></w:p>
      <w:p><w:r><w:t>Câu 1. Mục tiêu trọng yếu của bảo vệ an ninh quốc gia là gì?</w:t></w:r></w:p>
      <w:p><w:r><w:t>A. Phát triển du lịch</w:t></w:r></w:p>
      <w:p><w:r><w:t>B. Mở rộng thương mại</w:t></w:r></w:p>
      <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>C. Bảo vệ chế độ chính trị và an ninh chính trị nội bộ</w:t></w:r></w:p>
      <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>D. </w:t></w:r><w:r><w:t>Tăng xuất khẩu nông sản</w:t></w:r></w:p>

      <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>BÀI 6: LUẬT AN NINH MẠNG</w:t></w:r></w:p>
      <w:p><w:r><w:t>Câu 1. Hành vi nào bị nghiêm cấm trên không gian mạng? (chọn các phương án đúng)</w:t></w:r></w:p>
      <w:p><w:r><w:t>A. Học trực tuyến qua cổng trường</w:t></w:r></w:p>
      <w:p><w:r><w:t>B. Tra cứu văn bản pháp luật</w:t></w:r></w:p>
      <w:p><w:r><w:rPr><w:color w:val="EE0000"/></w:rPr><w:t>C. Phát tán mã độc gây hại hệ thống thông tin</w:t></w:r></w:p>
      <w:p><w:r><w:rPr><w:color w:val="EE0000"/></w:rPr><w:t>D. Chiếm đoạt tài khoản mạng xã hội của người khác</w:t></w:r></w:p>

      <w:p><w:r><w:t>Câu 2. Khi nhận tin nhắn mạo danh người thân hỏi vay tiền gấp, em cần làm gì?</w:t></w:r></w:p>
      <w:p><w:r><w:t>Chuyển tiền ngay lập tức.</w:t></w:r></w:p>
      <w:p><w:r><w:rPr><w:color w:val="EE0000"/></w:rPr><w:t>B. Gọi điện thoại trực tiếp qua số sim để xác minh.</w:t></w:r></w:p>
      <w:p><w:r><w:t>Nhắn tin hỏi lại trên khung chat đó.</w:t></w:r></w:p>
      <w:p><w:r><w:t>Đăng bài công khai số tài khoản lên mạng.</w:t></w:r></w:p>

      <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>PHẦN II. TỰ LUẬN</w:t></w:r></w:p>
      <w:p><w:r><w:t>Câu 1 (3đ): Em hãy nêu trách nhiệm của học sinh trong việc bảo vệ an ninh mạng hiện nay.</w:t></w:r></w:p>
    `;

    const ab = await buildTestDocxBuffer(xml);
    const parsed = await parseDocx(ab, "DE CUONG CUOI HKI QP10 26-27.docx");

    // 1. Reader text does not glue tab-separated options and does not promote bold "C." / "D." into fake sections
    expect(parsed.units.length).toBe(4);
    expect(parsed.units[0]!.text).toContain("A. 14 tuổi B. 16 tuổi C. 18 tuổi D. 20 tuổi");

    // 2. Exam bank extraction
    const bank = parsed.examBank!;
    expect(bank).toBeDefined();
    expect(bank.mcqs).toHaveLength(4);
    expect(bank.essays).toHaveLength(1);

    // Bài 4 Câu 1: unanswered, 4 options cleanly split
    expect(bank.mcqs[0]!.options).toEqual(["14 tuổi", "16 tuổi", "18 tuổi", "20 tuổi"]);
    expect(bank.mcqs[0]!.sourceCorrectIndices).toBeUndefined();
    expect(bank.mcqs[0]!.displayLabel).toBe("BÀI 4 · Câu 1");

    // Bài 5 Câu 1: Option C body is bold; Option D only had bold "D. " prefix -> must select [2] ONLY
    expect(bank.mcqs[1]!.sourceCorrectIndices).toEqual([2]);
    expect(bank.mcqs[1]!.sourceSignal).toBe("bold");

    // Bài 6 Câu 1: Multi-answer red (#EE0000) -> [2, 3]
    expect(bank.mcqs[2]!.sourceCorrectIndices).toEqual([2, 3]);
    expect(bank.mcqs[2]!.sourceSignal).toBe("color");

    // Bài 6 Câu 2: Unlettered options A/C/D + red B. -> all 4 options recovered, [1] marked
    expect(bank.mcqs[3]!.options).toHaveLength(4);
    expect(bank.mcqs[3]!.sourceCorrectIndices).toEqual([1]);

    // Essay question
    expect(bank.essays[0]!.points).toBe("3đ");
    expect(bank.essays[0]!.prompt).toContain("trách nhiệm của học sinh");

    // 3-Axis Profile & Classifier
    const profile = analyzeDocumentProfile(parsed.title, parsed.units, parsed.examBank);
    expect(profile.archetype).toBe("exam_questions");
    expect(profile.language).toBe("vi");
    expect(profile.hasSourceAnswers).toBe(true);

    const cls = classifyDocumentText(parsed.title, parsed.units.map((u) => u.text).join("\n"));
    expect(cls.category).toBe("quoc-phong");
    expect(cls.isNoise).toBe(false);
  });

  it("extracts glued plain-text options and trailing answer key tables", () => {
    const bank = extractExamBankFromPlainUnits([
      {
        index: 1,
        label: "Trang 1",
        text: [
          "Câu 1: Thủ đô của Việt Nam là gì?",
          "A. HuếB. Đà NẵngC. Hà NộiD. Cần Thơ",
          "Câu 2: Sông nào chảy qua Hà Nội?",
          "A. Sông Hồng    B. Sông Hương    C. Sông Hàn    D. Sông Tiền",
          "Câu 3: Đâu là thành phố trực thuộc trung ương?",
          "A. Hải Phòng    B. Hội An    C. Sa Pa    D. Đà Lạt",
          "BẢNG ĐÁP ÁN",
          "1.C  2-A  3:A",
        ].join("\n"),
      },
    ]);
    expect(bank).toBeDefined();
    expect(bank!.mcqs).toHaveLength(3);
    expect(bank!.mcqs[0]!.options).toEqual(["Huế", "Đà Nẵng", "Hà Nội", "Cần Thơ"]);
    expect(bank!.mcqs[0]!.sourceCorrectIndices).toEqual([2]);
    expect(bank!.mcqs[1]!.sourceCorrectIndices).toEqual([0]);
    expect(bank!.mcqs[2]!.sourceCorrectIndices).toEqual([0]);
  });

  const realExamPath = process.env.REAL_EXAM_DOCX;
  it.skipIf(!realExamPath || !fs.existsSync(realExamPath))("inspects real-world exam DOCX when REAL_EXAM_DOCX is set", async () => {
    const buf = fs.readFileSync(realExamPath!);
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    const parsed = await parseDocx(ab, "DE CUONG CUOI HKI QP10 26-27.docx");
    const bank = parsed.examBank!;
    expect(bank).toBeDefined();
    expect(parsed.units.length).toBe(5);
    expect(bank.mcqs.length).toBe(55);
    expect(bank.essays.length).toBe(4);
  });
});
