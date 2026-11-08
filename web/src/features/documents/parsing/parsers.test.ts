import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parseDocx, parsePdf, splitDocxHtml } from "./parsers";

const FIX = path.resolve(__dirname, "../../../../tests/fixtures");
const DIACRITICS = "ắ ằ ẳ ẵ ặ ố ồ ổ ỗ ộ ư ứ ừ ử ữ ự đ Đ";

describe("parsePdf", () => {
  it("extracts Vietnamese text per page with correct diacritics", async () => {
    const data = new Uint8Array(fs.readFileSync(path.join(FIX, "hoc-may-vi.pdf")));
    const progress: number[] = [];
    const doc = await parsePdf(data, "hoc-may-vi.pdf", (d) => progress.push(d));
    expect(doc.title).toBe("hoc-may-vi");
    expect(doc.units).toHaveLength(3);
    expect(doc.units[0].label).toBe("Trang 1");
    expect(doc.units[1].text).toContain(DIACRITICS);
    // line re-flow: sentence broken across layout lines is joined
    expect(doc.units[0].text).toContain("học từ dữ liệu");
    expect(progress).toEqual([1, 2, 3]);
    expect(doc.warnings).toEqual([]);
  });

  it("warns when the PDF has no text layer (scanned)", async () => {
    const data = new Uint8Array(fs.readFileSync(path.join(FIX, "scanned-like.pdf")));
    const doc = await parsePdf(data, "scanned-like.pdf");
    expect(doc.warnings).toContain("no_text");
  });
});

describe("parseDocx", () => {
  it("splits by headings and keeps diacritics and tables", async () => {
    const buf = fs.readFileSync(path.join(FIX, "hoc-may-vi.docx"));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    const doc = await parseDocx(ab, "hoc-may-vi.docx");
    expect(doc.units).toHaveLength(2);
    expect(doc.units[0].label).toBe("Mục 1: Chương 1: Giới thiệu về Học máy");
    expect(doc.units[0].text).toContain(DIACRITICS);
    expect(doc.units[1].text).toContain("MSE | Sai số bình phương trung bình");
  });
});

describe("splitDocxHtml", () => {
  it("splits long heading-less documents into parts", () => {
    const html = Array.from({ length: 30 }, (_, i) => `<p>Đoạn ${i} ${"chữ ".repeat(60)}</p>`).join("");
    const units = splitDocxHtml(html);
    expect(units.length).toBeGreaterThan(1);
    expect(units[0].label).toBe("Phần 1");
    expect(units.every((u) => u.text.length <= 4400)).toBe(true);
  });

  it("decodes entities", () => {
    expect(splitDocxHtml("<p>a &amp; b &lt; c</p>")[0].text).toBe("a & b < c");
  });
});

