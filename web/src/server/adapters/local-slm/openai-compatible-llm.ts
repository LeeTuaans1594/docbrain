import "server-only";
import type { z } from "zod";
import { type EmbedTask, type LlmPort, type TextGenRequest } from "@/server/ports/llm";
import { subwordEmbed } from "@/server/adapters/autonomous/extractive-llm";

export interface OpenAiCompatibleSlmConfig {
  baseUrl: string;
  model: string;
  apiKey?: string;
}

function extractFirstJsonObject(raw: string): string {
  const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return cleaned.slice(firstBrace, lastBrace + 1);
  }
  return cleaned;
}

/**
 * Vendor-Agnostic Local / Self-Hosted SLM Adapter (`LlmPort` — Zero Vendor Lock-in):
 * Connects DocBrain directly to our QLoRA fine-tuned `Qwen2.5-3B-DocBrain` / `Qwen2.5-1.5B-DocBrain`
 * GGUF model served via `Ollama`, `llama.cpp`, `vLLM`, or a $0 HuggingFace Space (`LOCAL_LLM_BASE_URL`),
 * using 0-token local `subwordEmbed` vectors so zero commercial token APIs are required.
 */
export class OpenAiCompatibleLlm implements LlmPort {
  readonly name = "local-slm";
  private readonly baseUrl: string;

  constructor(private readonly cfg: OpenAiCompatibleSlmConfig) {
    this.baseUrl = cfg.baseUrl.replace(/\/+$/, "");
  }

  async embed(texts: string[], _task: EmbedTask): Promise<number[][]> {
    void _task;
    return texts.map((t) => subwordEmbed(t));
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (this.cfg.apiKey) h["Authorization"] = `Bearer ${this.cfg.apiKey}`;
    return h;
  }

  async *streamText(req: TextGenRequest): AsyncIterable<string> {
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        model: this.cfg.model,
        stream: true,
        temperature: req.temperature ?? 0.2,
        max_tokens: req.maxOutputTokens ?? 1200,
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.prompt },
        ],
      }),
      signal: AbortSignal.timeout(30_000),
    });

    if (!res.ok || !res.body) {
      throw new Error(`local_slm_http_${res.status}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("data:")) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === "[DONE]") return;
        try {
          const parsed = JSON.parse(payload) as {
            choices?: { delta?: { content?: string } }[];
          };
          const delta = parsed.choices?.[0]?.delta?.content;
          if (delta) yield delta;
        } catch {
          // Ignore partial SSE comment lines
        }
      }
    }
  }

  async generateJson<T>(req: TextGenRequest, schema: z.ZodType<T>): Promise<T> {
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({
        model: this.cfg.model,
        stream: false,
        temperature: req.temperature ?? 0.15,
        max_tokens: req.maxOutputTokens ?? 2048,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: `${req.system}\nIMPORTANT: Return ONLY a valid JSON object matching the requested fields.`,
          },
          { role: "user", content: req.prompt },
        ],
      }),
      signal: AbortSignal.timeout(45_000),
    });

    if (!res.ok) {
      throw new Error(`local_slm_http_${res.status}`);
    }
    const body = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const rawText = body.choices?.[0]?.message?.content ?? "{}";
    const jsonText = extractFirstJsonObject(rawText);
    return schema.parse(JSON.parse(jsonText));
  }
}

