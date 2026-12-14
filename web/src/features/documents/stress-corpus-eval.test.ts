import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { parseDocx, parseMarkdownOrText, parsePdf, parsePptx } from "./parsing/parsers";
import { chunkUnits } from "./chunker";
import { analyzeDocumentProfile } from "@/features/study/doc-profile";
import { classifyDocumentText } from "@/features/classification/classifier";

const FIX = path.resolve(__dirname, "../../../tests/fixtures");

async function makeDocx(bodyXml: string): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
     <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
       <w:body>${bodyXml}</w:body>
     </w:document>`,
  );
  const buf = await zip.generateAsync({ type: "nodebuffer" });
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

async function makePptx(slides: { title: string; bullets: string[]; note?: string }[]): Promise<ArrayBuffer> {
  const zip = new JSZip();
  slides.forEach((s, idx) => {
    const n = idx + 1;
    const paras = [s.title, ...s.bullets]
      .map((line) => `<a:p><a:r><a:t>${line}</a:t></a:r></a:p>`)
      .join("");
    zip.file(`ppt/slides/slide${n}.xml`, `<p:sld xmlns:p="urn:p" xmlns:a="urn:a">${paras}</p:sld>`);
    if (s.note) {
      zip.file(
        `ppt/notesSlides/notesSlide${n}.xml`,
        `<p:notes xmlns:p="urn:p" xmlns:a="urn:a"><a:p><a:r><a:t>${s.note}</a:t></a:r></a:p></p:notes>`,
      );
    }
  });
  const buf = await zip.generateAsync({ type: "nodebuffer" });
  return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
}

function toAb(text: string): ArrayBuffer {
  const bytes = new TextEncoder().encode(text);
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

describe("Multi-Archetype 16-Scenario Real-World Stress Corpus", () => {
  it("S01–S05: handles messy exam formats (Strong+unbold, glued options, TOEIC abbreviations, essay-only, unanswered)", async () => {
    // S01: Word Strong style overridden by w:b val="0" + glued section heading + trailing points
    const s01 = await parseDocx(
      await makeDocx(`
        <w:p><w:r><w:rPr><w:rStyle w:val="Strong"/></w:rPr><w:t>Bài 4.</w:t></w:r></w:p>
        <w:p><w:r><w:t>Câu 1. Người điều khiển xe máy điện phải đội mũ bảo hiểm như thế nào?</w:t></w:r></w:p>
        <w:p><w:r><w:t>A. Không cần đội</w:t></w:r></w:p>
        <w:p><w:r><w:t>B. Chỉ đội trên quốc lộ</w:t></w:r></w:p>
        <w:p><w:r><w:rPr><w:rStyle w:val="Strong"/></w:rPr><w:t>C. Đội mũ bảo hiểm có cài quai đúng quy cách</w:t></w:r></w:p>
        <w:p><w:r><w:rPr><w:rStyle w:val="Strong"/><w:b w:val="0"/></w:rPr><w:t>D. Đường làng không cần đội</w:t></w:r></w:p>
        <w:p><w:r><w:t>Câu 2. Đâu là hành vi bị cấm?</w:t></w:r></w:p>
        <w:p><w:r><w:rPr><w:color w:val="EE0000"/></w:rPr><w:t>A. Phát tán mã độc</w:t></w:r><w:r><w:t>    B. Học trực tuyến</w:t></w:r></w:p>
        <w:p><w:r><w:t>C. Đọc báo điện tử    D. Tra cứu tài liệuIII. TỰ LUẬN</w:t></w:r></w:p>
        <w:p><w:r><w:t>Câu 1. Em sẽ làm gì để bảo vệ an ninh mạng tại địa phương? (3đ)</w:t></w:r></w:p>
        <w:p><w:r><w:t>Câu 2. Trình bày các biện pháp bảo mật tài khoản cá nhân. (3đ)</w:t></w:r></w:p>
        <w:p><w:r><w:t>- HẾT -</w:t></w:r></w:p>
      `),
      "De-cuong-GDQP-10.docx",
    );
    expect(s01.examBank?.mcqs).toHaveLength(2);
    expect(s01.examBank?.mcqs[0]!.sourceCorrectIndices).toEqual([2]); // D was unbolded via w:b val="0"!
    expect(s01.examBank?.mcqs[1]!.options[3]).toBe("Tra cứu tài liệu"); // "III. TỰ LUẬN" split cleanly!
    expect(s01.examBank?.essays).toHaveLength(2);
    expect(s01.examBank?.essays[1]!.prompt).not.toContain("HẾT");

    // S02: 100% unanswered exam (zero formatting marks)
    const s02 = await parseMarkdownOrText(
      toAb(
        [
          "ĐỀ THI THỬ CUỐI KỲ",
          "Câu 1: Giao thức nào hoạt động ở tầng Giao vận (Transport)?",
          "A. HTTP    B. TCP    C. IP    D. ARP",
          "Câu 2: Cổng mặc định của HTTPS là bao nhiêu?",
          "A. 80    B. 21    C. 443    D. 22",
          "Câu 3: Địa chỉ IPv4 có độ dài bao nhiêu bit?",
          "A. 16 bit    B. 32 bit    C. 64 bit    D. 128 bit",
        ].join("\n"),
      ),
      "de-thi-mang-may-tinh.txt",
    );
    expect(s02.examBank?.mcqs).toHaveLength(3);
    expect(s02.examBank?.unansweredCount).toBe(3);
    expect(analyzeDocumentProfile(s02.title, s02.units, s02.examBank).archetype).toBe("exam_questions");

    // S03: Glued options + Answer Key table at bottom
    const s03 = await parseMarkdownOrText(
      toAb(
        [
          "Câu 1: Hàm mất mát nào nhạy cảm với nhiễu ngoại lai?",
          "A. MAEB. MSEC. HuberD. Log-Cosh",
          "Câu 2: Thuật toán nào giảm chiều dữ liệu tuyến tính?",
          "A. PCAB. K-MeansC. DBSCAND. Random Forest",
          "Câu 3: Độ đo nào đánh giá phân loại mất cân bằng tốt nhất?",
          "A. AccuracyB. F1-ScoreC. R2D. MSE",
          "ĐÁP ÁN THAM KHẢO",
          "1.B | 2.A | 3.B",
        ].join("\n"),
      ),
      "trac-nghiem-ml.md",
    );
    expect(s03.examBank?.answeredCount).toBe(3);
    expect(s03.examBank?.mcqs[0]!.options).toEqual(["MAE", "MSE", "Huber", "Log-Cosh"]);
    expect(s03.examBank?.mcqs[0]!.sourceCorrectIndices).toEqual([1]);

    // S04: English TOEIC exam with abbreviations "U.S.A." that must NOT split options
    const s04 = await parseMarkdownOrText(
      toAb(
        [
          "ETS TOEIC READING PRACTICE TEST",
          "101. Our headquarters in the U.S.A. _____ a new sustainability policy next month.",
          "(A) launch    (B) will launch    (C) launching    (D) launched",
          "102. Ms. Patel requested that all expense reports be submitted _____ Friday afternoon.",
          "(A) by    (B) until    (C) during    (D) while",
          "103. The updated software is compatible _____ both macOS and Windows workstations.",
          "(A) to    (B) with    (C) for    (D) at",
        ].join("\n"),
      ),
      "TOEIC_Part5_Practice.txt",
    );
    const p04 = analyzeDocumentProfile(s04.title, s04.units, s04.examBank);
    expect(p04.language).toBe("en");
    expect(p04.archetype).toBe("exam_questions");
    expect(s04.examBank?.mcqs).toHaveLength(3);
    expect(s04.examBank?.mcqs[0]!.question).toContain("U.S.A.");
    expect(s04.examBank?.mcqs[0]!.options).toHaveLength(4);

    // S05: Essay-only university exam
    const s05 = await parseMarkdownOrText(
      toAb(
        [
          "ĐỀ THI TỰ LUẬN MÔN TRIẾT HỌC",
          "PHẦN TỰ LUẬN",
          "Câu 1 (4,0 điểm): Phân tích mối quan hệ biện chứng giữa vật chất và ý thức.",
          "Câu 2 (3,0 điểm): Trình bày nội dung quy luật lượng - chất và rút ra ý nghĩa phương pháp luận.",
          "Câu 3 (3,0 điểm): Liên hệ thực tiễn việc vận dụng nguyên tắc khách quan trong học tập của sinh viên.",
        ].join("\n\n"),
      ),
      "De-tu-luan-Triet-hoc.md",
    );
    expect(s05.examBank?.mcqs).toHaveLength(0);
    expect(s05.examBank?.essays).toHaveLength(3);
    expect(analyzeDocumentProfile(s05.title, s05.units, s05.examBank).archetype).toBe("exam_questions");
  });

  it("S06–S16: accurately profiles & classifies administrative guides, contracts, PPTX slides, STEM code/finance, textbooks, NFD notes, open-domain docs, scanned PDFs, long walls of text, and spam noise", async () => {
    // S06: Administrative student guide ("HƯỚNG DẪN CẬP NHẬT THÔNG TIN CƠ SỞ")
    const s06Text =
      "HƯỚNG DẪN CẬP NHẬT THÔNG TIN CƠ SỞ SINH VIÊN. Bước 1: Đăng nhập hệ thống cổng thông tin đào tạo. Bước 2: Kê khai hồ sơ sinh viên, địa chỉ thường trú và biểu mẫu xác nhận của phòng công tác sinh viên.";
    const cls06 = classifyDocumentText("HƯỚNG DẪN CẬP NHẬT THÔNG TIN CƠ SỞ.pdf", s06Text);
    expect(cls06.category).toBe("hanh-chinh");
    expect(cls06.isNoise).toBe(false);
    expect(analyzeDocumentProfile("HƯỚNG DẪN CẬP NHẬT THÔNG TIN CƠ SỞ", [{ index: 1, label: "Trang 1", text: s06Text }]).archetype).toBe("policy_handbook");

    // S07: Legal contract (with realistic dotted fill-in signature lines "..................." that must NEVER trigger noise!)
    const s07Text =
      "HỢP ĐỒNG DỊCH VỤ PHẦN MỀM. Họ và tên Bên A: .............................. Điều 1: Quyền lợi và nghĩa vụ của Bên A và Bên B. Điều 2: Điều khoản thanh toán, bảo mật thông tin và bồi thường thiệt hại khi chấm dứt hợp đồng.";
    const cls07 = classifyDocumentText("Hop-dong-dich-vu.docx", s07Text);
    expect(cls07.category).toBe("xa-hoi");
    expect(cls07.isNoise).toBe(false);
    expect(analyzeDocumentProfile("Hop-dong-dich-vu", [{ index: 1, label: "Mục 1", text: s07Text }]).archetype).toBe("policy_handbook");

    // S08: Multi-slide PowerPoint (.pptx) with speaker notes
    const s08 = await parsePptx(
      await makePptx([
        { title: "Chương 1: Kiến trúc Microservices", bullets: ["Tách dịch vụ độc lập", "Giao tiếp qua API Gateway"], note: "Nhấn mạnh ưu nhược điểm" },
        { title: "Slide 2: Cơ sở dữ liệu phân tán", bullets: ["Định lý CAP", "Eventual Consistency"] },
        { title: "Slide 3: Giám sát hệ thống", bullets: ["Distributed Tracing", "Circuit Breaker"] },
      ]),
      "Bai-giang-Kien-truc-phan-mem.pptx",
    );
    expect(s08.units).toHaveLength(3);
    expect(s08.units[0]!.text).toContain("Ghi chú slide: Nhấn mạnh ưu nhược điểm");
    expect(analyzeDocumentProfile(s08.title, s08.units).archetype).toBe("lecture_slides");

    // S09: English TypeScript Technical Code
    const s09Text =
      "export interface CachePort { get(k: string): Promise<string | null>; } export async function withCache(port: CachePort, key: string) { const hit = await port.get(key); if (hit) return hit; const val = await fetch(key); return val.text(); }";
    const p09 = analyzeDocumentProfile("TypeScript_Caching_Architecture.md", [{ index: 1, label: "Section 1", text: s09Text }]);
    expect(p09.language).toBe("en");
    expect(p09.archetype).toBe("stem_technical");

    // S10: Quantitative Finance Formulas
    const s10Text =
      "Đánh giá dự án đầu tư bằng NPV và IRR: Công thức NPV = ∑ CF_t / (1 + WACC)^t - C_0. Khi NPV > 0 và hệ số chiết khấu WACC < IRR thì phương trình dòng tiền đạt hiệu quả tài chính.";
    const p10 = analyzeDocumentProfile("Tai-chinh-doanh-nghiep.pdf", [{ index: 1, label: "Trang 1", text: s10Text }]);
    expect(p10.archetype).toBe("stem_technical");
    expect(classifyDocumentText("Tai-chinh-doanh-nghiep.pdf", s10Text).category).toBe("kinh-te");

    // S11: Real Vietnamese Textbook PDF fixture
    const pdfData = new Uint8Array(fs.readFileSync(path.join(FIX, "hoc-may-vi.pdf")));
    const s11 = await parsePdf(pdfData, "hoc-may-vi.pdf");
    expect(s11.warnings).toEqual([]);
    expect(classifyDocumentText(s11.title, s11.units.map((u) => u.text).join("\n")).category).toBe("cntt");

    // S12: Decomposed NFD Unicode + Short Study Notes
    const nfdRaw = "Ghi chú nhanh về đạo hàm và tiếp tuyến của hàm số bậc hai tại một điểm.".normalize("NFD");
    const s12 = await parseMarkdownOrText(toAb(nfdRaw), "ghi-chu-toan.txt");
    expect(s12.units[0]!.text).toBe(s12.units[0]!.text.normalize("NFC"));
    expect(analyzeDocumentProfile(s12.title, s12.units).archetype).toBe("study_notes");

    // S13: Open-Domain Non-University Document (Culinary / Nutrition handbook)
    const s13Text =
      "Cẩm nang Dinh dưỡng Thể thao. Chương 1: Nguyên lý cân bằng năng lượng Calo và phân bổ Macro Protein, Carbohydrate, Lipid cho vận động viên chạy bền.";
    const cls13 = classifyDocumentText("Cam-nang-Dinh-duong-The-thao.docx", s13Text);
    expect(cls13.isNoise).toBe(false);
    expect(cls13.category).not.toBe("khac");

    // S14: Scanned Image-Only PDF -> graceful warning, zero crash
    const scanData = new Uint8Array(fs.readFileSync(path.join(FIX, "scanned-like.pdf")));
    const s14 = await parsePdf(scanData, "scanned-like.pdf");
    expect(s14.warnings).toContain("no_text");

    // S15: Pathological 12,000-char unheaded wall of text + 90-char filename -> splits & chunks cleanly
    const wall = Array.from({ length: 120 }, (_, i) => `Đoạn nghiên cứu thực nghiệm số ${i + 1} về hệ thống phân tán hiệu năng cao.`).join("\n\n");
    const s15 = await parseMarkdownOrText(
      toAb(wall),
      "Tai-lieu-nghien-cuu-kien-truc-he-thong-phan-tan-sieu-dai-khong-co-tieu-de-chuong-muc-2026.txt",
    );
    expect(s15.units.length).toBeGreaterThanOrEqual(2);
    const chunks15 = await chunkUnits(s15.units, { documentId: "doc-15", userId: "u-1" });
    expect(chunks15.length).toBeGreaterThanOrEqual(4);

    // S16: True Gibberish / Spam -> strictly isolated into `khac` with `isNoise: true`
    const cls16 = classifyDocumentText("nhap-linh-tinh.txt", "asdf qwerty haha hihi bla bla đi chợ mua trà sữa linh tinh");
    expect(cls16.category).toBe("khac");
    expect(cls16.isNoise).toBe(true);
  });
});
