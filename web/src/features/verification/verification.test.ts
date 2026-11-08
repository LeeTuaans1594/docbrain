import { describe, expect, it } from "vitest";
import { MemoryDocumentRepo } from "@/server/adapters/mock/memory-repo";
import { LocalNliAdapter } from "@/server/adapters/nli/local-nli";
import { extractCitedClaims, summarizeVerdicts, verifyClaimsAgainstUnits } from "./service";

describe("Verification service (F07)", () => {
  it("extracts cited claims and verifies them against stored units", async () => {
    const repo = new MemoryDocumentRepo();
    const nli = new LocalNliAdapter();
    const doc = await repo.create({
      userId: "u1",
      title: "ML.pdf",
      kind: "pdf",
      sizeBytes: 1000,
      unitCount: 1,
    });
    await repo.upsertUnits("u1", doc.id, [
      {
        index: 1,
        label: "Trang 1",
        text: "Hồi quy tuyến tính sử dụng hàm mất mát MSE để ước lượng tham số w và b.",
      },
    ]);
    await repo.update("u1", doc.id, { status: "ready" });

    const sources = [
      {
        sid: 1,
        unitStart: 1,
        unitEnd: 1,
        label: "Trang 1",
        snippet: "Hồi quy tuyến tính sử dụng hàm mất mát MSE",
      },
    ];
    const claims = extractCitedClaims(
      "Theo tài liệu, hồi quy tuyến tính sử dụng hàm mất mát MSE để ước lượng tham số [S1].",
      sources,
    );
    expect(claims).toHaveLength(1);
    expect(claims[0].unitIndex).toBe(1);

    const verified = await verifyClaimsAgainstUnits({ repo, nli }, { userId: "u1", documentId: doc.id, claims });
    expect(verified.overall.label).toBe("entailment");
    expect(verified.overall.confidence).toBeGreaterThan(0.7);
  });

  it("summarizes verdicts with worst-case precedence (unverified > contradiction > neutral > entailment)", () => {
    expect(
      summarizeVerdicts([
        { label: "entailment", confidence: 0.9 },
        { label: "contradiction", confidence: 0.85 },
      ]).label,
    ).toBe("contradiction");
    expect(
      summarizeVerdicts([
        { label: "entailment", confidence: 0.9 },
        { label: "unverified", confidence: 0 },
      ]).label,
    ).toBe("unverified");
  });
});
