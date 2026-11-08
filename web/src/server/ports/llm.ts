import "server-only";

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
}

export const EMBEDDING_DIM = 768;
