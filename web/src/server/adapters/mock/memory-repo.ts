import "server-only";
import type { DocumentRepo } from "@/server/ports/repos";
import type { Chunk, DocumentRecord, ParsedUnit } from "@/features/documents/types";
import { cosine, keywordScore, rrfFuse } from "@/features/chat/retrieval";

interface Store {
  docs: Map<string, DocumentRecord>;
  units: Map<string, Map<number, ParsedUnit>>;
  chunks: Map<string, Map<number, Chunk>>;
}

// Survive dev-server hot reloads.
const g = globalThis as unknown as { __docbrainStore?: Store };
const store: Store = (g.__docbrainStore ??= { docs: new Map(), units: new Map(), chunks: new Map() });

/** In-memory adapter used in mock mode and tests. Enforces per-user isolation like RLS. */
export class MemoryDocumentRepo implements DocumentRepo {
  constructor(private readonly s: Store = store) {}

  static fresh() {
    return new MemoryDocumentRepo({ docs: new Map(), units: new Map(), chunks: new Map() });
  }

  async create(input: Omit<DocumentRecord, "id" | "createdAt" | "status" | "progress">) {
    const doc: DocumentRecord = {
      ...input,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      status: "uploaded",
      progress: { unitsReceived: 0, chunksTotal: 0, chunksEmbedded: 0 },
    };
    this.s.docs.set(doc.id, doc);
    return structuredClone(doc);
  }

  private owned(userId: string, id: string) {
    const d = this.s.docs.get(id);
    return d && d.userId === userId ? d : null;
  }

  async get(userId: string, id: string) {
    const d = this.owned(userId, id);
    return d ? structuredClone(d) : null;
  }

  async list(userId: string) {
    return [...this.s.docs.values()]
      .filter((d) => d.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((d) => structuredClone(d));
  }

  async update(userId: string, id: string, patch: Parameters<DocumentRepo["update"]>[2]) {
    const d = this.owned(userId, id);
    if (!d) return null;
    const { progress, ...rest } = patch;
    Object.assign(d, rest);
    if (progress) d.progress = { ...d.progress, ...progress };
    return structuredClone(d);
  }

  async remove(userId: string, id: string) {
    if (!this.owned(userId, id)) return;
    this.s.docs.delete(id);
    this.s.units.delete(id);
    this.s.chunks.delete(id);
  }

  async upsertUnits(userId: string, documentId: string, units: ParsedUnit[]) {
    if (!this.owned(userId, documentId)) throw new Error("not_found");
    const m = this.s.units.get(documentId) ?? new Map<number, ParsedUnit>();
    for (const u of units) m.set(u.index, { ...u });
    this.s.units.set(documentId, m);
    return m.size;
  }

  async getUnits(userId: string, documentId: string) {
    if (!this.owned(userId, documentId)) return [];
    return [...(this.s.units.get(documentId)?.values() ?? [])].sort((a, b) => a.index - b.index);
  }

  async upsertChunks(chunks: Chunk[]) {
    for (const c of chunks) {
      if (!this.owned(c.userId, c.documentId)) throw new Error("not_found");
      const m = this.s.chunks.get(c.documentId) ?? new Map<number, Chunk>();
      m.set(c.chunkIndex, { ...c });
      this.s.chunks.set(c.documentId, m);
    }
  }

  async deleteChunksForUnits(userId: string, documentId: string, unitIndices: number[]) {
    if (!this.owned(userId, documentId)) return;
    const m = this.s.chunks.get(documentId);
    if (!m) return;
    const set = new Set(unitIndices);
    for (const [key, c] of m) {
      for (let u = c.unitStart; u <= c.unitEnd; u++) {
        if (set.has(u)) {
          m.delete(key);
          break;
        }
      }
    }
  }

  async searchChunks(userId: string, documentId: string, query: string, embedding: number[], k: number) {
    if (!this.owned(userId, documentId)) return [];
    const all = [...(this.s.chunks.get(documentId)?.values() ?? [])];
    const key = (c: Chunk) => String(c.chunkIndex);
    const byKeyword = all
      .map((c) => ({ c, s: keywordScore(query, c.content) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, k * 2)
      .map((x) => key(x.c));
    const bySemantic = all
      .filter((c) => c.embedding)
      .map((c) => ({ c, s: cosine(embedding, c.embedding!) }))
      .sort((a, b) => b.s - a.s)
      .slice(0, k * 2)
      .map((x) => key(x.c));
    const fused = rrfFuse([{ ids: byKeyword }, { ids: bySemantic }]);
    return [...fused.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, k)
      .map(([id, score]) => {
        const c = all.find((x) => key(x) === id)!;
        return { chunkIndex: c.chunkIndex, unitStart: c.unitStart, unitEnd: c.unitEnd, content: c.content, score };
      });
  }

  async countChunks(userId: string, documentId: string) {
    if (!this.owned(userId, documentId)) return { total: 0, embedded: 0 };
    const all = [...(this.s.chunks.get(documentId)?.values() ?? [])];
    return { total: all.length, embedded: all.filter((c) => c.embedding).length };
  }

  async getArtifact<T>(userId: string, documentId: string, key: string): Promise<T | null> {
    const d = this.owned(userId, documentId);
    const val = d?.progress.artifacts?.[key];
    return val !== undefined ? (structuredClone(val) as T) : null;
  }

  async saveArtifact<T>(userId: string, documentId: string, key: string, value: T): Promise<void> {
    const d = this.owned(userId, documentId);
    if (!d) throw new Error("not_found");
    d.progress.artifacts = { ...(d.progress.artifacts ?? {}), [key]: structuredClone(value) };
  }
}

