import "server-only";
import { cache } from "react";
import { env, isMockMode } from "@/server/env";
import type { DocumentRepo } from "@/server/ports/repos";
import type { LlmPort } from "@/server/ports/llm";
import { MemoryDocumentRepo } from "@/server/adapters/mock/memory-repo";
import { MockLlm } from "@/server/adapters/mock/mock-llm";
import { GeminiLlm } from "@/server/adapters/gemini/gemini-llm";
import { createSupabaseServerClient, type SupabaseServerClient } from "@/server/adapters/supabase/server-client";
import { SupabaseDocumentRepo } from "@/server/adapters/supabase/document-repo";

/**
 * Composition root: the ONLY place that picks concrete adapters (ADR 0001, 0005).
 * Mock mode: in-memory singletons. Real mode: a per-request, user-scoped Supabase client.
 */
export interface Container {
  mode: "mock" | "real";
  fallbackReason?: "supabase_unreachable";
  repo: DocumentRepo;
  llm: LlmPort;
  /** Present in real mode (auth + RPCs). */
  supabase?: SupabaseServerClient;
}

let mock: Container | null = null;
let localGeminiFallback: Container | null = null;
let gemini: GeminiLlm | null = null;
let supaProbe: { ok: boolean; checkedAt: number } | null = null;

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

export const getDeps = cache(async (): Promise<Container> => {
  if (isMockMode) {
    mock ??= { mode: "mock", repo: new MemoryDocumentRepo(), llm: new MockLlm() };
    return mock;
  }
  gemini ??= new GeminiLlm({
    apiKey: env.GEMINI_API_KEY!,
    embedModel: env.GEMINI_EMBED_MODEL,
    genModel: env.GEMINI_GEN_MODEL,
  });
  const reachable = await checkSupabaseReachable(env.NEXT_PUBLIC_SUPABASE_URL!);
  if (!reachable) {
    localGeminiFallback ??= {
      mode: "mock",
      fallbackReason: "supabase_unreachable",
      repo: new MemoryDocumentRepo(),
      llm: gemini,
    };
    return localGeminiFallback;
  }
  const supabase = await createSupabaseServerClient();
  return { mode: "real", repo: new SupabaseDocumentRepo(supabase), llm: gemini, supabase };
});
