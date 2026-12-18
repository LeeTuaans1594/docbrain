import { describe, expect, it } from "vitest";
import { LIMITS, validateFile } from "./types";

describe("validateFile", () => {
  it("accepts pdf, docx, pptx, md, and txt by mime or extension", () => {
    expect(validateFile({ name: "a.pdf", type: "", size: 10 })).toEqual({ ok: true, kind: "pdf", format: "pdf" });
    expect(validateFile({ name: "A.DOCX", type: "", size: 10 })).toEqual({ ok: true, kind: "docx", format: "docx" });
    expect(validateFile({ name: "slides.pptx", type: "", size: 10 })).toEqual({ ok: true, kind: "docx", format: "pptx" });
    expect(validateFile({ name: "notes.md", type: "text/markdown", size: 10 })).toEqual({
      ok: true,
      kind: "docx",
      format: "md",
    });
    expect(validateFile({ name: "readme.txt", type: "text/plain", size: 10 })).toEqual({
      ok: true,
      kind: "docx",
      format: "txt",
    });
  });

  it("rejects other formats", () => {
    expect(validateFile({ name: "a.exe", type: "application/octet-stream", size: 10 })).toEqual({
      ok: false,
      error: "unsupported",
    });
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

