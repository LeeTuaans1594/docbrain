import type { ParsedUnit } from "@/features/documents/types";
import type { Source } from "@/features/chat/citations";
import { splitSentences } from "@/features/documents/chunker";

const MAX_UNITS = 24;
const MAX_CHARS_PER_UNIT = 1200;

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
    const snippet = (splitSentences(u.text.replace(/\n+/g, " "))[0] ?? u.text).slice(0, 120);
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

