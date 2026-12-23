"use client";

import { useSyncExternalStore } from "react";

export type WorkspaceTab =
  | "concepts"
  | "chat"
  | "summary"
  | "quiz"
  | "flashcards"
  | "mindmap";

export const VALID_WORKSPACE_TABS: ReadonlySet<string> = new Set<WorkspaceTab>([
  "concepts",
  "chat",
  "summary",
  "quiz",
  "flashcards",
  "mindmap",
]);

export type WorkspaceLayoutMode = "auto" | "split" | "study-full" | "reader-full";

interface WorkspaceState {
  activeDocumentId: string | null;
  tab: WorkspaceTab;
  layout: WorkspaceLayoutMode;
  pendingPrompt: { id: number; text: string } | null;
  studyNote: string | null;
  flashcardsRev: number;
  conceptsRev: number;
  examTruthUpdatedAt: string | null;
}

let state: WorkspaceState = {
  activeDocumentId: null,
  tab: "chat",
  layout: "auto",
  pendingPrompt: null,
  studyNote: null,
  flashcardsRev: 0,
  conceptsRev: 0,
  examTruthUpdatedAt: null,
};

let promptSeq = 1;

const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function syncWorkspaceDocument(input: {
  documentId: string;
  initialTab?: WorkspaceTab;
  initialNote?: string;
}) {
  const docChanged = state.activeDocumentId !== input.documentId;
  const nextTab = input.initialTab ?? (docChanged ? "chat" : state.tab);
  const nextNote = input.initialNote !== undefined ? input.initialNote : docChanged ? null : state.studyNote;
  if (
    !docChanged &&
    state.tab === nextTab &&
    (input.initialNote === undefined || state.studyNote !== null)
  ) {
    return;
  }
  state = {
    ...state,
    activeDocumentId: input.documentId,
    tab: nextTab,
    layout: nextTab === "chat" ? "split" : "auto",
    pendingPrompt: docChanged ? null : state.pendingPrompt,
    studyNote: docChanged ? (input.initialNote ?? null) : (state.studyNote ?? nextNote),
    examTruthUpdatedAt: docChanged ? null : state.examTruthUpdatedAt,
  };
  emit();
}

export function setWorkspaceTab(tab: WorkspaceTab) {
  state = {
    ...state,
    tab,
    layout: tab === "chat" ? "split" : "auto",
  };
  emit();
}

export function askInChat(text: string) {
  state = {
    ...state,
    tab: "chat",
    layout: "split",
    pendingPrompt: { id: promptSeq++, text },
  };
  emit();
}

export function clearPendingPrompt() {
  if (!state.pendingPrompt) return;
  state = { ...state, pendingPrompt: null };
  emit();
}

export function notifyStudyNoteUpdated(content: string) {
  state = { ...state, studyNote: content };
  emit();
}

export function notifyFlashcardsUpdated() {
  state = { ...state, flashcardsRev: state.flashcardsRev + 1 };
  emit();
}

export function notifyConceptsUpdated() {
  state = { ...state, conceptsRev: state.conceptsRev + 1 };
  emit();
}

export function notifyExamTruthUpdated(isoTimestamp: string) {
  state = { ...state, examTruthUpdatedAt: isoTimestamp };
  emit();
}

/** True when a manual answer override occurred after a downstream artifact (Summary/Flashcards) was generated. */
export function isArtifactStaleAfterOverride(
  artifactGeneratedAt: string | undefined,
  examTruthUpdatedAt: string | null | undefined,
): boolean {
  if (!artifactGeneratedAt || !examTruthUpdatedAt) return false;
  const artMs = new Date(artifactGeneratedAt).getTime();
  const truthMs = new Date(examTruthUpdatedAt).getTime();
  return Number.isFinite(artMs) && Number.isFinite(truthMs) && truthMs > artMs;
}

/** Strict IME- and focus-safe guard for global study keyboard shortcuts (Space / Arrows / 1–4). */
export function shouldIgnoreStudyShortcut(e: {
  isComposing?: boolean;
  repeat?: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  targetTag?: string;
  isContentEditable?: boolean;
  isNonCardInteractive?: boolean;
}): boolean {
  if (e.isComposing || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.isContentEditable) return true;
  const tag = (e.targetTag ?? "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return Boolean(e.isNonCardInteractive);
}

export function setWorkspaceLayout(layout: WorkspaceLayoutMode) {
  state = { ...state, layout };
  emit();
}

export function setWorkspaceManualSplit(open: boolean | null) {
  state = {
    ...state,
    layout: open === true ? "split" : open === false ? "study-full" : "auto",
  };
  emit();
}

export function useWorkspaceState(): WorkspaceState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
    () => state,
  );
}
