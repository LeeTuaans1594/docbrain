"use client";

import { useState, useTransition } from "react";
import { cn } from "@/lib/utils";
import {
  CATEGORY_META,
  DOCUMENT_CATEGORIES,
  type ClassificationArtifact,
  type DocumentCategory,
} from "../classifier";
import { updateDocumentCategoryAction } from "../actions";

const TONE_CLASSES: Record<DocumentCategory, string> = {
  cntt: "border-blue-500/25 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  toan: "border-indigo-500/25 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
  "kinh-te": "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  "khoa-hoc": "border-cyan-500/25 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300",
  "xa-hoi": "border-amber-500/25 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  khac: "border-slate-500/25 bg-slate-500/10 text-slate-700 dark:text-slate-300",
};

/**
 * Displays the document's academic field (`Lĩnh vực học thuật`) badge.
 */
export function CategoryBadge({
  classification,
  compact = false,
}: {
  classification: ClassificationArtifact;
  compact?: boolean;
}) {
  const meta = CATEGORY_META[classification.category] ?? CATEGORY_META.khac;
  const pct = Math.round(classification.confidence * 100);
  return (
    <span
      data-testid="doc-category-badge"
      data-category={classification.category}
      title={classification.reason}
      className={cn(
        "inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium",
        TONE_CLASSES[classification.category],
      )}
    >
      <span aria-hidden>{meta.icon}</span>
      <span>{compact ? meta.shortLabel : meta.label}</span>
      {!compact && <span className="font-mono text-[10.5px] opacity-80">({pct}%)</span>}
    </span>
  );
}

export function DocumentCategoryControl({
  documentId,
  initial,
}: {
  documentId: string;
  initial: ClassificationArtifact;
}) {
  const [cls, setCls] = useState<ClassificationArtifact>(initial);
  const [pending, startTransition] = useTransition();
  const meta = CATEGORY_META[cls.category] ?? CATEGORY_META.khac;

  return (
    <div
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium transition-opacity",
        TONE_CLASSES[cls.category],
        pending && "opacity-60",
      )}
      title={cls.reason}
      data-testid="doc-category-badge"
      data-category={cls.category}
    >
      <span aria-hidden>{meta.icon}</span>
      <select
        aria-label="Lĩnh vực tài liệu"
        data-testid="doc-category-select"
        value={cls.category}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value as DocumentCategory;
          startTransition(async () => {
            const res = await updateDocumentCategoryAction({ documentId, category: next });
            if (res.ok) setCls(res.classification);
          });
        }}
        className="cursor-pointer bg-transparent font-medium outline-none"
      >
        {DOCUMENT_CATEGORIES.map((c) => (
          <option key={c.id} value={c.id} className="bg-background text-foreground">
            {c.label}
          </option>
        ))}
      </select>
    </div>
  );
}
