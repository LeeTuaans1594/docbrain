import "server-only";
import type { z } from "zod";
import { EMBEDDING_DIM, type EmbedTask, type LlmPort, type TextGenRequest } from "@/server/ports/llm";
import { AutonomousExtractiveLlm, subwordEmbed } from "@/server/adapters/autonomous/extractive-llm";

/**
 * Deterministic subword/word signed feature-hashing embedding (768d, L2-normalized).
 * Exported as `hashEmbed` for unit/retrieval test compatibility.
 */
export function hashEmbed(text: string, dim = EMBEDDING_DIM): number[] {
  return subwordEmbed(text, dim);
}

/**
 * Zero-Token Local Mock/Offline LLM Adapter (ADR 0005):
 * Powered by DocBrain's self-trained Pedagogical Salience (`salience-weights.json`) and
 * Pairwise Answer-Type Reranker (`reranker-weights.json`) so local/offline mode and E2E tests
 * run in <15ms with real, citation-grounded extractive intelligence and 0 API keys.
 */
export class MockLlm implements LlmPort {
  readonly name = "mock";
  private readonly engine = new AutonomousExtractiveLlm("mock");

  async embed(texts: string[], task: EmbedTask): Promise<number[][]> {
    return this.engine.embed(texts, task);
  }

  streamText(req: TextGenRequest): AsyncIterable<string> {
    return this.engine.streamText(req);
  }

  async generateJson<T>(req: TextGenRequest, schema: z.ZodType<T>): Promise<T> {
    if (req.prompt.startsWith("EXAM_SOLVE_BATCH")) {
      const ids = [...req.prompt.matchAll(/ID=(\d+)/g)].map((m) => Number(m[1]));
      return schema.parse({
        items: ids.map((id) => ({
          id,
          domainBasis: "Mock LLM solver deterministic test fixture.",
          correctIndices: [0],
          explanation: "Mock solver response for unit/E2E tests (not used in production 0-Token mode).",
          confidence: "medium",
        })),
      });
    }
    return this.engine.generateJson(req, schema);
  }
}
