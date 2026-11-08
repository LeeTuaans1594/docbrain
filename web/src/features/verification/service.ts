import "server-only";
import type { DocumentRepo } from "@/server/ports/repos";
import type { NliPair, NliPort, NliVerdict } from "@/server/ports/nli";
import type { Source } from "@/features/chat/citations";

export interface VerificationDeps {
  repo: DocumentRepo;
  nli: NliPort;
}

export interface VerifiedClaim {
  text: string;
  sourceLabel: string;
  unitIndex: number;
  verdict: NliVerdict;
}

const CITE_SPLIT_RE = /([^.!?\n]*?\[S(\d+)\][^.!?\n]*[.!?]?)/g;

/**
 * Extracts cited statements from a streamed RAG answer (`text` containing `[S#]`)
 * and resolves each statement to the cited source's `unitStart`.
 */
export function extractCitedClaims(
  text: string,
  sources: Source[],
): { text: string; sourceLabel: string; unitIndex: number }[] {
  const bySid = new Map(sources.map((s) => [s.sid, s]));
  const claims: { text: string; sourceLabel: string; unitIndex: number }[] = [];

  for (const m of text.matchAll(CITE_SPLIT_RE)) {
    const rawSegment = m[1] ?? "";
    const sid = Number(m[2]);
    const source = bySid.get(sid);
    if (!source) continue;
    const cleaned = rawSegment.replace(/\[S\d+\]/g, "").replace(/\s+/g, " ").trim();
    if (cleaned.length >= 6) {
      claims.push({
        text: cleaned,
        sourceLabel: source.label,
        unitIndex: source.unitStart,
      });
    }
  }

  if (claims.length === 0 && sources.length > 0) {
    const cleaned = text.replace(/\[S\d+\]/g, "").replace(/\s+/g, " ").trim();
    if (cleaned.length >= 6) {
      claims.push({
        text: cleaned,
        sourceLabel: sources[0].label,
        unitIndex: sources[0].unitStart,
      });
    }
  }
  return claims;
}

/** Aggregates sentence-level verdicts into a single summary verdict (worst-case or average). */
export function summarizeVerdicts(verdicts: NliVerdict[]): NliVerdict {
  if (verdicts.length === 0) return { label: "unverified", confidence: 0 };
  if (verdicts.some((v) => v.label === "unverified")) {
    return { label: "unverified", confidence: 0 };
  }
  const contradiction = verdicts.find((v) => v.label === "contradiction");
  if (contradiction) return contradiction;
  const neutral = verdicts.find((v) => v.label === "neutral");
  if (neutral) return neutral;
  const avg = verdicts.reduce((s, v) => s + v.confidence, 0) / verdicts.length;
  return { label: "entailment", confidence: Number(avg.toFixed(2)) };
}

export async function verifyClaimsAgainstUnits(
  deps: VerificationDeps,
  input: {
    userId: string;
    documentId: string;
    claims: { text: string; sourceLabel: string; unitIndex: number }[];
  },
): Promise<{ overall: NliVerdict; claims: VerifiedClaim[] }> {
  if (input.claims.length === 0) {
    return { overall: { label: "unverified", confidence: 0 }, claims: [] };
  }
  const units = await deps.repo.getUnits(input.userId, input.documentId);
  const unitMap = new Map(units.map((u) => [u.index, u.text]));

  const pairs: NliPair[] = input.claims.map((c) => ({
    premise: unitMap.get(c.unitIndex) ?? "",
    hypothesis: c.text,
  }));

  const verdicts = await deps.nli.verify(pairs);
  const verified: VerifiedClaim[] = input.claims.map((c, idx) => ({
    ...c,
    verdict: verdicts[idx] ?? { label: "unverified", confidence: 0 },
  }));

  return {
    overall: summarizeVerdicts(verified.map((v) => v.verdict)),
    claims: verified,
  };
}
