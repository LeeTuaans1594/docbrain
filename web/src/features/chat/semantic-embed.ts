import { embedDocBrainBilingual768 } from "@/features/analyzer/docbrain-net";

/**
 * Produces an L2-normalized 768-dim vector in <0.3ms with 0 API tokens via `DocBrain-Net`'s
 * Int8-quantized 36-concept bilingual (`EN <-> VI`) subspace + 732-dim signed subword hashing.
 */
export function distilledSemanticEmbed(text: string, dim = 768): number[] {
  return embedDocBrainBilingual768(text, dim);
}
