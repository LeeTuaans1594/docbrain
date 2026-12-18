import {
  extractDocBrainRerankerFeatures,
  predictDocBrainPairRelevance,
} from "@/features/analyzer/docbrain-net";

export function extractRerankerFeatures(question: string, heading: string, passage: string): number[] {
  return extractDocBrainRerankerFeatures(question, heading, passage);
}

/**
 * Predicts calibrated relevance probability P(relevant | q, chunk) via `DocBrain-Net` Answer-Type & Salience Reranker.
 */
export function predictPairRelevance(question: string, heading: string, passage: string): number {
  return predictDocBrainPairRelevance(question, heading, passage);
}
