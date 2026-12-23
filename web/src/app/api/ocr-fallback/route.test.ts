import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mockRequireUser = vi.fn();
const mockCookies = vi.fn();

vi.mock("@/server/dal/session", () => ({
  AuthError: class AuthError extends Error {},
  requireUser: () => mockRequireUser(),
}));

vi.mock("next/headers", () => ({
  cookies: () => mockCookies(),
}));

vi.mock("@/server/env", () => ({
  env: { DOCBRAIN_MOCK: "1", GEMINI_API_KEY: "" },
  isMockMode: true,
}));

import { AuthError } from "@/server/dal/session";
import { POST } from "./route";

describe("POST /api/ocr-fallback security & limits (Wave 3 Spec 3.3)", () => {
  it("returns 401 when unauthenticated", async () => {
    mockRequireUser.mockRejectedValueOnce(new AuthError());
    const req = new NextRequest("http://localhost/api/ocr-fallback", { method: "POST" });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("rejects unsupported MIME types with 400", async () => {
    mockRequireUser.mockResolvedValueOnce({ id: "u1", email: "a@b.com" });
    mockCookies.mockResolvedValueOnce({ get: () => undefined });
    const fd = new FormData();
    fd.append("file_0", new File([new Uint8Array([1, 2, 3])], "evil.svg", { type: "image/svg+xml" }));
    const req = new NextRequest("http://localhost/api/ocr-fallback", { method: "POST", body: fd });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("unsupported_image_type");
  });

  it("rejects total image payload > 3.2 MB with 413", async () => {
    mockRequireUser.mockResolvedValueOnce({ id: "u1", email: "a@b.com" });
    mockCookies.mockResolvedValueOnce({ get: () => undefined });
    const fd = new FormData();
    const bigBytes = new Uint8Array(Math.floor(3.3 * 1024 * 1024));
    fd.append("file_0", new File([bigBytes], "huge.jpg", { type: "image/jpeg" }));
    const req = new NextRequest("http://localhost/api/ocr-fallback", { method: "POST", body: fd });
    const res = await POST(req);
    expect(res.status).toBe(413);
    expect((await res.json()).error).toBe("payload_too_large");
  });

  it("returns deterministic mock OCR units on valid JPEG FormData in mock mode", async () => {
    mockRequireUser.mockResolvedValueOnce({ id: "u1", email: "a@b.com" });
    mockCookies.mockResolvedValueOnce({ get: () => undefined });
    const fd = new FormData();
    fd.append("file_0", new File([new Uint8Array([0xff, 0xd8, 0xff])], "slide1.jpg", { type: "image/jpeg" }));
    fd.append("label_0", "Trang 1");
    const req = new NextRequest("http://localhost/api/ocr-fallback", { method: "POST", body: fd });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { units: { index: number; label: string; text: string }[] };
    expect(body.units).toHaveLength(1);
    expect(body.units[0]!.label).toBe("Trang 1");
  });
});

