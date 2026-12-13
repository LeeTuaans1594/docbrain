"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { BookmarkPlus, Check, Loader2, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { isNotFoundAnswer, plainifyAnswer, shortCiteLabel, splitCitations, type Source } from "../citations";
import { clearChatHistoryAction, getChatHistoryAction, saveChatHistoryAction } from "../actions";
import { appendStudyNoteAction } from "@/features/study/study-guide-actions";
import { getDocumentClassificationAction } from "@/features/classification/actions";
import { resolveCategoryMeta, type ClassificationArtifact } from "@/features/classification/classifier";
import { clearPendingPrompt, setWorkspaceManualSplit, useWorkspaceState } from "@/features/study/workspace-state";

interface Message {
  id: number;
  role: "user" | "assistant";
  text: string;
  sources?: Source[];
  pending?: boolean;
  error?: string;
}

const ERRORS: Record<string, string> = {
  document_not_ready: "Tài liệu chưa xử lý xong, hãy đợi một chút.",
  invalid_question: "Câu hỏi cần từ 2 đến 1000 ký tự.",
  not_found: "Không tìm thấy tài liệu.",
  generation_failed: "AI gặp lỗi khi trả lời, hãy thử lại.",
};

/**
 * F05 + F17: Clean, un-crowded Grounded Q&A that automatically links knowledge across
 * documents sharing the same AI-classified academic subject tag (while isolating `khac` noise).
 */
export function ChatPanel() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [clsInfo, setClsInfo] = useState<{
    classification: ClassificationArtifact;
    peerCount: number;
  } | null>(null);
  const [pinnedIds, setPinnedIds] = useState<Set<number>>(new Set());
  const [mode, setMode] = useState<"direct" | "socratic">("direct");
  const { pendingPrompt } = useWorkspaceState();
  const busy = messages.some((m) => m.pending);
  const nextId = useRef(1);
  const listRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<Message[]>([]);
  messagesRef.current = messages;
  const lastPromptIdRef = useRef<number>(0);

  useEffect(() => {
    let active = true;
    void getChatHistoryAction(id).then((saved) => {
      if (!active || saved.length === 0) return;
      setMessages(saved);
      nextId.current = Math.max(...saved.map((m) => m.id), 0) + 1;
    });
    void getDocumentClassificationAction({ documentId: id }).then((res) => {
      if (!active || !res.ok) return;
      setClsInfo({ classification: res.classification, peerCount: res.peerCount });
    });
    return () => {
      active = false;
    };
  }, [id]);

  const patch = (mid: number, fn: (m: Message) => Message) =>
    setMessages((ms) => ms.map((m) => (m.id === mid ? fn(m) : m)));

  async function pinAnswer(m: Message) {
    if (!m.text.trim() || pinnedIds.has(m.id)) return;
    const sources = m.sources ?? [];
    const citeTags = sources
      .slice(0, 3)
      .map((s) => `[${shortCiteLabel(s.label, s.unitStart)}]`)
      .join(" ");
    const entry = `${plainifyAnswer(m.text).replace(/\[S\d+\]/g, "").trim()}${citeTags ? `\nNguồn: ${citeTags}` : ""}`;
    const res = await appendStudyNoteAction(id, entry);
    if (res.ok) {
      setPinnedIds((prev) => new Set(prev).add(m.id));
      toast.success("Đã ghim câu trả lời vào Ghi chú tài liệu.");
    } else {
      toast.error(res.error);
    }
  }

  async function clearHistory() {
    setMessages([]);
    setPinnedIds(new Set());
    await clearChatHistoryAction(id);
    toast.success("Đã xóa lịch sử hỏi đáp.");
  }

  async function ask(question: string) {
    const uid = nextId.current++;
    const aid = nextId.current++;
    setMessages((ms) => [
      ...ms,
      { id: uid, role: "user", text: question },
      { id: aid, role: "assistant", text: "", pending: true },
    ]);
    try {
      const res = await fetch(`/api/documents/${id}/ask`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question, mode }),
      });
      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `http_${res.status}`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let finalText = "";
      let finalSources: Source[] | undefined;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl);
          buf = buf.slice(nl + 1);
          if (!line.trim()) continue;
          const ev = JSON.parse(line) as
            | { type: "sources"; sources: Source[] }
            | { type: "delta"; text: string }
            | { type: "done" }
            | { type: "error"; error: string };
          if (ev.type === "sources") {
            finalSources = ev.sources;
            patch(aid, (m) => ({ ...m, sources: ev.sources }));
          } else if (ev.type === "delta") {
            finalText += ev.text;
            patch(aid, (m) => ({ ...m, text: m.text + ev.text }));
          } else if (ev.type === "error") throw new Error(ev.error);
        }
        listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
      }
      patch(aid, (m) => ({ ...m, pending: false }));
      // Persist completed conversation history cleanly outside setState
      const clean = [
        ...messagesRef.current.filter((m) => m.id !== aid && !m.pending && !m.error),
        { id: aid, role: "assistant" as const, text: finalText, sources: finalSources },
      ].map((m) => ({ id: m.id, role: m.role, text: m.text, sources: m.sources }));
      await saveChatHistoryAction(id, clean);
    } catch (err) {
      const code = err instanceof Error ? err.message : "unknown";
      patch(aid, (m) => ({ ...m, pending: false, error: ERRORS[code] ?? "Có lỗi xảy ra, hãy thử lại." }));
    }
  }

  // Consume floating-selection prompts sent from DocumentReaderClient
  useEffect(() => {
    if (!pendingPrompt || pendingPrompt.id === lastPromptIdRef.current || busy) return;
    lastPromptIdRef.current = pendingPrompt.id;
    const text = pendingPrompt.text;
    clearPendingPrompt();
    void ask(text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPrompt, busy]);

  const openSource = (s: Source) => {
    setWorkspaceManualSplit(true);
    const targetDocId = s.documentId ?? id;
    router.push(`/app/documents/${targetDocId}?u=${s.unitStart}&q=${encodeURIComponent(s.snippet)}`, {
      scroll: false,
    });
  };

  const catMeta = clsInfo ? resolveCategoryMeta(clsInfo.classification) : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="chat-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-muted/50 px-3 py-1.5 text-xs text-muted-foreground">
        <span
          className="min-w-0 truncate"
          data-testid="chat-auto-topic-status"
          title={clsInfo?.classification.reason}
        >
          {clsInfo && catMeta
            ? clsInfo.classification.isNoise
              ? `${catMeta.icon} ${catMeta.shortLabel} · Độc lập`
              : clsInfo.peerCount > 1
                ? `${catMeta.icon} ${catMeta.shortLabel} (${clsInfo.peerCount} bài)`
                : `${catMeta.icon} ${catMeta.shortLabel}`
            : "Hỏi đáp thông minh"}
        </span>
        <div className="flex shrink-0 items-center gap-1.5">
          <div
            className="inline-flex rounded-lg border border-border/80 bg-card p-0.5 text-[11px]"
            role="group"
            aria-label="Chế độ trả lời AI"
          >
            <button
              type="button"
              data-testid="chat-mode-direct"
              onClick={() => setMode("direct")}
              className={cn(
                "inline-flex min-h-7 items-center rounded-md px-2.5 font-medium transition-colors",
                mode === "direct" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              Trả lời thẳng
            </button>
            <button
              type="button"
              data-testid="chat-mode-socratic"
              onClick={() => setMode("socratic")}
              title="Gia sư gợi mở bằng câu hỏi giúp bạn tự tư duy sâu thay vì chép đáp án"
              className={cn(
                "inline-flex min-h-7 items-center rounded-md px-2.5 font-medium transition-colors",
                mode === "socratic" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              Gia sư Socratic
            </button>
          </div>
          {messages.length > 0 && !busy && (
            <button
              type="button"
              data-testid="chat-clear-history"
              onClick={() => void clearHistory()}
              className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-card hover:text-destructive"
              title="Xóa lịch sử hội thoại của tài liệu này"
            >
              <Trash2 className="size-3.5" aria-hidden />
            </button>
          )}
        </div>
      </div>

      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1" aria-live="polite">
        {messages.length === 0 && (
          <div className="flex h-full flex-col justify-center gap-4 px-1 py-6">
            <div className="space-y-1.5 text-center">
              <p className="text-sm font-semibold text-foreground">Hỏi đáp bám sát tài liệu</p>
              <p className="mx-auto max-w-sm text-xs leading-relaxed text-muted-foreground">
                Mọi câu trả lời đều kèm chỉ mục{" "}
                <span className="font-mono text-primary">[Trang/Mục N]</span> để bấm mở và tô vàng đoạn gốc ngay lập tức.
              </p>
            </div>
            <div className="mx-auto flex max-w-md flex-wrap justify-center gap-2">
              {[
                "Nội dung trọng tâm nhất của tài liệu này là gì?",
                "Liệt kê các khái niệm và thuật ngữ quan trọng nhất.",
                "Tài liệu này nêu ra những kết luận hoặc ứng dụng nào?",
              ].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={busy}
                  onClick={() => void ask(prompt)}
                  className="rounded-xl border border-border/80 bg-background px-3 py-2 text-left text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-foreground"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m) => (
          <div
            key={m.id}
            data-testid={m.role === "assistant" ? "answer" : "question"}
            className={cn(
              "rounded-lg px-3.5 py-2.5 text-sm leading-relaxed",
              m.role === "user"
                ? "ml-8 bg-primary text-primary-foreground shadow-2xs"
                : "mr-2 border bg-background/80 text-foreground",
            )}
          >
            {m.role === "user" ? (
              m.text
            ) : (
              <div className="space-y-2">
                <AnswerBody m={m} currentDocId={id} onOpen={openSource} />
                {!m.pending && !m.error && !isNotFoundAnswer(m.text) && m.text.trim().length > 0 && (
                  <div className="flex justify-end border-t border-border/50 pt-1.5">
                    <button
                      type="button"
                      data-testid="pin-answer-btn"
                      disabled={pinnedIds.has(m.id)}
                      onClick={() => void pinAnswer(m)}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-primary disabled:text-emerald-600"
                    >
                      {pinnedIds.has(m.id) ? (
                        <>
                          <Check className="size-3" aria-hidden /> Đã ghim vào ghi chú
                        </>
                      ) : (
                        <>
                          <BookmarkPlus className="size-3" aria-hidden /> Ghim vào ghi chú
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      <form
        className="flex gap-2 border-t pt-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          const q = input.trim();
          if (q.length < 2 || busy) return;
          setInput("");
          void ask(q);
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={1000}
          placeholder="Nhập câu hỏi về nội dung tài liệu…"
          aria-label="Câu hỏi"
          className="min-w-0 flex-1 rounded-md border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <Button type="submit" size="icon" disabled={busy || input.trim().length < 2} aria-label="Gửi câu hỏi">
          {busy ? <Loader2 className="animate-spin" /> : <Send />}
        </Button>
      </form>
    </div>
  );
}

function AnswerBody({
  m,
  currentDocId,
  onOpen,
}: {
  m: Message;
  currentDocId: string;
  onOpen: (s: Source) => void;
}) {
  if (m.error) return <span className="text-destructive">{m.error}</span>;
  if (m.pending && !m.text) return <Loader2 className="size-4 animate-spin" aria-label="Đang trả lời" />;
  if (!m.pending && isNotFoundAnswer(m.text)) {
    return <span>Tài liệu không đề cập đến nội dung này. Hãy thử hỏi theo cách khác nhé.</span>;
  }
  const sources = m.sources ?? [];
  const valid = new Set(sources.map((s) => s.sid));
  return (
    <div className="space-y-2">
      <div className="whitespace-pre-line leading-relaxed">
        {splitCitations(plainifyAnswer(m.text), valid).map((p, i) => {
          if (p.type === "text") return <span key={i}>{p.text}</span>;
          const s = sources.find((x) => x.sid === p.sid)!;
          const isOtherDoc = Boolean(s.documentId && s.documentId !== currentDocId);
          const short = shortCiteLabel(s.label, s.unitStart);
          return (
            <button
              key={i}
              type="button"
              onClick={() => onOpen(s)}
              data-testid="citation"
              className="mx-0.5 inline-flex shrink-0 items-center whitespace-nowrap rounded border border-primary/20 bg-primary/10 px-1.5 py-0.5 font-mono text-xs font-medium text-primary transition-colors hover:bg-primary/20"
              title={`${s.documentTitle ? `[${s.documentTitle}] ` : ""}${s.label} — ${s.snippet}`}
            >
              {isOtherDoc && s.documentTitle ? `${s.documentTitle.slice(0, 14)}… · ${short}` : short}
            </button>
          );
        })}
      </div>
    </div>
  );
}
