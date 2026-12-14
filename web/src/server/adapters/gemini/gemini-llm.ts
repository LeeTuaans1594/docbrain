import "server-only";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { z } from "zod";
import {
  EMBEDDING_DIM,
  type EmbedTask,
  type LlmPort,
  type LlmTier,
  type TextGenRequest,
} from "@/server/ports/llm";
import { statusOf, withRetry } from "@/server/retry";
import { log } from "@/server/logger";

const TIER_MODELS: Record<LlmTier, string[]> = {
  fast: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash", "gemini-3.6-flash"],
  balanced: ["gemini-3.5-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"],
  deep: ["gemini-3.5-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"],
};

const TIER_THINKING: Record<LlmTier, ThinkingLevel> = {
  fast: ThinkingLevel.MINIMAL,
  balanced: ThinkingLevel.LOW,
  deep: ThinkingLevel.MEDIUM,
};

const COOLDOWN_MS = 60_000;
const g = globalThis as unknown as { __docbrainModelCooldowns?: Map<string, number> };
const modelCooldowns: Map<string, number> = (g.__docbrainModelCooldowns ??= new Map());

export function resetModelCircuitBreakers(): void {
  modelCooldowns.clear();
}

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

/**
 * Gemini adapter (ADR 0001) with:
 * - Task-tiered `thinkingConfig` (`MINIMAL` / `LOW` / `MEDIUM`) to eliminate wasted thinking latency on JSON/chat tasks.
 * - 60s `ModelCircuitBreaker` on HTTP 429 so throttled models are skipped in 0ms across requests.
 * - L2-normalized 768-dim MRL embeddings.
 */
export class GeminiLlm implements LlmPort {
  readonly name = "gemini";
  private readonly client: GenAIClientLike;
  private readonly keyTag: string;

  constructor(
    private readonly cfg: GeminiConfig,
    client?: GenAIClientLike,
  ) {
    this.client = client ?? new GoogleGenAI({ apiKey: cfg.apiKey });
    this.keyTag = cfg.apiKey.slice(-6);
  }

  private breakerKey(model: string): string {
    return `${this.keyTag}:${model}`;
  }

  private isCoolingDown(model: string): boolean {
    const until = modelCooldowns.get(this.breakerKey(model));
    if (!until) return false;
    if (Date.now() >= until) {
      modelCooldowns.delete(this.breakerKey(model));
      return false;
    }
    return true;
  }

  private tripBreaker(model: string, err: unknown): void {
    const msg = err instanceof Error ? err.message.toLowerCase() : "";
    // Daily quota exhaustion gets a 10-minute cooldown; per-minute rate limit gets 60s
    const duration = /per\s*day|daily|requests_per_day|perday/.test(msg) ? 10 * 60_000 : COOLDOWN_MS;
    modelCooldowns.set(this.breakerKey(model), Date.now() + duration);
  }

  async embed(texts: string[], task: EmbedTask): Promise<number[][]> {
    if (texts.length === 0) return [];
    const res = await withRetry(
      () =>
        this.client.models.embedContent({
          model: this.cfg.embedModel,
          contents: texts,
          config: {
            taskType: task === "document" ? "RETRIEVAL_DOCUMENT" : "RETRIEVAL_QUERY",
            outputDimensionality: EMBEDDING_DIM,
          },
        }),
      { retries: 1, baseMs: 400 },
    );
    const vectors = (res.embeddings ?? []).map((e) => e.values ?? []);
    if (vectors.length !== texts.length || vectors.some((v) => v.length !== EMBEDDING_DIM)) {
      throw new Error("embedding_shape_mismatch");
    }
    return vectors.map(l2normalize);
  }

  private resolveCandidates(req: TextGenRequest): string[] {
    const tier = req.tier;
    const base =
      tier === "balanced" || tier === "deep"
        ? TIER_MODELS[tier]
        : [this.cfg.genModel, ...TIER_MODELS.fast];
    const ordered = req.preferredModel ? [req.preferredModel, ...base] : base;
    const unique = [...new Set(ordered.filter(Boolean))];
    const healthy = unique.filter((m) => !this.isCoolingDown(m));
    // If all candidates are cooling down, still try the full list so requests can recover early
    return healthy.length > 0 ? healthy : unique;
  }

  private async withModelFallback<T>(req: TextGenRequest, fn: (model: string) => Promise<T>): Promise<T> {
    const models = this.resolveCandidates(req);
    let lastErr: unknown;
    for (const model of models) {
      try {
        // Retry 5xx server hiccups quickly; on 429 trip breaker & jump immediately to next model in 0ms!
        return await withRetry(() => fn(model), {
          retries: 1,
          baseMs: 350,
          isRetryable: (err) => (statusOf(err) ?? 0) >= 500,
        });
      } catch (err) {
        lastErr = err;
        const status = statusOf(err);
        if (status === 429) {
          this.tripBreaker(model, err);
          log("warn", "llm.rate_limited_failover", { model, tier: req.tier ?? "fast" });
          continue;
        }
        if (status === 404 || status === 503) {
          this.tripBreaker(model, err);
          continue;
        }
        throw err;
      }
    }
    throw lastErr;
  }

  async *streamText(req: TextGenRequest): AsyncIterable<string> {
    const tier = req.tier ?? "fast";
    const stream = await this.withModelFallback(req, (model) =>
      this.client.models.generateContentStream({
        model,
        contents: req.prompt,
        config: {
          systemInstruction: req.system,
          temperature: req.temperature ?? 0.2,
          maxOutputTokens: req.maxOutputTokens ?? 1200,
          thinkingConfig: { thinkingLevel: TIER_THINKING[tier] },
        },
      }),
    );
    for await (const chunk of stream) {
      if (chunk.text) yield chunk.text;
    }
  }

  async generateJson<T>(req: TextGenRequest, schema: z.ZodType<T>): Promise<T> {
    const t0 = Date.now();
    const tier = req.tier ?? "fast";
    let used = "";
    const res = await this.withModelFallback(req, (model) => {
      used = model;
      return this.client.models.generateContent({
        model,
        contents: req.prompt,
        config: {
          systemInstruction: req.system,
          temperature: req.temperature ?? 0.15,
          maxOutputTokens: Math.max(req.maxOutputTokens ?? 4096, 2048),
          thinkingConfig: { thinkingLevel: TIER_THINKING[tier] },
          responseMimeType: "application/json",
          responseJsonSchema: z.toJSONSchema(schema),
        },
      });
    });
    log("info", "llm.generate_json", {
      model: used,
      tier,
      ms: Date.now() - t0,
      promptChars: req.prompt.length,
      outChars: res.text?.length ?? 0,
    });
    return schema.parse(JSON.parse(res.text ?? "{}"));
  }
}
