"use client";

import { useSyncExternalStore } from "react";

export type WorkspaceTab =
  | "chat"
  | "reader"
  | "summary"
  | "quiz"
  | "flashcards"
  | "glossary"
  | "mindmap";

interface WorkspaceState {
  tab: WorkspaceTab;
  manualSplit: boolean | null;
}

let state: WorkspaceState = {
  tab: "chat",
  manualSplit: null,
};

const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function setWorkspaceTab(tab: WorkspaceTab) {
  // When switching to a dedicated study tool, reset manualSplit so it defaults to spacious full-width
  // (unless it's chat, which defaults to split view).
  state = {
    tab,
    manualSplit: tab === "chat" ? true : null,
  };
  emit();
}

export function setWorkspaceManualSplit(open: boolean | null) {
  state = { ...state, manualSplit: open };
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

