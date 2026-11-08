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

function numbers(s: string): string[] {
  return s.match(/\b\d+(?:[.,]\d+)?\b/g) ?? [];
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

    // Check number contradiction when topic words overlap
    const pNums = new Set(numbers(premise));
    const hNums = numbers(hypothesis);
    const numConflict = overlap >= 0.3 && hNums.length > 0 && hNums.some((n) => !pNums.has(n));
    const negConflict = overlap >= 0.4 && NEGATIONS.test(hypothesis) !== NEGATIONS.test(premise);

    if (numConflict || negConflict) {
      return { label: "contradiction", confidence: 0.86 };
    }
    if (overlap >= 0.42) {
      const conf = Math.min(0.96, Math.round((0.72 + overlap * 0.25) * 100) / 100);
      return { label: "entailment", confidence: conf };
    }
    return { label: "neutral", confidence: Math.round((0.58 + overlap * 0.3) * 100) / 100 };
  }
}
