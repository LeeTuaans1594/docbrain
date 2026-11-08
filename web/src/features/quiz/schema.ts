import { z } from "zod";
import type { Source } from "@/features/chat/citations";
import type { NliVerdict } from "@/server/ports/nli";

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
  verdict?: NliVerdict;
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

