import "server-only";
import { cache } from "react";
import { getDeps } from "@/server/container";

export interface SessionUser {
  id: string;
  email: string;
}

export const MOCK_USER: SessionUser = { id: "00000000-0000-4000-8000-000000000001", email: "demo@docbrain.local" };

/**
 * Data Access Layer: the single place to resolve the current user.
 * Every Server Action / Route Handler must call this (server-only ≠ auth).
 * Real mode verifies the user against Supabase Auth (`getUser()`) so deleted/stale
 * user IDs in old cookies never reach Postgres foreign keys.
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const deps = await getDeps();
  if (deps.mode === "mock") return MOCK_USER;
  const { data, error } = await deps.supabase!.auth.getUser();
  if (!error && data.user) {
    return { id: data.user.id, email: data.user.email ?? "" };
  }
  return null;
});

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError();
  return user;
}

export class AuthError extends Error {
  constructor() {
    super("unauthorized");
  }
}
