import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { env, isMockMode } from "@/server/env";
import type { DocumentRepo } from "@/server/ports/repos";
import type { LlmPort } from "@/server/ports/llm";
import { MemoryDocumentRepo } from "@/server/adapters/mock/memory-repo";
import { MockLlm } from "@/server/adapters/mock/mock-llm";
import { GeminiLlm } from "@/server/adapters/gemini/gemini-llm";
import { AutonomousExtractiveLlm } from "@/server/adapters/autonomous/extractive-llm";
import { ResilientHybridLlm } from "@/server/adapters/autonomous/resilient-llm";
import { createSupabaseServerClient, type SupabaseServerClient } from "@/server/adapters/supabase/server-client";
import { SupabaseDocumentRepo } from "@/server/adapters/supabase/document-repo";

export const BYOK_COOKIE_NAME = "docbrain_gemini_key";
export const AI_MODE_COOKIE_NAME = "docbrain_ai_mode";
export type AiOperatingMode = "hybrid" | "autonomous";

/**
 * Composition root: the ONLY place that picks concrete adapters (ADR 0001, 0005).
 * Supports:
 * 1. User-supplied BYOK Gemini key (`HttpOnly` cookie),
 * 2. Tiered Gemini Pool wrapped in `ResilientHybridLlm` (0-token `AutonomousExtractiveLlm` survival on quota exhaustion).
 */
export interface Container {
  mode: "mock" | "real";
  fallbackReason?: "supabase_unreachable";
  usingPersonalKey?: boolean;
  aiOperatingMode?: AiOperatingMode;
  repo: DocumentRepo;
  llm: LlmPort;
  /** Present in real mode (auth + RPCs). */
  supabase?: SupabaseServerClient;
}

let mock: Container | null = null;
let systemPrimaryLlm: LlmPort | null = null;
let sharedMemoryRepo: MemoryDocumentRepo | null = null;
let supaProbe: { ok: boolean; checkedAt: number } | null = null;

async function readByokAndModeCookies(): Promise<{ byok?: string; aiMode: AiOperatingMode }> {
  if (env.DOCBRAIN_MOCK === "1") return { aiMode: "hybrid" };
  try {
    const jar = await cookies();
    const val = jar.get(BYOK_COOKIE_NAME)?.value?.trim();
    const rawMode = jar.get(AI_MODE_COOKIE_NAME)?.value?.trim();
    return {
      byok: val && val.length >= 20 ? val : undefined,
      aiMode: rawMode === "autonomous" ? "autonomous" : "hybrid",
    };
  } catch {
    return { aiMode: "hybrid" };
  }
}

async function checkSupabaseReachable(url: string): Promise<boolean> {
  const now = performance.now();
  if (supaProbe?.ok && now - supaProbe.checkedAt < 60_000) return true;
  const endpoint = `${url.replace(/\/$/, "")}/auth/v1/health`;
  const headers = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    ? { apikey: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY }
    : undefined;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch(endpoint, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(4_500),
        cache: "no-store",
      });
      if (res.status > 0 && res.status < 502) {
        supaProbe = { ok: true, checkedAt: performance.now() };
        return true;
      }
    } catch {
      // Retry once on cold-start cross-region TLS handshake timeout; never cache false for 60s
    }
  }
  return false;
}

function buildSystemLlm(): LlmPort {
  return new ResilientHybridLlm(
    new GeminiLlm({
      apiKey: env.GEMINI_API_KEY!,
      embedModel: env.GEMINI_EMBED_MODEL,
      genModel: env.GEMINI_GEN_MODEL,
    }),
  );
}

export const getDeps = cache(async (): Promise<Container> => {
  const { byok, aiMode } = await readByokAndModeCookies();

  if (isMockMode && !byok && aiMode !== "autonomous") {
    sharedMemoryRepo ??= new MemoryDocumentRepo();
    mock ??= { mode: "mock", aiOperatingMode: "autonomous", repo: sharedMemoryRepo, llm: new MockLlm() };
    return mock;
  }

  const activeLlm: LlmPort =
    aiMode === "autonomous"
      ? new AutonomousExtractiveLlm("autonomous-local")
      : byok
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
      aiOperatingMode: aiMode,
      repo: sharedMemoryRepo,
      llm: activeLlm,
    };
  }

  const supabase = await createSupabaseServerClient();
  return {
    mode: "real",
    usingPersonalKey: Boolean(byok),
    aiOperatingMode: aiMode,
    repo: new SupabaseDocumentRepo(supabase),
    llm: activeLlm,
    supabase,
  };
});
