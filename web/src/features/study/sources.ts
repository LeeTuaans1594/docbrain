import type { ParsedUnit } from "@/features/documents/types";
import type { Source } from "@/features/chat/citations";
import { splitSentences } from "@/features/documents/chunker";

const MAX_UNITS = 24;
const MAX_CHARS_PER_UNIT = 1200;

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
  const best =
    nonHeading.find((c) => c.length >= 28) ??
    nonHeading[0] ??
    candidates[0] ??
    u.text;
  return best.replace(/\s+/g, " ").trim().slice(0, 140);
}

/**
 * Picks up to MAX_UNITS evenly-spaced units across the document and builds
 * `[S1]..[Sn]` prompt blocks + `Source[]` metadata for clickable citations.
 */
export function buildUnitSources(units: ParsedUnit[]): { blocks: string; sources: Source[] } {
  const chosen: ParsedUnit[] =
    units.length <= MAX_UNITS
      ? units
      : Array.from({ length: MAX_UNITS }, (_, i) => units[Math.floor((i * units.length) / MAX_UNITS)]);

  const sources: Source[] = [];
  const lines: string[] = [];

  chosen.forEach((u, idx) => {
    const sid = idx + 1;
    const snippet = extractRepresentativeSnippet(u);
    sources.push({
      sid,
      unitStart: u.index,
      unitEnd: u.index,
      label: u.label,
      snippet,
    });
    lines.push(`[S${sid}] (${u.label})\n${u.text.slice(0, MAX_CHARS_PER_UNIT)}`);
  });

  return { blocks: lines.join("\n\n"), sources };
}

/** Resolves a 1-based `sourceId` returned by the LLM to a valid `Source` (clamped if out of range). */
export function resolveSource(sources: Source[], sourceId: number): Source {
  const exact = sources.find((s) => s.sid === sourceId);
  if (exact) return exact;
  const clamped = Math.max(0, Math.min(sources.length - 1, sourceId - 1));
  return sources[clamped] ?? { sid: 1, unitStart: 1, unitEnd: 1, label: "Trang 1", snippet: "" };
}

