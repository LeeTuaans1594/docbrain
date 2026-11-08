import { describe, expect, it, vi } from "vitest";
import { MemoryDocumentRepo } from "@/server/adapters/mock/memory-repo";
import { MockLlm } from "@/server/adapters/mock/mock-llm";
import { getOrGenerateSummary } from "./service";

async function seedReadyDoc(repo: MemoryDocumentRepo, userId = "u1") {
  const doc = await repo.create({ userId, title: "Học máy", kind: "pdf", sizeBytes: 1000, unitCount: 2 });
  await repo.upsertUnits(userId, doc.id, [
    { index: 1, label: "Trang 1", text: "Hồi quy tuyến tính dự đoán giá trị liên tục." },
    { index: 2, label: "Trang 2", text: "Sai số bình phương trung bình (MSE) dùng để đánh giá mô hình." },
  ]);
  await repo.update(userId, doc.id, { status: "ready" });
  return doc;
}

describe("F04 getOrGenerateSummary", () => {
  it("generates summary with valid citations and caches by (document, level)", async () => {
    const repo = MemoryDocumentRepo.fresh();
    const llm = new MockLlm();
    const spy = vi.spyOn(llm, "generateJson");
    const doc = await seedReadyDoc(repo);

    const first = await getOrGenerateSummary({ repo, llm }, { userId: "u1", documentId: doc.id, level: "brief" });
    expect(first.cached).toBe(false);
    expect(first.artifact.bullets.length).toBeGreaterThan(0);
    expect(first.artifact.bullets[0].source.label).toBe("Trang 1");
    expect(spy).toHaveBeenCalledTimes(1);

    // Second call with same level hits cache without calling LLM
    const second = await getOrGenerateSummary({ repo, llm }, { userId: "u1", documentId: doc.id, level: "brief" });
    expect(second.cached).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);

    // Force regenerate calls LLM again
    const regen = await getOrGenerateSummary(
      { repo, llm },
      { userId: "u1", documentId: doc.id, level: "brief", force: true },
    );
    expect(regen.cached).toBe(false);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("rejects access from another user", async () => {
    const repo = MemoryDocumentRepo.fresh();
    const llm = new MockLlm();
    const doc = await seedReadyDoc(repo, "u1");
    await expect(
      getOrGenerateSummary({ repo, llm }, { userId: "u2", documentId: doc.id, level: "brief" }),
    ).rejects.toThrow("not_found");
  });
});

