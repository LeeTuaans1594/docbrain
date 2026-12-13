// Smoke test for real services (run directly with Node 24: `node --env-file=.env.local scripts/smoke-services.ts`).
import { GoogleGenAI } from "@google/genai";
import { createClient } from "@supabase/supabase-js";

const out = (k: string, v: unknown) => console.log(`${k}: ${v}`);

// --- Gemini ---
try {
  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const models: string[] = [];
  for await (const m of await ai.models.list()) {
    if (m.name) models.push(m.name);
  }
  out("gemini.models_count", models.length);
  out("gemini.embedding_models", models.filter((n) => /embed/i.test(n)).join(", "));
  out("gemini.flash_models", models.filter((n) => /flash/i.test(n)).slice(0, 15).join(", "));
  const embedModel = process.env.GEMINI_EMBED_MODEL ?? "gemini-embedding-001";
  const e = await ai.models.embedContent({
    model: embedModel,
    contents: ["Hồi quy tuyến tính là gì?", "Học máy"],
    config: { taskType: "RETRIEVAL_QUERY", outputDimensionality: 768 },
  });
  out("gemini.embed", `${embedModel} -> ${e.embeddings?.length} vectors x ${e.embeddings?.[0]?.values?.length} dims`);
  const gen = process.env.GEMINI_GEN_MODEL ?? "gemini-3.5-flash-lite";
  const r = await ai.models.generateContent({ model: gen, contents: "Trả lời đúng 1 từ: thủ đô Việt Nam?" });
  out("gemini.generate", `${gen} -> ${JSON.stringify(r.text?.trim())}`);
} catch (err: unknown) {
  const e = err as { status?: number; message?: string };
  out("gemini.error", `${e?.status ?? ""} ${String(e?.message ?? err).slice(0, 300)}`);
}

// --- Supabase ---
try {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const secret = process.env.SUPABASE_SECRET_KEY!;
  const pub = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
  const sb = createClient(url, secret, { auth: { persistSession: false } });
  for (const t of ["documents", "document_units", "chunks"]) {
    const { count, error } = await sb.from(t).select("*", { count: "exact", head: true });
    out(`supabase.${t}`, error ? `ERROR ${error.message}` : `ok (rows=${count})`);
  }
  const anon = createClient(url, pub, { auth: { persistSession: false } });
  const { data, error } = await anon.from("documents").select("id").limit(1);
  out("supabase.rls_anon", error ? `ERROR ${error.message}` : `ok, anon sees ${data.length} rows (expected 0)`);
} catch (err: unknown) {
  const e = err as { message?: string };
  out("supabase.error", String(e?.message ?? err).slice(0, 300));
}

