import "server-only";
import type { z } from "zod";

export type EmbedTask = "document" | "query";

export interface TextGenRequest {
  system: string;
  prompt: string;
  temperature?: number;
  maxOutputTokens?: number;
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
