import { meaningfulCharCount, reflowLines, basicClean } from "@/lib/text-normalize";
import { LIMITS, type ParsedDocument, type ParsedUnit, type ParseWarning } from "../types";

export type ProgressFn = (done: number, total: number) => void;

function stripExt(name: string) {
  return name.replace(/\.(pdf|docx)$/i, "");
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
  return { kind: "pdf", title: stripExt(fileName), units, warnings: pdfWarnings(units) };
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
  /<p[^>]*>\s*<(?:strong|b)[^>]*>\s*((?:chương|phần|mục|bài|chuyên đề|phụ lục|chapter|section|part|module|(?:[ivxlcdm]+|\d+)(?:\.\d+)*[.)])\s*[^<]{2,110}?)\s*<\/(?:strong|b)>\s*<\/p>/gi;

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

/** Extract sections from a DOCX file (mammoth). */
export async function parseDocx(
  data: ArrayBuffer,
  fileName: string,
  onProgress?: ProgressFn,
): Promise<ParsedDocument> {
  const mammoth = (await import("mammoth")).default;
  // Browser build of mammoth reads { arrayBuffer }; the Node build only accepts { buffer }.
  const input =
    typeof globalThis.Buffer !== "undefined"
      ? { buffer: globalThis.Buffer.from(data) }
      : { arrayBuffer: data };
  const { value: html } = await mammoth.convertToHtml(input as { arrayBuffer: ArrayBuffer });
  const units = splitDocxHtml(html);
  onProgress?.(1, 1);
  const warnings: ParseWarning[] = units.length === 0 ? ["no_text"] : [];
  return { kind: "docx", title: stripExt(fileName), units, warnings };
}
