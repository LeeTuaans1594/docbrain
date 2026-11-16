"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ListTree, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { ZoomReaderButton, ViewerReadingContainer } from "@/features/study/workspace-shell";
import type { ParsedUnit } from "../types";
import { highlightSegments } from "../highlight";

interface Props {
  units: ParsedUnit[];
  initialUnit: number;
  quote?: string;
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

export function DocumentReaderClient({ units, initialUnit, quote }: Props) {
  const clampedInitial = units.some((u) => u.index === initialUnit)
    ? initialUnit
    : (units[0]?.index ?? 1);

  const [activeUnit, setActiveUnit] = useState<number>(clampedInitial);
  const [pageInput, setPageInput] = useState<string>(String(clampedInitial));
  const [tocOpen, setTocOpen] = useState(false);
  const [tocQuery, setTocQuery] = useState("");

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
    if (!q) return units;
    return units.filter(
      (u) => foldSearch(u.label).includes(q) || String(u.index) === q,
    );
  }, [units, tocQuery]);

  const activePos = units.findIndex((u) => u.index === activeUnit);
  const prevUnit = activePos > 0 ? units[activePos - 1] : null;
  const nextUnit = activePos >= 0 && activePos < units.length - 1 ? units[activePos + 1] : null;

  return (
    <ViewerReadingContainer>
      <div className="flex h-[calc(100vh-8.5rem)] min-h-[560px] flex-col overflow-hidden rounded-xl border bg-card shadow-2xs">
        {/* Compact Sticky Reader Toolbar: Searchable TOC + Page Stepper + Zoom Button */}
        <div className="relative z-10 flex shrink-0 items-center justify-between gap-2 border-b bg-muted/25 px-3.5 py-2">
          <div className="relative flex items-center gap-2" ref={tocRef}>
            <button
              type="button"
              data-testid="toc-toggle-btn"
              onClick={() => setTocOpen((v) => !v)}
              aria-expanded={tocOpen}
              className={cn(
                "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                tocOpen
                  ? "border-primary/40 bg-primary/10 text-primary"
                  : "border-border bg-background text-foreground hover:bg-muted",
              )}
            >
              <ListTree className="size-3.5 text-primary" aria-hidden />
              <span>Mục lục</span>
              <span className="font-mono text-[11px] text-muted-foreground">({units.length})</span>
            </button>

            {/* Searchable TOC Popover — scales cleanly to 500+ pages */}
            {tocOpen && (
              <div
                data-testid="toc-popover"
                className="absolute left-0 top-9 z-30 flex max-h-[380px] w-80 flex-col overflow-hidden rounded-xl border bg-card shadow-lg sm:w-96"
              >
                <div className="border-b p-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                    <input
                      type="text"
                      value={tocQuery}
                      onChange={(e) => setTocQuery(e.target.value)}
                      placeholder="Tìm trang hoặc tên mục..."
                      data-testid="toc-search"
                      autoFocus
                      className="w-full rounded-md border bg-background py-1.5 pl-8 pr-7 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    {tocQuery && (
                      <button
                        type="button"
                        onClick={() => setTocQuery("")}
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
                      Không tìm thấy mục nào phù hợp.
                    </li>
                  ) : (
                    filteredToc.map((u) => {
                      const isCurrent = u.index === activeUnit;
                      return (
                        <li key={u.index}>
                          <button
                            type="button"
                            onClick={() => scrollToUnit(u.index)}
                            className={cn(
                              "flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors",
                              isCurrent
                                ? "bg-primary/10 font-semibold text-primary"
                                : "text-foreground/85 hover:bg-muted",
                            )}
                          >
                            <span className="w-8 shrink-0 font-mono text-[11px] text-muted-foreground">
                              #{u.index}
                            </span>
                            <span className="min-w-0 flex-1 truncate">{u.label}</span>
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
            <div className="flex items-center rounded-md border bg-background px-1 py-0.5 text-xs">
              <button
                type="button"
                disabled={!prevUnit}
                onClick={() => prevUnit && scrollToUnit(prevUnit.index)}
                aria-label="Trang trước"
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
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
                  type="text"
                  inputMode="numeric"
                  aria-label="Số trang hiện tại"
                  value={pageInput}
                  onChange={(e) => setPageInput(e.target.value)}
                  onBlur={() => setPageInput(String(activeUnit))}
                  className="w-8 rounded bg-muted/50 py-0.5 text-center font-mono text-xs font-semibold text-foreground outline-none focus:ring-1 focus:ring-primary"
                />
                <span className="text-muted-foreground">/ {units.length}</span>
              </form>
              <button
                type="button"
                disabled={!nextUnit}
                onClick={() => nextUnit && scrollToUnit(nextUnit.index)}
                aria-label="Trang sau"
                className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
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
          className="min-h-0 flex-1 space-y-8 overflow-y-auto px-5 py-6 sm:px-8"
          data-testid="reader-stream"
        >
          {units.map((u) => {
            const isActive = u.index === activeUnit;
            const body = stripDuplicateLeadingHeading(u.label, u.text);
            const segs =
              quote && u.index === clampedInitial
                ? highlightSegments(body, quote)
                : [{ text: body, hit: false }];

            return (
              <section
                key={u.index}
                id={`unit-${u.index}`}
                data-unit-index={u.index}
                className={cn(
                  "mx-auto max-w-[70ch] scroll-mt-4 border-b border-border/60 pb-7 last:border-b-0 [content-visibility:auto]",
                  isActive && "rounded-lg",
                )}
              >
                <header className="mb-3 flex items-center gap-2">
                  <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground">
                    #{u.index}
                  </span>
                  <h2
                    className="font-serif text-base font-semibold leading-snug text-foreground sm:text-lg"
                    data-testid={isActive ? "unit-label" : undefined}
                  >
                    {u.label}
                  </h2>
                </header>

                <div
                  className="whitespace-pre-line font-serif text-[16px] leading-[1.78] text-foreground/95"
                  data-testid={isActive ? "unit-text" : undefined}
                >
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
              </section>
            );
          })}
        </div>
      </div>
    </ViewerReadingContainer>
  );
}

