import "server-only";
import { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { EMBEDDING_DIM, type EmbedTask, type LlmPort, type TextGenRequest } from "@/server/ports/llm";
import { withRetry } from "@/server/retry";

export interface GeminiConfig {
  apiKey: string;
  embedModel: string;
  genModel: string;
}

/** Minimal surface of the SDK we use (lets tests inject a fake client). */
export interface GenAIClientLike {
  models: Pick<GoogleGenAI["models"], "embedContent" | "generateContentStream" | "generateContent">;
}

export function l2normalize(v: number[]): number[] {
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
}

/** Gemini adapter (ADR 0001). Embeddings use MRL truncation to 768 dims → must re-normalize. */
export class GeminiLlm implements LlmPort {
  readonly name = "gemini";
  private readonly client: GenAIClientLike;

  constructor(
    private readonly cfg: GeminiConfig,
    client?: GenAIClientLike,
  ) {
    this.client = client ?? new GoogleGenAI({ apiKey: cfg.apiKey });
  }

  async embed(texts: string[], task: EmbedTask): Promise<number[][]> {
    if (texts.length === 0) return [];
    const res = await withRetry(() =>
      this.client.models.embedContent({
        model: this.cfg.embedModel,
        contents: texts,
        config: {
          taskType: task === "document" ? "RETRIEVAL_DOCUMENT" : "RETRIEVAL_QUERY",
          outputDimensionality: EMBEDDING_DIM,
        },
      }),
    );
    const vectors = (res.embeddings ?? []).map((e) => e.values ?? []);
    if (vectors.length !== texts.length || vectors.some((v) => v.length !== EMBEDDING_DIM)) {
      throw new Error("embedding_shape_mismatch");
    }
    return vectors.map(l2normalize);
  }

  async *streamText(req: TextGenRequest): AsyncIterable<string> {
    const stream = await withRetry(() =>
      this.client.models.generateContentStream({
        model: this.cfg.genModel,
        contents: req.prompt,
        config: {
          systemInstruction: req.system,
          temperature: req.temperature ?? 0.2,
          maxOutputTokens: req.maxOutputTokens ?? 1024,
        },
      }),
    );
    for await (const chunk of stream) {
      if (chunk.text) yield chunk.text;
    }
  }

  async generateJson<T>(req: TextGenRequest, schema: z.ZodType<T>): Promise<T> {
    const res = await withRetry(() =>
      this.client.models.generateContent({
        model: this.cfg.genModel,
        contents: req.prompt,
        config: {
          systemInstruction: req.system,
          temperature: req.temperature ?? 0.2,
          maxOutputTokens: req.maxOutputTokens ?? 2048,
          responseMimeType: "application/json",
          responseJsonSchema: z.toJSONSchema(schema),
        },
      }),
    );
    return schema.parse(JSON.parse(res.text ?? "{}"));
  }
}

