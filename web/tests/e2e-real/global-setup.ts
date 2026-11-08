import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

export const TEST_USER = { email: "admin123@gmail.com", password: "12345678" };

/** Loads web/.env.local into process.env (Playwright doesn't do it). */
function loadEnv() {
  const file = path.resolve(__dirname, "../../.env.local");
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

/**
 * Removes any previous test account before running smoke.spec.ts so the test
 * exercises the REAL /signup web UI from scratch and leaves admin123@gmail.com
 * (+ its uploaded document) in the database afterward for the user to test.
 */
export default async function globalSetup() {
  loadEnv();
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false },
  });
  const { data: list, error: listErr } = await admin.auth.admin.listUsers({ perPage: 200 });
  if (listErr) throw listErr;
  for (const email of ["e2e-bot@docbrain.test", TEST_USER.email]) {
    const u = list.users.find((x) => x.email === email);
    if (u) {
      await admin.from("documents").delete().eq("user_id", u.id);
      await admin.auth.admin.deleteUser(u.id);
    }
  }
}

