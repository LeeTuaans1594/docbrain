import JSZip from "jszip";
import { describe, expect, it } from "vitest";
import { convertLegacyTcvn3IfDetected } from "@/lib/text-normalize";
import { parseDocx, parseMarkdownOrText, parsePptx } from "./parsing/parsers";

async function makeDocxBuffer(documentXml: string): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  zip.file("word/document.xml", documentXml);
  return zip.generateAsync({ type: "arraybuffer" });
}

describe("Wild & Nightmare Real-World Document Corpus Stress Tests", () => {
  it("1. Mixed DOCX Answer Markers: extracts prefix-only bold `B.`, dark red `#C00000`, yellow highlight, underline `D.`, and themeColor", async () => {
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>Câu 1: Giao thức nào ở tầng Giao vận đảm bảo truyền tin cậy?</w:t></w:r></w:p>
    <w:p>
      <w:r><w:t>A. UDP</w:t></w:r><w:r><w:tab/></w:r>
      <w:r><w:rPr><w:b/></w:rPr><w:t>B.</w:t></w:r><w:r><w:t> Giao thức hướng kết nối TCP</w:t></w:r><w:r><w:tab/></w:r>
      <w:r><w:t>C. IP</w:t></w:r><w:r><w:tab/></w:r>
      <w:r><w:t>D. ARP</w:t></w:r>
    </w:p>
    <w:p><w:r><w:t>Câu 2: Cổng mặc định của HTTPS là bao nhiêu?</w:t></w:r></w:p>
    <w:p>
      <w:r><w:t>A. 80</w:t></w:r><w:r><w:tab/></w:r>
      <w:r><w:t>B. 22</w:t></w:r><w:r><w:tab/></w:r>
      <w:r><w:rPr><w:color w:val="C00000"/></w:rPr><w:t>C. 443</w:t></w:r><w:r><w:tab/></w:r>
      <w:r><w:t>D. 8080</w:t></w:r>
    </w:p>
    <w:p><w:r><w:t>Câu 3: Độ phức tạp tìm kiếm nhị phân trên mảng đã sắp xếp?</w:t></w:r></w:p>
    <w:p><w:r><w:rPr><w:highlight w:val="yellow"/></w:rPr><w:t>A. O(log n)</w:t></w:r></w:p>
    <w:p><w:r><w:t>B. O(n)</w:t></w:r></w:p>
    <w:p><w:r><w:t>C. O(n log n)</w:t></w:r></w:p>
    <w:p><w:r><w:t>D. O(n^2)</w:t></w:r></w:p>
    <w:p><w:r><w:t>Câu 4: Ràng buộc đảm bảo khóa ngoại tồn tại ở bảng tham chiếu?</w:t></w:r></w:p>
    <w:p>
      <w:r><w:t>A. Thực thể</w:t></w:r><w:r><w:tab/></w:r>
      <w:r><w:t>B. Miền giá trị</w:t></w:r><w:r><w:tab/></w:r>
      <w:r><w:t>C. Duy nhất</w:t></w:r><w:r><w:tab/></w:r>
      <w:r><w:rPr><w:u w:val="single"/></w:rPr><w:t>D.</w:t></w:r><w:r><w:t> Toàn vẹn tham chiếu</w:t></w:r>
    </w:p>
    <w:p><w:r><w:t>Câu 5: Điều kiện đạt dạng chuẩn 3NF?</w:t></w:r></w:p>
    <w:p><w:r><w:t>A. Cho phép đa trị</w:t></w:r></w:p>
    <w:p><w:r><w:rPr><w:color w:val="2F5597" w:themeColor="accent1"/></w:rPr><w:t>B. Không có phụ thuộc bắc cầu vào khóa chính</w:t></w:r></w:p>
    <w:p><w:r><w:t>C. Không cần khóa</w:t></w:r></w:p>
    <w:p><w:r><w:t>D. Gộp mọi bảng</w:t></w:r></w:p>
  </w:body>
</w:document>`;
    const buf = await makeDocxBuffer(xml);
    const parsed = await parseDocx(buf, "mixed_markers.docx");
    expect(parsed.examBank?.mcqs).toHaveLength(5);
    expect(parsed.examBank?.mcqs.map((m) => m.sourceCorrectIndices)).toEqual([[1], [2], [0], [3], [1]]);
  });

  it("2. Math OMML `<m:oMath>` + Embedded Formula Image + Table DOCX: preserves equations and table pipe delimiters", async () => {
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">
  <w:body>
    <w:p>
      <w:r><w:t>Câu 1: Cho hàm mất mát </w:t></w:r>
      <m:oMath>
        <m:r><m:t>MSE = </m:t></m:r>
        <m:f><m:num><m:r><m:t>1</m:t></m:r></m:num><m:den><m:r><m:t>n</m:t></m:r></m:den></m:f>
        <m:sSup><m:e><m:r><m:t>(y - y_hat)</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup>
      </m:oMath>
      <w:r><w:drawing><w:inline/></w:drawing></w:r>
    </w:p>
    <w:tbl>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Nhị thức B(n, p)</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><m:oMath><m:r><m:t>n * p</m:t></m:r></m:oMath></w:p></w:tc>
      </w:tr>
    </w:tbl>
  </w:body>
</w:document>`;
    const buf = await makeDocxBuffer(xml);
    const parsed = await parseDocx(buf, "math_omath.docx");
    const fullText = parsed.units.map((u) => u.text).join("\n");
    expect(fullText).toContain("MSE = (1)/(n)(y - y_hat)^2");
    expect(fullText).toContain("[Hình/Công thức]");
    expect(fullText).toContain("Nhị thức B(n, p) | n * p");
  });

  it("3. Unordered Lecture Slides PPTX: sorts shapes top-to-bottom, reads SmartArt, and strips repeated footers", async () => {
    const zip = new JSZip();
    for (let i = 1; i <= 6; i++) {
      zip.file(
        `ppt/slides/slide${i}.xml`,
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
       xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree>
    <p:sp>
      <p:spPr><a:xfrm><a:off x="400000" y="6400000"/></a:xfrm></p:spPr>
      <p:txBody><a:p><a:r><a:t>Học phần Cơ sở dữ liệu · Footer lặp lại mọi trang</a:t></a:r></a:p></p:txBody>
    </p:sp>
    <p:sp>
      <p:spPr><a:xfrm><a:off x="8000000" y="6450000"/></a:xfrm></p:spPr>
      <p:txBody><a:p><a:r><a:t>${i}/6</a:t></a:r></a:p></p:txBody>
    </p:sp>
    <p:sp>
      <p:spPr><a:xfrm><a:off x="450000" y="2100000"/></a:xfrm></p:spPr>
      <p:txBody><a:p><a:r><a:t>Nội dung bài giảng trọng tâm số ${i} về chỉ mục B+ Tree.</a:t></a:r></a:p></p:txBody>
    </p:sp>
    <p:sp>
      <p:nvSpPr><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr>
      <p:spPr><a:xfrm><a:off x="450000" y="420000"/></a:xfrm></p:spPr>
      <p:txBody><a:p><a:r><a:t>Chủ đề ${i}: Tối ưu truy vấn</a:t></a:r></a:p></p:txBody>
    </p:sp>
  </p:spTree></p:cSld>
</p:sld>`,
      );
    }
    zip.file(
      "ppt/slides/_rels/slide1.xml.rels",
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Target="../diagrams/data1.xml"/></Relationships>`,
    );
    zip.file(
      "ppt/diagrams/data1.xml",
      `<dgm:dataModel xmlns:dgm="http://schemas.openxmlformats.org/drawingml/2006/diagram" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><dgm:pt><dgm:t><a:p><a:r><a:t>Kiến trúc 3 mức ANSI-SPARC</a:t></a:r></a:p></dgm:t></dgm:pt></dgm:dataModel>`,
    );

    const buf = await zip.generateAsync({ type: "arraybuffer" });
    const parsed = await parsePptx(buf, "csdl_slides.pptx");
    expect(parsed.units).toHaveLength(6);
    expect(parsed.units[0]?.label).toBe("Slide 1: Chủ đề 1: Tối ưu truy vấn");
    expect(parsed.units[0]?.text).toContain("Kiến trúc 3 mức ANSI-SPARC");
    expect(parsed.units[0]?.text).not.toContain("Footer lặp lại mọi trang");
    expect(parsed.units[0]?.text).not.toContain("1/6");
  });

  it("4. Legacy Vietnamese TCVN3 (`.VnTime`) Auto-Recovery: converts 8-bit TCVN3 exam to clean Unicode NFC without touching modern Unicode", async () => {
    const tcvn3 = [
      "TR¦êNG §¹I HäC C«NG NGHÖ TH«NG TIN",
      "§Ò c­¬ng «n tËp m«n Ph¸p luËt ®¹i c­¬ng",
      "",
      "C©u 1: Ng­êi tõ ®ñ bao nhiªu tuæi ph¶i chÞu tr¸ch nhiÖm h×nh sù vÒ mäi téi ph¹m?",
      "A. §ñ 14 tuæi",
      "B. §ñ 16 tuæi",
      "C. §ñ 18 tuæi",
      "D. §ñ 20 tuæi",
      "",
      "C©u 2: C«ng d©n nam ®ñ bao nhiªu tuæi ph¶i ®¨ng ký nghÜa vô qu©n sù lÇn ®Çu?",
      "A. 15 tuæi",
      "B. 17 tuæi",
      "C. 19 tuæi",
      "D. 21 tuæi",
      "",
      "C©u 3: C«ng d©n cã quyÒn vµ nghÜa vô häc tËp theo quy ®Þnh cña HiÕn ph¸p kh«ng?",
      "A. Cã quyÒn vµ nghÜa vô",
      "B. Kh«ng quy ®Þnh",
      "C. ChØ cã quyÒn",
      "D. ChØ cã nghÜa vô",
    ].join("\n");
    const enc = new TextEncoder().encode(tcvn3);
    const parsed = await parseMarkdownOrText(enc.buffer, "phap_luat_tcvn3.txt");
    expect(parsed.units[0]?.text).toContain("Đề cương ôn tập môn Pháp luật đại cương");
    expect(parsed.examBank?.mcqs[0]?.question).toContain("Người từ đủ bao nhiêu tuổi");
    expect(parsed.examBank?.mcqs[0]?.options[1]).toBe("Đủ 16 tuổi");

    // Verify normal Unicode Vietnamese is 100% untouched
    const modern = "Trường Đại học Công nghệ Thông tin và Truyền thông Việt - Hàn (VKU)";
    expect(convertLegacyTcvn3IfDetected(modern)).toBe(modern);
  });

  it("5. Combined Red #EE0000 Multi-Select Đúng–Sai + `<m:oMath>` + Embedded Diagram Placeholder DOCX", async () => {
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">
  <w:body>
    <w:p><w:r><w:rPr><w:b/></w:rPr><w:t>II. CÂU HỎI ĐÚNG - SAI</w:t></w:r></w:p>
    <w:p>
      <w:r><w:t>Câu 1: Cho đồ thị hàm số như </w:t></w:r>
      <w:r><w:drawing><w:inline/></w:drawing></w:r>
      <w:r><w:t> và biểu thức </w:t></w:r>
      <m:oMath><m:r><m:t>f(x) = </m:t></m:r><m:sSup><m:e><m:r><m:t>x</m:t></m:r></m:e><m:sup><m:r><m:t>2</m:t></m:r></m:sup></m:sSup></m:oMath>
    </w:p>
    <w:p><w:r><w:rPr><w:color w:val="EE0000"/></w:rPr><w:t>A. Hàm số đồng biến trên (0, +∞)</w:t></w:r></w:p>
    <w:p><w:r><w:t>B. Hàm số có giá trị nhỏ nhất bằng -1</w:t></w:r></w:p>
    <w:p><w:r><w:rPr><w:color w:val="EE0000"/></w:rPr><w:t>C. Đồ thị nhận trục Oy làm trục đối xứng</w:t></w:r></w:p>
    <w:p><w:r><w:t>D. Hàm số lẻ</w:t></w:r></w:p>
    <w:p><w:r><w:t>Câu 2: Giao thức HTTP sử dụng cổng mặc định nào?</w:t></w:r></w:p>
    <w:p><w:r><w:rPr><w:color w:val="EE0000"/></w:rPr><w:t>A. 80</w:t></w:r></w:p>
    <w:p><w:r><w:t>B. 21</w:t></w:r></w:p>
    <w:p><w:r><w:t>C. 25</w:t></w:r></w:p>
    <w:p><w:r><w:t>D. 110</w:t></w:r></w:p>
    <w:p><w:r><w:t>Câu 3: Trong CSDL, hai tính chất của giao dịch ACID gồm?</w:t></w:r></w:p>
    <w:p><w:r><w:rPr><w:color w:val="EE0000"/></w:rPr><w:t>A. Nguyên tử (Atomicity)</w:t></w:r></w:p>
    <w:p><w:r><w:t>B. Đa hình (Polymorphism)</w:t></w:r></w:p>
    <w:p><w:r><w:rPr><w:color w:val="EE0000"/></w:rPr><w:t>C. Bền vững (Durability)</w:t></w:r></w:p>
    <w:p><w:r><w:t>D. Kế thừa (Inheritance)</w:t></w:r></w:p>
  </w:body>
</w:document>`;
    const buf = await makeDocxBuffer(xml);
    const parsed = await parseDocx(buf, "mixed_true_false_math.docx");
    expect(parsed.examBank?.mcqs).toHaveLength(3);
    const q = parsed.examBank!.mcqs[0]!;
    expect(q.sourceCorrectIndices).toEqual([0, 2]);
    expect(q.question).toContain("[Hình/Công thức]");
    expect(q.question).toContain("f(x) = x^2");
    expect(parsed.examBank!.mcqs[2]!.sourceCorrectIndices).toEqual([0, 2]);
  });
});
