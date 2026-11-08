import { expect, test } from "@playwright/test";

test.describe("API ingestion — mã lỗi", () => {
  const unknownId = "11111111-1111-4111-8111-111111111111";

  test("document không tồn tại → 404", async ({ request }) => {
    const res = await request.post(`/api/documents/${unknownId}/batches`, {
      data: { units: [{ index: 1, label: "Trang 1", text: "x" }], final: true },
    });
    expect(res.status()).toBe(404);
  });

  test("id không phải UUID → 404", async ({ request }) => {
    const res = await request.post(`/api/documents/abc/batches`, {
      data: { units: [{ index: 1, label: "Trang 1", text: "x" }], final: true },
    });
    expect(res.status()).toBe(404);
  });

  test("body sai định dạng → 400 (validate trước khi chạm DB)", async ({ request }) => {
    const res = await request.post(`/api/documents/${unknownId}/batches`, { data: { units: [] } });
    expect(res.status()).toBe(400);
  });

  test("JSON hỏng → 400", async ({ request }) => {
    const res = await request.post(`/api/documents/${unknownId}/batches`, {
      headers: { "content-type": "application/json" },
      data: "{not json",
    });
    expect(res.status()).toBe(400);
  });
});
