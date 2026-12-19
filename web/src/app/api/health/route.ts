import { NextResponse, type NextRequest } from "next/server";
import { connection } from "next/server";
import { getDeps } from "@/server/container";
import { isMockMode } from "@/server/env";

/**
 * GET /api/health — liveness & optional lightweight Supabase DB keep-alive (`?db=1`).
 * Called daily by Vercel Cron (`vercel.json`) so Supabase Free never auto-pauses.
 */
export async function GET(req: NextRequest) {
  await connection();
  const checkDb = req.nextUrl.searchParams.get("db") === "1";
  let dbAwake: boolean | undefined;

  if (checkDb && !isMockMode) {
    try {
      const deps = await getDeps();
      if (deps.supabase) {
        const { error } = await deps.supabase
          .from("documents")
          .select("id", { head: true, count: "estimated" })
          .limit(1);
        dbAwake = !error;
      }
    } catch {
      dbAwake = false;
    }
  }

  return NextResponse.json({
    status: "ok",
    mode: isMockMode ? "mock" : "real",
    ...(dbAwake !== undefined ? { dbAwake } : {}),
    version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev",
  });
}
