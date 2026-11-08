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

/** Very common VI/EN function words (folded) that carry no topical signal. */
const STOPWORDS = new Set(
  (
    "la cua gi va cac nhung co khong duoc trong cho voi mot nay do thi ma de nao sao nhu the bang " +
    "the is are a an of what to in and or how why which who for on by with be does do"
  ).split(" "),
);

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
