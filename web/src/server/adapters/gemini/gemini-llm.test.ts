import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { GeminiLlm, l2normalize, resetModelCircuitBreakers, type GenAIClientLike } from "./gemini-llm";

beforeEach(() => {
  resetModelCircuitBreakers();
});

function fakeClient(dim = 768) {
  const embedContent = vi.fn(async (params: { contents: unknown }) => ({
    embeddings: (params.contents as string[]).map((_, i) => ({ values: Array.from({ length: dim }, () => i + 1) })),
  }));
  const generateContent = vi.fn(async () => ({ text: JSON.stringify({ items: ["ok"] }) }));
  return { client: { models: { embedContent, generateContent } } as unknown as GenAIClientLike, embedContent, generateContent };
}

describe("GeminiLlm.embed", () => {
  it("requests 768-dim embeddings with the right task type and normalizes them", async () => {
    const { client, embedContent } = fakeClient();
    const llm = new GeminiLlm({ apiKey: "k", embedModel: "gemini-embedding-001", genModel: "g" }, client);
    const out = await llm.embed(["a", "b"], "query");
    expect(embedContent).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "gemini-embedding-001",
        contents: ["a", "b"],
        config: { taskType: "RETRIEVAL_QUERY", outputDimensionality: 768 },
      }),
    );
    expect(out).toHaveLength(2);
    expect(Math.hypot(...out[0])).toBeCloseTo(1, 6);
  });

  it("throws on unexpected shapes", async () => {
    const { client } = fakeClient(10);
    const llm = new GeminiLlm({ apiKey: "k", embedModel: "m", genModel: "g" }, client);
    await expect(llm.embed(["a"], "document")).rejects.toThrow("embedding_shape_mismatch");
  });

  it("returns [] for no input without calling the API", async () => {
    const { client, embedContent } = fakeClient();
    await expect(new GeminiLlm({ apiKey: "k", embedModel: "m", genModel: "g" }, client).embed([], "document")).resolves.toEqual([]);
    expect(embedContent).not.toHaveBeenCalled();
  });
});

describe("l2normalize", () => {
  it("keeps zero vector finite", () => {
    expect(l2normalize([0, 0])).toEqual([0, 0]);
  });
});

describe("GeminiLlm.generateJson", () => {
  it("requests application/json with Zod JSON schema and validates output", async () => {
    const { client, generateContent } = fakeClient();
    const llm = new GeminiLlm({ apiKey: "k", embedModel: "m", genModel: "gemini-3.5-flash" }, client);
    const schema = z.object({ items: z.array(z.string()) });
    const out = await llm.generateJson({ system: "sys", prompt: "hi" }, schema);
    expect(out).toEqual({ items: ["ok"] });
    expect(generateContent).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "gemini-3.5-flash",
        config: expect.objectContaining({ responseMimeType: "application/json" }),
      }),
    );
  });

  it("trips 60s circuit breaker on HTTP 429 and skips throttled model in 0ms on subsequent calls", async () => {
    const generateContent = vi.fn(async (params: { model: string }) => {
      if (params.model === "gemini-3.5-flash-lite") {
        throw Object.assign(new Error("Resource exhausted"), { status: 429 });
      }
      return { text: JSON.stringify({ items: [params.model] }) };
    });
    const client = { models: { embedContent: vi.fn(), generateContent } } as unknown as GenAIClientLike;
    const llm = new GeminiLlm({ apiKey: "testkey1", embedModel: "m", genModel: "gemini-3.5-flash-lite" }, client);
    const schema = z.object({ items: z.array(z.string()) });

    const first = await llm.generateJson({ system: "sys", prompt: "q1", tier: "fast" }, schema);
    expect(first).toEqual({ items: ["gemini-3.1-flash-lite"] });
    expect(generateContent).toHaveBeenCalledTimes(2); // 1st failed 429 immediately, 2nd succeeded

    // Second call skips gemini-3.5-flash-lite immediately without even calling it!
    const second = await llm.generateJson({ system: "sys", prompt: "q2", tier: "fast" }, schema);
    expect(second).toEqual({ items: ["gemini-3.1-flash-lite"] });
    expect(generateContent).toHaveBeenCalledTimes(3);
  });
});

