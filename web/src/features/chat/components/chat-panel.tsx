"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { BookCheck, BookmarkPlus, Check, Copy, Lightbulb, Loader2, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { buildDocumentStarterPrompts } from "../prompts";
import { isNotFoundAnswer, plainifyAnswer, shortCiteLabel, splitCitations, type Source } from "../citations";
import {
  clearChatHistoryAction,
  getChatHistoryAction,
  saveChatHistoryAction,
  type StoredChatMessage,
} from "../actions";
import { appendStudyNoteAction } from "@/features/study/study-guide-actions";
import { getDocumentClassificationAction } from "@/features/classification/actions";
import {
  resolveCategoryMeta,
  type ClassificationArtifact,
  type DocumentClassification,
} from "@/features/classification/classifier";
import {
  clearPendingPrompt,
  notifyStudyNoteUpdated,
  setWorkspaceManualSplit,
  setWorkspaceTab,
  useWorkspaceState,
} from "@/features/study/workspace-state";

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
  quota_429:
    "Hạn mức AI miễn phí chung đang tạm quá tải (HTTP 429). Bạn hãy thử lại sau ~30 giây hoặc vào mục Cài đặt → gắn khóa Gemini API cá nhân miễn phí (1.500 lượt/ngày, 0đ).",
  ask_failed: "AI gặp lỗi khi chuẩn bị câu trả lời, hãy thử lại.",
  generation_failed: "AI gặp lỗi khi trả lời, hãy thử lại.",
};

function getStarterPrompts(opts: {
  hasExamBank?: boolean;
  category?: string;
  docTitle?: string;
}): string[] {
  const titleLower = (opts.docTitle ?? "").toLowerCase();
  const isEnglishDoc =
    /\b(toeic|ielts|english|typescript|react|machine learning|neural)\b/i.test(titleLower) &&
    !/[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(titleLower);

  if (isEnglishDoc) {
    return opts.hasExamBank
      ? [
          "What are the most tested grammar rules and vocabulary traps in this exam?",
          "Summarize the key solving strategies for the hardest questions.",
          "Quiz me step-by-step on one challenging question from this test.",
        ]
      : [
          "What are the most important core concepts and takeaways in this document?",
          "List key technical terms, rules, or formulas with page citations.",
          "What practical applications or edge cases does this document highlight?",
        ];
  }

  if (opts.hasExamBank) {
    return [
      "Tổng hợp các mốc số liệu, điều khoản và bẫy dễ nhầm nhất trong đề cương này.",
      "Hướng dẫn dàn ý trả lời ăn trọn điểm cho các câu Tự luận trong đề.",
      "Giải thích chi tiết căn cứ các câu hỏi khó nhất trong phần đầu của đề.",
    ];
  }

  if (opts.category === "hanh-chinh" || /hợp đồng|thủ tục|quy trình|quy định/i.test(titleLower)) {
    return [
      "Tóm tắt các bước thực hiện, hồ sơ bắt buộc và mốc thời hạn quan trọng nhất.",
      "Các quyền lợi, nghĩa vụ và điều khoản phạt/lưu ý rủi ro cần chú ý là gì?",
      "Liệt kê những sai sót thường gặp cần tránh theo tài liệu này.",
    ];
  }

  return [
    "Nội dung trọng tâm nhất cần nắm vững để ôn thi từ tài liệu này là gì?",
    "Liệt kê các khái niệm, công thức hoặc quy tắc cốt lõi kèm trang đối chiếu.",
    "Tài liệu này nêu ra những ứng dụng, ví dụ hoặc kết luận quan trọng nào?",
  ];
}

/**
 * F05 + F17: Multi-turn Grounded Q&A with instant SSR history hydration, 1-click document vs subject-wide
 * scope toggle, Socratic tutor memory, archetype-aware starter prompts, and live note/copy sync.
 */
export function ChatPanel({
  documentTitle,
  initialHistory,
  initialClassification,
  initialHighlights,
  hasExamBank = false,
  examQuestionCount = 0,
}: {
  documentTitle?: string;
  initialHistory?: StoredChatMessage[];
  initialClassification?: DocumentClassification | null;
  initialHighlights?: { text: string; unitLabel: string }[];
  hasExamBank?: boolean;
  examQuestionCount?: number;
}) {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [messages, setMessages] = useState<Message[]>(() => initialHistory ?? []);
  const [input, setInput] = useState("");
  const [clsInfo, setClsInfo] = useState<{
    classification: ClassificationArtifact;
    peerCount: number;
  } | null>(() =>
    initialClassification ? { classification: initialClassification, peerCount: 1 } : null,
  );
  const [scope, setScope] = useState<"document" | "category">("category");
  const [pinnedIds, setPinnedIds] = useState<Set<number>>(new Set());
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [mode, setMode] = useState<"direct" | "socratic">("direct");
  const { pendingPrompt } = useWorkspaceState();
  const busy = messages.some((m) => m.pending);
  const nextId = useRef(
    initialHistory && initialHistory.length > 0
      ? Math.max(...initialHistory.map((m) => m.id), 0) + 1
      : 1,
  );
  const listRef = useRef<HTMLDivElement>(null);
  const messagesRef = useRef<Message[]>(messages);
  messagesRef.current = messages;
  const lastPromptIdRef = useRef<number>(0);

  useEffect(() => {
    let active = true;
    if (initialHistory === undefined) {
      void getChatHistoryAction(id).then((saved) => {
        if (!active || saved.length === 0) return;
        setMessages(saved);
        nextId.current = Math.max(...saved.map((m) => m.id), 0) + 1;
      });
    }
    void getDocumentClassificationAction({ documentId: id }).then((res) => {
      if (!active || !res.ok) return;
      setClsInfo({ classification: res.classification, peerCount: res.peerCount });
    });
    return () => {
      active = false;
    };
  }, [id, initialHistory]);

  const patch = (mid: number, fn: (m: Message) => Message) =>
    setMessages((ms) => ms.map((m) => (m.id === mid ? fn(m) : m)));

  async function copyAnswer(m: Message) {
    const clean = plainifyAnswer(m.text).replace(/\[S\d+\]/g, "").trim();
    if (!clean) return;
    await navigator.clipboard.writeText(clean);
    setCopiedId(m.id);
    setTimeout(() => setCopiedId((cur) => (cur === m.id ? null : cur)), 1800);
    toast.success("Đã sao chép câu trả lời.");
  }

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
      notifyStudyNoteUpdated(res.content);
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
    const priorHistory = messagesRef.current
      .filter((m) => !m.pending && !m.error && m.text.trim().length > 0 && !isNotFoundAnswer(m.text))
      .slice(-4)
      .map((m) => ({ role: m.role, text: m.text }));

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
        body: JSON.stringify({ question, mode, scope, history: priorHistory }),
      });
      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? (res.status === 429 ? "quota_429" : `http_${res.status}`));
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

  // Consume floating-selection or cross-panel prompts sent via workspace-state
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
  const canTogglePeerScope = Boolean(clsInfo && !clsInfo.classification.isNoise && clsInfo.peerCount > 1);
  const fallbackStarterPrompts = getStarterPrompts({
    hasExamBank,
    category: clsInfo?.classification.category,
    docTitle: documentTitle,
  });
  const isEnglishTitle =
    /\b(toeic|ielts|english|typescript|react|machine learning|neural)\b/i.test(documentTitle ?? "") &&
    !/[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(documentTitle ?? "");
  const starterPrompts = buildDocumentStarterPrompts({
    highlights: initialHighlights,
    isEnglish: isEnglishTitle,
    fallbacks: fallbackStarterPrompts,
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="chat-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/55 px-0.5 pb-2.5 pt-0 text-xs text-muted-foreground">
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            className="min-w-0 truncate"
            data-testid="chat-auto-topic-status"
            title={clsInfo?.classification.reason}
          >
            {clsInfo && catMeta
              ? clsInfo.classification.isNoise
                ? `${catMeta.icon} ${catMeta.shortLabel} · Độc lập`
                : `${catMeta.icon} ${catMeta.shortLabel}`
              : "Hỏi đáp thông minh"}
          </span>
          {canTogglePeerScope && (
            <button
              type="button"
              data-testid="chat-scope-toggle"
              onClick={() => setScope((s) => (s === "category" ? "document" : "category"))}
              title={
                scope === "category"
                  ? `Đang liên kết ${clsInfo!.peerCount} tài liệu cùng môn ${catMeta?.shortLabel}. Bấm để chỉ tra cứu trong bài này.`
                  : "Đang khóa phạm vi chỉ trong tài liệu này. Bấm để mở rộng liên kết cả môn."
              }
              className={cn(
                "inline-flex min-h-6 shrink-0 items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[10.5px] font-medium transition-colors",
                scope === "category"
                  ? "border-primary/30 bg-primary/10 text-primary"
                  : "border-border bg-card text-foreground",
              )}
            >
              {scope === "category" ? `Cả môn (${clsInfo!.peerCount})` : "Chỉ bài này"}
            </button>
          )}
        </div>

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
                "inline-flex min-h-7 items-center whitespace-nowrap rounded-md px-2.5 font-medium transition-colors",
                mode === "direct"
                  ? "bg-primary text-primary-foreground dark:bg-[#23294A] dark:text-[#D5DBFF] dark:ring-1 dark:ring-[#8B95FF]/30"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              Trả lời thẳng
            </button>
            <button
              type="button"
              data-testid="chat-mode-socratic"
              onClick={() => setMode("socratic")}
              title="Gia sư gợi mở đa lượt giúp bạn tự tư duy ra đáp án"
              className={cn(
                "inline-flex min-h-7 items-center whitespace-nowrap rounded-md px-2.5 font-medium transition-colors",
                mode === "socratic"
                  ? "bg-primary text-primary-foreground dark:bg-[#23294A] dark:text-[#D5DBFF] dark:ring-1 dark:ring-[#8B95FF]/30"
                  : "text-muted-foreground hover:text-foreground",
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
              aria-label="Xóa lịch sử hội thoại"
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
          <div className="flex h-full flex-col justify-center gap-4 px-1 py-4">
            {hasExamBank && (
              <div
                data-testid="chat-exam-shortcut-banner"
                className="mx-auto w-full max-w-md space-y-2 rounded-xl border border-primary/25 bg-primary/[0.06] p-3 text-xs"
              >
                <p className="font-semibold text-foreground">
                  📝 Đã nhận diện đề thi / đề cương ({examQuestionCount} câu hỏi)
                </p>
                <p className="leading-relaxed text-muted-foreground">
                  Bạn có thể mở ngay bộ <b>Kiến thức trọng tâm phủ 100% đề</b> hoặc xem <b>Lời giải &amp; Làm bài thi thử</b>:
                </p>
                <div className="flex flex-wrap gap-2 pt-0.5">
                  <Button
                    type="button"
                    size="xs"
                    onClick={() => setWorkspaceTab("concepts")}
                    className="gap-1"
                  >
                    <Lightbulb className="size-3" aria-hidden /> Kiến thức phủ 100% đề
                  </Button>
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => setWorkspaceTab("quiz")}
                    className="gap-1"
                  >
                    <BookCheck className="size-3" aria-hidden /> Giải &amp; Luyện đề
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-1.5 text-center">
              <p className="text-sm font-semibold text-foreground">Hỏi đáp đa lượt bám sát tài liệu</p>
              <p className="mx-auto max-w-sm text-xs leading-relaxed text-muted-foreground">
                Mọi câu trả lời đều kèm chỉ mục{" "}
                <span className="font-mono text-primary">[Trang/Mục N]</span> để bấm mở và tô vàng đoạn gốc ngay lập tức.
              </p>
            </div>
            <div className="mx-auto flex max-w-md flex-wrap justify-center gap-2">
              {starterPrompts.map((prompt) => (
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
            <p className="mx-auto max-w-md text-center text-[11px] text-muted-foreground">
              Gợi ý bắt đầu từ điểm nổi bật của tài liệu (0 token) — chưa bao gồm toàn bộ nội dung thi.
            </p>
          </div>
        )}
        {messages.map((m) => (
          <div
            key={m.id}
            data-testid={m.role === "assistant" ? "answer" : "question"}
            className={cn(
              "px-3.5 py-2.5 text-sm leading-relaxed",
              m.role === "user"
                ? "ml-8 rounded-2xl rounded-br-md bg-primary text-primary-foreground shadow-xs dark:border dark:border-[#37416B] dark:bg-[#222844] dark:text-[#EEF2F7] dark:shadow-none"
                : "mr-2 rounded-2xl rounded-bl-md border border-border/55 bg-muted/35 text-foreground dark:bg-muted/25",
            )}
          >
            {m.role === "user" ? (
              m.text
            ) : (
              <div className="space-y-2">
                <AnswerBody m={m} currentDocId={id} onOpen={openSource} />
                {!m.pending && !m.error && !isNotFoundAnswer(m.text) && m.text.trim().length > 0 && (
                  <div className="flex items-center justify-end gap-1.5 border-t border-border/50 pt-1.5">
                    <button
                      type="button"
                      data-testid="copy-answer-btn"
                      onClick={() => void copyAnswer(m)}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      {copiedId === m.id ? (
                        <>
                          <Check className="size-3 text-emerald-600" aria-hidden /> Đã chép
                        </>
                      ) : (
                        <>
                          <Copy className="size-3" aria-hidden /> Sao chép
                        </>
                      )}
                    </button>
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
        className="mt-1 flex items-center gap-1.5 rounded-2xl border border-border/85 bg-background/95 p-1.5 shadow-sm transition-all focus-within:border-primary/55 focus-within:ring-2 focus-within:ring-primary/15 dark:bg-background/75"
        onSubmit={(e) => {
          e.preventDefault();
          const q = input.trim();
          if (q.length < 2 || busy) return;
          setInput("");
          void ask(q);
        }}
      >
        <input
          id="chat-question-input"
          name="question"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={1000}
          placeholder={
            mode === "socratic"
              ? "Trả lời câu gợi mở của Gia sư hoặc đặt câu hỏi mới…"
              : "Nhập câu hỏi về nội dung tài liệu…"
          }
          aria-label="Câu hỏi"
          className="min-w-0 flex-1 bg-transparent px-2.5 py-1.5 text-sm text-foreground placeholder:text-muted-foreground outline-none"
        />
        <Button
          type="submit"
          size="icon"
          className="size-8 shrink-0 rounded-xl"
          disabled={busy || input.trim().length < 2}
          aria-label="Gửi câu hỏi"
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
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
