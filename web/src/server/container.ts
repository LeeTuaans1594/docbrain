import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { env, isMockMode } from "@/server/env";
import type { DocumentRepo } from "@/server/ports/repos";
import type { LlmPort } from "@/server/ports/llm";
import { MemoryDocumentRepo } from "@/server/adapters/mock/memory-repo";
import { MockLlm } from "@/server/adapters/mock/mock-llm";
import { GeminiLlm } from "@/server/adapters/gemini/gemini-llm";
import { OpenAiCompatibleLlm } from "@/server/adapters/local-slm/openai-compatible-llm";
import { ResilientHybridLlm } from "@/server/adapters/autonomous/resilient-llm";
import { createSupabaseServerClient, type SupabaseServerClient } from "@/server/adapters/supabase/server-client";
import { SupabaseDocumentRepo } from "@/server/adapters/supabase/document-repo";

export const BYOK_COOKIE_NAME = "docbrain_gemini_key";

/**
 * Composition root: the ONLY place that picks concrete adapters (ADR 0001, 0005).
 * Supports:
 * 1. User-supplied BYOK Gemini key (`HttpOnly` cookie),
 * 2. Self-trained QLoRA Local SLM (`LOCAL_LLM_BASE_URL` via Ollama / `llama.cpp`),
 * 3. Tiered Gemini Pool wrapped in `ResilientHybridLlm` (0-token `AutonomousExtractiveLlm` survival on quota exhaustion).
 */
export interface Container {
  mode: "mock" | "real";
  fallbackReason?: "supabase_unreachable";
  usingPersonalKey?: boolean;
  repo: DocumentRepo;
  llm: LlmPort;
  /** Present in real mode (auth + RPCs). */
  supabase?: SupabaseServerClient;
}

let mock: Container | null = null;
let systemPrimaryLlm: LlmPort | null = null;
let sharedMemoryRepo: MemoryDocumentRepo | null = null;
let supaProbe: { ok: boolean; checkedAt: number } | null = null;

async function readByokCookie(): Promise<string | undefined> {
  if (env.DOCBRAIN_MOCK === "1") return undefined;
  try {
    const jar = await cookies();
    const val = jar.get(BYOK_COOKIE_NAME)?.value?.trim();
    return val && val.length >= 20 ? val : undefined;
  } catch {
    return undefined;
  }
}

async function checkSupabaseReachable(url: string): Promise<boolean> {
  const now = performance.now();
  if (supaProbe && now - supaProbe.checkedAt < 60_000) return supaProbe.ok;
  try {
    const res = await fetch(`${url.replace(/\/$/, "")}/auth/v1/health`, {
      method: "GET",
      signal: AbortSignal.timeout(2_200),
      cache: "no-store",
    });
    const ok = res.status > 0 && res.status < 502;
    supaProbe = { ok, checkedAt: now };
    return ok;
  } catch {
    supaProbe = { ok: false, checkedAt: now };
    return false;
  }
}

function buildSystemLlm(): LlmPort {
  if (env.LOCAL_LLM_BASE_URL) {
    return new ResilientHybridLlm(
      new OpenAiCompatibleLlm({
        baseUrl: env.LOCAL_LLM_BASE_URL,
        model: env.LOCAL_LLM_MODEL,
        apiKey: env.LOCAL_LLM_API_KEY,
      }),
    );
  }
  return new ResilientHybridLlm(
    new GeminiLlm({
      apiKey: env.GEMINI_API_KEY!,
      embedModel: env.GEMINI_EMBED_MODEL,
      genModel: env.GEMINI_GEN_MODEL,
    }),
  );
}

export const getDeps = cache(async (): Promise<Container> => {
  const byok = await readByokCookie();

  if (isMockMode && !byok) {
    sharedMemoryRepo ??= new MemoryDocumentRepo();
    mock ??= { mode: "mock", repo: sharedMemoryRepo, llm: new MockLlm() };
    return mock;
  }

  const activeLlm: LlmPort = byok
    ? new ResilientHybridLlm(
        new GeminiLlm({
          apiKey: byok,
          embedModel: env.GEMINI_EMBED_MODEL,
          genModel: env.GEMINI_GEN_MODEL,
        }),
      )
    : (systemPrimaryLlm ??= buildSystemLlm());

  const supaUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const reachable = supaUrl ? await checkSupabaseReachable(supaUrl) : false;
  if (!reachable) {
    sharedMemoryRepo ??= new MemoryDocumentRepo();
    return {
      mode: "mock",
      fallbackReason: "supabase_unreachable",
      usingPersonalKey: Boolean(byok),
      repo: sharedMemoryRepo,
      llm: activeLlm,
    };
  }

  const supabase = await createSupabaseServerClient();
  return {
    mode: "real",
    usingPersonalKey: Boolean(byok),
    repo: new SupabaseDocumentRepo(supabase),
    llm: activeLlm,
    supabase,
  };
});
