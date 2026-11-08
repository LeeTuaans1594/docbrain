import { NextResponse } from "next/server";
import { connection } from "next/server";
import { isMockMode } from "@/server/env";

/** GET /api/health — liveness for uptime pings (keeps free-tier services awake). */
export async function GET() {
  await connection();
  return NextResponse.json({
    status: "ok",
    mode: isMockMode ? "mock" : "real",
    version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev",
  });
}
