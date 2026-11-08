import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { GeminiLlm, l2normalize, type GenAIClientLike } from "./gemini-llm";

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
});

