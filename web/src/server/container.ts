import "server-only";
import { cache } from "react";
import { env, isMockMode } from "@/server/env";
import type { DocumentRepo } from "@/server/ports/repos";
import type { LlmPort } from "@/server/ports/llm";
import type { NliPort } from "@/server/ports/nli";
import { MemoryDocumentRepo } from "@/server/adapters/mock/memory-repo";
import { MockLlm } from "@/server/adapters/mock/mock-llm";
import { GeminiLlm } from "@/server/adapters/gemini/gemini-llm";
import { LocalNliAdapter } from "@/server/adapters/nli/local-nli";
import { HfNliAdapter } from "@/server/adapters/nli/hf-nli";
import { createSupabaseServerClient, type SupabaseServerClient } from "@/server/adapters/supabase/server-client";
import { SupabaseDocumentRepo } from "@/server/adapters/supabase/document-repo";

/**
 * Composition root: the ONLY place that picks concrete adapters (ADR 0001, 0005).
 * Mock mode: in-memory singletons. Real mode: a per-request, user-scoped Supabase client.
 */
export interface Container {
  mode: "mock" | "real";
  repo: DocumentRepo;
  llm: LlmPort;
  nli: NliPort;
  /** Present in real mode (auth + RPCs). */
  supabase?: SupabaseServerClient;
}

let mock: Container | null = null;
let gemini: GeminiLlm | null = null;
let nliAdapter: NliPort | null = null;

function getNli(): NliPort {
  if (nliAdapter) return nliAdapter;
  nliAdapter = env.NLI_SERVICE_URL
    ? new HfNliAdapter({ url: env.NLI_SERVICE_URL, secret: env.NLI_SERVICE_SECRET })
    : new LocalNliAdapter();
  return nliAdapter;
}

export const getDeps = cache(async (): Promise<Container> => {
  if (isMockMode) {
    mock ??= { mode: "mock", repo: new MemoryDocumentRepo(), llm: new MockLlm(), nli: getNli() };
    return mock;
  }
  const supabase = await createSupabaseServerClient();
  gemini ??= new GeminiLlm({ apiKey: env.GEMINI_API_KEY!, embedModel: env.GEMINI_EMBED_MODEL, genModel: env.GEMINI_GEN_MODEL });
  return { mode: "real", repo: new SupabaseDocumentRepo(supabase), llm: gemini, nli: getNli(), supabase };
});
