/**
 * Pure retrieval helpers (isomorphic, unit-tested). Mirrors the SQL hybrid search
 * (ADR 0003) so the in-memory mock adapter ranks results the same way.
 */

/** Remove Vietnamese/Latin diacritics, lowercase (like Postgres unaccent + simple config). */
export function foldText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

export function tokenize(s: string): string[] {
  return foldText(s).match(/[\p{L}\p{N}]+/gu) ?? [];
}

/** Very common VI/EN function words (folded) that carry no topical signal and never collide with domain nouns. */
const STOPWORDS = new Set(
  (
    "la cua gi va cac nhung co khong duoc trong cho voi mot nay do thi ma de nao sao nhu the bang " +
    "bao nhieu hay ve den khi theo " +
    "the is are a an of what to in and or how why which who for on by with be does do " +
    "explain clearly summarize please can could would should about from according"
  ).split(" "),
);

/** Multi-word accented conversational question prefixes stripped BEFORE diacritic folding (zero homograph collision). */
const CONVERSATIONAL_PHRASES_RE =
  /\b(?:hãy\s+giải\s+thích(?:\s+thật\s+dễ\s+hiểu(?:\s+và\s+trực\s+quan)?)?|giải\s+thích\s+rõ|xin\s+hỏi|cho\s+(?:mình\s+|tôi\s+|bạn\s+)?biết|theo\s+(?:bạn|tài\s+liệu(?:\s+này)?)|tại\s+sao|vì\s+sao|như\s+thế\s+nào|là\s+bao\s+nhiêu|là\s+gì|có\s+ý\s+nghĩa\s+và\s+vai\s+trò\s+gì)\b/giu;

/**
 * Builds two Postgres `websearch_to_tsquery('simple', ...)`-compatible lexical queries:
 * 1. `strict`: stopword-stripped content tokens joined by space (AND precision, preserving Hit@1 >= 92.5%).
 * 2. `relaxedOr`: stopword-stripped content tokens joined by ` or ` (compiled to `|` by `websearch_to_tsquery`
 *    and ranked by `ts_rank_cd` cover density), rescuing long conversational Vietnamese questions & FTS-First fallback.
 */
export function buildLexicalQueries(rawQuery: string): {
  strict: string;
  relaxedOr: string | null;
} {
  const preCleaned = rawQuery.replace(CONVERSATIONAL_PHRASES_RE, " ");
  const rawTokens = tokenize(preCleaned);
  if (rawTokens.length === 0) return { strict: rawQuery.trim(), relaxedOr: null };

  const contentTokens: string[] = [];
  const seen = new Set<string>();
  for (const tok of rawTokens) {
    const isNumberOrCode = /\d/.test(tok);
    if (!isNumberOrCode && (tok.length <= 1 || STOPWORDS.has(tok))) continue;
    if (!seen.has(tok)) {
      seen.add(tok);
      contentTokens.push(tok);
    }
  }

  if (contentTokens.length === 0) {
    return { strict: rawTokens.slice(0, 6).join(" "), relaxedOr: null };
  }

  const strict = contentTokens.slice(0, 7).join(" ");
  const relaxedOr = contentTokens.length >= 2 ? contentTokens.slice(0, 12).join(" or ") : null;
  return { strict, relaxedOr };
}

/** Number of distinct non-stopword tokens in `query` (denominator for `keywordScore` coverage). */
export function queryContentTokenCount(query: string): number {
  return new Set(tokenize(query).filter((t) => t.length > 1 && !STOPWORDS.has(t))).size;
}

/** Simple keyword score: number of distinct non-stopword query tokens present (0 = no match). */
export function keywordScore(query: string, content: string): number {
  const q = new Set(tokenize(query).filter((t) => t.length > 1 && !STOPWORDS.has(t)));
  if (q.size === 0) return 0;
  const c = new Set(tokenize(content));
  let hits = 0;
  for (const t of q) if (c.has(t)) hits++;
  return hits;
}

export function cosine(a: number[], b: number[]): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na * nb) || 1);
}

/**
 * Reciprocal Rank Fusion: score = Σ w / (k + rank). Inputs are ranked id lists (best first).
 */
export function rrfFuse(lists: { ids: string[]; weight?: number }[], k = 50): Map<string, number> {
  const scores = new Map<string, number>();
  for (const { ids, weight = 1 } of lists) {
    ids.forEach((id, i) => scores.set(id, (scores.get(id) ?? 0) + weight / (k + i + 1)));
  }
  return scores;
}
