import "server-only";
import { EMBEDDING_DIM, type EmbedTask, type LlmPort, type TextGenRequest } from "@/server/ports/llm";
import { NOT_FOUND, parseQaPrompt } from "@/features/chat/prompts";
import { keywordScore } from "@/features/chat/retrieval";
import { splitSentences } from "@/features/documents/chunker";

/** FNV-1a 32-bit hash. */
function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Deterministic "hashing trick" bag-of-words embedding. Not semantic, but texts
 * sharing words get similar vectors — enough to exercise retrieval in mock mode.
 */
export function hashEmbed(text: string, dim = EMBEDDING_DIM): number[] {
  const v = new Array<number>(dim).fill(0);
  const tokens = text.normalize("NFC").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  for (const t of tokens) {
    const h = fnv1a(t);
    v[h % dim] += h & 1 ? 1 : -1;
  }
  const norm = Math.hypot(...v) || 1;
  return v.map((x) => x / norm);
}

/**
 * Mock LLM: deterministic, grounded answers built from the best-matching passage,
 * so E2E tests can assert citations without API keys (ADR 0005).
 */
export class MockLlm implements LlmPort {
  readonly name = "mock";

  async embed(texts: string[], _task: EmbedTask) {
    void _task;
    return texts.map((t) => hashEmbed(t));
  }

  async *streamText(req: TextGenRequest): AsyncIterable<string> {
    const { question, passages } = parseQaPrompt(req.prompt);
    const best = passages
      .map((p) => ({ p, s: keywordScore(question, p.content) }))
      .sort((a, b) => b.s - a.s)[0];
    const answer =
      !best || best.s === 0
        ? NOT_FOUND
        : `Theo tài liệu: ${splitSentences(best.p.content.replace(/\n+/g, " "))[0] ?? best.p.content} [S${best.p.sid}]`;
    for (const word of answer.split(/(?<= )/)) {
      await new Promise((r) => setTimeout(r, 5));
      yield word;
    }
  }
}
