// Generates test fixtures (run directly with Node 24: `node scripts/make-fixtures.ts`).
// @ts-expect-error pdfkit ships without bundled .d.ts types
import PDFDocument from "pdfkit";
import { Document, Packer, Paragraph, HeadingLevel, Table, TableRow, TableCell } from "docx";
import fs from "node:fs";

const FONT = process.argv[2] ?? "C:/Windows/Fonts/arial.ttf";
const OUT = new URL("../tests/fixtures/", import.meta.url);
fs.mkdirSync(OUT, { recursive: true });

function pdf(name: string, pages: string[]): Promise<void> {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ size: "A4" });
    const stream = fs.createWriteStream(new URL(name, OUT));
    doc.pipe(stream);
    doc.font(FONT);
    pages.forEach((t, i) => {
      if (i > 0) doc.addPage();
      if (t) doc.fontSize(13).text(t);
    });
    doc.end();
    stream.on("finish", () => resolve());
  });
}

await pdf("hoc-may-vi.pdf", [
  "Chương 1: Giới thiệu về Học máy\nHọc máy là một nhánh của trí tuệ nhân tạo, cho phép máy tính học từ dữ liệu mà không cần lập trình tường minh. Có ba loại chính: học có giám sát, học không giám sát và học tăng cường.",
  "Chương 2: Hồi quy tuyến tính\nPhương trình: y = ax + b. Sai số bình phương trung bình (MSE) được dùng để đánh giá mô hình. Kiểm tra dấu: ắ ằ ẳ ẵ ặ ố ồ ổ ỗ ộ ư ứ ừ ử ữ ự đ Đ.",
  "Chapter 3: Neural Networks\nA neural network consists of layers of neurons. Backpropagation computes gradients efficiently using the chain rule.",
]);
await pdf("scanned-like.pdf", ["", ""]);

const cell = (t: string) => new TableCell({ children: [new Paragraph(t)] });
const docx = new Document({
  sections: [{
    children: [
      new Paragraph({ text: "Chương 1: Giới thiệu về Học máy", heading: HeadingLevel.HEADING_1 }),
      new Paragraph("Học máy là một nhánh của trí tuệ nhân tạo. Kiểm tra dấu: ắ ằ ẳ ẵ ặ ố ồ ổ ỗ ộ ư ứ ừ ử ữ ự đ Đ."),
      new Paragraph({ text: "Chapter 2: Neural Networks", heading: HeadingLevel.HEADING_1 }),
      new Paragraph("A neural network consists of layers of neurons."),
      new Table({ rows: [
        new TableRow({ children: [cell("Thuật ngữ"), cell("Định nghĩa")] }),
        new TableRow({ children: [cell("MSE"), cell("Sai số bình phương trung bình")] }),
      ] }),
    ],
  }],
});
fs.writeFileSync(new URL("hoc-may-vi.docx", OUT), await Packer.toBuffer(docx));
console.log("fixtures written to", OUT.pathname);
