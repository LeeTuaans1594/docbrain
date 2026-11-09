"use client";

import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { CheckCircle2, HelpCircle, Loader2, RefreshCw, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { shortCiteLabel, type Source } from "@/features/chat/citations";
import { NliBadge } from "@/features/verification/components/nli-badge";
import { generateQuizAction } from "../actions";
import {
  gradeQuiz,
  QUIZ_COUNTS,
  QUIZ_DIFFICULTY_LABELS,
  type QuizArtifact,
  type QuizDifficulty,
} from "../schema";

/** F06: Interactive MCQ quiz with count/difficulty controls, grading, wrong-answer filter, and page citations. */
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

  const openSource = (s: Source) =>
    router.push(`/app/documents/${id}?u=${s.unitStart}&q=${encodeURIComponent(s.snippet)}`, { scroll: false });

  const grade = artifact && submitted ? gradeQuiz(artifact.questions, answers) : null;
  const visibleQuestions = artifact
    ? onlyWrong && grade
      ? artifact.questions.filter((q) => grade.wrongIds.includes(q.id))
      : artifact.questions
    : [];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="quiz-panel">
      <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 p-2.5 text-xs">
        <label className="flex items-center gap-1.5">
          <span className="font-medium">Số câu:</span>
          <select
            aria-label="Số câu"
            data-testid="quiz-count"
            value={count}
            disabled={loading}
            onChange={(e) => setCount(Number(e.target.value))}
            className="rounded border bg-background px-2 py-1"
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
            className="rounded border bg-background px-2 py-1"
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
            {loading ? <Loader2 className="size-3 animate-spin" /> : <HelpCircle className="size-3" />}
            {artifact ? "Tải đề" : "Bắt đầu làm"}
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
              <RefreshCw className="size-3" /> Đề mới
            </Button>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1" aria-live="polite">
        {loading && (
          <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground" data-testid="quiz-loading">
            <Loader2 className="size-4 animate-spin" /> Đang tạo {count} câu hỏi trắc nghiệm…
          </div>
        )}
        {!loading && error && (
          <p role="alert" className="text-sm text-red-700" data-testid="quiz-error">
            {error}
          </p>
        )}
        {!loading && !artifact && !error && (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Chọn số câu & độ khó rồi bấm <b>Bắt đầu làm</b> để kiểm tra mức độ hiểu bài.
          </p>
        )}
        {!loading && artifact && (
          <div className="space-y-3 text-sm" data-testid="quiz-questions">
            {grade && (
              <div
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-primary/5 p-3"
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
                <div key={q.id} className="space-y-2 rounded-lg border bg-background p-3" data-testid="quiz-item">
                  <p className="font-medium">
                    <span className="text-muted-foreground">Câu {q.id}.</span> {q.question}
                  </p>
                  <div className="space-y-1.5" role="radiogroup" aria-label={`Câu ${q.id}`}>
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
                            "flex w-full items-center gap-2 rounded-md border px-3 py-2 text-left text-xs transition-colors",
                            selected && !submitted && "border-primary bg-primary/10 font-medium",
                            showRight && "border-emerald-600 bg-emerald-50 font-medium text-emerald-900",
                            showWrong && "border-red-600 bg-red-50 text-red-900",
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
                      className="mt-2 space-y-1 rounded-md bg-muted/60 p-2.5 text-xs"
                      data-testid={`quiz-explanation-${q.id}`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold">Giải thích:</span>
                        <div className="flex items-center gap-1.5">
                          {q.verdict && <NliBadge verdict={q.verdict} />}
                          <button
                            type="button"
                            onClick={() => openSource(q.source)}
                            data-testid="citation"
                            className="shrink-0 whitespace-nowrap rounded bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary hover:bg-primary/20"
                            title={`${q.source.label} — ${q.source.snippet}`}
                          >
                            {shortCiteLabel(q.source.label, q.source.unitStart)}
                          </button>
                        </div>
                      </div>
                      <p className="text-muted-foreground">{q.explanation}</p>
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
                onClick={() => setSubmitted(true)}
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

