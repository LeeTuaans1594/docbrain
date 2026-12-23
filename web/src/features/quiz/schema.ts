import { z } from "zod";
import type { Source } from "@/features/chat/citations";
import type { AnswerProvenance } from "@/features/documents/types";

export const QuizDifficultySchema = z.enum(["easy", "medium", "hard"]);
export type QuizDifficulty = z.infer<typeof QuizDifficultySchema>;

export const QUIZ_COUNTS = [3, 5, 10] as const;
export const QuizCountSchema = z.number().int().min(1).max(10);

export const QUIZ_DIFFICULTY_LABELS: Record<QuizDifficulty, string> = {
  easy: "Dễ (Nhớ kiến thức)",
  medium: "Trung bình (Hiểu & vận dụng)",
  hard: "Khó (Phân tích sâu)",
};

export const QuizLlmSchema = z.object({
  questions: z
    .array(
      z.object({
        question: z.string().min(1),
        options: z.array(z.string().min(1)).length(4),
        correctIndex: z.number().int().min(0).max(3),
        explanation: z.string().min(1),
        sourceId: z.number().int().min(1),
      }),
    )
    .min(1),
});

export interface QuizQuestion {
  id: number;
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  source: Source;
}

export interface QuizArtifact {
  count: number;
  difficulty: QuizDifficulty;
  questions: QuizQuestion[];
  generatedAt: string;
}

export interface QuizGrade {
  score: number;
  total: number;
  wrongIds: number[];
}

export function gradeQuiz(questions: QuizQuestion[], answers: Record<number, number>): QuizGrade {
  const wrongIds: number[] = [];
  let score = 0;
  for (const q of questions) {
    if (answers[q.id] === q.correctIndex) score++;
    else wrongIds.push(q.id);
  }
  return { score, total: questions.length, wrongIds };
}

// --- 3-Layer Uploaded Exam Solver & Practice Mode ---

export const EXAM_SOLVED_KEY = "exam_solved:v1" as const;

export const ExamSolveBatchLlmSchema = z.object({
  items: z.array(
    z.object({
      id: z.number().int().positive(),
      domainBasis: z.string().min(1),
      correctIndices: z.array(z.number().int().min(0).max(7)).min(1),
      explanation: z.string().min(1),
      confidence: z.enum(["high", "medium", "low"]),
    }),
  ),
});

export const ExamMarkedExplainLlmSchema = z.object({
  items: z.array(
    z.object({
      id: z.number().int().positive(),
      domainBasis: z.string().min(1),
      explanation: z.string().min(1),
      conflictIndices: z.array(z.number().int().min(0).max(7)).optional(),
      conflictNote: z.string().optional(),
    }),
  ),
});

export const ExamEssayRubricLlmSchema = z.object({
  essays: z.array(
    z.object({
      id: z.number().int().positive(),
      rubricPoints: z.array(z.string().min(1)).min(2).max(8),
      sampleAnswer: z.string().min(1),
    }),
  ),
});

export interface SolvedExamMcq {
  id: number;
  questionNumber: number;
  displayLabel: string;
  section?: string;
  question: string;
  options: string[];
  correctIndices: number[];
  provenance: AnswerProvenance;
  explanation: string;
  domainBasis?: string;
  reviewNote?: string;
  source: Source;
}

export interface SolvedExamEssay {
  id: number;
  questionNumber: number;
  displayLabel: string;
  section?: string;
  prompt: string;
  points?: string;
  rubricPoints: string[];
  sampleAnswer: string;
  source: Source;
}

export interface SolvedExamArtifact {
  mcqs: SolvedExamMcq[];
  essays: SolvedExamEssay[];
  solvedMcqCount: number;
  totalMcqCount: number;
  complete: boolean;
  generatedAt: string;
  updatedAt?: string;
}

export function gradeExamPractice(
  mcqs: SolvedExamMcq[],
  userSelections: Record<number, number[]>,
): QuizGrade {
  const wrongIds: number[] = [];
  let score = 0;
  let gradableTotal = 0;
  for (const q of mcqs) {
    const expected = [...new Set(q.correctIndices)].sort((a, b) => a - b);
    if (expected.length === 0) continue; // Skip unkeyed offline questions rather than penalizing students
    gradableTotal++;
    const picked = [...new Set(userSelections[q.id] ?? [])].sort((a, b) => a - b);
    const exactMatch =
      picked.length === expected.length && picked.every((val, idx) => val === expected[idx]);
    if (exactMatch) score++;
    else wrongIds.push(q.id);
  }
  return { score, total: gradableTotal, wrongIds };
}

// --- History & Weak-Spot Tracking ---

export const QUIZ_HISTORY_KEY = "quiz_history" as const;

export interface WeakUnitStat {
  unitStart: number;
  label: string;
  snippet: string;
  missCount: number;
}

export interface QuizAttemptRecord {
  id: string;
  score: number;
  total: number;
  percentage: number;
  difficulty: QuizDifficulty;
  wrongUnits: { unitStart: number; label: string; snippet: string }[];
  attemptedAt: string;
}

export interface QuizHistoryArtifact {
  attempts: QuizAttemptRecord[];
  weakUnits: WeakUnitStat[];
  masteryPercentage: number;
  updatedAt: string;
}

export function recordQuizAttempt(
  existing: QuizHistoryArtifact | null | undefined,
  attempt: {
    score: number;
    total: number;
    difficulty: QuizDifficulty;
    wrongUnits: { unitStart: number; label: string; snippet: string }[];
  },
): QuizHistoryArtifact {
  const now = new Date().toISOString();
  const percentage = attempt.total > 0 ? Math.round((attempt.score / attempt.total) * 100) : 0;
  const newRecord: QuizAttemptRecord = {
    id: `att_${Date.now()}`,
    score: attempt.score,
    total: attempt.total,
    percentage,
    difficulty: attempt.difficulty,
    wrongUnits: attempt.wrongUnits,
    attemptedAt: now,
  };

  const attempts = [newRecord, ...(existing?.attempts ?? [])].slice(0, 15);
  const totalScore = attempts.reduce((s, a) => s + a.score, 0);
  const totalQuestions = attempts.reduce((s, a) => s + a.total, 0);
  const masteryPercentage = totalQuestions > 0 ? Math.round((totalScore / totalQuestions) * 100) : 0;

  const weakMap = new Map<number, WeakUnitStat>();
  for (const att of attempts) {
    for (const w of att.wrongUnits) {
      const prev = weakMap.get(w.unitStart);
      if (prev) {
        prev.missCount += 1;
      } else {
        weakMap.set(w.unitStart, {
          unitStart: w.unitStart,
          label: w.label,
          snippet: w.snippet,
          missCount: 1,
        });
      }
    }
  }
  const weakUnits = Array.from(weakMap.values())
    .sort((a, b) => b.missCount - a.missCount || a.unitStart - b.unitStart)
    .slice(0, 6);

  return {
    attempts,
    weakUnits,
    masteryPercentage,
    updatedAt: now,
  };
}
