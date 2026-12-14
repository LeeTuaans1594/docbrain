import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { env, isMockMode } from "@/server/env";
import type { DocumentRepo } from "@/server/ports/repos";
import type { LlmPort } from "@/server/ports/llm";
import { MemoryDocumentRepo } from "@/server/adapters/mock/memory-repo";
import { MockLlm } from "@/server/adapters/mock/mock-llm";
import { GeminiLlm } from "@/server/adapters/gemini/gemini-llm";
import { createSupabaseServerClient, type SupabaseServerClient } from "@/server/adapters/supabase/server-client";
import { SupabaseDocumentRepo } from "@/server/adapters/supabase/document-repo";

export const BYOK_COOKIE_NAME = "docbrain_gemini_key";

/**
 * Composition root: the ONLY place that picks concrete adapters (ADR 0001, 0005).
 * Supports optional user-supplied BYOK Gemini API key via HttpOnly cookie for $0 quota scaling.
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
let systemGemini: GeminiLlm | null = null;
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

export const getDeps = cache(async (): Promise<Container> => {
  const byok = await readByokCookie();

  if (isMockMode && !byok) {
    sharedMemoryRepo ??= new MemoryDocumentRepo();
    mock ??= { mode: "mock", repo: sharedMemoryRepo, llm: new MockLlm() };
    return mock;
  }

  const activeLlm = byok
    ? new GeminiLlm({
        apiKey: byok,
        embedModel: env.GEMINI_EMBED_MODEL,
        genModel: env.GEMINI_GEN_MODEL,
      })
    : (systemGemini ??= new GeminiLlm({
        apiKey: env.GEMINI_API_KEY!,
        embedModel: env.GEMINI_EMBED_MODEL,
        genModel: env.GEMINI_GEN_MODEL,
      }));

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
