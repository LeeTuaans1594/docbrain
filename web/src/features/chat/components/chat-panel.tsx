"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AlertTriangle, FileText, FolderKanban, Loader2, MessageCircleQuestion, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { shortCiteLabel, splitCitations, type Source } from "../citations";
import { NOT_FOUND } from "../prompts";
import type { NliVerdict } from "@/server/ports/nli";
import { verifyAnswerAction } from "@/features/verification/actions";
import { NliBadge } from "@/features/verification/components/nli-badge";
import { getDocumentClassificationAction } from "@/features/classification/actions";
import { CATEGORY_META, type ClassificationArtifact } from "@/features/classification/classifier";
import { setWorkspaceManualSplit } from "@/features/study/workspace-state";

interface Message {
  id: number;
  role: "user" | "assistant";
  text: string;
  scope?: "document" | "category";
  sources?: Source[];
  verdict?: NliVerdict;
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
 * F05 + F17: Grounded Q&A with clickable [Trang N] citations AND Cross-Document Topic RAG
 * (querying across all documents sharing the same AI-classified academic subject tag).
 */
export function ChatPanel() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [scope, setScope] = useState<"document" | "category">("document");
  const [clsInfo, setClsInfo] = useState<{
    classification: ClassificationArtifact;
    sameCategoryDocs: { id: string; title: string }[];
  } | null>(null);
  const busy = messages.some((m) => m.pending);
  const nextId = useRef(1);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    void getDocumentClassificationAction({ documentId: id }).then((res) => {
      if (!active || !res.ok) return;
      setClsInfo({ classification: res.classification, sameCategoryDocs: res.sameCategoryDocs });
      if (res.classification.isNoise) setScope("document");
    });

    const onUpdated = () => {
      void getDocumentClassificationAction({ documentId: id }).then((res) => {
        if (!active || !res.ok) return;
        setClsInfo({ classification: res.classification, sameCategoryDocs: res.sameCategoryDocs });
        if (res.classification.isNoise) setScope("document");
      });
    };
    window.addEventListener("docbrain:category-updated", onUpdated);
    return () => {
      active = false;
      window.removeEventListener("docbrain:category-updated", onUpdated);
    };
  }, [id]);

  const patch = (mid: number, fn: (m: Message) => Message) =>
    setMessages((ms) => ms.map((m) => (m.id === mid ? fn(m) : m)));

  async function ask(question: string) {
    const uid = nextId.current++;
    const aid = nextId.current++;
    const activeScope = clsInfo?.classification.isNoise ? "document" : scope;
    setMessages((ms) => [
      ...ms,
      { id: uid, role: "user", text: question, scope: activeScope },
      { id: aid, role: "assistant", text: "", scope: activeScope, pending: true },
    ]);
    try {
      const res = await fetch(`/api/documents/${id}/ask`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ question, scope: activeScope }),
      });
      if (!res.ok || !res.body) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `http_${res.status}`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      let fullText = "";
      let collectedSources: Source[] = [];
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
            collectedSources = ev.sources;
            patch(aid, (m) => ({ ...m, sources: ev.sources }));
          } else if (ev.type === "delta") {
            fullText += ev.text;
            patch(aid, (m) => ({ ...m, text: m.text + ev.text }));
          } else if (ev.type === "error") throw new Error(ev.error);
        }
        listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
      }
      patch(aid, (m) => ({ ...m, pending: false }));
      if (fullText.trim() && fullText.trim() !== NOT_FOUND && collectedSources.length > 0) {
        void verifyAnswerAction({ documentId: id, text: fullText, sources: collectedSources }).then((vRes) => {
          if (vRes.ok) patch(aid, (m) => ({ ...m, verdict: vRes.overall }));
        });
      }
    } catch (err) {
      const code = err instanceof Error ? err.message : "unknown";
      patch(aid, (m) => ({ ...m, pending: false, error: ERRORS[code] ?? "Có lỗi xảy ra, hãy thử lại." }));
    }
  }

  const openSource = (s: Source) => {
    setWorkspaceManualSplit(true);
    const targetDocId = s.documentId ?? id;
    router.push(`/app/documents/${targetDocId}?u=${s.unitStart}&q=${encodeURIComponent(s.snippet)}`, {
      scroll: false,
    });
  };

  const catMeta = clsInfo ? CATEGORY_META[clsInfo.classification.category] : null;
  const totalInCat = (clsInfo?.sameCategoryDocs.length ?? 0) + 1;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="chat-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <MessageCircleQuestion className="size-4 text-primary" aria-hidden /> Hỏi đáp bám sát tài liệu
        </h2>
        <span className="font-mono text-[11px] text-muted-foreground">Hybrid RAG + Topic Classifier + NLI</span>
      </div>

      {/* F17: Cross-Document Topic RAG Scope Bar */}
      {clsInfo && catMeta && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/35 px-3 py-2 text-xs"
          data-testid="chat-topic-scope-bar"
        >
          {clsInfo.classification.isNoise ? (
            <div
              className="flex items-center gap-2 text-rose-700 dark:text-rose-300"
              data-testid="chat-noise-warning"
            >
              <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
              <span>
                Tài liệu được AI gắn nhãn <b>{catMeta.label}</b> — đã tự động cách ly khỏi kho tri thức chung để tránh
                nhiễu khi hỏi đáp chéo.
              </span>
            </div>
          ) : (
            <>
              <span className="text-muted-foreground">
                Phạm vi truy xuất AI (<b className="text-foreground">{catMeta.icon} {catMeta.shortLabel}</b>):
              </span>
              <div className="inline-flex rounded-md border bg-background p-0.5" role="group" aria-label="Phạm vi hỏi đáp">
                <button
                  type="button"
                  data-testid="chat-scope-document"
                  onClick={() => setScope("document")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors",
                    scope === "document"
                      ? "bg-primary text-primary-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <FileText className="size-3" aria-hidden />
                  <span>Chỉ bài này</span>
                </button>
                <button
                  type="button"
                  data-testid="chat-scope-category"
                  onClick={() => setScope("category")}
                  title={
                    clsInfo.sameCategoryDocs.length > 0
                      ? `Kết hợp dữ liệu cùng nhãn ${catMeta.shortLabel}: ${clsInfo.sameCategoryDocs.map((d) => d.title).join(", ")}`
                      : `Hỏi đáp trên toàn bộ tài liệu thuộc nhãn ${catMeta.shortLabel}`
                  }
                  className={cn(
                    "inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium transition-colors",
                    scope === "category"
                      ? "bg-primary text-primary-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <FolderKanban className="size-3" aria-hidden />
                  <span>
                    Cùng nhãn {catMeta.shortLabel} ({totalInCat} bài)
                  </span>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1" aria-live="polite">
        {messages.length === 0 && (
          <div className="rounded-lg border border-dashed bg-muted/30 p-4 text-xs leading-relaxed text-muted-foreground">
            <p className="font-medium text-foreground">
              {scope === "category" && catMeta
                ? `Đang bật chế độ Hỏi đáp chéo toàn bộ chủ đề "${catMeta.label}" (${totalInCat} tài liệu)`
                : "Đặt câu hỏi bất kỳ về nội dung tài liệu"}
            </p>
            <p className="mt-1">
              Mỗi câu trả lời đều gắn nhãn kiểm chứng độ tin cậy NLI và nút chỉ mục trang/mục gốc. Bấm vào nút trích dẫn
              để nhảy tới đúng vị trí và tô vàng câu gốc.
            </p>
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
            {m.role === "user" ? m.text : <AnswerBody m={m} currentDocId={id} onOpen={openSource} />}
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
          placeholder={
            scope === "category" && catMeta
              ? `Hỏi kết hợp tất cả tài liệu thuộc nhãn ${catMeta.shortLabel}…`
              : "Ví dụ: MSE dùng để làm gì?"
          }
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
  if (!m.pending && m.text.trim() === NOT_FOUND) {
    return <span>Tài liệu không đề cập đến nội dung này. Hãy thử hỏi theo cách khác nhé.</span>;
  }
  const sources = m.sources ?? [];
  const valid = new Set(sources.map((s) => s.sid));
  return (
    <div className="space-y-2">
      <div className="whitespace-pre-line leading-relaxed">
        {splitCitations(m.text, valid).map((p, i) => {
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
      {!m.pending && m.verdict && (
        <div className="flex items-center border-t border-border/60 pt-1.5">
          <NliBadge verdict={m.verdict} />
        </div>
      )}
    </div>
  );
}
