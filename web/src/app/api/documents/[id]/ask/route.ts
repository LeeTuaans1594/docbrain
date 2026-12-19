import { NextResponse, type NextRequest } from "next/server";
import { getDeps } from "@/server/container";
import { AuthError, requireUser } from "@/server/dal/session";
import { documentId, NotFoundError, ValidationError } from "@/features/documents/service";
import { prepareAnswer } from "@/features/chat/service";
import { log } from "@/server/logger";
import { statusOf } from "@/server/retry";

export const maxDuration = 60;

/**
 * POST /api/documents/:id/ask — streams NDJSON events:
 *   {"type":"sources","sources":[...]}  then  {"type":"delta","text":"..."}*  then  {"type":"done"} | {"type":"error"}
 */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/documents/[id]/ask">) {
  const { id } = await ctx.params;
  let prepared;
  try {
    const user = await requireUser();
    if (!documentId.safeParse(id).success) throw new NotFoundError();
    const body = await req.json().catch(() => null);
    prepared = await prepareAnswer(await getDeps(), user, id, body);
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    if (err instanceof NotFoundError) return NextResponse.json({ error: "not_found" }, { status: 404 });
    if (err instanceof ValidationError) return NextResponse.json({ error: err.message }, { status: 400 });
    const msg = err instanceof Error ? err.message : String(err);
    if (statusOf(err) === 429 || /\b429\b|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
      return NextResponse.json({ error: "quota_429" }, { status: 429 });
    }
    log("error", "ask.prepare_failed", { docId: id, message: msg });
    return NextResponse.json({ error: "ask_failed" }, { status: 500 });
  }

  const { sources, stream } = prepared;
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(enc.encode(JSON.stringify(obj) + "\n"));
      send({ type: "sources", sources });
      try {
        for await (const text of stream) send({ type: "delta", text });
        send({ type: "done" });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        log("error", "ask.stream_failed", { docId: id, message: msg });
        const is429 = statusOf(err) === 429 || /\b429\b|RESOURCE_EXHAUSTED|quota/i.test(msg);
        send({ type: "error", error: is429 ? "quota_429" : "generation_failed" });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(body, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}

