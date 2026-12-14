import "server-only";
import type { z } from "zod";

export type EmbedTask = "document" | "query";

/**
 * Task-specific latency & reasoning tier:
 * - "fast": minimal thinking budget (~1.1–1.8s) for classification, summary, flashcards, mindmap, grounded chat.
 * - "balanced": low thinking budget for deep concept guides & multi-document comparison.
 * - "deep": medium thinking budget on stronger flash models for unanswered exam solving & verification.
 */
export type LlmTier = "fast" | "balanced" | "deep";

export interface TextGenRequest {
  system: string;
  prompt: string;
  temperature?: number;
  maxOutputTokens?: number;
  tier?: LlmTier;
  /** Optional model pin for cross-model adversarial verification (falls back cleanly on 429). */
  preferredModel?: string;
}

/** Port: LLM provider (Gemini or mock). */
export interface LlmPort {
  readonly name: string;
  /** Returns L2-normalized vectors of length EMBEDDING_DIM. */
  embed(texts: string[], task: EmbedTask): Promise<number[][]>;
  /** Streams generated text chunks. */
  streamText(req: TextGenRequest): AsyncIterable<string>;
  /** Generates structured JSON validated by the given Zod schema (F04, F06). */
  generateJson<T>(req: TextGenRequest, schema: z.ZodType<T>): Promise<T>;
}

export const EMBEDDING_DIM = 768;
