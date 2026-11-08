import "server-only";
import { z } from "zod";
import type { NliPair, NliPort, NliVerdict } from "@/server/ports/nli";
import { log } from "@/server/logger";

const ResponseSchema = z.object({
  verdicts: z.array(
    z.object({
      label: z.enum(["entailment", "neutral", "contradiction"]),
      confidence: z.number().min(0).max(1),
    }),
  ),
});

export interface HfNliConfig {
  url: string;
  secret?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
}

/**
 * Calls the self-trained ONNX NLI microservice on Hugging Face Space (`POST /verify`).
 * Graceful degradation (F07): if the Space is sleeping, times out, or returns an error,
 * returns `label: "unverified"` for all pairs so the app continues smoothly.
 */
export class HfNliAdapter implements NliPort {
  readonly name = "hf-nli";
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;

  constructor(private readonly cfg: HfNliConfig) {
    this.timeoutMs = cfg.timeoutMs ?? 4500;
    this.fetchFn = cfg.fetchFn ?? fetch;
  }

  async verify(pairs: NliPair[]): Promise<NliVerdict[]> {
    if (pairs.length === 0) return [];
    const fallback = (): NliVerdict[] => pairs.map(() => ({ label: "unverified", confidence: 0 }));
    try {
      const endpoint = `${this.cfg.url.replace(/\/$/, "")}/verify`;
      const res = await this.fetchFn(endpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(this.cfg.secret ? { "x-nli-secret": this.cfg.secret } : {}),
        },
        body: JSON.stringify({ pairs }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (!res.ok) {
        log("warn", "nli.http_error", { status: res.status });
        return fallback();
      }
      const parsed = ResponseSchema.safeParse(await res.json());
      if (!parsed.success || parsed.data.verdicts.length !== pairs.length) {
        log("warn", "nli.invalid_payload", {});
        return fallback();
      }
      return parsed.data.verdicts;
    } catch (err) {
      log("warn", "nli.unreachable", { message: err instanceof Error ? err.message : String(err) });
      return fallback();
    }
  }
}

