"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import {
  BookmarkPlus,
  ChevronLeft,
  ChevronRight,
  Layers,
  ListTree,
  Loader2,
  MessageSquareQuote,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { questionLanguage } from "@/features/chat/prompts";
import { createFlashcardFromSelectionAction } from "@/features/flashcards/actions";
import { ZoomReaderButton, ViewerReadingContainer } from "@/features/study/workspace-shell";
import {
  askInChat,
  notifyFlashcardsUpdated,
  notifyStudyNoteUpdated,
} from "@/features/study/workspace-state";
import { appendStudyNoteAction } from "@/features/study/study-guide-actions";
import type { ParsedUnit } from "../types";
import { highlightSegments } from "../highlight";

interface Props {
  units: ParsedUnit[];
  initialUnit: number;
  quote?: string;
}

/** Splits plain body text into cohesive prose blocks and pipe-delimited table blocks (`Gate 4` Structural Fidelity). */
function parseProseAndTableBlocks(
  body: string,
): Array<{ kind: "prose"; text: string } | { kind: "table"; rows: string[][] }> {
  const blocks = body.split(/\n{2,}/);
  const out: Array<{ kind: "prose"; text: string } | { kind: "table"; rows: string[][] }> = [];
  for (const b of blocks) {
    const lines = b.split("\n").map((l) => l.trim()).filter(Boolean);
    const isTableBlock =
      lines.length >= 2 &&
      lines.every((l) => l.includes(" | ") && l.split(" | ").length >= 2);
    if (isTableBlock) {
      const rows = lines
        .filter((l) => !/^[-|:\s]+$/.test(l))
        .map((l) => l.split(" | ").map((cell) => cell.replace(/^\||\|$/g, "").trim()));
      if (rows.length >= 2) {
        out.push({ kind: "table", rows });
        continue;
      }
    }
    out.push({ kind: "prose", text: b });
  }
  return out;
}

function stripDuplicateLeadingHeading(label: string, text: string): string {
  const headingSuffix = label.replace(/^(?:Mục|Phần|Trang|Slide)\s+\d+(?::\s*)?/i, "").trim();
  if (!headingSuffix) return text;
  const lines = text.split("\n");
  if (lines.length > 1 && lines[0].trim().toLowerCase() === headingSuffix.toLowerCase()) {
    const rest = lines.slice(1).join("\n").trim();
    if (rest.length > 0) return rest;
  }
  return text;
}

function foldSearch(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .trim();
}

function findMatchingSnippet(text: string, foldedQuery: string): string | null {
  if (!foldedQuery) return null;
  const clean = text.replace(/\s+/g, " ").trim();
  const folded = foldSearch(clean);
  const idx = folded.indexOf(foldedQuery);
  if (idx < 0) return null;
  const start = Math.max(0, idx - 32);
  const end = Math.min(clean.length, idx + foldedQuery.length + 56);
  return `${start > 0 ? "…" : ""}${clean.slice(start, end).trim()}${end < clean.length ? "…" : ""}`;
}

const WINDOW_RADIUS_BEFORE = 10;
const WINDOW_RADIUS_AFTER = 14;
const LONG_DOC_THRESHOLD = 30;

export function DocumentReaderClient({ units, initialUnit, quote }: Props) {
  const { id: documentId } = useParams<{ id: string }>();
  const clampedInitial = units.some((u) => u.index === initialUnit)
    ? initialUnit
    : (units[0]?.index ?? 1);

  const [activeUnit, setActiveUnit] = useState<number>(clampedInitial);
  const [pageInput, setPageInput] = useState<string>(String(clampedInitial));
  const [tocOpen, setTocOpen] = useState(false);
  const [tocQuery, setTocQuery] = useState("");
  const [localHighlight, setLocalHighlight] = useState<{ unitIndex: number; term: string } | null>(null);
  const [selectionBar, setSelectionBar] = useState<{ text: string; top: number; left: number } | null>(null);
  const [creatingCard, setCreatingCard] = useState(false);
  const [showAllUnits, setShowAllUnits] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const tocRef = useRef<HTMLDivElement>(null);
  const programmaticScrollRef = useRef(false);

  const scrollToUnit = useCallback((unitIndex: number, focusQuote = false) => {
    setActiveUnit(unitIndex);
    setPageInput(String(unitIndex));
    setTocOpen(false);
    programmaticScrollRef.current = true;

    requestAnimationFrame(() => {
      if (focusQuote) {
        const hl = scrollContainerRef.current?.querySelector("[data-testid='highlight']");
        if (hl) {
          hl.scrollIntoView({ block: "center", behavior: "smooth" });
          setTimeout(() => {
            programmaticScrollRef.current = false;
          }, 500);
          return;
        }
      }
      const el = scrollContainerRef.current?.querySelector(`[data-unit-index="${unitIndex}"]`);
      if (el) {
        el.scrollIntoView({ block: "start", behavior: "smooth" });
      }
      setTimeout(() => {
        programmaticScrollRef.current = false;
      }, 500);
    });
  }, []);

  // Sync when URL searchParams (?u=N&q=...) change from clicking a citation
  useEffect(() => {
    const target = units.some((u) => u.index === initialUnit) ? initialUnit : (units[0]?.index ?? 1);
    if (target <= 1 && !quote) return;
    const rafId = requestAnimationFrame(() => {
      setLocalHighlight(null);
      scrollToUnit(target, Boolean(quote));
    });
    return () => cancelAnimationFrame(rafId);
  }, [initialUnit, quote, units, scrollToUnit]);

  // Track which unit is currently visible while the user scrolls continuously
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || units.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (programmaticScrollRef.current) return;
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible.length > 0) {
          const idx = Number(visible[0].target.getAttribute("data-unit-index"));
          if (idx > 0) {
            setActiveUnit(idx);
            setPageInput(String(idx));
          }
        }
      },
      { root: container, rootMargin: "-10% 0px -65% 0px", threshold: [0, 0.25, 0.6] },
    );

    const nodes = container.querySelectorAll("[data-unit-index]");
    nodes.forEach((n) => observer.observe(n));
    return () => observer.disconnect();
  }, [units]);

  // Close TOC popover on outside click
  useEffect(() => {
    if (!tocOpen) return;
    const onDown = (e: MouseEvent) => {
      if (tocRef.current && !tocRef.current.contains(e.target as Node)) {
        setTocOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [tocOpen]);

  const filteredToc = useMemo(() => {
    const q = foldSearch(tocQuery);
    if (!q) return units.map((u) => ({ unit: u, snippet: null as string | null }));
    const results: { unit: ParsedUnit; snippet: string | null }[] = [];
    for (const u of units) {
      const labelHit = foldSearch(u.label).includes(q) || String(u.index) === q;
      const snippet = findMatchingSnippet(u.text, q);
      if (labelHit || snippet) {
        results.push({ unit: u, snippet });
      }
    }
    return results;
  }, [units, tocQuery]);

  const captureTextSelection = useCallback(() => {
    const sel = window.getSelection();
    const txt = sel?.toString().replace(/\s+/g, " ").trim() ?? "";
    if (txt.length < 6 || !scrollContainerRef.current) {
      setSelectionBar(null);
      return;
    }
    const range = sel?.rangeCount ? sel.getRangeAt(0) : null;
    if (!range || !scrollContainerRef.current.contains(range.commonAncestorContainer)) {
      setSelectionBar(null);
      return;
    }
    const rect = range.getBoundingClientRect();
    const box = scrollContainerRef.current.getBoundingClientRect();
    setSelectionBar({
      text: txt.slice(0, 360),
      top: Math.max(8, rect.top - box.top + scrollContainerRef.current.scrollTop - 46),
      left: Math.min(Math.max(8, rect.left - box.left + rect.width / 2 - 165), Math.max(8, box.width - 345)),
    });
  }, []);

  const activePos = units.findIndex((u) => u.index === activeUnit);
  const safeActivePos = activePos >= 0 ? activePos : 0;
  const activeUnitObj = units[safeActivePos];
  const prevUnit = safeActivePos > 0 ? units[safeActivePos - 1] : null;
  const nextUnit = safeActivePos < units.length - 1 ? units[safeActivePos + 1] : null;

  const isWindowed = units.length > LONG_DOC_THRESHOLD && !showAllUnits;
  const winStart = isWindowed ? Math.max(0, safeActivePos - WINDOW_RADIUS_BEFORE) : 0;
  const winEnd = isWindowed ? Math.min(units.length, safeActivePos + WINDOW_RADIUS_AFTER + 1) : units.length;
  const renderedUnits = useMemo(() => units.slice(winStart, winEnd), [units, winStart, winEnd]);

  return (
    <ViewerReadingContainer>
      <div className="flex h-[calc(100vh-8rem)] min-h-[560px] flex-col overflow-hidden rounded-2xl border border-border/75 bg-card studio-card">
        {/* Compact Sticky Reader Toolbar: Full-Text Searchable TOC + Page Stepper + Zoom Button */}
        <div className="relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-1.5 border-b border-border/65 bg-muted/20 px-3.5 py-2 sm:flex-nowrap sm:gap-2">
          <div className="relative flex items-center gap-2" ref={tocRef}>
            <button
              type="button"
              data-testid="toc-toggle-btn"
              onClick={() => setTocOpen((v) => !v)}
              aria-expanded={tocOpen}
              className={cn(
                "inline-flex min-h-7 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                tocOpen
                  ? "border-primary/40 bg-primary/10 text-primary"
                  : "border-border bg-background text-foreground hover:bg-muted",
              )}
            >
              <ListTree className="size-3.5 text-primary" aria-hidden />
              <span>Mục lục &amp; Tìm</span>
              <span className="font-mono text-[11px] text-muted-foreground">({units.length})</span>
            </button>

            {/* Full-Text Searchable TOC Popover — searches both headings and full body text */}
            {tocOpen && (
              <div
                data-testid="toc-popover"
                className="absolute left-0 top-9 z-30 flex max-h-[400px] w-80 flex-col overflow-hidden rounded-xl border bg-card shadow-lg sm:w-96"
              >
                <div className="border-b p-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                    <input
                      id="reader-toc-search"
                      name="tocSearch"
                      type="text"
                      value={tocQuery}
                      onChange={(e) => setTocQuery(e.target.value)}
                      placeholder="Tìm từ khóa nội dung, trang hoặc tên mục..."
                      data-testid="toc-search"
                      autoFocus
                      className="w-full rounded-md border bg-background py-1.5 pl-8 pr-7 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    {tocQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setTocQuery("");
                          setLocalHighlight(null);
                        }}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        aria-label="Xóa tìm kiếm"
                      >
                        <X className="size-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <ol
                  className="flex-1 divide-y overflow-y-auto p-1"
                  data-testid="unit-list"
                >
                  {filteredToc.length === 0 ? (
                    <li className="py-6 text-center text-xs text-muted-foreground">
                      Không tìm thấy nội dung nào khớp &ldquo;{tocQuery}&rdquo;.
                    </li>
                  ) : (
                    filteredToc.map(({ unit: u, snippet }) => {
                      const isCurrent = u.index === activeUnit;
                      return (
                        <li key={u.index}>
                          <button
                            type="button"
                            onClick={() => {
                              const trimmedQ = tocQuery.trim();
                              setLocalHighlight(
                                trimmedQ.length >= 2 ? { unitIndex: u.index, term: trimmedQ } : null,
                              );
                              scrollToUnit(u.index, trimmedQ.length >= 2);
                            }}
                            className={cn(
                              "flex w-full flex-col gap-0.5 rounded-md px-2.5 py-2 text-left text-xs transition-colors",
                              isCurrent
                                ? "bg-primary/10 font-semibold text-primary"
                                : "text-foreground/85 hover:bg-muted",
                            )}
                          >
                            <div className="flex w-full items-center gap-2">
                              <span className="w-8 shrink-0 font-mono text-[11px] text-muted-foreground">
                                #{u.index}
                              </span>
                              <span className="min-w-0 flex-1 truncate">{u.label}</span>
                            </div>
                            {snippet && (
                              <p className="line-clamp-2 pl-10 text-[11px] font-normal leading-snug text-muted-foreground">
                                {snippet}
                              </p>
                            )}
                          </button>
                        </li>
                      );
                    })
                  )}
                </ol>
              </div>
            )}
          </div>

          {/* Quick Page Jump Stepper + Zoom Button */}
          <div className="flex items-center gap-1.5">
            <div className="flex items-center rounded-lg border bg-background p-0.5 text-xs">
              <button
                type="button"
                disabled={!prevUnit}
                onClick={() => prevUnit && scrollToUnit(prevUnit.index)}
                aria-label="Trang trước"
                className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
              >
                <ChevronLeft className="size-3.5" />
              </button>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const num = Number(pageInput);
                  if (Number.isFinite(num) && num >= 1 && num <= units.length) {
                    const target = units[num - 1]?.index ?? num;
                    scrollToUnit(target);
                  } else {
                    setPageInput(String(activeUnit));
                  }
                }}
                className="flex items-center gap-1 px-1 font-mono text-xs"
              >
                <input
                  id="reader-page-number"
                  name="readerPageNumber"
                  type="text"
                  inputMode="numeric"
                  aria-label="Số trang hiện tại"
                  value={pageInput}
                  onChange={(e) => setPageInput(e.target.value)}
                  onBlur={() => setPageInput(String(activeUnit))}
                  className="h-7 w-9 rounded-md bg-muted/60 text-center font-mono text-xs font-semibold text-foreground outline-none focus:ring-1 focus:ring-primary"
                />
                <span className="text-muted-foreground">/ {units.length}</span>
              </form>
              <button
                type="button"
                disabled={!nextUnit}
                onClick={() => nextUnit && scrollToUnit(nextUnit.index)}
                aria-label="Trang sau"
                className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
              >
                <ChevronRight className="size-3.5" />
              </button>
            </div>

            <ZoomReaderButton />
          </div>
        </div>

        {/* Continuous Scrollable Document Stream */}
        <div
          ref={scrollContainerRef}
          onMouseUp={captureTextSelection}
          onTouchEnd={() => setTimeout(captureTextSelection, 60)}
          className="relative min-h-0 flex-1 space-y-8 overflow-y-auto px-5 py-7 sm:px-9"
          data-testid="reader-stream"
        >
          {selectionBar && (
            <div
              data-testid="selection-ai-toolbar"
              style={{ top: selectionBar.top, left: selectionBar.left }}
              onMouseDown={(e) => e.preventDefault()}
              className="absolute z-30 flex flex-wrap items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-900 px-1.5 py-1 text-[11px] font-medium text-zinc-100 shadow-lg"
            >
              <button
                type="button"
                data-testid="selection-explain-btn"
                onClick={() => {
                  const isEn = questionLanguage(selectionBar.text) === "English";
                  const unitRef = activeUnitObj?.label ?? `#${activeUnit}`;
                  const q = isEn
                    ? `Please explain clearly based on the document (${unitRef}): "${selectionBar.text}"`
                    : `Hãy giải thích thật dễ hiểu và trực quan đoạn sau (${unitRef}): "${selectionBar.text}"`;
                  setSelectionBar(null);
                  window.getSelection()?.removeAllRanges();
                  askInChat(q);
                }}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 transition-colors hover:bg-zinc-800 hover:text-indigo-300"
              >
                <Sparkles className="size-3 text-indigo-400" aria-hidden /> Giải thích
              </button>
              <button
                type="button"
                data-testid="selection-ask-btn"
                onClick={() => {
                  const isEn = questionLanguage(selectionBar.text) === "English";
                  const unitRef = activeUnitObj?.label ?? `#${activeUnit}`;
                  const q = isEn
                    ? `What is the key significance and exam takeaway of this passage (${unitRef})? "${selectionBar.text}"`
                    : `Đoạn sau (${unitRef}) có ý nghĩa cốt lõi và điểm nào cần nhớ khi thi? "${selectionBar.text}"`;
                  setSelectionBar(null);
                  window.getSelection()?.removeAllRanges();
                  askInChat(q);
                }}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 transition-colors hover:bg-zinc-800"
              >
                <MessageSquareQuote className="size-3" aria-hidden /> Hỏi sâu
              </button>
              <button
                type="button"
                data-testid="selection-flashcard-btn"
                disabled={creatingCard}
                onClick={() => {
                  const selected = selectionBar.text;
                  const unitRef = activeUnitObj?.label ?? `Trang ${activeUnit}`;
                  setCreatingCard(true);
                  setSelectionBar(null);
                  window.getSelection()?.removeAllRanges();
                  void createFlashcardFromSelectionAction({
                    documentId,
                    unitIndex: activeUnit,
                    unitLabel: unitRef,
                    selectedText: selected,
                  }).then((res) => {
                    setCreatingCard(false);
                    if (res.ok) {
                      notifyFlashcardsUpdated();
                      toast.success(`Đã tạo 1 Thẻ nhớ mới (tổng ${res.totalCards} thẻ)!`);
                    } else {
                      toast.error(res.error);
                    }
                  });
                }}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 transition-colors hover:bg-zinc-800 hover:text-amber-300"
              >
                {creatingCard ? (
                  <Loader2 className="size-3 animate-spin text-amber-400" aria-hidden />
                ) : (
                  <Layers className="size-3 text-amber-400" aria-hidden />
                )}
                + Thẻ nhớ
              </button>
              <button
                type="button"
                data-testid="selection-note-btn"
                onClick={() => {
                  const unitRef = activeUnitObj?.label ?? `Mục/Trang #${activeUnit}`;
                  const snippet = `> "${selectionBar.text}" (${unitRef})`;
                  setSelectionBar(null);
                  window.getSelection()?.removeAllRanges();
                  void appendStudyNoteAction(documentId, snippet).then((res) => {
                    if (res.ok) {
                      notifyStudyNoteUpdated(res.content);
                      toast.success("Đã lưu đoạn trích vào Ghi chú tài liệu.");
                    } else {
                      toast.error(res.error);
                    }
                  });
                }}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 transition-colors hover:bg-zinc-800 hover:text-emerald-300"
              >
                <BookmarkPlus className="size-3 text-emerald-400" aria-hidden /> Lưu ghi chú
              </button>
            </div>
          )}
          {isWindowed && (
            <div
              data-testid="reader-window-bar"
              className="mx-auto flex max-w-[70ch] flex-wrap items-center justify-between gap-2 rounded-xl border border-border/75 bg-muted/40 px-3 py-2 text-xs text-muted-foreground"
            >
              <span>
                Đang hiển thị mục <b className="font-mono text-foreground">{winStart + 1}–{winEnd}</b> /{" "}
                <span className="font-mono">{units.length}</span> (tối ưu bộ nhớ di động)
              </span>
              <div className="flex items-center gap-1.5">
                {winStart > 0 && (
                  <button
                    type="button"
                    onClick={() => scrollToUnit(units[Math.max(0, winStart - 5)]!.index)}
                    className="rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-foreground hover:bg-muted"
                  >
                    ↑ Trang trước
                  </button>
                )}
                <button
                  type="button"
                  data-testid="reader-show-all-btn"
                  onClick={() => setShowAllUnits(true)}
                  className="rounded-md border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/20"
                >
                  Hiện tất cả
                </button>
              </div>
            </div>
          )}
          {renderedUnits.map((u) => {
            const isActive = u.index === activeUnit;
            const body = stripDuplicateLeadingHeading(u.label, u.text);
            const activeHighlightTerm =
              localHighlight && localHighlight.unitIndex === u.index
                ? localHighlight.term
                : quote && u.index === clampedInitial
                  ? quote
                  : undefined;
            const segs = activeHighlightTerm
              ? highlightSegments(body, activeHighlightTerm)
              : [{ text: body, hit: false }];

            return (
              <section
                key={u.index}
                id={`unit-${u.index}`}
                data-unit-index={u.index}
                className={cn(
                  "mx-auto max-w-[68ch] scroll-mt-4 border-b border-l-2 border-b-border/55 pb-7 pl-3.5 transition-colors last:border-b-0 [content-visibility:auto]",
                  isActive ? "border-l-primary/55" : "border-l-transparent",
                )}
              >
                <header className="mb-3 flex items-center gap-2">
                  <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground">
                    #{u.index}
                  </span>
                  <h2
                    className="font-serif text-[17px] font-semibold leading-snug tracking-tight text-foreground sm:text-lg"
                    data-testid={isActive ? "unit-label" : undefined}
                  >
                    {u.label}
                  </h2>
                </header>

                <div
                  className="text-[15.5px] leading-[1.82] text-foreground/92"
                  data-testid={isActive ? "unit-text" : undefined}
                >
                  {activeHighlightTerm ? (
                    <div className="whitespace-pre-line">
                      {segs.map((seg, j) =>
                        seg.hit ? (
                          <mark
                            key={j}
                            className="rounded-sm bg-amber-200/90 px-1 py-0.5 text-slate-950 shadow-2xs dark:bg-amber-400/30 dark:text-amber-100"
                            data-testid="highlight"
                          >
                            {seg.text}
                          </mark>
                        ) : (
                          <span key={j}>{seg.text}</span>
                        ),
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {parseProseAndTableBlocks(body).map((blk, bIdx) =>
                        blk.kind === "table" ? (
                          <div key={bIdx} className="overflow-x-auto rounded-xl border border-border/80 bg-muted/25">
                            <table className="w-full border-collapse text-left text-[13.5px] leading-snug">
                              <thead>
                                <tr className="border-b border-border/80 bg-muted/60 font-semibold text-foreground">
                                  {blk.rows[0]!.map((cell, cIdx) => (
                                    <th key={cIdx} className="px-3 py-2">
                                      {cell}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border/60">
                                {blk.rows.slice(1).map((row, rIdx) => (
                                  <tr key={rIdx} className="bg-card/60">
                                    {row.map((cell, cIdx) => (
                                      <td key={cIdx} className="px-3 py-2 align-top">
                                        {cell}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        ) : (
                          <div key={bIdx} className="whitespace-pre-line">
                            {blk.text}
                          </div>
                        ),
                      )}
                    </div>
                  )}
                </div>
              </section>
            );
          })}
          {isWindowed && winEnd < units.length && (
            <div className="mx-auto flex max-w-[70ch] justify-center pt-1">
              <button
                type="button"
                onClick={() => scrollToUnit(units[Math.min(units.length - 1, winEnd + 4)]!.index)}
                className="rounded-xl border border-border bg-card px-4 py-2 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-muted"
              >
                Tải thêm trang tiếp ({units.length - winEnd} mục còn lại)
              </button>
            </div>
          )}
        </div>
      </div>
    </ViewerReadingContainer>
  );
}
