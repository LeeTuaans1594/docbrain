"use server";

import { getDeps } from "@/server/container";
import { requireUser } from "@/server/dal/session";
import type { Source } from "@/features/chat/citations";
import type { NliVerdict } from "@/server/ports/nli";
import { extractCitedClaims, verifyClaimsAgainstUnits, type VerifiedClaim } from "./service";

export type VerifyAnswerResult =
  | { ok: true; overall: NliVerdict; claims: VerifiedClaim[] }
  | { ok: false; error: string };

export async function verifyAnswerAction(input: {
  documentId: string;
  text: string;
  sources: Source[];
}): Promise<VerifyAnswerResult> {
  try {
    const user = await requireUser();
    const deps = await getDeps();
    const rawClaims = extractCitedClaims(input.text, input.sources);
    const res = await verifyClaimsAgainstUnits(deps, {
      userId: user.id,
      documentId: input.documentId,
      claims: rawClaims,
    });
    return { ok: true, overall: res.overall, claims: res.claims };
  } catch {
    return {
      ok: true,
      overall: { label: "unverified", confidence: 0 },
      claims: [],
    };
  }
}
