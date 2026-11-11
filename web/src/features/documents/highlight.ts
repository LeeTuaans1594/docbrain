export interface Segment {
  text: string;
  hit: boolean;
}

export const MAX_QUOTE_CHARS = 500;

function exactTokenPattern(word: string): string {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return escaped
    .replace(/["“”„']/g, '["“”„\'’‘]')
    .replace(/[-–—]/g, "[-–—]");
}

function looseTokenPattern(word: string): string {
  const stripped = word.replace(/^[,;:."“”„'’‘\-–—()]+|[,;:."“”„'’‘\-–—()]+$/g, "");
  const target = stripped.length > 0 ? stripped : word;
  return exactTokenPattern(target);
}

function buildQuoteRegex(words: string[], loose = false): RegExp | null {
  const clean = words.map(loose ? looseTokenPattern : exactTokenPattern).filter(Boolean);
  if (clean.length === 0) return null;
  const sep = loose ? '[\\s.,;:•|"“”„\'’‘\\-–—()]+' : "\\s+";
  return new RegExp(clean.join(sep), "giu");
}

/**
 * Split `text` into segments marking occurrences of `quote` (case-insensitive,
 * whitespace/quote/dash-tolerant across line/paragraph breaks, NFC).
 * Includes a loose punctuation pass and an anchor fallback (first 7 words) when an LLM snippet has minor drift.
 */
export function highlightSegments(text: string, quote?: string | null): Segment[] {
  const t = text.normalize("NFC");
  const q = quote?.normalize("NFC").trim().slice(0, MAX_QUOTE_CHARS);
  if (!q || q.length < 2) return [{ text: t, hit: false }];

  const exactWords = q.split(/\s+/).filter(Boolean);
  const trimmedQ = q.replace(/^[…"“”'‘’\s]+|[…"“”'‘’\s.]+$/g, "").trim();
  const looseWords = (trimmedQ || q).split(/\s+/).filter(Boolean);

  const candidates: RegExp[] = [];
  const exactRe = buildQuoteRegex(exactWords, false);
  if (exactRe) candidates.push(exactRe);
  const looseRe = buildQuoteRegex(looseWords, true);
  if (looseRe) candidates.push(looseRe);
  if (looseWords.length >= 6) {
    const anchorRe = buildQuoteRegex(looseWords.slice(0, Math.min(8, looseWords.length - 1)), true);
    if (anchorRe) candidates.push(anchorRe);
  }
  if (looseWords.length >= 10) {
    const midRe = buildQuoteRegex(looseWords.slice(1, 7), true);
    if (midRe) candidates.push(midRe);
  }

  for (const re of candidates) {
    const matches = [...t.matchAll(re)];
    if (matches.length > 0) {
      const out: Segment[] = [];
      let last = 0;
      for (const m of matches) {
        const start = m.index ?? 0;
        if (start > last) out.push({ text: t.slice(last, start), hit: false });
        out.push({ text: m[0], hit: true });
        last = start + m[0].length;
      }
      if (last < t.length) out.push({ text: t.slice(last), hit: false });
      return out;
    }
  }

  return [{ text: t, hit: false }];
}
