"use client";

import { useSyncExternalStore } from "react";

export type WorkspaceTab =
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
}

let state: WorkspaceState = {
  tab: "chat",
  layout: "auto",
};

const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function setWorkspaceTab(tab: WorkspaceTab) {
  state = {
    tab,
    layout: tab === "chat" ? "split" : "auto",
  };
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
