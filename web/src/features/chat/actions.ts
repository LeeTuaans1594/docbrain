"use server";

import { getDeps } from "@/server/container";
import { requireUser } from "@/server/dal/session";
import type { Source } from "./citations";

const CHAT_HISTORY_KEY = "chat_history" as const;
const MAX_STORED_MESSAGES = 20;

export interface StoredChatMessage {
  id: number;
  role: "user" | "assistant";
  text: string;
  sources?: Source[];
}

interface ChatHistoryArtifact {
  messages: StoredChatMessage[];
  updatedAt: string;
}

export async function getChatHistoryAction(documentId: string): Promise<StoredChatMessage[]> {
  try {
    const { id: userId } = await requireUser();
    const deps = await getDeps();
    const art = await deps.repo.getArtifact<ChatHistoryArtifact>(userId, documentId, CHAT_HISTORY_KEY);
    return Array.isArray(art?.messages) ? art.messages : [];
  } catch {
    return [];
  }
}

export async function saveChatHistoryAction(
  documentId: string,
  messages: StoredChatMessage[],
): Promise<{ ok: boolean }> {
  try {
    const { id: userId } = await requireUser();
    const deps = await getDeps();
    const trimmed = messages.slice(-MAX_STORED_MESSAGES);
    await deps.repo.saveArtifact(userId, documentId, CHAT_HISTORY_KEY, {
      messages: trimmed,
      updatedAt: new Date().toISOString(),
    } satisfies ChatHistoryArtifact);
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

export async function clearChatHistoryAction(documentId: string): Promise<{ ok: boolean }> {
  return saveChatHistoryAction(documentId, []);
}
