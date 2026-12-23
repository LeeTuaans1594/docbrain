"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  BookCheck,
  BookOpen,
  CheckCircle2,
  FileCheck2,
  Flame,
  HelpCircle,
  Layers,
  Loader2,
  MessageCircleQuestion,
  PenTool,
  RefreshCw,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Target,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import { shortCiteLabel, type Source } from "@/features/chat/citations";
import type { ExtractedExamBank } from "@/features/documents/types";
import {
  askInChat,
  notifyConceptsUpdated,
  notifyExamTruthUpdated,
  notifyFlashcardsUpdated,
  setWorkspaceManualSplit,
  setWorkspaceTab,
} from "@/features/study/workspace-state";
import {
  generateQuizAction,
  getQuizHistoryAction,
  overrideSolvedExamAnswerAction,
  pushMissedQuestionsToFlashcardsAction,
  saveQuizAttemptAction,
  solveUploadedExamAction,
} from "../actions";
import {
  gradeExamPractice,
  gradeQuiz,
  QUIZ_COUNTS,
  QUIZ_DIFFICULTY_LABELS,
  type QuizArtifact,
  type QuizDifficulty,
  type QuizHistoryArtifact,
  type SolvedExamArtifact,
  type SolvedExamMcq,
} from "../schema";

type TopQuizTab = "exam" | "ai";
type ExamViewMode = "study" | "practice";

interface ExamPracticeDraft {
  viewMode: ExamViewMode;
  selections: Record<number, number[]>;
  submitted: boolean;
  shuffleSeed: number;
  sectionFilter: string;
}

function examDraftStorageKey(docId: string): string {
  return `docbrain:exam-draft:${docId}`;
}

function writeExamDraft(docId: string, draft: ExamPracticeDraft | null): void {
  if (typeof window === "undefined") return;
  try {
    const key = examDraftStorageKey(docId);
    if (!draft) {
      window.sessionStorage.removeItem(key);
    } else {
      window.sessionStorage.setItem(key, JSON.stringify(draft));
    }
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

/**
 * Deterministic per-question Fisher-Yates option permutation (`Gate 3` Anti-Rote Learning):
 * When `seed === 0`, preserves original A/B/C/D order (1:1 with paper syllabus).
 * When `seed > 0`, shuffles display positions deterministically while selections still record canonical indices.
 */
function buildOptionOrder(questionId: number, optionCount: number, seed: number): number[] {
  const order = Array.from({ length: optionCount }, (_, i) => i);
  if (seed <= 0 || optionCount <= 1) return order;
  let state = ((questionId * 2654435761) ^ (seed * 1597334677)) >>> 0;
  if (state === 0) state = 0x9e3779b9;
  for (let i = optionCount - 1; i > 0; i--) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    const j = (state >>> 0) % (i + 1);
    const tmp = order[i]!;
    order[i] = order[j]!;
    order[j] = tmp;
  }
  return order;
}

function provenanceMeta(provenance: SolvedExamMcq["provenance"]) {
  switch (provenance) {
    case "source_marked":
      return {
        label: "Đáp án gốc trong đề",
        className:
          "border-emerald-500/35 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300",
        Icon: FileCheck2,
      };
    case "user_verified":
      return {
        label: "Đã xác nhận thủ công",
        className:
          "border-emerald-500/40 bg-emerald-500/15 text-emerald-900 dark:text-emerald-200",
        Icon: CheckCircle2,
      };
    case "needs_review":
      return {
        label: "Lưu ý đối chiếu",
        className:
          "border-amber-500/40 bg-amber-500/15 text-amber-900 dark:text-amber-200",
        Icon: AlertTriangle,
      };
    default:
      return {
        label: "AI giải & kiểm chứng",
        className: "border-primary/30 bg-primary/10 text-primary",
        Icon: ShieldCheck,
      };
  }
}

export function QuizPanel({
  initialExamBank,
  initialSolvedExam,
  initialHistory,
}: {
  initialExamBank?: ExtractedExamBank;
  initialSolvedExam?: SolvedExamArtifact;
  initialHistory?: QuizHistoryArtifact;
}) {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  const hasUploadedExam =
    Boolean(initialExamBank && initialExamBank.mcqs.length + initialExamBank.essays.length >= 3) ||
    Boolean(initialSolvedExam && initialSolvedExam.mcqs.length + initialSolvedExam.essays.length > 0);

  const [topTab, setTopTab] = useState<TopQuizTab>(hasUploadedExam ? "exam" : "ai");

  // --- Uploaded Exam State ---
  const [solvedExam, setSolvedExam] = useState<SolvedExamArtifact | null>(initialSolvedExam ?? null);
  const [examLoading, setExamLoading] = useState(hasUploadedExam && !initialSolvedExam?.complete);
  const [examError, setExamError] = useState<string | null>(null);
  const [examViewMode, setExamViewMode] = useState<ExamViewMode>("study");
  const [sectionFilter, setSectionFilter] = useState<string>("all");
  const [examSelections, setExamSelections] = useState<Record<number, number[]>>({});
  const [examSubmitted, setExamSubmitted] = useState(false);
  const [examShuffleSeed, setExamShuffleSeed] = useState(0);
  const [examOnlyWrong, setExamOnlyWrong] = useState(false);
  const [examOnlyUnanswered, setExamOnlyUnanswered] = useState(false);
  const [pushingCards, setPushingCards] = useState(false);
  const [editingAnswerId, setEditingAnswerId] = useState<number | null>(null);
  const [overrideDraft, setOverrideDraft] = useState<number[]>([]);
  const [savingAnswerId, setSavingAnswerId] = useState<number | null>(null);

  async function handleOverrideExamAnswer(questionId: number, indices: number[]) {
    if (indices.length === 0) return;
    setSavingAnswerId(questionId);
    const res = await overrideSolvedExamAnswerAction({
      documentId: id,
      questionId,
      correctIndices: indices,
    });
    setSavingAnswerId(null);
    if (res.ok) {
      setSolvedExam(res.artifact);
      if (res.artifact.updatedAt) notifyExamTruthUpdated(res.artifact.updatedAt);
      setEditingAnswerId(null);
      setOverrideDraft([]);
      toast.success("Đã cập nhật đáp án chuẩn và đồng bộ sang các công cụ ôn tập!");
    } else {
      toast.error(res.error);
    }
  }

  // --- AI Generated Quiz State ---
  const [count, setCount] = useState<number>(hasUploadedExam ? 5 : 3);
  const [difficulty, setDifficulty] = useState<QuizDifficulty>("medium");
  const [artifact, setArtifact] = useState<QuizArtifact | null>(null);
  const [isWeakDrillResult, setIsWeakDrillResult] = useState(false);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [aiShuffleSeed, setAiShuffleSeed] = useState(0);
  const [onlyWrong, setOnlyWrong] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<QuizHistoryArtifact | null>(initialHistory ?? null);

  // Restore in-progress exam practice selections across F5 reload / accidental navigation (`Gate 6`)
  useEffect(() => {
    if (typeof window === "undefined") return;
    void Promise.resolve().then(() => {
      try {
        const raw = window.sessionStorage.getItem(examDraftStorageKey(id));
        if (!raw) return;
        const parsed = JSON.parse(raw) as Partial<ExamPracticeDraft>;
        if (parsed.viewMode === "practice" || parsed.viewMode === "study") {
          setExamViewMode(parsed.viewMode);
        }
        if (parsed.selections && typeof parsed.selections === "object") {
          setExamSelections(parsed.selections);
        }
        if (typeof parsed.submitted === "boolean") {
          setExamSubmitted(parsed.submitted);
        }
        if (typeof parsed.shuffleSeed === "number") {
          setExamShuffleSeed(parsed.shuffleSeed);
        }
        if (typeof parsed.sectionFilter === "string") {
          setSectionFilter(parsed.sectionFilter);
        }
      } catch {
        // Ignore malformed sessionStorage draft
      }
    });
  }, [id]);

  useEffect(() => {
    if (initialHistory !== undefined) return;
    void getQuizHistoryAction(id).then((h) => {
      if (h) setHistory(h);
    });
  }, [id, initialHistory]);

  // Progressive batch hydration for Uploaded Exam (< 2s first paint, pipelines remaining batches automatically)
  useEffect(() => {
    if (!hasUploadedExam || topTab !== "exam" || solvedExam?.complete) return;

    let active = true;
    const runPipeline = async () => {
      await Promise.resolve();
      if (!active) return;
      setExamLoading(true);
      setExamError(null);
      let current = solvedExam;
      let guard = 0;
      while (active && (!current || !current.complete) && guard < 16) {
        guard++;
        const res = await solveUploadedExamAction({
          documentId: id,
          batchSize: guard === 1 ? 6 : 18,
        });
        if (!active) return;
        if (!res.ok) {
          setExamError(res.error);
          setExamLoading(false);
          return;
        }
        if (!res.artifact) {
          setExamLoading(false);
          return;
        }
        current = res.artifact;
        setSolvedExam(res.artifact);
        if (res.artifact.complete) break;
      }
      if (active) setExamLoading(false);
    };

    void runPipeline();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, hasUploadedExam, topTab]);

  async function forceResolveExam() {
    setExamLoading(true);
    setExamError(null);
    setSolvedExam(null);
    const first = await solveUploadedExamAction({ documentId: id, batchSize: 15, force: true });
    if (!first.ok) {
      setExamError(first.error);
      setExamLoading(false);
      return;
    }
    let current = first.artifact;
    setSolvedExam(current);
    let guard = 0;
    while (current && !current.complete && guard < 16) {
      guard++;
      const next = await solveUploadedExamAction({ documentId: id, batchSize: 15 });
      if (!next.ok || !next.artifact) break;
      current = next.artifact;
      setSolvedExam(current);
    }
    setExamLoading(false);
  }

  const openSource = (s: Source) => {
    setWorkspaceManualSplit(true);
    router.push(`/app/documents/${id}?u=${s.unitStart}&q=${encodeURIComponent(s.snippet)}`, { scroll: false });
  };

  // --- Exam Sections & Practice Grading ---
  const examSections = useMemo(() => {
    const names = new Set<string>();
    for (const m of solvedExam?.mcqs ?? []) {
      if (m.section) names.add(m.section);
    }
    return Array.from(names);
  }, [solvedExam]);

  const filteredExamMcqs = useMemo(() => {
    const list = solvedExam?.mcqs ?? [];
    if (sectionFilter === "all") return list;
    if (sectionFilter === "__essays__") return [];
    return list.filter((m) => m.section === sectionFilter);
  }, [solvedExam, sectionFilter]);

  const examGrade = useMemo(() => {
    if (!examSubmitted || filteredExamMcqs.length === 0) return null;
    return gradeExamPractice(filteredExamMcqs, examSelections);
  }, [examSubmitted, filteredExamMcqs, examSelections]);

  const visibleExamMcqs = useMemo(() => {
    if (examViewMode === "practice" && !examSubmitted && examOnlyUnanswered) {
      return filteredExamMcqs.filter((q) => (examSelections[q.id]?.length ?? 0) === 0);
    }
    if (examViewMode === "practice" && examSubmitted && examOnlyWrong && examGrade) {
      return filteredExamMcqs.filter((q) => examGrade.wrongIds.includes(q.id));
    }
    return filteredExamMcqs;
  }, [examViewMode, examSubmitted, examOnlyUnanswered, examSelections, examOnlyWrong, examGrade, filteredExamMcqs]);

  function toggleExamOption(q: SolvedExamMcq, optIdx: number) {
    if (examSubmitted) return;
    const isMulti = q.correctIndices.length > 1;
    setExamSelections((prev) => {
      const cur = prev[q.id] ?? [];
      let nextMap: Record<number, number[]>;
      if (!isMulti) {
        nextMap = { ...prev, [q.id]: [optIdx] };
      } else {
        const exists = cur.includes(optIdx);
        const next = exists ? cur.filter((x) => x !== optIdx) : [...cur, optIdx].sort((a, b) => a - b);
        nextMap = { ...prev, [q.id]: next };
      }
      writeExamDraft(id, {
        viewMode: "practice",
        selections: nextMap,
        submitted: false,
        shuffleSeed: examShuffleSeed,
        sectionFilter,
      });
      return nextMap;
    });
  }

  async function handleSubmitExamPractice() {
    if (filteredExamMcqs.length === 0) return;
    setExamSubmitted(true);
    writeExamDraft(id, {
      viewMode: "practice",
      selections: examSelections,
      submitted: true,
      shuffleSeed: examShuffleSeed,
      sectionFilter,
    });
    const g = gradeExamPractice(filteredExamMcqs, examSelections);
    const wrongUnits = filteredExamMcqs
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
      difficulty: "medium",
      wrongUnits,
    });
    if (saved.ok) {
      setHistory(saved.history);
      if (wrongUnits.length > 0) notifyConceptsUpdated();
    }
  }

  async function handlePushExamWrongToFlashcards() {
    if (!examGrade || examGrade.wrongIds.length === 0) return;
    setPushingCards(true);
    const missed = filteredExamMcqs.filter((q) => examGrade.wrongIds.includes(q.id));
    const res = await pushMissedQuestionsToFlashcardsAction({
      documentId: id,
      items: missed.map((q) => {
        const rightText = q.correctIndices
          .map((idx) => `${String.fromCharCode(65 + idx)}. ${q.options[idx] ?? ""}`)
          .join(" ; ");
        return {
          front: `[${q.displayLabel}] ${q.question}`,
          back: `Đáp án đúng: ${rightText}\nGiải thích: ${q.explanation}`,
          unitStart: q.source.unitStart,
          label: q.source.label,
          snippet: q.source.snippet,
        };
      }),
    });
    setPushingCards(false);
    if (res.ok) {
      notifyFlashcardsUpdated();
      toast.success(`Đã thêm ${res.addedCount} câu sai vào bộ Thẻ nhớ!`);
    } else {
      toast.error(res.error);
    }
  }

  // --- Standard AI Quiz & Targeted Weak-Spot Drill Handlers ---
  async function startQuiz(force = false, focusUnitIndices?: number[], overrideCount?: number) {
    const drillMode = Boolean(focusUnitIndices && focusUnitIndices.length > 0);
    if (drillMode) setTopTab("ai");
    setLoading(true);
    setError(null);
    const res = await generateQuizAction({
      documentId: id,
      count: overrideCount ?? (drillMode ? 5 : count),
      difficulty: drillMode ? "medium" : difficulty,
      force: force || drillMode,
      focusUnitIndices,
    });
    setLoading(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    setIsWeakDrillResult(drillMode);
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
      if (wrongUnits.length > 0) notifyConceptsUpdated();
    }
  }

  async function handlePushAiWrongToFlashcards() {
    if (!artifact || !grade || grade.wrongIds.length === 0) return;
    setPushingCards(true);
    const missed = artifact.questions.filter((q) => grade.wrongIds.includes(q.id));
    const res = await pushMissedQuestionsToFlashcardsAction({
      documentId: id,
      items: missed.map((q) => ({
        front: q.question,
        back: `Đáp án: ${String.fromCharCode(65 + q.correctIndex)}. ${q.options[q.correctIndex]}\n${q.explanation}`,
        unitStart: q.source.unitStart,
        label: q.source.label,
        snippet: q.source.snippet,
      })),
    });
    setPushingCards(false);
    if (res.ok) {
      notifyFlashcardsUpdated();
      toast.success(`Đã chuyển ${res.addedCount} câu sai sang Thẻ nhớ!`);
    } else {
      toast.error(res.error);
    }
  }

  const grade = artifact && submitted ? gradeQuiz(artifact.questions, answers) : null;
  const visibleQuestions = artifact
    ? onlyWrong && grade
      ? artifact.questions.filter((q) => grade.wrongIds.includes(q.id))
      : artifact.questions
    : [];

  const totalBankMcqs = solvedExam?.totalMcqCount ?? initialExamBank?.mcqs.length ?? 0;
  const totalBankEssays = solvedExam?.essays.length || initialExamBank?.essays.length || 0;
  const answeredExamCount = filteredExamMcqs.filter((q) => (examSelections[q.id]?.length ?? 0) > 0).length;

  return (
    <div className="mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col gap-3.5" data-testid="quiz-panel">
      {/* Dual-Mode Switcher when uploaded document is an Exam / Question Bank */}
      {hasUploadedExam && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-muted/45 p-1.5">
          <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Chế độ đề thi">
            <button
              type="button"
              role="tab"
              aria-selected={topTab === "exam"}
              data-testid="quiz-mode-exam"
              onClick={() => setTopTab("exam")}
              className={cn(
                "inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1 text-xs font-semibold transition-colors",
                topTab === "exam"
                  ? "bg-card text-primary shadow-2xs ring-1 ring-border/80"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <BookCheck className="size-3.5 shrink-0" aria-hidden />
              <span>
                Đề gốc trong file ({totalBankMcqs} trắc nghiệm{totalBankEssays > 0 ? ` + ${totalBankEssays} tự luận` : ""})
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={topTab === "ai"}
              data-testid="quiz-mode-ai"
              onClick={() => setTopTab("ai")}
              className={cn(
                "inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1 text-xs font-semibold transition-colors",
                topTab === "ai"
                  ? "bg-card text-primary shadow-2xs ring-1 ring-border/80"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Sparkles className="size-3.5 shrink-0" aria-hidden />
              <span>Tạo đề mở rộng AI</span>
            </button>
          </div>

          {topTab === "exam" && (
            <div className="flex items-center gap-1.5">
              <div className="inline-flex rounded-lg border border-border/80 bg-background p-0.5 text-xs">
                <button
                  type="button"
                  data-testid="exam-submode-study"
                  onClick={() => {
                    setExamViewMode("study");
                    writeExamDraft(id, {
                      viewMode: "study",
                      selections: examSelections,
                      submitted: examSubmitted,
                      shuffleSeed: examShuffleSeed,
                      sectionFilter,
                    });
                  }}
                  className={cn(
                    "whitespace-nowrap rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors",
                    examViewMode === "study"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Đáp án &amp; Lời giải
                </button>
                <button
                  type="button"
                  data-testid="exam-submode-practice"
                  onClick={() => {
                    setExamViewMode("practice");
                    setExamSubmitted(false);
                    setExamOnlyWrong(false);
                    writeExamDraft(id, {
                      viewMode: "practice",
                      selections: examSelections,
                      submitted: false,
                      shuffleSeed: examShuffleSeed,
                      sectionFilter,
                    });
                  }}
                  className={cn(
                    "whitespace-nowrap rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors",
                    examViewMode === "practice"
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Làm bài thi thử
                </button>
              </div>
              <Button
                type="button"
                size="xs"
                variant="ghost"
                disabled={examLoading}
                onClick={() => void forceResolveExam()}
                title="Giải & kiểm chứng lại toàn bộ đề gốc"
              >
                <RefreshCw className={cn("size-3.5", examLoading && "animate-spin")} />
              </Button>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          MODE A: UPLOADED REAL EXAM SOLVER & PRACTICE
         ===================================================================== */}
      {topTab === "exam" && hasUploadedExam && (
        <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto pr-1" aria-live="polite" data-testid="exam-solver-view">
          {/* Progressive Streaming Banner */}
          {examLoading && (
            <div className="space-y-2 rounded-xl border border-primary/25 bg-primary/8 p-3 text-xs" data-testid="exam-solving-progress">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 font-medium text-foreground">
                  <Loader2 className="size-3.5 animate-spin text-primary" aria-hidden />
                  Đang giải &amp; kiểm chứng chéo đề gốc ({solvedExam?.solvedMcqCount ?? 0}/{totalBankMcqs} câu)…
                </span>
                <span className="font-mono font-semibold text-primary">
                  {totalBankMcqs > 0
                    ? Math.round(((solvedExam?.solvedMcqCount ?? 0) / totalBankMcqs) * 100)
                    : 0}
                  %
                </span>
              </div>
              <Progress
                value={
                  totalBankMcqs > 0
                    ? Math.round(((solvedExam?.solvedMcqCount ?? 0) / totalBankMcqs) * 100)
                    : 15
                }
                className="h-1.5"
              />
            </div>
          )}

          {examError && (
            <p role="alert" className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
              {examError}
            </p>
          )}

          {/* Section Filter Pills */}
          {solvedExam && (examSections.length > 1 || solvedExam.essays.length > 0) && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSectionFilter("all")}
                className={cn(
                  "inline-flex min-h-7 items-center whitespace-nowrap rounded-full border px-2.5 text-[11px] font-medium transition-colors",
                  sectionFilter === "all"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border/80 bg-card text-muted-foreground hover:text-foreground",
                )}
              >
                Tất cả ({solvedExam.mcqs.length + solvedExam.essays.length})
              </button>
              {examSections.map((sec) => {
                const secCount = solvedExam.mcqs.filter((m) => m.section === sec).length;
                return (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setSectionFilter(sec)}
                    className={cn(
                      "inline-flex min-h-7 items-center whitespace-nowrap rounded-full border px-2.5 text-[11px] font-medium transition-colors",
                      sectionFilter === sec
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border/80 bg-card text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {sec} ({secCount})
                  </button>
                );
              })}
              {solvedExam.essays.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSectionFilter("__essays__")}
                  className={cn(
                    "inline-flex min-h-7 items-center whitespace-nowrap rounded-full border px-2.5 text-[11px] font-medium transition-colors",
                    sectionFilter === "__essays__"
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border/80 bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  Tự luận ({solvedExam.essays.length})
                </button>
              )}
            </div>
          )}

          {/* Practice Mode Score Banner */}
          {examViewMode === "practice" && examGrade && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/8 p-3.5 text-xs"
              data-testid="exam-practice-score"
            >
              <div className="text-sm text-foreground">
                <b>
                  Kết quả luyện đề: {examGrade.score}/{examGrade.total} câu đúng
                </b>{" "}
                <span className="font-mono text-primary">
                  ({Math.round((examGrade.score / Math.max(examGrade.total, 1)) * 100)}%)
                </span>
                {filteredExamMcqs.length > examGrade.total && (
                  <span className="ml-1.5 text-xs font-normal text-amber-800 dark:text-amber-300">
                    · Chấm được {examGrade.total}/{filteredExamMcqs.length} câu có đáp án
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {examGrade.wrongIds.length > 0 && (
                  <>
                    <Button
                      type="button"
                      size="xs"
                      variant={examOnlyWrong ? "default" : "outline"}
                      onClick={() => setExamOnlyWrong((v) => !v)}
                    >
                      {examOnlyWrong ? "Xem tất cả" : `Xem câu sai (${examGrade.wrongIds.length})`}
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      disabled={pushingCards}
                      onClick={() => void handlePushExamWrongToFlashcards()}
                      className="gap-1"
                    >
                      {pushingCards ? <Loader2 className="size-3 animate-spin" /> : <Layers className="size-3" />}
                      Chuyển câu sai vào Thẻ nhớ
                    </Button>
                    {history && history.weakUnits.length > 0 && (
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        data-testid="exam-weak-drill-btn"
                        disabled={loading}
                        onClick={() => void startQuiz(true, history.weakUnits.map((w) => w.unitStart))}
                        className="gap-1 border-amber-500/40 bg-amber-500/12 text-amber-950 hover:bg-amber-500/20 dark:text-amber-200"
                      >
                        <Flame className="size-3 text-amber-600 dark:text-amber-400" />
                        Luyện xoáy sâu vùng yếu
                      </Button>
                    )}
                  </>
                )}
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => {
                    setExamSelections({});
                    setExamSubmitted(false);
                    setExamOnlyWrong(false);
                    setExamOnlyUnanswered(false);
                    writeExamDraft(id, {
                      viewMode: "practice",
                      selections: {},
                      submitted: false,
                      shuffleSeed: examShuffleSeed,
                      sectionFilter,
                    });
                  }}
                >
                  Làm lại
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  data-testid="exam-shuffle-after-grade"
                  onClick={() => {
                    const nextSeed = examShuffleSeed + 1;
                    setExamShuffleSeed(nextSeed);
                    setExamSelections({});
                    setExamSubmitted(false);
                    setExamOnlyWrong(false);
                    setExamOnlyUnanswered(false);
                    writeExamDraft(id, {
                      viewMode: "practice",
                      selections: {},
                      submitted: false,
                      shuffleSeed: nextSeed,
                      sectionFilter,
                    });
                    toast.success("Đã đảo thứ tự phương án A/B/C/D để chống học vẹt vị trí!");
                  }}
                  className="gap-1"
                >
                  <Shuffle className="size-3" /> Làm lại &amp; Đảo đáp án
                </Button>
              </div>
            </div>
          )}

          {/* Sticky Top Practice Action Bar (visible immediately at Question 1 & pinned while scrolling!) */}
          {examViewMode === "practice" && !examSubmitted && filteredExamMcqs.length > 0 && (
            <div
              data-testid="exam-practice-toolbar"
              className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-card/95 p-2.5 shadow-sm backdrop-blur-md"
            >
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-mono font-medium text-foreground">
                  Đã làm <b className="text-primary">{answeredExamCount}</b>/{filteredExamMcqs.length} câu
                </span>
                {answeredExamCount > 0 && (
                  <span
                    className="rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10.5px] font-medium text-emerald-800 dark:text-emerald-300"
                    data-testid="exam-draft-saved-badge"
                  >
                    Tự lưu nháp
                  </span>
                )}
                <button
                  type="button"
                  data-testid="exam-shuffle-options"
                  onClick={() => {
                    const nextSeed = examShuffleSeed === 0 ? 1 : 0;
                    setExamShuffleSeed(nextSeed);
                    writeExamDraft(id, {
                      viewMode: "practice",
                      selections: examSelections,
                      submitted: false,
                      shuffleSeed: nextSeed,
                      sectionFilter,
                    });
                    toast.success(
                      nextSeed > 0
                        ? "Đã đảo vị trí phương án A/B/C/D chống học vẹt!"
                        : "Đã khôi phục thứ tự phương án gốc của đề.",
                    );
                  }}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors",
                    examShuffleSeed > 0
                      ? "border-primary/40 bg-primary/12 text-primary"
                      : "border-border bg-muted/60 text-muted-foreground hover:text-foreground",
                  )}
                  title="Đảo vị trí A/B/C/D để kiểm tra hiểu bản chất thay vì nhớ vẹt vị trí đáp án"
                >
                  <Shuffle className="size-3" aria-hidden />
                  {examShuffleSeed > 0 ? "Đang đảo đáp án" : "Đảo đáp án"}
                </button>
                {answeredExamCount < filteredExamMcqs.length && answeredExamCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setExamOnlyUnanswered((v) => !v)}
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors",
                      examOnlyUnanswered
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-muted/60 text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {examOnlyUnanswered
                      ? "Hiện tất cả câu"
                      : `Lọc chưa làm (${filteredExamMcqs.length - answeredExamCount})`}
                  </button>
                )}
              </div>
              <Button
                type="button"
                size="xs"
                data-testid="exam-practice-submit"
                disabled={answeredExamCount === 0}
                onClick={() => {
                  setExamOnlyUnanswered(false);
                  void handleSubmitExamPractice();
                }}
              >
                Chấm điểm ngay ({answeredExamCount}/{filteredExamMcqs.length})
              </Button>
            </div>
          )}

          {/* Exam MCQ List */}
          {visibleExamMcqs.map((q) => {
            const prov = provenanceMeta(q.provenance);
            const ProvIcon = prov.Icon;
            const revealAnswers = examViewMode === "study" || examSubmitted;
            const userPicked = examSelections[q.id] ?? [];
            const isMulti = q.correctIndices.length > 1;

            return (
              <article
                key={q.id}
                data-testid={`exam-mcq-${q.id}`}
                className="space-y-2.5 rounded-2xl border border-border/80 bg-card p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="whitespace-nowrap rounded-md bg-muted px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                        {q.displayLabel}
                      </span>
                      {isMulti && (
                        <span className="whitespace-nowrap rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10.5px] font-semibold text-primary">
                          Đúng – Sai / Nhiều ý đúng
                        </span>
                      )}
                      {revealAnswers && (
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10.5px] font-semibold",
                            prov.className,
                          )}
                        >
                          <ProvIcon className="size-3 shrink-0" aria-hidden />
                          {prov.label}
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-medium leading-relaxed text-foreground">{q.question}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {revealAnswers && (
                      <button
                        type="button"
                        data-testid={`exam-override-btn-${q.id}`}
                        onClick={() => {
                          if (editingAnswerId === q.id) {
                            setEditingAnswerId(null);
                            setOverrideDraft([]);
                          } else {
                            setEditingAnswerId(q.id);
                            setOverrideDraft([...q.correctIndices]);
                          }
                        }}
                        title="Chỉnh lại đáp án chuẩn cho câu này (tự động đồng bộ sang Tóm tắt & Hỏi đáp)"
                        className={cn(
                          "inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-1 text-[11px] font-medium transition-colors",
                          editingAnswerId === q.id
                            ? "border-primary bg-primary/12 text-primary"
                            : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-primary",
                        )}
                      >
                        <PenTool className="size-3" aria-hidden />
                        <span className="hidden sm:inline">Chỉnh đáp án</span>
                      </button>
                    )}
                    {revealAnswers && (
                      <button
                        type="button"
                        onClick={() =>
                          askInChat(
                            `Giải thích sâu hơn câu ${q.displayLabel} ("${q.question}") và phân tích vì sao các phương án còn lại sai.`,
                          )
                        }
                        title="Hỏi AI phân tích kỹ hơn câu hỏi này"
                        className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-border bg-background px-2 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                      >
                        <MessageCircleQuestion className="size-3" aria-hidden />
                        <span className="hidden sm:inline">Hỏi AI</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openSource(q.source)}
                      data-testid="citation"
                      title={`${q.source.label} — Bấm để đối chiếu câu hỏi trong văn bản gốc`}
                      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-primary/25 bg-primary/10 px-2 py-1 font-mono text-[11px] font-medium text-primary transition-colors hover:bg-primary/20"
                    >
                      <BookOpen className="size-3" aria-hidden />
                      {shortCiteLabel(q.source.label, q.source.unitStart)}
                    </button>
                  </div>
                </div>

                {editingAnswerId === q.id && (
                  <div
                    data-testid={`exam-override-picker-${q.id}`}
                    className="flex flex-wrap items-center gap-1.5 rounded-xl border border-primary/30 bg-primary/[0.05] px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-foreground">Chọn đáp án chuẩn (chọn được nhiều ý):</span>
                    {q.options.map((_, optIdx) => {
                      const active = overrideDraft.includes(optIdx);
                      return (
                        <button
                          key={optIdx}
                          type="button"
                          disabled={savingAnswerId === q.id}
                          onClick={() =>
                            setOverrideDraft((prev) =>
                              prev.includes(optIdx)
                                ? prev.filter((x) => x !== optIdx)
                                : [...prev, optIdx].sort((a, b) => a - b),
                            )
                          }
                          className={cn(
                            "min-w-8 cursor-pointer rounded-lg border px-2.5 py-1 font-mono text-xs font-semibold transition-colors",
                            active
                              ? "border-emerald-600 bg-emerald-600 text-white"
                              : "border-border bg-card text-foreground hover:border-primary hover:text-primary",
                          )}
                        >
                          {String.fromCharCode(65 + optIdx)}
                        </button>
                      );
                    })}
                    <Button
                      type="button"
                      size="xs"
                      data-testid={`exam-override-save-${q.id}`}
                      disabled={savingAnswerId === q.id || overrideDraft.length === 0}
                      onClick={() => void handleOverrideExamAnswer(q.id, overrideDraft)}
                      className="ml-1"
                    >
                      Lưu đáp án
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      disabled={savingAnswerId === q.id}
                      onClick={() => {
                        setEditingAnswerId(null);
                        setOverrideDraft([]);
                      }}
                    >
                      Hủy
                    </Button>
                  </div>
                )}

                <div className="space-y-1.5">
                  {buildOptionOrder(
                    q.id,
                    q.options.length,
                    examViewMode === "practice" ? examShuffleSeed : 0,
                  ).map((origIdx, displayIdx) => {
                    const opt = q.options[origIdx] ?? "";
                    const hasKey = q.correctIndices.length > 0;
                    const isRight = hasKey && q.correctIndices.includes(origIdx);
                    const isSelected = userPicked.includes(origIdx);
                    const showRight = revealAnswers && isRight;
                    const showWrong = examViewMode === "practice" && examSubmitted && hasKey && isSelected && !isRight;
                    const showMissedRight =
                      examViewMode === "practice" && examSubmitted && hasKey && isRight && !isSelected;

                    return (
                      <button
                        key={origIdx}
                        type="button"
                        disabled={examViewMode === "study" || examSubmitted}
                        onClick={() => toggleExamOption(q, origIdx)}
                        className={cn(
                          "flex w-full items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors sm:text-[13px]",
                          examViewMode === "practice" &&
                            !examSubmitted &&
                            isSelected &&
                            "border-primary bg-primary/12 font-medium text-foreground",
                          showRight &&
                            "border-emerald-500/50 bg-emerald-500/12 font-medium text-emerald-950 dark:text-emerald-200",
                          showWrong &&
                            "border-rose-500/50 bg-rose-500/12 text-rose-950 dark:text-rose-200",
                          !isSelected && !showRight && "border-border/70 bg-background/70",
                          examViewMode === "practice" && !examSubmitted && !isSelected && "hover:bg-muted",
                        )}
                      >
                        <span className="font-mono font-semibold">{String.fromCharCode(65 + displayIdx)}.</span>
                        <span className="min-w-0 flex-1 leading-relaxed">{opt}</span>
                        {showRight && (
                          <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                            {showMissedRight ? "Đáp án đúng" : null}
                            <CheckCircle2 className="size-4" aria-hidden />
                          </span>
                        )}
                        {showWrong && <XCircle className="size-4 shrink-0 text-rose-600" aria-hidden />}
                      </button>
                    );
                  })}
                </div>

                {revealAnswers && (
                  <div className="space-y-1.5 rounded-xl bg-muted/55 p-3 text-xs">
                    {q.domainBasis && (
                      <p className="font-medium text-foreground">
                        <span className="text-primary">Căn cứ: </span>
                        {q.domainBasis}
                      </p>
                    )}
                    <p className="leading-relaxed text-muted-foreground">{q.explanation}</p>
                    {q.correctIndices.length === 0 && (
                      <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                        Chưa có đáp án chuẩn — bấm &ldquo;Chỉnh đáp án&rdquo; để tự xác nhận hoặc chuyển sang chế độ Hybrid AI.
                      </p>
                    )}
                    {q.reviewNote && (
                      <div className="mt-1.5 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/12 p-2.5 text-amber-950 dark:text-amber-200">
                        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                        <span>{q.reviewNote}</span>
                      </div>
                    )}
                  </div>
                )}
              </article>
            );
          })}

          {/* Essay Rubrics & Model Answers */}
          {solvedExam &&
            solvedExam.essays.length > 0 &&
            (sectionFilter === "all" || sectionFilter === "__essays__") && (
              <section className="space-y-3 pt-2" data-testid="exam-essays-section">
                <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-primary">
                  <PenTool className="size-4" aria-hidden />
                  <span>PHẦN TỰ LUẬN — THANG ĐIỂM &amp; DÀN Ý TRẢ LỜI CHUẨN ({solvedExam.essays.length} CÂU)</span>
                </div>
                {solvedExam.essays.map((es) => (
                  <article
                    key={es.id}
                    data-testid={`exam-essay-${es.id}`}
                    className="space-y-3 rounded-2xl border border-border/80 bg-card p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="whitespace-nowrap rounded-md bg-primary/12 px-2 py-0.5 font-mono text-[11px] font-semibold text-primary">
                            {es.displayLabel}
                          </span>
                          {es.points && (
                            <span className="whitespace-nowrap rounded-full border border-border bg-muted px-2 py-0.5 font-mono text-[11px] font-semibold text-foreground">
                              {es.points}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-semibold leading-relaxed text-foreground">{es.prompt}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openSource(es.source)}
                        className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-primary/25 bg-primary/10 px-2 py-1 font-mono text-[11px] font-medium text-primary hover:bg-primary/20"
                      >
                        <BookOpen className="size-3" aria-hidden />
                        {shortCiteLabel(es.source.label, es.source.unitStart)}
                      </button>
                    </div>

                    <div className="space-y-1.5 rounded-xl bg-muted/50 p-3 text-xs">
                      <p className="font-semibold text-foreground">Các ý bắt buộc phải nêu (Thang điểm chấm):</p>
                      <ul className="space-y-1 text-foreground/90">
                        {es.rubricPoints.map((pt, idx) => (
                          <li key={idx} className="flex items-start gap-2">
                            <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden />
                            <span>{pt}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <details className="rounded-xl border border-border/75 bg-background/70 p-3 text-xs">
                      <summary className="cursor-pointer font-semibold text-primary">
                        Xem bài làm mẫu hoàn chỉnh
                      </summary>
                      <p className="mt-2 whitespace-pre-line leading-relaxed text-foreground/90">
                        {es.sampleAnswer}
                      </p>
                    </details>
                  </article>
                ))}
              </section>
            )}
        </div>
      )}

      {/* =====================================================================
          MODE B: AI-GENERATED PRACTICE QUIZ (Default for Textbooks/Slides/Notes)
         ===================================================================== */}
      {(topTab === "ai" || !hasUploadedExam) && (
        <>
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
                    Độ chính xác Quiz: <span className="font-mono text-primary">{history.masteryPercentage}%</span> (qua{" "}
                    {history.attempts.length} lần làm đề)
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    Gần nhất: {history.attempts[0]!.score}/{history.attempts[0]!.total} câu đúng
                  </span>
                </div>
                {history.weakUnits.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1" data-testid="quiz-weak-units">
                    <span className="inline-flex items-center gap-1 font-medium text-amber-900 dark:text-amber-300">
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
                    <button
                      type="button"
                      data-testid="quiz-weak-drill-btn"
                      disabled={loading}
                      onClick={() => void startQuiz(true, history.weakUnits.map((w) => w.unitStart))}
                      className="ml-auto inline-flex min-h-6 items-center gap-1 whitespace-nowrap rounded-lg border border-amber-500/45 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-950 transition-colors hover:bg-amber-500/25 disabled:opacity-50 dark:text-amber-200"
                      title="Yêu cầu AI ra bộ 5 câu hỏi vận dụng mới xoáy riêng vào các mục bạn hay làm sai"
                    >
                      <Flame className="size-3 text-amber-600 dark:text-amber-400" aria-hidden />
                      Luyện xoáy sâu vùng yếu ({history.weakUnits.length} mục)
                    </button>
                  </div>
                )}
              </div>
            )}

            {isWeakDrillResult && artifact && !loading && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-950 dark:text-amber-200">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Flame className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
                  Đề luyện xoáy sâu riêng cho các phần kiến thức bạn từng làm sai
                </span>
                <button
                  type="button"
                  onClick={() => void startQuiz(false)}
                  className="font-semibold underline underline-offset-2 hover:opacity-80"
                >
                  Quay về đề tổng hợp
                </button>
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
                  Hệ thống tạo câu hỏi 4 lựa chọn bám sát tài liệu kèm lời giải thích, trích dẫn trang gốc và cho phép
                  chuyển câu sai sang bộ Thẻ nhớ SM-2 chỉ với 1 cú nhấp.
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

                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <Button
                    type="button"
                    size="lg"
                    data-testid="quiz-start"
                    onClick={() => void startQuiz(false)}
                    className="gap-2 shadow-xs"
                  >
                    <HelpCircle className="size-4" aria-hidden /> Bắt đầu làm bài ({count} câu)
                  </Button>
                  {(!history || history.attempts.length === 0) && count !== 5 && (
                    <Button
                      type="button"
                      size="lg"
                      variant="outline"
                      data-testid="quiz-quick-diagnostic"
                      onClick={() => void startQuiz(false, undefined, 5)}
                      className="gap-2"
                    >
                      <Target className="size-4 text-primary" aria-hidden /> Chẩn đoán nhanh 5 câu
                    </Button>
                  )}
                </div>
                <p className="mt-2.5 text-[11px] text-muted-foreground">
                  Kết quả bài ngắn chỉ là ảnh chụp ban đầu giúp định vị lỗ hổng — chưa phải điểm nắm vững dài hạn.
                </p>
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
                    <div className="flex flex-wrap gap-1.5">
                      {grade.wrongIds.length > 0 && (
                        <>
                          <Button
                            type="button"
                            size="xs"
                            variant={onlyWrong ? "default" : "outline"}
                            data-testid="quiz-filter-wrong"
                            onClick={() => setOnlyWrong((v) => !v)}
                          >
                            {onlyWrong ? "Xem tất cả" : `Xem câu sai (${grade.wrongIds.length})`}
                          </Button>
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            disabled={pushingCards}
                            onClick={() => void handlePushAiWrongToFlashcards()}
                            className="gap-1"
                          >
                            {pushingCards ? <Loader2 className="size-3 animate-spin" /> : <Layers className="size-3" />}
                            Đưa câu sai vào Thẻ nhớ
                          </Button>
                        </>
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
                          setAiShuffleSeed((s) => s + 1);
                        }}
                        className="gap-1"
                      >
                        <Shuffle className="size-3" /> Làm lại (Đảo đáp án)
                      </Button>
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => setWorkspaceTab("flashcards")}
                      >
                        Mở Thẻ nhớ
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
                        {buildOptionOrder(q.id, q.options.length, aiShuffleSeed).map((origIdx, displayIdx) => {
                          const opt = q.options[origIdx] ?? "";
                          const selected = picked === origIdx;
                          const showRight = submitted && origIdx === q.correctIndex;
                          const showWrong = submitted && selected && !isCorrect;
                          return (
                            <button
                              key={origIdx}
                              type="button"
                              disabled={submitted}
                              data-testid={`quiz-option-${q.id}-${displayIdx}`}
                              onClick={() => setAnswers((a) => ({ ...a, [q.id]: origIdx }))}
                              className={cn(
                                "flex w-full items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-left text-xs transition-colors sm:text-[13px]",
                                selected && !submitted && "border-primary bg-primary/12 font-medium text-foreground",
                                showRight &&
                                  "border-emerald-500/50 bg-emerald-500/12 font-medium text-emerald-950 dark:text-emerald-200",
                                showWrong &&
                                  "border-rose-500/50 bg-rose-500/12 text-rose-950 dark:text-rose-200",
                                !selected && !showRight && "hover:bg-muted",
                              )}
                            >
                              <span className="font-semibold">{String.fromCharCode(65 + displayIdx)}.</span>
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
        </>
      )}
    </div>
  );
}
