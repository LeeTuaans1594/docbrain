"use client";

import { cn } from "@/lib/utils";
import { resolveCategoryMeta, type ClassificationArtifact } from "../classifier";

const DYNAMIC_PALETTES = [
  "border-blue-500/25 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  "border-indigo-500/25 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
  "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  "border-cyan-500/25 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300",
  "border-amber-500/25 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  "border-orange-500/25 bg-orange-500/10 text-orange-700 dark:text-orange-300",
  "border-rose-500/25 bg-rose-500/10 text-rose-700 dark:text-rose-300",
  "border-violet-500/25 bg-violet-500/10 text-violet-700 dark:text-violet-300",
];

const KHAC_TONE = "border-slate-500/25 bg-slate-500/10 text-slate-700 dark:text-slate-300";

function getCategoryTone(category: string, isNoise: boolean): string {
  if (isNoise || category === "khac") return KHAC_TONE;
  let hash = 0;
  for (let i = 0; i < category.length; i++) {
    hash = (hash * 31 + category.charCodeAt(i)) >>> 0;
  }
  return DYNAMIC_PALETTES[hash % DYNAMIC_PALETTES.length]!;
}

/**
 * Displays the document's dynamically classified field (`Lĩnh vực`) badge.
 */
export function CategoryBadge({
  classification,
  compact = false,
}: {
  classification: ClassificationArtifact;
  compact?: boolean;
}) {
  const meta = resolveCategoryMeta(classification);
  const pct = Math.round(classification.confidence * 100);
  return (
    <span
      data-testid="doc-category-badge"
      data-category={meta.id}
      title={classification.reason}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium",
        getCategoryTone(meta.id, classification.isNoise),
      )}
    >
      <span aria-hidden>{meta.icon}</span>
      <span>{compact ? meta.shortLabel : meta.label}</span>
      {!compact && <span className="font-mono text-[10.5px] opacity-80">({pct}%)</span>}
    </span>
  );
}
