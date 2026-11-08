import { describe, expect, it } from "vitest";
import { LocalNliAdapter } from "./local-nli";
import { HfNliAdapter } from "./hf-nli";

describe("F07 LocalNliAdapter", () => {
  const nli = new LocalNliAdapter();
  const premise = "Sai số bình phương trung bình (MSE) dùng để đánh giá mô hình hồi quy tuyến tính có 3 tham số.";

  it("classifies supported statements as entailment (✅)", async () => {
    const [v] = await nli.verify([
      { premise, hypothesis: "MSE được dùng để đánh giá mô hình hồi quy tuyến tính." },
    ]);
    expect(v.label).toBe("entailment");
    expect(v.confidence).toBeGreaterThan(0.75);
  });

  it("classifies unrelated statements as neutral (⚠️)", async () => {
    const [v] = await nli.verify([
      { premise, hypothesis: "Thuật toán phân cụm K-means chia dữ liệu thành các nhóm." },
    ]);
    expect(v.label).toBe("neutral");
  });

  it("classifies negation/number conflicts as contradiction (❌)", async () => {
    const [v] = await nli.verify([
      { premise, hypothesis: "MSE tuyệt đối không dùng để đánh giá mô hình hồi quy tuyến tính." },
    ]);
    expect(v.label).toBe("contradiction");
  });
});

describe("F07 HfNliAdapter graceful degradation", () => {
  it("returns verdicts when the NLI service responds 200 OK", async () => {
    const adapter = new HfNliAdapter({
      url: "https://nli.example.com",
      fetchFn: async () =>
        new Response(JSON.stringify({ verdicts: [{ label: "entailment", confidence: 0.91 }] }), { status: 200 }),
    });
    const res = await adapter.verify([{ premise: "p", hypothesis: "h" }]);
    expect(res).toEqual([{ label: "entailment", confidence: 0.91 }]);
  });

  it("falls back to unverified when the NLI service times out or sleeps", async () => {
    const adapter = new HfNliAdapter({
      url: "https://nli.example.com",
      timeoutMs: 20,
      fetchFn: async (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("TimeoutError")));
        }),
    });
    const res = await adapter.verify([{ premise: "p", hypothesis: "h" }]);
    expect(res).toEqual([{ label: "unverified", confidence: 0 }]);
  });
});

