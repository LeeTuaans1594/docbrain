import "server-only";
import { z } from "zod";

/**
 * Validated environment. Mock/Autonomous-Local mode is ON when DOCBRAIN_MOCK=1 or when
 * neither GEMINI_API_KEY nor LOCAL_LLM_BASE_URL is configured (so the app always runs autonomously).
 */
const schema = z.object({
  DOCBRAIN_MOCK: z.enum(["0", "1"]).optional(),
  GEMINI_API_KEY: z.string().min(1).optional(),
  GEMINI_EMBED_MODEL: z.string().min(1).default("gemini-embedding-001"),
  GEMINI_GEN_MODEL: z.string().min(1).default("gemini-3.5-flash-lite"),
  /** Optional OpenAI-compatible Local/Self-Hosted SLM endpoint (e.g. Ollama / llama.cpp serving Qwen2.5-3B-DocBrain GGUF). */
  LOCAL_LLM_BASE_URL: z.url().optional(),
  LOCAL_LLM_MODEL: z.string().min(1).default("qwen2.5-docbrain:3b"),
  LOCAL_LLM_API_KEY: z.string().min(1).optional(),
  NEXT_PUBLIC_SUPABASE_URL: z.url().optional(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1).optional(),
  SUPABASE_SECRET_KEY: z.string().min(1).optional(),
});

// Treat empty values (`KEY=` in .env files) as "not set".
const raw = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== undefined && v.trim() !== ""));

const parsed = schema.safeParse(raw);
if (!parsed.success) {
  throw new Error(`Invalid environment variables: ${parsed.error.message}`);
}

export const env = parsed.data;

export const isMockMode =
  env.DOCBRAIN_MOCK === "1" || ((!env.GEMINI_API_KEY && !env.LOCAL_LLM_BASE_URL) || !env.NEXT_PUBLIC_SUPABASE_URL);
