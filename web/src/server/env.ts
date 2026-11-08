import "server-only";
import { z } from "zod";

/**
 * Validated environment. Mock mode is ON when DOCBRAIN_MOCK=1 or when the
 * required keys for real services are missing (so the app always runs locally).
 */
const schema = z.object({
  DOCBRAIN_MOCK: z.enum(["0", "1"]).optional(),
  GEMINI_API_KEY: z.string().min(1).optional(),
  // Model ids change often: verify with the Models API (scripts/smoke-services.mjs) before relying on them.
  GEMINI_EMBED_MODEL: z.string().min(1).default("gemini-embedding-001"),
  GEMINI_GEN_MODEL: z.string().min(1).default("gemini-3.5-flash-lite"), // ~1.3s latency, higher free-tier RPD
  NEXT_PUBLIC_SUPABASE_URL: z.url().optional(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1).optional(),
  SUPABASE_SECRET_KEY: z.string().min(1).optional(),
  NLI_SERVICE_URL: z.url().optional(),
  NLI_SERVICE_SECRET: z.string().min(1).optional(),
});

// Treat empty values (`KEY=` in .env files) as "not set".
const raw = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== undefined && v.trim() !== ""));

const parsed = schema.safeParse(raw);
if (!parsed.success) {
  throw new Error(`Invalid environment variables: ${parsed.error.message}`);
}

export const env = parsed.data;

export const isMockMode =
  env.DOCBRAIN_MOCK === "1" || !env.GEMINI_API_KEY || !env.NEXT_PUBLIC_SUPABASE_URL;
