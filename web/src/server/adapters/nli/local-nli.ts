import "server-only";
import type { NliPair, NliPort, NliVerdict } from "@/server/ports/nli";

function fold(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d");
}

const STOPWORDS = new Set([
  "la", "va", "cua", "cac", "co", "duoc", "trong", "cho", "voi", "mot", "nhung", "nay", "do",
  "de", "khi", "theo", "tai", "lieu", "trang", "muc", "phan", "the", "and", "of", "to", "in", "is", "for",
]);

const NEGATIONS = /\b(không phải|chưa từng|tuyệt đối không|trái ngược|never|not|contrary)\b/i;

function tokens(s: string): string[] {
  return (
    fold(s)
      .match(/[\p{L}\p{N}]+/gu)
      ?.filter((t: string) => t.length > 1 && !STOPWORDS.has(t)) ?? []
  );
}

/**
 * Extract standalone numeric quantities (ignoring version/model identifiers like `qwen3:1.7b`, `v2.5`, `3d`).
 */
function standaloneNumbers(s: string): string[] {
  const cleaned = s.replace(/[a-zA-Z_]\w*(?:[:./-]\d+(?:\.\d+)?[a-zA-Z]*)*/g, " ");
  return cleaned.match(/(?<![:\w])\b\d+(?:[.,]\d+)?\b(?![:\w])/g) ?? [];
}

/**
 * Local lexical/structural NLI fallback used in mock mode or when `NLI_SERVICE_URL`
 * (HF Space) is not configured yet. Checks token overlap, number consistency, and negation flips.
 */
export class LocalNliAdapter implements NliPort {
  readonly name = "local-nli";

  async verify(pairs: NliPair[]): Promise<NliVerdict[]> {
    return pairs.map(({ premise, hypothesis }) => this.scoreOne(premise, hypothesis));
  }

  private scoreOne(premise: string, hypothesis: string): NliVerdict {
    const pTokens = new Set(tokens(premise));
    const hTokens = tokens(hypothesis);
    if (hTokens.length === 0 || pTokens.size === 0) {
      return { label: "neutral", confidence: 0.6 };
    }

    const hits = hTokens.filter((t) => pTokens.has(t)).length;
    const overlap = hits / hTokens.length;

    // A short hypothesis only contradicts a long premise if the hypothesis ITSELF asserts a number
    // or explicit negation that is absent from the premise.
    const pNums = new Set(standaloneNumbers(premise));
    const hNums = standaloneNumbers(hypothesis);
    const numConflict =
      overlap >= 0.35 && pNums.size > 0 && hNums.length > 0 && hNums.some((n) => !pNums.has(n));
    const negConflict = overlap >= 0.4 && NEGATIONS.test(hypothesis) && !NEGATIONS.test(premise);

    if (numConflict || negConflict) {
      return { label: "contradiction", confidence: 0.86 };
    }
    if (overlap >= 0.38) {
      const conf = Math.min(0.96, Math.round((0.74 + overlap * 0.23) * 100) / 100);
      return { label: "entailment", confidence: conf };
    }
    return { label: "neutral", confidence: Math.round((0.6 + overlap * 0.3) * 100) / 100 };
  }
}
