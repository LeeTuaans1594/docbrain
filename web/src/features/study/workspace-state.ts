"use client";

import { useSyncExternalStore } from "react";

export type WorkspaceTab =
  | "concepts"
  | "chat"
  | "summary"
  | "quiz"
  | "flashcards"
  | "glossary"
  | "mindmap";

export type WorkspaceLayoutMode = "auto" | "split" | "study-full" | "reader-full";

interface WorkspaceState {
  tab: WorkspaceTab;
  layout: WorkspaceLayoutMode;
  pendingPrompt: { id: number; text: string } | null;
}

let state: WorkspaceState = {
  tab: "chat",
  layout: "auto",
  pendingPrompt: null,
};

let promptSeq = 1;

const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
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
