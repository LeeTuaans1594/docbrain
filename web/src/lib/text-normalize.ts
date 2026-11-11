/**
 * Text normalization for extracted document text (Vietnamese + English).
 * Pure & isomorphic: used in the browser worker and on the server.
 */

const BULLET_RE = /^([-•▪●◦*–]|\d+[.)]|[a-zA-Z][.)])\s/;
const SENTENCE_END_RE = /[.!?:;…"”')\]]$/;
const STARTS_UPPER_RE = /^[\p{Lu}\d"“(\[]/u;
const PAGE_NUM_ONLY_RE =
  /^\s*(?:-\s*\d{1,4}\s*-|(?:trang|page)\s+\d{1,4}(?:\s*(?:\/|of|trên)\s*\d{1,4})?)\s*$/i;

const NAMED_ENTITIES: Record<string, string> = {
  "&nbsp;": " ",
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&apos;": "'",
  "&#39;": "'",
  "&ndash;": "–",
  "&mdash;": "—",
  "&ldquo;": "“",
  "&rdquo;": "”",
  "&lsquo;": "‘",
  "&rsquo;": "’",
  "&hellip;": "…",
  "&bull;": "•",
};

/** Decode named, decimal (`&#160;`), and hex (`&#x2019;`) HTML entities. */
export function decodeHtmlEntities(raw: string): string {
  return raw
    .replace(
      /&(?:nbsp|amp|lt|gt|quot|apos|#39|ndash|mdash|ldquo|rdquo|lsquo|rsquo|hellip|bull);/gi,
      (m) => NAMED_ENTITIES[m.toLowerCase()] ?? m,
    )
    .replace(/&#(\d{1,7});/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return code === 160 ? " " : code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/&#x([0-9a-f]{1,6});/gi, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return code === 0xa0 ? " " : code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    });
}

/** Unicode NFC + decode HTML entities + unify line endings + strip control/soft-hyphen chars. */
export function basicClean(input: string): string {
  return decodeHtmlEntities(input)
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/\u00AD/g, "") // soft hyphen
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\uFFFD]/g, "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "") // zero-width chars
    .replace(/\t/g, " ")
    .replace(/[ \u00A0]+/g, " ");
}

/**
 * Re-flow PDF layout lines into paragraphs.
 * A line break is kept as a paragraph break when the next line looks like the
 * start of a new block (bullet, or capitalised after a sentence end / short line).
 * Otherwise lines are joined with a space; "word-\nword" hyphenation is merged.
 */
export function reflowLines(input: string): string {
  const rawLines = basicClean(input)
    .split("\n")
    .map((l) => l.trim());
  const nonPageLines = rawLines.filter((l) => !PAGE_NUM_ONLY_RE.test(l));
  const lines = nonPageLines.some((l) => l.length > 0) ? nonPageLines : rawLines;

  const maxLen = lines.reduce((m, l) => Math.max(m, l.length), 0);
  const paragraphs: string[] = [];
  let current = "";

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line === "") {
      if (current) paragraphs.push(current);
      current = "";
      continue;
    }
    if (!current) {
      current = line;
    } else {
      const prev = lines[i - 1] ?? "";
      const isShortPrev = prev.length < maxLen * 0.6;
      const newBlock =
        BULLET_RE.test(line) ||
        (STARTS_UPPER_RE.test(line) && (SENTENCE_END_RE.test(prev) || isShortPrev));

      if (newBlock) {
        paragraphs.push(current);
        current = line;
      } else if (/\p{L}-$/u.test(current) && /^\p{Ll}/u.test(line)) {
        current = current.slice(0, -1) + line; // de-hyphenate
      } else {
        current = `${current} ${line}`;
      }
    }
  }
  if (current) paragraphs.push(current);
  return paragraphs.join("\n\n");
}

/** Count "meaningful" characters (letters/digits) — used to detect scanned PDFs. */
export function meaningfulCharCount(text: string): number {
  const m = text.match(/[\p{L}\p{N}]/gu);
  return m ? m.length : 0;
}

