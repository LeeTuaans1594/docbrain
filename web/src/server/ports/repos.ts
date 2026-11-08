import "server-only";
import type { Chunk, DocumentProgress, DocumentRecord, ParsedUnit } from "@/features/documents/types";

/** Port: persistence for documents, pages and chunks (Supabase or in-memory). */
export interface DocumentRepo {
  create(input: Omit<DocumentRecord, "id" | "createdAt" | "status" | "progress">): Promise<DocumentRecord>;
  get(userId: string, id: string): Promise<DocumentRecord | null>;
  list(userId: string): Promise<DocumentRecord[]>;
  update(
    userId: string,
    id: string,
    patch: Partial<Pick<DocumentRecord, "status" | "error">> & { progress?: Partial<DocumentProgress> },
  ): Promise<DocumentRecord | null>;
  remove(userId: string, id: string): Promise<void>;
  upsertUnits(userId: string, documentId: string, units: ParsedUnit[]): Promise<number>;
  getUnits(userId: string, documentId: string): Promise<ParsedUnit[]>;
  upsertChunks(chunks: Chunk[]): Promise<void>;
  /** Delete chunks whose unit range starts at or covers any of the given units. */
  deleteChunksForUnits(userId: string, documentId: string, unitIndices: number[]): Promise<void>;
  countChunks(userId: string, documentId: string): Promise<{ total: number; embedded: number }>;
  /** Hybrid search (keyword + vector, RRF) within one document of this user. */
  searchChunks(
    userId: string,
    documentId: string,
    query: string,
    embedding: number[],
    k: number,
  ): Promise<RetrievedChunk[]>;
  /** Read a cached artifact (summary, quiz, ...) by key for a document owned by this user. */
  getArtifact<T>(userId: string, documentId: string, key: string): Promise<T | null>;
  /** Save a cached artifact by key for a document owned by this user. */
  saveArtifact<T>(userId: string, documentId: string, key: string, value: T): Promise<void>;
}

export interface RetrievedChunk {
  chunkIndex: number;
  unitStart: number;
  unitEnd: number;
  content: string;
  score: number;
}

