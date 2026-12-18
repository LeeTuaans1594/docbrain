import type { ParsedUnit } from "@/features/documents/types";
import type { Source } from "@/features/chat/citations";
import { splitSentences } from "@/features/documents/chunker";
import { compressUnitBySalience, predictSentenceSalience } from "./salience";

const MAX_UNITS = 24;

/**
 * Extracts a representative body sentence from a unit for citation highlighting,
 * skipping any first line that merely repeats the section heading in `u.label`.
 */
export function extractRepresentativeSnippet(u: ParsedUnit): string {
  const headingSuffix = u.label.replace(/^(?:Mục|Phần|Trang)\s+\d+(?::\s*)?/i, "").trim().toLowerCase();
  const candidates = u.text
    .split(/\n+/)
    .flatMap((line) => splitSentences(line))
    .map((s) => s.replace(/^[•\-*]\s*/, "").trim())
    .filter(Boolean);

  const nonHeading = candidates.filter((c) => !headingSuffix || c.toLowerCase() !== headingSuffix);
  const substantive = nonHeading.filter((c) => c.length >= 28 && predictSentenceSalience(c).role !== "boilerplate");
  const best =
    substantive[0] ??
    nonHeading.find((c) => c.length >= 28) ??
    nonHeading[0] ??
    candidates[0] ??
    u.text;
  return best.replace(/\s+/g, " ").trim().slice(0, 140);
}

/**
 * I01 full-document coverage: every unit gets a share of a fixed character budget, and consecutive
 * units are grouped into ≤ MAX_SOURCES `[S#]` blocks. After the LLM answers with a `sourceId`,
 * `resolve(sourceId, claim)` picks the unit + sentence inside that block that best matches the claim,
 * so citations open the exact page and highlight the supporting sentence.
 */
const BUDGET_CHARS = 28_000;
const MIN_CHARS_PER_UNIT = 160;
const FLOOR_CHARS_PER_UNIT = 70;

const fold = (s: string) =>
  s.toLowerCase().replace(/đ/g, "d").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const words = (s: string) => new Set(fold(s).match(/[a-z0-9]{3,}/g) ?? []);

function sentencesOf(u: ParsedUnit): string[] {
  return u.text
    .split(/\n+/)
    .flatMap((line) => splitSentences(line))
    .map((s) => s.replace(/^[•\-*]\s*/, "").trim())
    .filter((s) => s.length >= 12);
}

export interface UnitSources {
  blocks: string;
  sources: Source[];
  /** Map an LLM `sourceId` (+ the generated claim text) to the precise unit & supporting sentence. */
  resolve: (sourceId: number, claim?: string) => Source;
}

export function buildUnitSources(units: ParsedUnit[], budgetChars = BUDGET_CHARS): UnitSources {
  const n = units.length;
  let perUnit = Math.max(MIN_CHARS_PER_UNIT, Math.floor(budgetChars / Math.max(n, 1)));
  if (perUnit * n > budgetChars * 1.5) perUnit = Math.max(FLOOR_CHARS_PER_UNIT, Math.floor((budgetChars * 1.5) / n));
  const binCount = Math.min(MAX_UNITS, n);
  const bins: ParsedUnit[][] = Array.from({ length: binCount }, (_, i) =>
    units.slice(Math.floor((i * n) / binCount), Math.floor(((i + 1) * n) / binCount)),
  );

  const sources: Source[] = [];
  const lines: string[] = [];
  bins.forEach((members, idx) => {
    const sid = idx + 1;
    const first = members[0];
    const last = members[members.length - 1];
    const label = members.length === 1 ? first.label : `${first.label} → ${last.label}`;
    sources.push({ sid, unitStart: first.index, unitEnd: last.index, label, snippet: extractRepresentativeSnippet(first) });
    const body =
      members.length === 1
        ? compressUnitBySalience(first.text, perUnit)
        : members.map((u) => `(${u.label}) ${compressUnitBySalience(u.text, perUnit)}`).join("\n");
    lines.push(`[S${sid}] (${label})\n${body}`);
  });

  const resolve = (sourceId: number, claim?: string): Source => {
    const idx = Math.max(0, Math.min(bins.length - 1, sourceId - 1));
    const members = bins[idx] ?? [];
    const sid = idx + 1;
    if (members.length === 0) return resolveSource(sources, sourceId);
    const want = claim ? words(claim) : new Set<string>();
    let best: { u: ParsedUnit; sentence: string; score: number } | null = null;
    if (want.size > 0) {
      for (const u of members) {
        for (const s of sentencesOf(u)) {
          let score = 0;
          for (const w of words(s)) if (want.has(w)) score++;
          if (score > (best?.score ?? 0)) best = { u, sentence: s, score };
        }
      }
    }
    const u = best && best.score >= 2 ? best.u : members[0];
    const snippet = best && best.score >= 2 ? best.sentence.replace(/\s+/g, " ").slice(0, 140) : extractRepresentativeSnippet(u);
    return { sid, unitStart: u.index, unitEnd: u.index, label: u.label, snippet };
  };

  return { blocks: lines.join("\n\n"), sources, resolve };
}

/** Resolves a 1-based `sourceId` returned by the LLM to a valid `Source` (clamped if out of range). */
export function resolveSource(sources: Source[], sourceId: number): Source {
  const exact = sources.find((s) => s.sid === sourceId);
  if (exact) return exact;
  const clamped = Math.max(0, Math.min(sources.length - 1, sourceId - 1));
  return sources[clamped] ?? { sid: 1, unitStart: 1, unitEnd: 1, label: "Trang 1", snippet: "" };
}

