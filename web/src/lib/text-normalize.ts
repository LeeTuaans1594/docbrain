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

const TCVN3_CHAR_MAP: Record<string, string> = {
  "\u00A1": "Ă", "\u00A2": "Â", "\u00A3": "Ê", "\u00A4": "Ô", "\u00A5": "Ơ", "\u00A6": "Ư", "\u00A7": "Đ",
  "\u00A8": "ă", "\u00A9": "â", "\u00AA": "ê", "\u00AB": "ô", "\u00AC": "ơ", "\u00AD": "ư", "\u00AE": "đ",
  "\u00B5": "à", "\u00B6": "ả", "\u00B7": "ã", "\u00B8": "á", "\u00B9": "ạ",
  "\u00BB": "ằ", "\u00BC": "ẳ", "\u00BD": "ẵ", "\u00BE": "ắ", "\u00C6": "ặ",
  "\u00C7": "ầ", "\u00C8": "ẩ", "\u00C9": "ẫ", "\u00CA": "ấ", "\u00CB": "ậ",
  "\u00CC": "è", "\u00CE": "ẻ", "\u00CF": "ẽ", "\u00D0": "é", "\u00D1": "ẹ",
  "\u00D2": "ề", "\u00D3": "ể", "\u00D4": "ễ", "\u00D5": "ế", "\u00D6": "ệ",
  "\u00D7": "ì", "\u00D8": "ỉ", "\u00DC": "ĩ", "\u00DD": "í", "\u00DE": "ị",
  "\u00DF": "ò", "\u00E1": "ỏ", "\u00E2": "õ", "\u00E3": "ó", "\u00E4": "ọ",
  "\u00E5": "ồ", "\u00E6": "ổ", "\u00E7": "ỗ", "\u00E8": "ố", "\u00E9": "ộ",
  "\u00EA": "ờ", "\u00EB": "ở", "\u00EC": "ỡ", "\u00ED": "ớ", "\u00EE": "ợ",
  "\u00EF": "ù", "\u00F1": "ủ", "\u00F2": "ũ", "\u00F3": "ú", "\u00F4": "ụ",
  "\u00F5": "ừ", "\u00F6": "ử", "\u00F7": "ữ", "\u00F8": "ứ", "\u00F9": "ự",
  "\u00FA": "ỳ", "\u00FB": "ỷ", "\u00FC": "ỹ", "\u00FD": "ý", "\u00FE": "ỵ",
};

const UNICODE_VI_EXTENDED_RE = /[\u0102\u0103\u0110\u0111\u0128\u0129\u0168\u0169\u01A0\u01A1\u01AF\u01B0\u1EA0-\u1EF9]/;
const TCVN3_SIGNATURE_RE =
  /(?:[A-Za-z\u00A7\u00AE][\u00A6\u00A8-\u00AD\u00B5-\u00BE\u00C6-\u00DE\u00F1\u00F5-\u00F9]|[\u00A7\u00AE][\u00A8-\u00FEa-zA-Z])/g;

/**
 * Deterministically converts legacy Vietnamese TCVN3 (`.VnTime`) 8-bit text to Unicode NFC.
 * Only activates when the text has ZERO modern Unicode Vietnamese codepoints and >= 3 TCVN3 syllable markers.
 */
export function convertLegacyTcvn3IfDetected(raw: string): string {
  if (!raw || UNICODE_VI_EXTENDED_RE.test(raw)) return raw;
  const hits = raw.match(TCVN3_SIGNATURE_RE);
  if (!hits || hits.length < 3) return raw;
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]!;
    out += TCVN3_CHAR_MAP[ch] ?? ch;
  }
  return out;
}

/** Unicode NFC + legacy TCVN3 recovery + decode HTML entities + unify line endings + strip control chars. */
export function basicClean(input: string): string {
  return convertLegacyTcvn3IfDetected(decodeHtmlEntities(input))
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/\u00AD/g, "") // soft hyphen (safe after TCVN3 check)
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

