export interface Segment {
  text: string;
  hit: boolean;
}

export const MAX_QUOTE_CHARS = 500;

/**
 * Split `text` into segments marking occurrences of `quote` (case-insensitive,
 * whitespace-tolerant across line/paragraph breaks, NFC). Used to highlight cited passages.
 */
export function highlightSegments(text: string, quote?: string | null): Segment[] {
  const t = text.normalize("NFC");
  const q = quote?.normalize("NFC").trim().slice(0, MAX_QUOTE_CHARS);
  if (!q || q.length < 2) return [{ text: t, hit: false }];
  const escaped = q
    .split(/\s+/)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("\\s+");
  const re = new RegExp(escaped, "giu");
  const out: Segment[] = [];
  let last = 0;
  for (const m of t.matchAll(re)) {
    const start = m.index ?? 0;
    if (start > last) out.push({ text: t.slice(last, start), hit: false });
    out.push({ text: m[0], hit: true });
    last = start + m[0].length;
  }
  if (last < t.length) out.push({ text: t.slice(last), hit: false });
  return out.length ? out : [{ text: t, hit: false }];
}
