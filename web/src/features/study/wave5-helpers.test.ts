import { describe, expect, it } from "vitest";
import { computeOcrPageRange } from "@/features/documents/parsing/vision-ocr-client";
import { isArtifactStaleAfterOverride } from "./workspace-state";

describe("Wave 5 helpers: OCR page-range clamping & override truth-sync freshness", () => {
  it("clamps scanned PDF OCR ranges cleanly inside [1, totalPages] capped at maxPages", () => {
    expect(computeOcrPageRange(40, 5, 1)).toEqual({ startPage: 1, endPage: 5, truncated: true });
    expect(computeOcrPageRange(40, 5, 15)).toEqual({ startPage: 15, endPage: 19, truncated: true });
    expect(computeOcrPageRange(40, 5, 39)).toEqual({ startPage: 39, endPage: 40, truncated: true });
    expect(computeOcrPageRange(4, 5, 1)).toEqual({ startPage: 1, endPage: 4, truncated: false });
    expect(computeOcrPageRange(10, 5, -3)).toEqual({ startPage: 1, endPage: 5, truncated: true });
  });

  it("flags Summary/Flashcards as stale strictly when manual exam override is newer", () => {
    const older = "2026-12-23T08:00:00.000Z";
    const newer = "2026-12-23T08:05:00.000Z";
    expect(isArtifactStaleAfterOverride(older, newer)).toBe(true);
    expect(isArtifactStaleAfterOverride(newer, older)).toBe(false);
    expect(isArtifactStaleAfterOverride(newer, newer)).toBe(false);
    expect(isArtifactStaleAfterOverride(older, null)).toBe(false);
  });
});

