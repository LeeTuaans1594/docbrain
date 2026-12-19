import { basicClean, convertLegacyTcvn3IfDetected } from "@/lib/text-normalize";
import type { ParsedUnit } from "../types";

export const STYLE_BOLD = 1;
export const STYLE_COLOR = 2;
export const STYLE_HIGHLIGHT = 4;
export const STYLE_UNDERLINE = 8;

export interface StyledParagraph {
  text: string;
  /** Per-UTF16-code-unit bitmask of STYLE_* flags; length === text.length. */
  flags: Uint8Array;
  isHeading: boolean;
  isTableRow: boolean;
  /** Populated once paragraphs are grouped into reader units (1-based). */
  unitIndex: number;
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec: string) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/**
 * Returns true when an RGB hex color (e.g. "EE0000", "0070C0", "00B050") is visibly chromatic
 * rather than black / dark-gray body ink ("000000", "111111", "333333") or white ("FFFFFF").
 */
export function isAccentAnswerColor(hexRaw: string): boolean {
  const hex = hexRaw.trim().replace(/^#/, "").toUpperCase();
  if (!/^[0-9A-F]{6}$/.test(hex)) return false;
  if (hex === "000000" || hex === "FFFFFF") return false;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  // Chromatic saturation >= 45 catches red/blue/green/orange/purple markings while ignoring gray ink.
  return max - min >= 45 && max >= 90;
}

function isNonWhiteShading(hexRaw: string): boolean {
  const hex = hexRaw.trim().replace(/^#/, "").toUpperCase();
  if (!/^[0-9A-F]{6}$/.test(hex)) return false;
  return hex !== "FFFFFF" && hex !== "000000";
}

function extractHeadingStyleIds(stylesXml: string): Set<string> {
  const ids = new Set<string>(["Heading1", "Heading2", "Heading3", "Heading4", "Heading5", "Heading6"]);
  const styleBlocks = stylesXml.match(/<w:style\b[\s\S]*?<\/w:style>/gi) ?? [];
  for (const block of styleBlocks) {
    const idMatch = block.match(/<w:style\b[^>]*w:styleId\s*=\s*["']([^"']+)["']/i);
    if (!idMatch) continue;
    const styleId = idMatch[1]!;
    const nameMatch = block.match(/<w:name\b[^>]*w:val\s*=\s*["']([^"']+)["']/i);
    const hasOutline = /<w:outlineLvl\b[^>]*w:val\s*=\s*["'][0-5]["']/i.test(block);
    if (
      hasOutline ||
      /^heading\s*[1-6]$/i.test(styleId) ||
      (nameMatch && /^(?:heading\s*[1-6]|tiêu\s*đề\s*[1-6]|muc\s*[1-6])$/i.test(nameMatch[1]!.trim()))
    ) {
      ids.add(styleId);
    }
  }
  return ids;
}

function extractMathText(xml: string): string {
  // Collapse XML indentation whitespace between OMML tags first so inline equations stay on one line
  let cur = xml.replace(/>\s+</g, "><");
  for (let pass = 0; pass < 4; pass++) {
    const prev = cur;
    cur = cur
      .replace(/<m:f\b[^>]*>[\s\S]*?<m:num\b[^>]*>([\s\S]*?)<\/m:num>[\s\S]*?<m:den\b[^>]*>([\s\S]*?)<\/m:den>[\s\S]*?<\/m:f>/gi, "($1)/($2)")
      .replace(/<m:sSup\b[^>]*>[\s\S]*?<m:e\b[^>]*>([\s\S]*?)<\/m:e>[\s\S]*?<m:sup\b[^>]*>([\s\S]*?)<\/m:sup>[\s\S]*?<\/m:sSup>/gi, "$1^$2")
      .replace(/<m:sSub\b[^>]*>[\s\S]*?<m:e\b[^>]*>([\s\S]*?)<\/m:e>[\s\S]*?<m:sub\b[^>]*>([\s\S]*?)<\/m:sub>[\s\S]*?<\/m:sSub>/gi, "$1_$2")
      .replace(/<m:rad\b[^>]*>[\s\S]*?<m:e\b[^>]*>([\s\S]*?)<\/m:e>[\s\S]*?<\/m:rad>/gi, "sqrt($1)");
    if (cur === prev) break;
  }
  const stripped = cur.replace(/<[^>]+>/g, "");
  return decodeXmlEntities(stripped).normalize("NFC").replace(/\s+/g, " ").trim();
}

function parseParagraphRuns(pXml: string, headingStyleIds: Set<string>): {
  text: string;
  flags: Uint8Array;
  isHeading: boolean;
} {
  let isHeading = false;
  const pPrMatch = pXml.match(/<w:pPr\b[^>]*>([\s\S]*?)<\/w:pPr>/i);
  if (pPrMatch) {
    const pPr = pPrMatch[1]!;
    const styleMatch = pPr.match(/<w:pStyle\b[^>]*w:val\s*=\s*["']([^"']+)["']/i);
    if (styleMatch && (headingStyleIds.has(styleMatch[1]!) || /^heading[1-6]$/i.test(styleMatch[1]!))) {
      isHeading = true;
    }
    if (/<w:outlineLvl\b[^>]*w:val\s*=\s*["'][0-5]["']/i.test(pPr)) {
      isHeading = true;
    }
  }

  // Strip paragraph properties and deleted track-change blocks before scanning runs & inline OMML equations
  const bodyXml = pXml
    .replace(/<w:pPr\b[^>]*>[\s\S]*?<\/w:pPr>/gi, "")
    .replace(/<w:del\b[^>]*>[\s\S]*?<\/w:del>/gi, "");

  const chunks: string[] = [];
  const masks: number[] = [];

  const segmentRe = /<m:oMath\b[^>]*>[\s\S]*?<\/m:oMath>|<w:r\b[^>]*>[\s\S]*?<\/w:r>/gi;
  let segMatch: RegExpExecArray | null;
  while ((segMatch = segmentRe.exec(bodyXml)) !== null) {
    const rXml = segMatch[0];
    if (/^<m:oMath\b/i.test(rXml)) {
      const mathExpr = extractMathText(rXml);
      if (mathExpr) {
        chunks.push(mathExpr);
        masks.push(0);
      }
      continue;
    }

    let mask = 0;
    const rPrMatch = rXml.match(/<w:rPr\b[^>]*>([\s\S]*?)<\/w:rPr>/i);
    if (rPrMatch) {
      const rPr = rPrMatch[1]!;
      const explicitUnbold = /<w:b\b[^>]*w:val\s*=\s*["'](?:0|false|none)["']/i.test(rPr);
      if (
        !explicitUnbold &&
        (/<w:b\b(?![^>]*w:val\s*=\s*["'](?:0|false|none)["'])[^>]*\/?>/i.test(rPr) ||
          /<w:rStyle\b[^>]*w:val\s*=\s*["']Strong["']/i.test(rPr))
      ) {
        mask |= STYLE_BOLD;
      }
      if (/<w:u\b(?![^>]*w:val\s*=\s*["'](?:0|false|none)["'])[^>]*\/?>/i.test(rPr)) {
        mask |= STYLE_UNDERLINE;
      }
      if (/<w:highlight\b(?![^>]*w:val\s*=\s*["']none["'])[^>]*\/?>/i.test(rPr)) {
        mask |= STYLE_HIGHLIGHT;
      }
      const shdMatch = rPr.match(/<w:shd\b[^>]*w:fill\s*=\s*["']([^"']+)["']/i);
      if (shdMatch && isNonWhiteShading(shdMatch[1]!)) {
        mask |= STYLE_HIGHLIGHT;
      }
      const colorTag = rPr.match(/<w:color\b[^>]*\/?>/i)?.[0] ?? "";
      const colorVal = colorTag.match(/w:val\s*=\s*["']([^"']+)["']/i)?.[1];
      const themeCol = colorTag.match(/w:themeColor\s*=\s*["']([^"']+)["']/i)?.[1];
      if (
        (colorVal && isAccentAnswerColor(colorVal)) ||
        (themeCol && /^(?:accent[1-6]|hyperlink)$/i.test(themeCol) && colorVal !== "000000")
      ) {
        mask |= STYLE_COLOR;
      }
    }

    const rInner = rXml.replace(/<w:rPr\b[^>]*>[\s\S]*?<\/w:rPr>/gi, "");
    const tokenRe = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/?>|<w:br\b[^>]*\/?>|<w:cr\b[^>]*\/?>/gi;
    let tok: RegExpExecArray | null;
    let emittedRunText = false;
    while ((tok = tokenRe.exec(rInner)) !== null) {
      let piece = "";
      if (tok[1] !== undefined) {
        piece = decodeXmlEntities(tok[1]).normalize("NFC");
      } else if (/^<w:tab\b/i.test(tok[0])) {
        piece = "\t";
      } else {
        piece = "\n";
      }
      if (piece) {
        emittedRunText = true;
        chunks.push(piece);
        masks.push(mask);
      }
    }
    if (!emittedRunText && /<(?:w:drawing|v:imagedata|w:object)\b/i.test(rInner)) {
      chunks.push(" [Hình/Công thức] ");
      masks.push(0);
    }
  }

  const rawJoined = chunks.join("").replace(/\u00A0/g, " ");
  const text = convertLegacyTcvn3IfDetected(rawJoined);
  const flags = new Uint8Array(text.length);
  if (text.length === rawJoined.length) {
    let offset = 0;
    for (let i = 0; i < chunks.length; i++) {
      const len = chunks[i]!.length;
      if (masks[i]! !== 0) {
        flags.fill(masks[i]!, offset, offset + len);
      }
      offset += len;
    }
  }

  return { text, flags, isHeading };
}

/**
 * True when a bold-only standalone paragraph is a genuine section heading (e.g. "Chương 1...", "Bài 4...",
 * "PHẦN II. TỰ LUẬN", "I. Lý thuyết") rather than a bold MCQ option ("C. Đấu tranh...", "A. Đảng...").
 */
function isStandaloneBoldHeading(text: string, flags: Uint8Array): boolean {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (trimmed.length < 3 || trimmed.length > 130) return false;
  // Never promote MCQ stems or A/B/C/D options into section headings
  if (/^(?:câu|question)\s*\d+\b/i.test(trimmed)) return false;
  if (/^[A-F][.)]\s+/i.test(trimmed) && !/^I[.)]\s+/i.test(trimmed)) return false;
  if (/\t[A-F][.)]\s*/.test(text)) return false;

  let nonSpace = 0;
  let boldChars = 0;
  for (let i = 0; i < text.length; i++) {
    if (!/\s/.test(text[i]!)) {
      nonSpace++;
      if ((flags[i]! & STYLE_BOLD) !== 0) boldChars++;
    }
  }
  if (nonSpace === 0 || boldChars / nonSpace < 0.85) return false;

  return /^(?:(?:chương|phần|mục|bài|chuyên\s*đề|phụ\s*lục|chủ\s*đề|chapter|section|part|module)\b|(?:I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)[.)\s:]|\d{1,2}(?:\.\d{1,2})+[.)\s]|\d{1,2}[.)]\s+(?!.*[?]$)\S|(?:tự\s*luận|trắc\s*nghiệm)\b)/i.test(
    trimmed,
  );
}

function formatReaderParagraph(text: string): string {
  return basicClean(text.replace(/\t+/g, "    "))
    .split("\n")
    .map((line) => line.replace(/[ ]{5,}/g, "    ").trim())
    .filter(Boolean)
    .join("\n");
}

/**
 * Parse a `.docx` OpenXML archive directly from `word/document.xml` so that:
 * 1. `<w:tab/>` separators between horizontal MCQ options are preserved instead of gluing choices together.
 * 2. Run-level formatting (`<w:color>`, `<w:highlight>`, `<w:shd>`, `<w:u>`, `<w:b>`) is captured
 *    at per-character precision for deterministic answer extraction.
 * 3. Reader `ParsedUnit[]` sections match clean heading boundaries and keep `" | "` table cells.
 */
export async function parseDocxOpenXml(data: ArrayBuffer): Promise<{
  units: ParsedUnit[];
  paragraphs: StyledParagraph[];
} | null> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(data);
  const docFile = zip.file("word/document.xml");
  if (!docFile) return null;

  const [docXml, stylesXml] = await Promise.all([
    docFile.async("string"),
    zip.file("word/styles.xml")?.async("string") ?? Promise.resolve(""),
  ]);

  const headingStyleIds = extractHeadingStyleIds(stylesXml);
  const paragraphs: StyledParagraph[] = [];

  // Match tables atomically first so inner cell <w:p> elements are not duplicated as top-level paragraphs
  const blockRe = /<w:tbl\b[^>]*>[\s\S]*?<\/w:tbl>|<w:p\b[^>]*>[\s\S]*?<\/w:p>/gi;
  let match: RegExpExecArray | null;
  while ((match = blockRe.exec(docXml)) !== null) {
    const block = match[0];
    if (/^<w:tbl\b/i.test(block)) {
      const rows = block.match(/<w:tr\b[^>]*>[\s\S]*?<\/w:tr>/gi) ?? [];
      for (const tr of rows) {
        const cells = tr.match(/<w:tc\b[^>]*>[\s\S]*?<\/w:tc>/gi) ?? [];
        const cellTexts: string[] = [];
        const cellFlags: Uint8Array[] = [];
        for (const tc of cells) {
          const pList = tc.match(/<w:p\b[^>]*>[\s\S]*?<\/w:p>/gi) ?? [];
          const pParsed = pList
            .map((p) => parseParagraphRuns(p, headingStyleIds))
            .filter((p) => p.text.trim().length > 0);
          if (pParsed.length === 0) continue;
          const joined = pParsed.map((p) => p.text.trim()).join(" ");
          const fl = new Uint8Array(joined.length);
          let pos = 0;
          for (let i = 0; i < pParsed.length; i++) {
            const trimmed = pParsed[i]!.text.trim();
            const startIdx = pParsed[i]!.text.indexOf(trimmed);
            fl.set(pParsed[i]!.flags.subarray(startIdx, startIdx + trimmed.length), pos);
            pos += trimmed.length + 1;
          }
          cellTexts.push(joined);
          cellFlags.push(fl);
        }
        if (cellTexts.length > 0) {
          const sep = " | ";
          const rowText = cellTexts.join(sep);
          const rowFlags = new Uint8Array(rowText.length);
          let pos = 0;
          for (let i = 0; i < cellTexts.length; i++) {
            rowFlags.set(cellFlags[i]!, pos);
            pos += cellTexts[i]!.length + sep.length;
          }
          paragraphs.push({
            text: rowText,
            flags: rowFlags,
            isHeading: false,
            isTableRow: true,
            unitIndex: 1,
          });
        }
      }
    } else {
      const parsed = parseParagraphRuns(block, headingStyleIds);
      if (!parsed.text.trim()) continue;
      // Split glued trailing section header (e.g. "...đảm bảo an toànIII. TỰ LUẬN" typed without pressing Enter)
      const gluedHeadingMatch = parsed.text.match(
        /^([\s\S]{10,}?\S)\s*((?:(?:I|II|III|IV|V|VI)[.)\s:]+\s*)?(?:phần\s+(?:[IVX\d]+)\s*[.:)\-–]?\s*)?(?:câu\s+hỏi\s+)?(?:tự\s+luận|trắc\s+nghiệm)\s*:?)\s*$/i,
      );
      if (gluedHeadingMatch) {
        const splitAt = parsed.text.lastIndexOf(gluedHeadingMatch[2]!);
        const headText = parsed.text.slice(0, splitAt);
        const tailText = parsed.text.slice(splitAt);
        paragraphs.push({
          text: headText,
          flags: parsed.flags.subarray(0, splitAt),
          isHeading: parsed.isHeading || isStandaloneBoldHeading(headText, parsed.flags.subarray(0, splitAt)),
          isTableRow: false,
          unitIndex: 1,
        });
        paragraphs.push({
          text: tailText,
          flags: parsed.flags.subarray(splitAt),
          isHeading: true,
          isTableRow: false,
          unitIndex: 1,
        });
      } else {
        const heading = parsed.isHeading || isStandaloneBoldHeading(parsed.text, parsed.flags);
        paragraphs.push({
          text: parsed.text,
          flags: parsed.flags,
          isHeading: heading,
          isTableRow: false,
          unitIndex: 1,
        });
      }
    }
  }

  if (paragraphs.length === 0) {
    return { units: [], paragraphs: [] };
  }

  // Group paragraphs into sections by headings (falling back to ~4000-char parts when unheaded)
  interface RawSection {
    title: string;
    items: StyledParagraph[];
  }
  const sections: RawSection[] = [];
  let current: RawSection = { title: "", items: [] };

  for (const p of paragraphs) {
    if (p.isHeading) {
      if (current.title || current.items.length > 0) {
        sections.push(current);
      }
      current = { title: formatReaderParagraph(p.text).replace(/\n+/g, " "), items: [p] };
    } else {
      current.items.push(p);
    }
  }
  if (current.title || current.items.length > 0) {
    sections.push(current);
  }

  // Drop a leading title-only section (e.g., short document banner with no body paragraphs)
  const effectiveSections =
    sections.length >= 2 &&
    sections[0]!.items.length === 1 &&
    sections[0]!.title.length < 80 &&
    !/[.!?;:]/.test(sections[0]!.title)
      ? sections.slice(1)
      : sections;

  const units: ParsedUnit[] = [];
  for (const sec of effectiveSections) {
    const bodyParas = sec.title && sec.items.length > 1 ? sec.items.slice(1) : sec.items;
    // Keep consecutive `isTableRow` rows joined with single `\n` so structured tables remain cohesive blocks
    const bodyChunks: string[] = [];
    for (let pIdx = 0; pIdx < bodyParas.length; pIdx++) {
      const p = bodyParas[pIdx]!;
      const clean = formatReaderParagraph(p.text);
      if (!clean) continue;
      const prevWasTable = pIdx > 0 && bodyParas[pIdx - 1]?.isTableRow;
      if (bodyChunks.length === 0) {
        bodyChunks.push(clean);
      } else if (p.isTableRow && prevWasTable) {
        bodyChunks[bodyChunks.length - 1] = `${bodyChunks[bodyChunks.length - 1]}\n${clean}`;
      } else {
        bodyChunks.push(clean);
      }
    }
    const bodyText = bodyChunks.join("\n\n");
    const text = sec.title && bodyText.length >= 12 ? bodyText : [sec.title, bodyText].filter(Boolean).join("\n\n");
    if (!text) continue;

    if (!sec.title && text.length > 4000) {
      let buf = "";
      let bufParas: StyledParagraph[] = [];
      for (const p of bodyParas) {
        const clean = formatReaderParagraph(p.text);
        if (!clean) continue;
        if (buf && buf.length + clean.length > 4000) {
          const idx = units.length + 1;
          for (const bp of bufParas) bp.unitIndex = idx;
          units.push({ index: idx, label: `Phần ${idx}`, text: buf });
          buf = "";
          bufParas = [];
        }
        buf = buf ? `${buf}\n\n${clean}` : clean;
        bufParas.push(p);
      }
      if (buf) {
        const idx = units.length + 1;
        for (const bp of bufParas) bp.unitIndex = idx;
        units.push({ index: idx, label: `Phần ${idx}`, text: buf });
      }
    } else {
      const idx = units.length + 1;
      for (const sp of sec.items) sp.unitIndex = idx;
      units.push({
        index: idx,
        label: sec.title ? `Mục ${idx}: ${sec.title}` : `Phần ${idx}`,
        text,
      });
    }
  }

  return { units, paragraphs };
}
