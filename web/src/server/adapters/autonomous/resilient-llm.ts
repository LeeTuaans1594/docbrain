import "server-only";
import type { z } from "zod";
import type { EmbedTask, LlmPort, TextGenRequest } from "@/server/ports/llm";
import { statusOf } from "@/server/retry";
import { log } from "@/server/logger";
import { AutonomousExtractiveLlm } from "./extractive-llm";

/**
 * Exam-Eve Zero-Token Survival Wrapper (`Gate 5`):
 * Wraps the primary generative adapter (`GeminiLlm` or `OpenAiCompatibleLlm`) and guarantees that
 * if external token quotas hit total HTTP 429 exhaustion across all pool models (or local SLM server
 * is temporarily unreachable), grounded study workflows (Q&A, Summary, Flashcards, Mindmap, Concepts,
 * Practice Quiz) automatically survive via DocBrain's self-trained `AutonomousExtractiveLlm` (`0` tokens,
 * `<15ms`) instead of locking students out before an exam.
 *
 * Note: Blind external-knowledge `EXAM_SOLVE_BATCH` is intentionally NOT silently downgraded to extractive
 * guessing unless no cloud pool exists — preserving scientific honesty (`Gate 2` Zero False-Confidence).
 */
export class ResilientHybridLlm implements LlmPort {
  readonly name: string;
  private readonly autonomous = new AutonomousExtractiveLlm("autonomous-fallback");

  constructor(private readonly primary: LlmPort) {
    this.name = primary.name;
  }

  async embed(texts: string[], task: EmbedTask): Promise<number[][]> {
    try {
      return await this.primary.embed(texts, task);
    } catch (err) {
      if (statusOf(err) === 429) {
        log("warn", "llm.embed_429_autonomous_subword_fallback", { count: texts.length });
        return this.autonomous.embed(texts, task);
      }
      throw err;
    }
  }

  async *streamText(req: TextGenRequest): AsyncIterable<string> {
    try {
      for await (const chunk of this.primary.streamText(req)) {
        yield chunk;
      }
    } catch (err) {
      if (statusOf(err) === 429 || (err instanceof Error && err.message.startsWith("local_slm_"))) {
        log("warn", "llm.stream_quota_autonomous_fallback", { primary: this.primary.name });
        for await (const chunk of this.autonomous.streamText(req)) {
          yield chunk;
        }
        return;
      }
      throw err;
    }
  }

  async generateJson<T>(req: TextGenRequest, schema: z.ZodType<T>): Promise<T> {
    try {
      return await this.primary.generateJson(req, schema);
    } catch (err) {
      const isBlindExamSolve = req.prompt.startsWith("EXAM_SOLVE_BATCH");
      const isQuotaOrOffline =
        statusOf(err) === 429 || (err instanceof Error && err.message.startsWith("local_slm_"));
      if (!isBlindExamSolve && isQuotaOrOffline) {
        log("warn", "llm.json_quota_autonomous_fallback", { primary: this.primary.name });
        return this.autonomous.generateJson(req, schema);
      }
      throw err;
    }
  }
}

