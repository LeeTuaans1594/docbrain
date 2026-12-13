"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, HelpCircle, Loader2, RefreshCw, Target, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { shortCiteLabel, type Source } from "@/features/chat/citations";
import { setWorkspaceManualSplit } from "@/features/study/workspace-state";
import { generateQuizAction, getQuizHistoryAction, saveQuizAttemptAction } from "../actions";
import {
  gradeQuiz,
  QUIZ_COUNTS,
  QUIZ_DIFFICULTY_LABELS,
  type QuizArtifact,
  type QuizDifficulty,
  type QuizHistoryArtifact,
} from "../schema";

/** F06 + F19: Interactive MCQ quiz with grading, attempt history, and weak-spot unit diagnosis. */
export function QuizPanel() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [count, setCount] = useState<number>(3);
  const [difficulty, setDifficulty] = useState<QuizDifficulty>("medium");
  const [artifact, setArtifact] = useState<QuizArtifact | null>(null);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [onlyWrong, setOnlyWrong] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<QuizHistoryArtifact | null>(null);

  useEffect(() => {
    void getQuizHistoryAction(id).then((h) => {
      if (h) setHistory(h);
    });
  }, [id]);

  async function startQuiz(force = false) {
    setLoading(true);
    setError(null);
    const res = await generateQuizAction({ documentId: id, count, difficulty, force });
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setArtifact(res.artifact);
    setAnswers({});
    setSubmitted(false);
    setOnlyWrong(false);
  }

  async function handleSubmitQuiz() {
    if (!artifact) return;
    setSubmitted(true);
    const g = gradeQuiz(artifact.questions, answers);
    const wrongUnits = artifact.questions
      .filter((q) => g.wrongIds.includes(q.id))
      .map((q) => ({
        unitStart: q.source.unitStart,
        label: q.source.label,
        snippet: q.source.snippet,
      }));
    const saved = await saveQuizAttemptAction({
      documentId: id,
      score: g.score,
      total: g.total,
      difficulty: artifact.difficulty,
      wrongUnits,
    });
    if (saved.ok) {
      setHistory(saved.history);
    }
  }

  const openSource = (s: Source) => {
    setWorkspaceManualSplit(true);
    router.push(`/app/documents/${id}?u=${s.unitStart}&q=${encodeURIComponent(s.snippet)}`, { scroll: false });
  };

  const grade = artifact && submitted ? gradeQuiz(artifact.questions, answers) : null;
  const visibleQuestions = artifact
    ? onlyWrong && grade
      ? artifact.questions.filter((q) => grade.wrongIds.includes(q.id))
      : artifact.questions
    : [];

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col gap-3.5" data-testid="quiz-panel">
      {(artifact || loading) && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border/75 bg-muted/40 p-3 text-xs">
          <label className="flex items-center gap-1.5">
            <span className="font-medium">Số câu:</span>
            <select
              aria-label="Số câu"
              data-testid="quiz-count"
              value={count}
              disabled={loading}
              onChange={(e) => setCount(Number(e.target.value))}
              className="h-7 rounded-lg border bg-card px-2.5 text-foreground"
            >
              {QUIZ_COUNTS.map((c) => (
                <option key={c} value={c}>
                  {c} câu
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5">
            <span className="font-medium">Độ khó:</span>
            <select
              aria-label="Độ khó"
              data-testid="quiz-difficulty"
              value={difficulty}
              disabled={loading}
              onChange={(e) => setDifficulty(e.target.value as QuizDifficulty)}
              className="h-7 rounded-lg border bg-card px-2.5 text-foreground"
            >
              {(Object.keys(QUIZ_DIFFICULTY_LABELS) as QuizDifficulty[]).map((d) => (
                <option key={d} value={d}>
                  {QUIZ_DIFFICULTY_LABELS[d]}
                </option>
              ))}
            </select>
          </label>
          <div className="ml-auto flex gap-1.5">
            <Button
              type="button"
              size="xs"
              data-testid="quiz-start"
              disabled={loading}
              onClick={() => void startQuiz(false)}
            >
              {loading ? <Loader2 className="size-3.5 animate-spin" /> : <HelpCircle className="size-3.5" />}
              Tải đề
            </Button>
            {artifact && (
              <Button
                type="button"
                size="xs"
                variant="outline"
                data-testid="quiz-regenerate"
                disabled={loading}
                onClick={() => void startQuiz(true)}
                title="Yêu cầu AI sinh bộ câu hỏi mới"
              >
                <RefreshCw className="size-3.5" /> Đề mới
              </Button>
            )}
          </div>
        </div>
      )}

      <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto pr-1" aria-live="polite">
        {history && history.attempts.length > 0 && (
          <div
            className="space-y-2 rounded-xl border border-primary/20 bg-primary/5 p-3.5 text-xs"
            data-testid="quiz-history-banner"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                <Target className="size-3.5 text-primary" aria-hidden />
                Mức độ nắm vững: <span className="font-mono text-primary">{history.masteryPercentage}%</span> (qua{" "}
                {history.attempts.length} lần làm đề)
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">
                Gần nhất: {history.attempts[0].score}/{history.attempts[0].total} câu đúng
              </span>
            </div>
            {history.weakUnits.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1" data-testid="quiz-weak-units">
                <span className="inline-flex items-center gap-1 font-medium text-amber-800 dark:text-amber-300">
                  <AlertCircle className="size-3.5 shrink-0" aria-hidden />
                  Mục cần ôn lại:
                </span>
                {history.weakUnits.map((w) => (
                  <button
                    key={w.unitStart}
                    type="button"
                    data-testid={`weak-unit-${w.unitStart}`}
                    onClick={() =>
                      openSource({
                        sid: w.unitStart,
                        unitStart: w.unitStart,
                        unitEnd: w.unitStart,
                        label: w.label,
                        snippet: w.snippet,
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] font-medium text-amber-900 transition-colors hover:bg-amber-500/20 dark:text-amber-200"
                    title={`${w.label} — Bấm để mở phần này và đọc lại`}
                  >
                    <span>{shortCiteLabel(w.label, w.unitStart)}</span>
                    <span className="opacity-75">(sai {w.missCount} lần)</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {loading && (
          <div className="space-y-3 py-2" data-testid="quiz-loading">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-32 animate-pulse rounded-2xl border border-border/60 bg-muted/45" />
            ))}
            <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin text-primary" /> Đang tạo {count} câu hỏi trắc nghiệm bám sát tài liệu…
            </p>
          </div>
        )}
        {!loading && error && (
          <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive" data-testid="quiz-error">
            {error}
          </p>
        )}
        {!loading && !artifact && !error && (
          <div className="mx-auto my-4 max-w-xl rounded-2xl border border-border/80 bg-muted/35 p-6 text-center sm:p-7">
            <div className="mx-auto mb-3 flex size-11 items-center justify-center rounded-2xl bg-primary/12 text-primary">
              <HelpCircle className="size-5" aria-hidden />
            </div>
            <h3 className="text-base font-semibold tracking-tight text-foreground">
              Kiểm tra mức độ hiểu bài bằng Trắc nghiệm AI
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              Hệ thống tạo câu hỏi 4 lựa chọn bám sát tài liệu kèm lời giải thích, trích dẫn trang gốc và tự động
              chẩn đoán các mục bạn còn yếu.
            </p>

            <div className="mt-5 grid gap-3 text-left sm:grid-cols-2">
              <label className="space-y-1.5 rounded-xl border border-border/75 bg-card p-3 text-xs">
                <span className="font-semibold text-foreground">Số lượng câu hỏi</span>
                <select
                  aria-label="Số câu"
                  data-testid="quiz-count"
                  value={count}
                  onChange={(e) => setCount(Number(e.target.value))}
                  className="mt-1 h-8 w-full rounded-lg border border-input bg-background px-2.5 text-xs font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {QUIZ_COUNTS.map((c) => (
                    <option key={c} value={c}>
                      {c} câu hỏi
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1.5 rounded-xl border border-border/75 bg-card p-3 text-xs">
                <span className="font-semibold text-foreground">Mức độ thử thách</span>
                <select
                  aria-label="Độ khó"
                  data-testid="quiz-difficulty"
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as QuizDifficulty)}
                  className="mt-1 h-8 w-full rounded-lg border border-input bg-background px-2.5 text-xs font-medium text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {(Object.keys(QUIZ_DIFFICULTY_LABELS) as QuizDifficulty[]).map((d) => (
                    <option key={d} value={d}>
                      {QUIZ_DIFFICULTY_LABELS[d]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mt-5">
              <Button
                type="button"
                size="lg"
                data-testid="quiz-start"
                onClick={() => void startQuiz(false)}
                className="gap-2 shadow-xs"
              >
                <HelpCircle className="size-4" aria-hidden /> Bắt đầu làm bài ({count} câu)
              </Button>
            </div>
          </div>
        )}
        {!loading && artifact && (
          <div className="space-y-3.5 text-sm" data-testid="quiz-questions">
            {grade && (
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-primary/5 p-3.5"
                data-testid="quiz-score"
              >
                <div>
                  <b>
                    Kết quả: {grade.score}/{grade.total} câu đúng
                  </b>{" "}
                  ({Math.round((grade.score / grade.total) * 100)}%)
                </div>
                <div className="flex gap-1.5">
                  {grade.wrongIds.length > 0 && (
                    <Button
                      type="button"
                      size="xs"
                      variant={onlyWrong ? "default" : "outline"}
                      data-testid="quiz-filter-wrong"
                      onClick={() => setOnlyWrong((v) => !v)}
                    >
                      {onlyWrong ? "Xem tất cả" : `Xem câu sai (${grade.wrongIds.length})`}
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    data-testid="quiz-retry"
                    onClick={() => {
                      setAnswers({});
                      setSubmitted(false);
                      setOnlyWrong(false);
                    }}
                  >
                    Làm lại
                  </Button>
                </div>
              </div>
            )}

            {visibleQuestions.map((q) => {
              const picked = answers[q.id];
              const isCorrect = picked === q.correctIndex;
              return (
                <div key={q.id} className="space-y-2.5 rounded-xl border bg-background p-4" data-testid="quiz-item">
                  <p className="font-medium leading-snug">
                    <span className="text-muted-foreground">Câu {q.id}.</span> {q.question}
                  </p>
                  <div className="space-y-2" role="radiogroup" aria-label={`Câu ${q.id}`}>
                    {q.options.map((opt, idx) => {
                      const selected = picked === idx;
                      const showRight = submitted && idx === q.correctIndex;
                      const showWrong = submitted && selected && !isCorrect;
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={submitted}
                          data-testid={`quiz-option-${q.id}-${idx}`}
                          onClick={() => setAnswers((a) => ({ ...a, [q.id]: idx }))}
                          className={cn(
                            "flex w-full items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-left text-xs transition-colors sm:text-[13px]",
                            selected && !submitted && "border-primary bg-primary/12 font-medium text-foreground",
                            showRight &&
                              "border-emerald-500/50 bg-emerald-500/12 font-medium text-emerald-900 dark:text-emerald-200",
                            showWrong &&
                              "border-rose-500/50 bg-rose-500/12 text-rose-900 dark:text-rose-200",
                            !selected && !showRight && "hover:bg-muted",
                          )}
                        >
                          <span className="font-semibold">{String.fromCharCode(65 + idx)}.</span>
                          <span className="flex-1">{opt}</span>
                          {showRight && <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden />}
                          {showWrong && <XCircle className="size-4 shrink-0 text-red-600" aria-hidden />}
                        </button>
                      );
                    })}
                  </div>
                  {submitted && (
                    <div
                      className="mt-2 space-y-1.5 rounded-lg bg-muted/60 p-3 text-xs"
                      data-testid={`quiz-explanation-${q.id}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold">Giải thích:</span>
                        <button
                          type="button"
                          onClick={() => openSource(q.source)}
                          data-testid="citation"
                          className="shrink-0 whitespace-nowrap rounded-md border border-primary/20 bg-primary/10 px-2 py-0.5 font-mono text-xs font-medium text-primary hover:bg-primary/20"
                          title={`${q.source.label} — ${q.source.snippet} (Bấm để mở trang gốc đối chiếu)`}
                        >
                          {shortCiteLabel(q.source.label, q.source.unitStart)}
                        </button>
                      </div>
                      <p className="leading-relaxed text-muted-foreground">{q.explanation}</p>
                    </div>
                  )}
                </div>
              );
            })}

            {!submitted && (
              <Button
                type="button"
                className="w-full"
                data-testid="quiz-submit"
                disabled={Object.keys(answers).length < artifact.questions.length}
                onClick={() => void handleSubmitQuiz()}
              >
                Chấm điểm ({Object.keys(answers).length}/{artifact.questions.length} câu đã chọn)
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
