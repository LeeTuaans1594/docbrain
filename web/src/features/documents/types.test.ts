import { describe, expect, it } from "vitest";
import { LIMITS, validateFile } from "./types";

describe("validateFile", () => {
  it("accepts pdf and docx by mime or extension", () => {
    expect(validateFile({ name: "a.pdf", type: "", size: 10 })).toEqual({ ok: true, kind: "pdf" });
    expect(validateFile({ name: "A.DOCX", type: "", size: 10 })).toEqual({ ok: true, kind: "docx" });
  });

  it("rejects other formats", () => {
    expect(validateFile({ name: "a.txt", type: "text/plain", size: 10 })).toEqual({ ok: false, error: "unsupported" });
    expect(validateFile({ name: "a.doc", type: "application/msword", size: 10 })).toMatchObject({ ok: false });
  });

  it("rejects too-large and empty files", () => {
    expect(validateFile({ name: "a.pdf", type: "", size: LIMITS.maxFileBytes + 1 })).toEqual({
      ok: false,
      error: "too_large",
    });
    expect(validateFile({ name: "a.pdf", type: "", size: 0 })).toEqual({ ok: false, error: "empty" });
  });
});

