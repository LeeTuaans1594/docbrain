import { meaningfulCharCount, reflowLines, basicClean } from "@/lib/text-normalize";
import { LIMITS, type ParsedDocument, type ParsedUnit, type ParseWarning } from "../types";
import { parseDocxOpenXml } from "./docx-xml-parser";
import { extractExamBankFromParagraphs, extractExamBankFromPlainUnits } from "./exam-parser";

export type ProgressFn = (done: number, total: number) => void;

function stripExt(name: string) {
  return name.replace(/\.(pdf|docx|pptx|md|markdown|txt)$/i, "");
}

/** Extract per-page text from a PDF (unpdf = serverless PDF.js build). */
export async function parsePdf(
  data: Uint8Array,
  fileName: string,
  onProgress?: ProgressFn,
): Promise<ParsedDocument> {
  const { getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(data);
  const total = pdf.numPages;
  if (total > LIMITS.maxUnits) throw new Error("too_many_units"); // fail fast, before parsing every page
  const units: ParsedUnit[] = [];
  for (let i = 1; i <= total; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    // Rebuild lines: PDF.js marks line ends with hasEOL.
    let raw = "";
    for (const item of content.items) {
      if ("str" in item) {
        raw += item.str;
        if (item.hasEOL) raw += "\n";
      }
    }
    units.push({ index: i, label: `Trang ${i}`, text: reflowLines(raw) });
    onProgress?.(i, total);
  }
  const examBank = extractExamBankFromPlainUnits(units);
  return {
    kind: "pdf",
    title: stripExt(fileName),
    units,
    warnings: pdfWarnings(units),
    ...(examBank ? { examBank } : {}),
  };
}

export function pdfWarnings(units: ParsedUnit[]): ParseWarning[] {
  const warnings: ParseWarning[] = [];
  const total = units.reduce((s, u) => s + meaningfulCharCount(u.text), 0);
  if (units.length === 0 || total / Math.max(units.length, 1) < LIMITS.minCharsPerPage) {
    warnings.push("no_text");
  } else if (units.some((u) => meaningfulCharCount(u.text) === 0)) {
    warnings.push("some_pages_empty");
  }
  return warnings;
}

function htmlToText(html: string): string {
  return basicClean(
    html
      .replace(/<\/p>(?=\s*<\/t[dh]>)/gi, "") // paragraph inside a table cell
      .replace(/<li[^>]*>/gi, "• ")
      .replace(/<\/t[dh]>/gi, " | ")
      .replace(/<\/(p|li|tr|h[1-6]|div)>/gi, "\n")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  )
    .split("\n")
    .map((l) => l.replace(/^(\s*\|\s*)+|(\s*\|\s*)+$/g, "").replace(/(?:\s*\|\s*){2,}/g, " | ").trim())
    .filter(Boolean)
    .join("\n\n");
}

const PSEUDO_HEADING_RE =
  /<p[^>]*>\s*<(?:strong|b)[^>]*>\s*((?:chương|phần|mục|bài|chuyên đề|phụ lục|chapter|section|part|module|(?:I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII|\d+)(?:\.\d+)*[.)])\s*[^<]{2,110}?)\s*<\/(?:strong|b)>\s*<\/p>/gi;

/**
 * Split DOCX HTML (from mammoth) into sections by h1–h6 headings or standalone bold heading paragraphs.
 * Strips the leading heading from the section body when there is body content so the title is not duplicated.
 * Documents without headings are split into ~4000-char parts.
 */
export function splitDocxHtml(html: string): ParsedUnit[] {
  const promotedHtml = html.replace(PSEUDO_HEADING_RE, "<h2>$1</h2>");
  const parts = promotedHtml.split(/(?=<h[1-6][^>]*>)/i).filter((p) => p.trim());
  const units: ParsedUnit[] = [];
  for (const part of parts) {
    const m = part.match(/^<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i);
    const title = m ? htmlToText(m[1]).replace(/\n+/g, " ").trim() : "";
    const remainderHtml = m ? part.slice(m[0].length) : part;
    const remainderText = htmlToText(remainderHtml);
    const fullText = htmlToText(part);
    const text = m && remainderText.length >= 12 ? remainderText : fullText;
    if (!text) continue;
    if (!m && text.length > 4000) {
      // no headings: chunk paragraphs into parts
      let buf = "";
      for (const para of text.split("\n\n")) {
        if (buf && buf.length + para.length > 4000) {
          units.push({ index: units.length + 1, label: `Phần ${units.length + 1}`, text: buf });
          buf = "";
        }
        buf = buf ? `${buf}\n\n${para}` : para;
      }
      if (buf) units.push({ index: units.length + 1, label: `Phần ${units.length + 1}`, text: buf });
    } else {
      const idx = units.length + 1;
      units.push({ index: idx, label: title ? `Mục ${idx}: ${title}` : `Phần ${idx}`, text });
    }
  }
  return units;
}

/** Extract sections & formatting-aware exam bank from a DOCX file (OpenXML primary + mammoth fallback). */
export async function parseDocx(
  data: ArrayBuffer,
  fileName: string,
  onProgress?: ProgressFn,
): Promise<ParsedDocument> {
  const xmlParsed = await parseDocxOpenXml(data).catch(() => null);
  if (xmlParsed && xmlParsed.units.length > 0) {
    const examBank = extractExamBankFromParagraphs(xmlParsed.paragraphs);
    onProgress?.(1, 1);
    return {
      kind: "docx",
      title: stripExt(fileName),
      units: xmlParsed.units,
      warnings: [],
      ...(examBank ? { examBank } : {}),
    };
  }

  const mammoth = (await import("mammoth")).default;
  // Browser build of mammoth reads { arrayBuffer }; the Node build only accepts { buffer }.
  const input =
    typeof globalThis.Buffer !== "undefined"
      ? { buffer: globalThis.Buffer.from(data) }
      : { arrayBuffer: data };
  const { value: html } = await mammoth.convertToHtml(input as { arrayBuffer: ArrayBuffer });
  const units = dropTitleOnlyUnit(splitDocxHtml(html));
  const examBank = extractExamBankFromPlainUnits(units);
  onProgress?.(1, 1);
  const warnings: ParseWarning[] = units.length === 0 ? ["no_text"] : [];
  return {
    kind: "docx",
    title: stripExt(fileName),
    units,
    warnings,
    ...(examBank ? { examBank } : {}),
  };
}

function extractDrawingMlParagraphs(xml: string): string[] {
  const paragraphs: string[] = [];
  const pMatches = xml.match(/<a:p\b[^>]*>[\s\S]*?<\/a:p>/gi) ?? [];
  for (const pXml of pMatches) {
    const runs = pXml.match(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gi) ?? [];
    if (runs.length === 0) continue;
    const text = runs
      .map((r) => r.replace(/^<a:t\b[^>]*>|<\/a:t>$/gi, ""))
      .join("");
    const cleaned = basicClean(text).trim();
    if (cleaned) paragraphs.push(cleaned);
  }
  return paragraphs;
}

/**
 * Extract per-slide text + speaker notes from a PowerPoint (.pptx) OpenXML archive using JSZip.
 * Each slide becomes a citable unit (`Slide 1: <Title>`, `Slide 2: <Title>`, ...).
 */
export async function parsePptx(
  data: ArrayBuffer,
  fileName: string,
  onProgress?: ProgressFn,
): Promise<ParsedDocument> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(data);
  const slideEntries = Object.keys(zip.files)
    .map((name) => {
      const m = name.match(/^ppt\/slides\/slide(\d+)\.xml$/i);
      return m ? { name, slideNum: Number(m[1]) } : null;
    })
    .filter((x): x is { name: string; slideNum: number } => x !== null)
    .sort((a, b) => a.slideNum - b.slideNum);

  if (slideEntries.length > LIMITS.maxUnits) throw new Error("too_many_units");

  const units: ParsedUnit[] = [];
  const total = Math.max(slideEntries.length, 1);
  for (let i = 0; i < slideEntries.length; i++) {
    const { name, slideNum } = slideEntries[i];
    const slideXml = (await zip.file(name)?.async("string")) ?? "";
    const paragraphs = extractDrawingMlParagraphs(slideXml);

    // Also check optional speaker notes for this slide
    const notesXml = (await zip.file(`ppt/notesSlides/notesSlide${slideNum}.xml`)?.async("string")) ?? "";
    const noteParagraphs = extractDrawingMlParagraphs(notesXml).filter(
      (line) => !/^\d+$/.test(line.trim()), // ignore standalone slide number placeholder
    );

    const firstLine = paragraphs[0] ?? "";
    const hasDistinctTitle = firstLine.length >= 2 && firstLine.length <= 120 && paragraphs.length > 1;
    const slideTitle = hasDistinctTitle ? firstLine.replace(/^slide\s*\d+\s*[:.-]\s*/i, "").trim() : "";
    const bodyLines = hasDistinctTitle ? paragraphs.slice(1) : paragraphs;
    if (noteParagraphs.length > 0) {
      bodyLines.push(`Ghi chú slide: ${noteParagraphs.join(" ")}`);
    }

    const bodyText = bodyLines.join("\n\n").trim() || firstLine;
    if (bodyText) {
      const idx = units.length + 1;
      units.push({
        index: idx,
        label: slideTitle ? `Slide ${slideNum}: ${slideTitle}` : `Slide ${slideNum}`,
        text: bodyText,
      });
    }
    onProgress?.(i + 1, total);
  }

  const warnings: ParseWarning[] = units.length === 0 ? ["no_text"] : [];
  const examBank = extractExamBankFromPlainUnits(units);
  return {
    kind: "docx",
    title: stripExt(fileName),
    units,
    warnings,
    ...(examBank ? { examBank } : {}),
  };
}

/**
 * Plain .txt notes rarely use Markdown `#`. When a file has no `#` headings, promote short
 * stand-alone lines such as "1. Định nghĩa", "2.3) Ví dụ", "Chương 2 ..." to `##` — but only if
 * there are at least 2 of them spaced like real sections (avoids turning a short list into sections).
 */
const PLAIN_HEADING_RE =
  /^(?:(?:chương|chuong|chapter|phần|phan|part|bài|bai|section)\s+[\divxlc]+\b.{0,80}|\d{1,2}(?:\.\d{1,2})*[.)]\s+\S.{1,80})$/i;

function promotePlainHeadings(text: string): string {
  if (/^#{1,6}\s+\S/m.test(text)) return text;
  const lines = text.split("\n");
  const hits = lines.filter((l) => PLAIN_HEADING_RE.test(l.trim()) && !/[.,;:]$/.test(l.trim()));
  if (hits.length < 2 || text.length / hits.length < 150) return text;
  return lines
    .map((l) => (PLAIN_HEADING_RE.test(l.trim()) && !/[.,;:]$/.test(l.trim()) ? `## ${l.trim()}` : l))
    .join("\n");
}

/**
 * Drops a leading unit that only repeats the document title (e.g. a bold title paragraph in Word
 * or `# Title` with no body) and renumbers labels. Such units carry no content but match almost
 * every question by keyword, pushing real passages out of the top results.
 */
export function dropTitleOnlyUnit(units: ParsedUnit[]): ParsedUnit[] {
  if (units.length < 2) return units;
  const first = units[0].text.trim();
  if (first.length >= 60 || /[.!?;:]/.test(first)) return units;
  return units.slice(1).map((u, i) => ({
    ...u,
    index: i + 1,
    label: u.label.replace(/^(Mục|Phần)\s+\d+/, (_m, w: string) => `${w} ${i + 1}`),
  }));
}

/**
 * Split Markdown (.md) or plain text (.txt) into citable sections by Markdown headings (#..######)
 * or chapter/section lines, falling back to ~3500-char parts.
 */
export function splitMarkdownText(rawText: string): ParsedUnit[] {
  let cleaned = basicClean(rawText).replace(/\r\n?/g, "\n").trim();
  if (!cleaned) return [];
  cleaned = promotePlainHeadings(cleaned);

  const lines = cleaned.split("\n");
  const sections: { title: string; bodyLines: string[] }[] = [];
  let current: { title: string; bodyLines: string[] } = { title: "", bodyLines: [] };

  for (const line of lines) {
    const headingMatch = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (headingMatch) {
      if (current.title || current.bodyLines.join("\n").trim()) {
        sections.push(current);
      }
      current = { title: headingMatch[2].trim(), bodyLines: [] };
    } else {
      current.bodyLines.push(line);
    }
  }
  if (current.title || current.bodyLines.join("\n").trim()) {
    sections.push(current);
  }

  const units: ParsedUnit[] = [];
  for (const sec of sections) {
    const body = sec.bodyLines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    const text = body || sec.title;
    if (!text) continue;
    if (!sec.title && text.length > 4000) {
      let buf = "";
      for (const para of text.split("\n\n")) {
        if (buf && buf.length + para.length > 4000) {
          units.push({ index: units.length + 1, label: `Phần ${units.length + 1}`, text: buf });
          buf = "";
        }
        buf = buf ? `${buf}\n\n${para}` : para;
      }
      if (buf) units.push({ index: units.length + 1, label: `Phần ${units.length + 1}`, text: buf });
    } else {
      const idx = units.length + 1;
      units.push({
        index: idx,
        label: sec.title ? `Mục ${idx}: ${sec.title}` : `Phần ${idx}`,
        text,
      });
    }
  }
  return units;
}

export async function parseMarkdownOrText(
  data: ArrayBuffer,
  fileName: string,
  onProgress?: ProgressFn,
): Promise<ParsedDocument> {
  const raw = new TextDecoder("utf-8").decode(data);
  const units = dropTitleOnlyUnit(splitMarkdownText(raw));
  const examBank = extractExamBankFromPlainUnits(units);
  onProgress?.(1, 1);
  const warnings: ParseWarning[] = units.length === 0 ? ["no_text"] : [];
  return {
    kind: "docx",
    title: stripExt(fileName),
    units,
    warnings,
    ...(examBank ? { examBank } : {}),
  };
}
