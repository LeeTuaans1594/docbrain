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
 * Real mode verifies the JWT with getClaims() — never trust getSession() on the server.
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const deps = await getDeps();
  if (deps.mode === "mock") return MOCK_USER;
  const { data, error } = await deps.supabase!.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;
  return { id: claims.sub, email: typeof claims.email === "string" ? claims.email : "" };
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
