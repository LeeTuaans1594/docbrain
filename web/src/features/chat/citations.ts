/** Citation helpers shared by server (validation) and client (rendering). */

export interface Source {
  sid: number;
  unitStart: number;
  unitEnd: number;
  label: string;
  /** Short quote from the start of the chunk — used to highlight it in the viewer. */
  snippet: string;
  /** Populated in Cross-Document Topic RAG (`scope = "category"`) when a source comes from a peer document. */
  documentId?: string;
  documentTitle?: string;
}

export type AnswerPart = { type: "text"; text: string } | { type: "cite"; sid: number };

const CITE_RE = /\[S(\d+)\]/g;

/** Split an answer into text and citation parts, dropping citations to unknown sources. */
export function splitCitations(text: string, validSids: Set<number>): AnswerPart[] {
  const parts: AnswerPart[] = [];
  let last = 0;
  for (const m of text.matchAll(CITE_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) parts.push({ type: "text", text: text.slice(last, idx) });
    const sid = Number(m[1]);
    if (validSids.has(sid)) parts.push({ type: "cite", sid });
    last = idx + m[0].length;
  }
  if (last < text.length) parts.push({ type: "text", text: text.slice(last) });
  return parts;
}

export function citedSids(text: string, validSids: Set<number>): number[] {
  return [...new Set([...text.matchAll(CITE_RE)].map((m) => Number(m[1])).filter((s) => validSids.has(s)))];
}

/** First ~maxChars of the chunk, cut at a word boundary (must exist verbatim in the unit text). */
export function makeSnippet(content: string, maxChars = 120): string {
  const firstPara = content.split(/\n{2,}/)[0].trim();
  if (firstPara.length <= maxChars) return firstPara;
  const cut = firstPara.slice(0, maxChars);
  const sp = cut.lastIndexOf(" ");
  return sp > 40 ? cut.slice(0, sp) : cut;
}

export function unitLabel(kind: "pdf" | "docx", start: number, end: number): string {
  const word = kind === "pdf" ? "Trang" : "Mục";
  return start === end ? `${word} ${start}` : `${word} ${start}–${end}`;
}

/**
 * Compact badge label for citation chips (e.g. turns DOCX heading
 * "Mục 3: Chẩn Đoán Kỹ Thuật: Nguyên Nhân Gốc Rễ..." into "Mục 3" so it never
 * crushes adjacent text; full heading remains in the chip's `title` tooltip).
 */
export function shortCiteLabel(label: string, unitStart?: number): string {
  const m = label.match(/^((?:Trang|Mục|Slide)\s+\d+(?:[–-]\d+)?)\b/i);
  if (m) return m[1];
  if (label.length <= 16) return label;
  if (unitStart !== undefined) return `Mục ${unitStart}`;
  return `${label.slice(0, 14).trim()}…`;
}


