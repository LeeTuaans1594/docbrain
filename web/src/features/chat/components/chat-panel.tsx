"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Loader2, MessageCircleQuestion, Send } from "lucide-react";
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
  const busy = messages.some((m) => m.pending);
  const nextId = useRef(1);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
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
        body: JSON.stringify({ question }),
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

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="chat-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <MessageCircleQuestion className="size-4 text-primary" aria-hidden /> Hỏi đáp bám sát tài liệu
        </h2>
        {clsInfo && catMeta && (
          <span
            className="text-xs text-muted-foreground"
            data-testid="chat-auto-topic-status"
            title={clsInfo.classification.reason}
          >
            {clsInfo.classification.isNoise
              ? `${catMeta.icon} ${catMeta.shortLabel} · Tra cứu độc lập`
              : clsInfo.peerCount > 1
                ? `${catMeta.icon} Cùng lĩnh vực ${catMeta.shortLabel} (${clsInfo.peerCount} tài liệu)`
                : `${catMeta.icon} Lĩnh vực: ${catMeta.shortLabel}`}
          </span>
        )}
      </div>

      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1" aria-live="polite">
        {messages.length === 0 && (
          <div className="rounded-xl border border-dashed bg-muted/25 p-4 text-xs leading-relaxed text-muted-foreground">
            <p className="font-medium text-foreground">Đặt câu hỏi bất kỳ về nội dung bài học</p>
            <p className="mt-1">
              Hệ thống tự động đối chiếu tài liệu này và các tài liệu cùng <b>lĩnh vực chuyên ngành</b>, đính kèm kiểm
              chứng độ tin cậy NLI và chỉ mục <span className="font-mono text-primary">[Trang/Mục N]</span> để mở đoạn gốc.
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
