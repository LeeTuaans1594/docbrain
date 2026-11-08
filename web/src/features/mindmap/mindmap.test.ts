import { describe, expect, it } from "vitest";
import { MemoryDocumentRepo } from "@/server/adapters/mock/memory-repo";
import { MockLlm } from "@/server/adapters/mock/mock-llm";
import { getOrGenerateMindmap } from "./service";

describe("Mind map (F10)", () => {
  it("generates and caches hierarchical mind map with page citations", async () => {
    const repo = MemoryDocumentRepo.fresh();
    const llm = new MockLlm();
    const doc = await repo.create({ userId: "u1", title: "ML", kind: "pdf", sizeBytes: 500, unitCount: 2 });
    await repo.upsertUnits("u1", doc.id, [
      { index: 1, label: "Trang 1", text: "Chương 1 giới thiệu học máy. Có ba nhánh chính." },
      { index: 2, label: "Trang 2", text: "Chương 2 trình bày hồi quy tuyến tính. Hàm mất mát MSE." },
    ]);
    await repo.update("u1", doc.id, { status: "ready" });

    const first = await getOrGenerateMindmap({ repo, llm }, { userId: "u1", documentId: doc.id });
    expect(first.cached).toBe(false);
    expect(first.artifact.branches).toHaveLength(2);
    expect(first.artifact.branches[0].source.label).toBe("Trang 1");
    expect(first.artifact.branches[0].children.length).toBeGreaterThan(0);

    const second = await getOrGenerateMindmap({ repo, llm }, { userId: "u1", documentId: doc.id });
    expect(second.cached).toBe(true);
  });
});

