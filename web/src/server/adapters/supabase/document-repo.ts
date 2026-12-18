import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DocumentRepo } from "@/server/ports/repos";
import type { Chunk, DocumentRecord, ParsedUnit } from "@/features/documents/types";
import { buildLexicalQueries } from "@/features/chat/retrieval";

interface DocumentRow {
  id: string;
  user_id: string;
  title: string;
  kind: DocumentRecord["kind"];
  size_bytes: number;
  unit_count: number;
  status: DocumentRecord["status"];
  progress: DocumentRecord["progress"];
  error: string | null;
  created_at: string;
}

const toRecord = (r: DocumentRow): DocumentRecord => ({
  id: r.id,
  userId: r.user_id,
  title: r.title,
  kind: r.kind,
  sizeBytes: r.size_bytes,
  unitCount: r.unit_count,
  status: r.status,
  progress: r.progress,
  error: r.error ?? undefined,
  createdAt: r.created_at,
});

function check<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(`db_error: ${res.error.message}`);
  return res.data;
}

/** Like check() but the query must return data (single rows / lists). */
function must<T>(res: { data: T | null; error: { message: string } | null }): T {
  const data = check(res);
  if (data === null) throw new Error("db_error: no_data");
  return data;
}

/**
 * Supabase adapter for DocumentRepo. Uses a user-scoped client, so RLS enforces
 * isolation; we still filter by user_id explicitly (defense in depth).
 */
export class SupabaseDocumentRepo implements DocumentRepo {
  constructor(private readonly sb: SupabaseClient) {}

  async create(input: Omit<DocumentRecord, "id" | "createdAt" | "status" | "progress">) {
    const row = must(
      await this.sb
        .from("documents")
        .insert({
          user_id: input.userId,
          title: input.title,
          kind: input.kind,
          size_bytes: input.sizeBytes,
          unit_count: input.unitCount,
        })
        .select()
        .single<DocumentRow>(),
    );
    return toRecord(row);
  }

  async get(userId: string, id: string) {
    const row = check(
      await this.sb.from("documents").select().eq("id", id).eq("user_id", userId).maybeSingle<DocumentRow>(),
    );
    return row ? toRecord(row) : null;
  }

  async list(userId: string) {
    const rows = must(
      await this.sb
        .from("documents")
        .select()
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .returns<DocumentRow[]>(),
    );
    return rows.map(toRecord);
  }

  async update(userId: string, id: string, patch: Parameters<DocumentRepo["update"]>[2]) {
    const current = await this.get(userId, id);
    if (!current) return null;
    const row = must(
      await this.sb
        .from("documents")
        .update({
          ...(patch.status && { status: patch.status }),
          ...("error" in patch && { error: patch.error ?? null }),
          ...(patch.progress && { progress: { ...current.progress, ...patch.progress } }),
          updated_at: new Date().toISOString(),
        })
        .eq("id", id)
        .eq("user_id", userId)
        .select()
        .single<DocumentRow>(),
    );
    return toRecord(row);
  }

  async remove(userId: string, id: string) {
    check(await this.sb.from("documents").delete().eq("id", id).eq("user_id", userId));
  }

  async upsertUnits(userId: string, documentId: string, units: ParsedUnit[]) {
    check(
      await this.sb.from("document_units").upsert(
        units.map((u) => ({
          document_id: documentId,
          user_id: userId,
          unit_index: u.index,
          label: u.label,
          content: u.text,
        })),
        { onConflict: "document_id,unit_index" },
      ),
    );
    const { count, error } = await this.sb
      .from("document_units")
      .select("unit_index", { count: "exact", head: true })
      .eq("document_id", documentId);
    if (error) throw new Error(`db_error: ${error.message}`);
    return count ?? 0;
  }

  async getUnits(userId: string, documentId: string) {
    const rows = must(
      await this.sb
        .from("document_units")
        .select("unit_index, label, content")
        .eq("document_id", documentId)
        .eq("user_id", userId)
        .order("unit_index")
        .returns<{ unit_index: number; label: string; content: string }[]>(),
    );
    return rows.map((r) => ({ index: r.unit_index, label: r.label, text: r.content }));
  }

  async upsertChunks(chunks: Chunk[]) {
    if (chunks.length === 0) return;
    check(
      await this.sb.from("chunks").upsert(
        chunks.map((c) => ({
          document_id: c.documentId,
          user_id: c.userId,
          chunk_index: c.chunkIndex,
          unit_start: c.unitStart,
          unit_end: c.unitEnd,
          content: c.content,
          content_hash: c.contentHash,
          embedding: c.embedding ? JSON.stringify(c.embedding) : null,
        })),
        { onConflict: "document_id,chunk_index" },
      ),
    );
  }

  async deleteChunksForUnits(_userId: string, documentId: string, unitIndices: number[]) {
    check(await this.sb.rpc("delete_chunks_for_units", { p_document_id: documentId, p_units: unitIndices }));
  }

  async searchChunks(_userId: string, documentId: string, query: string, embedding: number[], k: number) {
    const { strict, relaxedOr } = buildLexicalQueries(query);
    const isZeroEmbedding = embedding.every((v) => v === 0);

    const runRpc = async (qText: string) => {
      const { data, error } = await this.sb.rpc("hybrid_search", {
        p_document_id: documentId,
        query_text: qText,
        query_embedding: JSON.stringify(embedding),
        match_count: k,
      });
      if (error) throw new Error(`db_error: ${error.message}`);
      return (data ?? []) as {
        chunk_index: number;
        unit_start: number;
        unit_end: number;
        content: string;
        score: number;
      }[];
    };

    let rows = await runRpc(strict || query);
    // Pass 2 fallback: when strict AND lexical match yields 0 rows (or FTS-First 429 fallback yields <2 rows),
    // retry with stopword-stripped OR query ranked by ts_rank_cd cover density.
    if (relaxedOr && (rows.length === 0 || (isZeroEmbedding && rows.length < Math.min(k, 2)))) {
      const relaxedRows = await runRpc(relaxedOr);
      if (relaxedRows.length > rows.length) {
        const seen = new Set(rows.map((r) => r.chunk_index));
        rows = [
          ...rows,
          ...relaxedRows.filter((r) => !seen.has(r.chunk_index)).map((r) => ({ ...r, score: r.score * 0.85 })),
        ].slice(0, k);
      }
    }

    return rows.map((r) => ({
      chunkIndex: r.chunk_index,
      unitStart: r.unit_start,
      unitEnd: r.unit_end,
      content: r.content,
      score: r.score,
    }));
  }

  async countChunks(userId: string, documentId: string) {
    const base = () =>
      this.sb
        .from("chunks")
        .select("id", { count: "exact", head: true })
        .eq("document_id", documentId)
        .eq("user_id", userId);
    const [all, embedded] = await Promise.all([base(), base().not("embedding", "is", null)]);
    if (all.error || embedded.error) throw new Error("db_error: count");
    return { total: all.count ?? 0, embedded: embedded.count ?? 0 };
  }

  async getArtifact<T>(userId: string, documentId: string, key: string): Promise<T | null> {
    const doc = await this.get(userId, documentId);
    const val = doc?.progress.artifacts?.[key];
    return val !== undefined ? (val as T) : null;
  }

  async saveArtifact<T>(userId: string, documentId: string, key: string, value: T): Promise<void> {
    const doc = await this.get(userId, documentId);
    if (!doc) throw new Error("not_found");
    await this.update(userId, documentId, {
      progress: { artifacts: { ...(doc.progress.artifacts ?? {}), [key]: value } },
    });
  }
}

