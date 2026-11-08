import { beforeEach, describe, expect, it } from "vitest";
import { MemoryDocumentRepo } from "@/server/adapters/mock/memory-repo";
import { MockLlm } from "@/server/adapters/mock/mock-llm";
import { createDocument, ingestBatch, ValidationError, type Deps } from "./service";

const user = { id: "u1", email: "a@b.c" };
const other = { id: "u2", email: "x@y.z" };
let deps: Deps;

beforeEach(() => {
  deps = { repo: MemoryDocumentRepo.fresh(), llm: new MockLlm() };
});

const page = (i: number, text = `Nội dung trang ${i}. `.repeat(30)) => ({ index: i, label: `Trang ${i}`, text });

describe("createDocument", () => {
  it("creates a document in parsing state", async () => {
    const d = await createDocument(deps, user, { title: "Giáo trình", kind: "pdf", sizeBytes: 1000, unitCount: 3 });
    expect(d.status).toBe("parsing");
    expect(d.userId).toBe("u1");
  });

  it("rejects invalid input", async () => {
    await expect(createDocument(deps, user, { title: "", kind: "txt", sizeBytes: -1, unitCount: 0 })).rejects.toThrow();
  });
});

describe("ingestBatch", () => {
  it("goes embedding → ready across batches and stores embedded chunks", async () => {
    const d = await createDocument(deps, user, { title: "T", kind: "pdf", sizeBytes: 10, unitCount: 3 });
    const a = await ingestBatch(deps, user, d.id, { units: [page(1), page(2)], final: false });
    expect(a.status).toBe("embedding");
    expect(a.progress.unitsReceived).toBe(2);
    const b = await ingestBatch(deps, user, d.id, { units: [page(3)], final: true });
    expect(b.status).toBe("ready");
    expect(b.progress.chunksTotal).toBeGreaterThan(0);
    expect(b.progress.chunksEmbedded).toBe(b.progress.chunksTotal);
    expect(await deps.repo.getUnits(user.id, d.id)).toHaveLength(3);
  });

  it("is idempotent when a batch is re-sent", async () => {
    const d = await createDocument(deps, user, { title: "T", kind: "pdf", sizeBytes: 10, unitCount: 1 });
    const first = await ingestBatch(deps, user, d.id, { units: [page(1)], final: true });
    const again = await ingestBatch(deps, user, d.id, { units: [page(1)], final: true });
    expect(again.progress.chunksTotal).toBe(first.progress.chunksTotal);
  });

  it("removes stale chunks when a unit is re-sent with shorter text", async () => {
    const d = await createDocument(deps, user, { title: "T", kind: "pdf", sizeBytes: 10, unitCount: 1 });
    const long = await ingestBatch(deps, user, d.id, { units: [page(1, "Câu dài. ".repeat(600))], final: true });
    expect(long.progress.chunksTotal).toBeGreaterThan(1);
    const short = await ingestBatch(deps, user, d.id, { units: [page(1, "Ngắn.")], final: true });
    expect(short.progress.chunksTotal).toBe(1);
  });

  it("rejects units beyond the declared unit count as a validation error", async () => {
    const d = await createDocument(deps, user, { title: "T", kind: "pdf", sizeBytes: 10, unitCount: 1 });
    await expect(ingestBatch(deps, user, d.id, { units: [page(5)], final: true })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it("does not let another user ingest into my document", async () => {
    const d = await createDocument(deps, user, { title: "T", kind: "pdf", sizeBytes: 10, unitCount: 1 });
    await expect(ingestBatch(deps, other, d.id, { units: [page(1)], final: true })).rejects.toThrow("not_found");
  });

  it("marks document failed when embedding throws", async () => {
    deps.llm = {
      name: "broken",
      embed: async () => {
        throw new Error("quota_exceeded");
      },
      streamText: async function* () {},
      generateJson: async () => {
        throw new Error("quota_exceeded");
      },
    };
    const d = await createDocument(deps, user, { title: "T", kind: "pdf", sizeBytes: 10, unitCount: 1 });
    await expect(ingestBatch(deps, user, d.id, { units: [page(1)], final: true })).rejects.toThrow("quota_exceeded");
    const after = await deps.repo.get(user.id, d.id);
    expect(after?.status).toBe("failed");
    expect(after?.error).toBe("quota_exceeded");
  });
});

