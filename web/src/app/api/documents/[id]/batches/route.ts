import { NextResponse, type NextRequest } from "next/server";
import { ZodError } from "zod";
import { getDeps } from "@/server/container";
import { AuthError, requireUser } from "@/server/dal/session";
import { batchInput, documentId, ingestBatch, NotFoundError, ValidationError } from "@/features/documents/service";
import { log } from "@/server/logger";

export const maxDuration = 60;

const MAX_BODY_BYTES = 4 * 1024 * 1024; // stay under Vercel's 4.5 MB request limit

/** POST /api/documents/:id/batches — ingest one batch of parsed units (ADR 0002). */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/documents/[id]/batches">) {
  const started = performance.now();
  const { id } = await ctx.params;
  try {
    const user = await requireUser();
    if (!documentId.safeParse(id).success) throw new NotFoundError();
    const length = Number(req.headers.get("content-length") ?? 0);
    if (length > MAX_BODY_BYTES) return NextResponse.json({ error: "payload_too_large" }, { status: 413 });

    const input = batchInput.parse(await req.json());
    const doc = await ingestBatch((await getDeps()), user, id, input);
    log("info", "ingest.batch", { docId: id, units: input.units.length, ms: Math.round(performance.now() - started) });
    return NextResponse.json({ document: doc });
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    if (err instanceof NotFoundError) return NextResponse.json({ error: "not_found" }, { status: 404 });
    if (err instanceof ZodError) return NextResponse.json({ error: "invalid_input" }, { status: 400 });
    if (err instanceof ValidationError) return NextResponse.json({ error: err.message }, { status: 400 });
    if (err instanceof SyntaxError) return NextResponse.json({ error: "invalid_json" }, { status: 400 });
    log("error", "ingest.batch_failed", { docId: id, message: err instanceof Error ? err.message : String(err) });
    return NextResponse.json({ error: "ingest_failed" }, { status: 500 });
  }
}
