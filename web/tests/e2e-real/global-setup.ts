import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

export const TEST_USER = { email: "e2e-bot@docbrain.test", password: "e2e-Docbrain-2026!" };

/** Loads web/.env.local into process.env (Playwright doesn't do it). */
function loadEnv() {
  const file = path.resolve(__dirname, "../../.env.local");
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

/** Ensures a confirmed test user exists and wipes its documents (cascade deletes chunks). */
export default async function globalSetup() {
  loadEnv();
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false },
  });
  const { data: list, error: listErr } = await admin.auth.admin.listUsers({ perPage: 200 });
  if (listErr) throw listErr;
  let user = list.users.find((u) => u.email === TEST_USER.email);
  if (!user) {
    const { data, error } = await admin.auth.admin.createUser({ ...TEST_USER, email_confirm: true });
    if (error) throw error;
    user = data.user;
  }
  const { error: delErr } = await admin.from("documents").delete().eq("user_id", user.id);
  if (delErr) throw delErr;
}

