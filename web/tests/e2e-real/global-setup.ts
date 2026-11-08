import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

export const TEST_USER = { email: "admin123@gmail.com", password: "12345678" };
export const SIGNUP_TEST_USER = { email: "signup-check@docbrain.test", password: "12345678" };

/** Loads web/.env.local into process.env (Playwright doesn't do it). */
function loadEnv() {
  const file = path.resolve(__dirname, "../../.env.local");
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

/**
 * IMPORTANT: Never delete `admin123@gmail.com`! Deleting and recreating it changes its
 * UUID and invalidates any open browser session the user is actively testing with.
 * Only clean up the temporary `signup-check@docbrain.test` account used for `/signup` testing.
 */
export default async function globalSetup() {
  loadEnv();
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false },
  });
  const { data: list, error: listErr } = await admin.auth.admin.listUsers({ perPage: 200 });
  if (listErr) throw listErr;

  for (const email of ["e2e-bot@docbrain.test", SIGNUP_TEST_USER.email]) {
    const u = list.users.find((x) => x.email === email);
    if (u) {
      await admin.from("documents").delete().eq("user_id", u.id);
      await admin.auth.admin.deleteUser(u.id);
    }
  }

  let mainUser = list.users.find((x) => x.email === TEST_USER.email);
  if (!mainUser) {
    const { data, error } = await admin.auth.admin.createUser({ ...TEST_USER, email_confirm: true });
    if (error) throw error;
    mainUser = data.user;
  }
  // Keep the newest ready "hoc-may-vi" document (so cached Summary/Quiz/Flashcard/Glossary/Mindmap accumulate),
  // and only remove older duplicate "hoc-may-vi" rows if any exist.
  const { data: docs } = await admin
    .from("documents")
    .select("id, status, created_at")
    .eq("user_id", mainUser.id)
    .eq("title", "hoc-may-vi")
    .order("created_at", { ascending: false });
  if (docs && docs.length > 1) {
    const readyIdx = docs.findIndex((d) => d.status === "ready");
    const keepId = docs[readyIdx >= 0 ? readyIdx : 0].id;
    const removeIds = docs.filter((d) => d.id !== keepId).map((d) => d.id);
    if (removeIds.length > 0) {
      await admin.from("documents").delete().in("id", removeIds);
    }
  }
}

