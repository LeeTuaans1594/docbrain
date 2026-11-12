import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { basicClean, decodeHtmlEntities, reflowLines } from "@/lib/text-normalize";
import { parseMarkdownOrText, parsePptx, splitDocxHtml } from "./parsing/parsers";
import { splitSentences } from "./chunker";
import { highlightSegments } from "./highlight";
import { buildUnitSources, extractRepresentativeSnippet } from "@/features/study/sources";
import { classifyDocumentText } from "@/features/classification/classifier";

describe("Edge-case & Non-standard Document Hardening Suite", () => {
  describe("1. HTML entity decoding, NFD/NFC & PDF page-number noise stripping", () => {
    it("decodes named, decimal, and hex HTML entities cleanly", () => {
      const messy =
        "Khoảng&#160;trắng &nbsp; đặc biệt &#8211; dấu gạch ngang &#x201C;ngoặc kép&#x201D; &amp; ký hiệu &hellip;";
      expect(decodeHtmlEntities(messy)).toBe('Khoảng trắng   đặc biệt – dấu gạch ngang “ngoặc kép” & ký hiệu …');
      expect(basicClean(messy)).toBe('Khoảng trắng đặc biệt – dấu gạch ngang “ngoặc kép” & ký hiệu …');
    });

    it("normalizes NFD decomposed Vietnamese and strips standalone page-number lines in PDF reflow", () => {
      const nfdSample = "Trang 1 / 15\nHo\u0323c ma\u0301y (Machine Learning) la\u0300 mo\u0302\u0323t nha\u0301nh cu\u0309a AI.\n- 12 -";
      const reflowed = reflowLines(nfdSample);
      expect(reflowed).toBe("Học máy (Machine Learning) là một nhánh của AI.");
      expect(reflowed).not.toContain("Trang 1 / 15");
      expect(reflowed).not.toContain("- 12 -");
    });
  });

  describe("2. DOCX parsing on non-standard headings, tables & duplicate title prevention", () => {
    it("splits DOCX files that only use bold paragraphs (<p><strong>Chương...</strong></p>) or h4-h6 instead of h1-h3", () => {
      const messyDocxHtml = `
        <p><strong>Chương 1: Tổng quan về Cơ sở dữ liệu</strong></p>
        <p>Hệ quản trị cơ sở dữ liệu quan hệ giúp lưu trữ và truy vấn dữ liệu có cấu trúc an toàn.</p>
        <h4>Mục 1.1: Chuẩn hóa dữ liệu 3NF</h4>
        <p>Chuẩn hóa giúp loại bỏ dư thừa dữ liệu và tránh dị thường khi cập nhật.</p>
        <p><b>2. Chỉ mục B-Tree và Tối ưu truy vấn</b></p>
        <p>Chỉ mục B-Tree giảm độ phức tạp tìm kiếm từ tuyến tính xuống logarit.</p>
      `;
      const units = splitDocxHtml(messyDocxHtml);
      expect(units).toHaveLength(3);
      expect(units[0].label).toBe("Mục 1: Chương 1: Tổng quan về Cơ sở dữ liệu");
      expect(units[1].label).toBe("Mục 2: Mục 1.1: Chuẩn hóa dữ liệu 3NF");
      expect(units[2].label).toBe("Mục 3: 2. Chỉ mục B-Tree và Tối ưu truy vấn");
      // Ensure the heading is NOT duplicated at the beginning of unit.text
      expect(units[0].text.startsWith("Chương 1")).toBe(false);
      expect(units[0].text).toContain("Hệ quản trị cơ sở dữ liệu quan hệ");
    });

    it("cleans messy DOCX tables with empty cells and numeric entities", () => {
      const tableHtml = `
        <h2>Bảng so sánh mô hình</h2>
        <table>
          <tr><th>Mô hình</th><th></th><th>Độ chính xác&#160;(%)</th></tr>
          <tr><td>SVM</td><td></td><td>91.5&#8211;93.0</td></tr>
        </table>
      `;
      const units = splitDocxHtml(tableHtml);
      expect(units).toHaveLength(1);
      expect(units[0].label).toBe("Mục 1: Bảng so sánh mô hình");
      expect(units[0].text).toContain("Mô hình | Độ chính xác (%)");
      expect(units[0].text).toContain("SVM | 91.5–93.0");
      expect(units[0].text).not.toContain("|  |");
    });
  });

  describe("3. Sentence splitting & Representative Citation Snippet extraction", () => {
    it("splits bulleted lists without periods into distinct sentences", () => {
      const bulletText = "Các thành phần chính:\n• Bộ phân tích cú pháp PDF và DOCX\n• Bộ tìm kiếm lai BM25 + Vector\n• Bộ kiểm chứng NLI";
      const sentences = splitSentences(bulletText);
      expect(sentences.length).toBeGreaterThanOrEqual(3);
    });

    it("skips duplicate heading lines when building citation snippets", () => {
      const unitWithDupHeading = {
        index: 1,
        label: "Mục 1: Chương 1: Giải tích hàm một biến",
        text: "Chương 1: Giải tích hàm một biến\n\nĐịnh lý cơ bản của giải tích liên kết đạo hàm và tích phân xác định.",
      };
      const snippet = extractRepresentativeSnippet(unitWithDupHeading);
      expect(snippet).toContain("Định lý cơ bản của giải tích");
      expect(snippet).not.toBe("Chương 1: Giải tích hàm một biến");

      const { sources } = buildUnitSources([unitWithDupHeading]);
      expect(sources[0].snippet).toContain("Định lý cơ bản của giải tích");
    });
  });

  describe("4. Resilient Citation Highlighting (smart quotes, dashes, anchor fallback)", () => {
    const bodyText =
      'Trong kinh tế học, “đường giới hạn khả năng sản xuất” – còn gọi là PPF – biểu diễn mức sản lượng tối đa mà nền kinh tế đạt được khi phân bổ hiệu quả nguồn lực.';

    it("highlights quotes even when straight vs smart quotes and hyphens vs en-dashes differ", () => {
      const quoteFromLlm = '"đường giới hạn khả năng sản xuất" - còn gọi là PPF - biểu diễn mức sản lượng tối đa';
      const segs = highlightSegments(bodyText, quoteFromLlm);
      const hits = segs.filter((s) => s.hit);
      expect(hits.length).toBe(1);
      expect(hits[0].text).toContain("đường giới hạn khả năng sản xuất");
    });

    it("falls back to anchor words when the end of a long quote is slightly paraphrased or truncated by LLM", () => {
      const slightlyDriftedQuote =
        "Trong kinh tế học, đường giới hạn khả năng sản xuất còn gọi là PPF biểu diễn mức sản lượng... (xem thêm trang 2)";
      const segs = highlightSegments(bodyText, slightlyDriftedQuote);
      const hits = segs.filter((s) => s.hit);
      expect(hits.length).toBe(1);
      expect(hits[0].text).toContain("Trong kinh tế học");
    });
  });

  describe("5. Multi-Domain & Messy Input Classification (Bilingual + Noise Isolation)", () => {
    it("accurately classifies English-only academic papers across all 5 fields", () => {
      expect(
        classifyDocumentText(
          "Attention_Is_All_You_Need.pdf",
          "The Transformer architecture relies on self-attention mechanisms, neural networks, and vector embeddings for machine learning.",
        ).category,
      ).toBe("cntt");

      expect(
        classifyDocumentText(
          "Linear_Algebra_Notes.pdf",
          "Eigenvalues and eigenvectors of a symmetric matrix play a fundamental role in calculus, differential equations, and probability.",
        ).category,
      ).toBe("toan");

      expect(
        classifyDocumentText(
          "Macroeconomics_Report.docx",
          "Central bank monetary policy adjusts interest rates to control inflation, stabilize GDP growth, and balance supply and demand.",
        ).category,
      ).toBe("kinh-te");

      expect(
        classifyDocumentText(
          "Molecular_Cell_Biology.pdf",
          "Photosynthesis and cellular respiration involve chemical reactions, thermodynamics, and genetics at the molecular level.",
        ).category,
      ).toBe("khoa-hoc");

      expect(
        classifyDocumentText(
          "Introduction_to_Constitutional_Law.pdf",
          "Constitutional law and civil law define fundamental rights, philosophy of justice, sociology, and legal institutions.",
        ).category,
      ).toBe("xa-hoi");
    });

    it("classifies Vietnamese text without diacritics (mất dấu) into the right academic field", () => {
      const noAccentMath = classifyDocumentText(
        "Bai_giang_Toan_cao_cap.pdf",
        "Chuong 1 trình bay ve ma tran, dinh thuc, he phuong trinh tuyen tinh, dao ham va tich phan suy rong.",
      );
      expect(noAccentMath.category).toBe("toan");
      expect(noAccentMath.isNoise).toBe(false);
    });

    it("isolates gibberish, keyboard mash, shopping lists, and ultra-short blurbs into 'khac' (Ngoài chuyên ngành)", () => {
      const keyboardMash = classifyDocumentText(
        "nhap_thu.docx",
        "aaaaaaaaaaaa bbbbbbbbbbbb asdf qwerty 1234567890 test123 linh tinh bla bla",
      );
      expect(keyboardMash.category).toBe("khac");
      expect(keyboardMash.isNoise).toBe(true);

      const recipeNote = classifyDocumentText(
        "Danh_sach_di_cho_cuoi_tuan.docx",
        "Sáng chủ nhật đi chợ mua rau muống, thịt ba chỉ, hành tím, nước mắm và công thức nấu món canh chua cá lóc.",
      );
      expect(recipeNote.category).toBe("khac");
      expect(recipeNote.isNoise).toBe(true);

      const tinyFile = classifyDocumentText("note.pdf", "Alo 1 2 3");
      expect(tinyFile.category).toBe("khac");
      expect(tinyFile.isNoise).toBe(true);
    });
  });

  describe("6. Multi-format Ingestion: PowerPoint (.pptx) & Markdown/Text (.md, .txt)", () => {
    it("parses .pptx slide decks in numerical slide order with speaker notes", async () => {
      const zip = new JSZip();
      zip.file(
        "ppt/slides/slide1.xml",
        `<p:sld><p:cSld><p:spTree><p:sp><p:txBody>
          <a:p><a:r><a:t>Bài giảng 1: Mạng Nơ-ron Tích chập (CNN)</a:t></a:r></a:p>
          <a:p><a:r><a:t>CNN sử dụng phép tích chập 2D để trích xuất đặc trưng không gian từ ảnh.</a:t></a:r></a:p>
        </p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
      );
      zip.file(
        "ppt/slides/slide2.xml",
        `<p:sld><p:cSld><p:spTree><p:sp><p:txBody>
          <a:p><a:r><a:t>Cơ chế Pooling &amp; Fully Connected</a:t></a:r></a:p>
          <a:p><a:r><a:t>Max Pooling giúp giảm chiều dữ liệu và bất biến với phép tịnh tiến nhỏ.</a:t></a:r></a:p>
        </p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
      );
      zip.file(
        "ppt/notesSlides/notesSlide1.xml",
        `<p:notes><p:cSld><p:spTree><p:sp><p:txBody>
          <a:p><a:r><a:t>Nhấn mạnh sự khác biệt giữa kernel 3x3 và 5x5 cho sinh viên.</a:t></a:r></a:p>
        </p:txBody></p:sp></p:spTree></p:cSld></p:notes>`,
      );
      const buf = await zip.generateAsync({ type: "arraybuffer" });
      const parsed = await parsePptx(buf, "Slide_AI_CNN.pptx");
      expect(parsed.title).toBe("Slide_AI_CNN");
      expect(parsed.units).toHaveLength(2);
      expect(parsed.units[0].label).toBe("Slide 1: Bài giảng 1: Mạng Nơ-ron Tích chập (CNN)");
      expect(parsed.units[0].text).toContain("CNN sử dụng phép tích chập 2D");
      expect(parsed.units[0].text).toContain("Ghi chú slide: Nhấn mạnh sự khác biệt giữa kernel 3x3");
      expect(parsed.units[1].label).toBe("Slide 2: Cơ chế Pooling & Fully Connected");
    });

    it("parses Markdown (.md) into heading-labelled sections", async () => {
      const md = `# Chương 1: Kiến trúc RAG\nRetrieval-Augmented Generation kết hợp tìm kiếm và sinh văn bản.\n\n## 1.1. Hybrid Search\nKết hợp BM25 và pgvector bằng thuật toán RRF.`;
      const ab = new TextEncoder().encode(md).buffer as ArrayBuffer;
      const parsed = await parseMarkdownOrText(ab, "Tai_lieu_RAG.md");
      expect(parsed.title).toBe("Tai_lieu_RAG");
      expect(parsed.units).toHaveLength(2);
      expect(parsed.units[0].label).toBe("Mục 1: Chương 1: Kiến trúc RAG");
      expect(parsed.units[1].label).toBe("Mục 2: 1.1. Hybrid Search");
    });
  });
});

