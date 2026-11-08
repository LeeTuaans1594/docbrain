/** Port: Natural Language Inference (NLI) trustworthiness verifier (F07, ADR 0004). */

export type NliLabel = "entailment" | "neutral" | "contradiction" | "unverified";

export interface NliPair {
  premise: string;
  hypothesis: string;
}

export interface NliVerdict {
  label: NliLabel;
  /** Confidence in [0, 1] (0 when label === "unverified"). */
  confidence: number;
}

export interface NliPort {
  readonly name: string;
  /**
   * Verifies each (premise, hypothesis) pair.
   * Graceful degradation (F07): on timeout/sleeping service, returns `label: "unverified"`
   * instead of failing the user's request.
   */
  verify(pairs: NliPair[]): Promise<NliVerdict[]>;
}

