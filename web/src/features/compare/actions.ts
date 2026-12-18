"use server";

import { z } from "zod";
import { getDeps } from "@/server/container";
import { formatAiActionError } from "@/server/ai-error";
import { requireUser } from "@/server/dal/session";
import { log } from "@/server/logger";
import { CompareLlmSchema, type ComparisonMatrix } from "./schema";

const InputSchema = z.object({
  documentIds: z.array(z.string().min(1)).min(2, "Chọn ít nhất 2 tài liệu để so sánh.").max(4, "Tối đa 4 tài liệu mỗi lần."),
  focus: z.string().trim().max(200).optional(),
});

const SYSTEM_PROMPT = [
  "Bạn là trợ giảng đại học lập BẢNG SO SÁNH ĐA TÀI LIỆU dựa 100% trên nội dung được cung cấp.",
  "QUY TẮC:",
  "1. Chọn 4–6 tiêu chí / khái niệm quan trọng nhất để so sánh song song giữa các tài liệu [DOC 1], [DOC 2]...",
  "2. Mỗi hàng (`row`) có `dimension` (tên tiêu chí/khái niệm) và mảng `cells` tương ứng đúng từng `docIndex` (1..N).",
  "3. Trong mỗi ô: viết ngắn gọn 1–2 câu về cách tài liệu đó trình bày tiêu chí này, gắn `unitIndex` là số trang/mục gốc. Nếu tài liệu không đề cập tiêu chí đó, ghi `content = 'Không đề cập'` và `unitIndex = 0`.",
  "4. Viết bằng tiếng Việt (hoặc ngôn ngữ chính của các tài liệu), tuyệt đối không bịa thêm ngoài văn bản.",
].join("\n");

export async function compareDocumentsAction(
  raw: z.input<typeof InputSchema>,
): Promise<{ ok: true; matrix: ComparisonMatrix } | { ok: false; error: string }> {
  const parsed = InputSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Tham số không hợp lệ." };
  }

  try {
    const user = await requireUser();
    const deps = await getDeps();

    const loaded = await Promise.all(
      parsed.data.documentIds.map(async (docId) => {
        const doc = await deps.repo.get(user.id, docId);
        if (!doc || doc.status !== "ready") return null;
        const units = await deps.repo.getUnits(user.id, docId);
        return { doc, units };
      }),
    );

    const valid = loaded.filter((x): x is NonNullable<typeof x> => x !== null);
    if (valid.length < 2) {
      return { ok: false, error: "Cần ít nhất 2 tài liệu ở trạng thái Sẵn sàng để so sánh." };
    }

    const perDocBudget = Math.floor(20_000 / valid.length);
    const contextBlocks = valid
      .map(({ doc, units }, idx) => {
        const perUnit = Math.max(120, Math.floor(perDocBudget / Math.max(units.length, 1)));
        const excerpt = units
          .slice(0, 20)
          .map((u) => `[Mục/Trang ${u.index}] ${u.text.slice(0, perUnit)}`)
          .join("\n");
        return `[DOC ${idx + 1}] Tiêu đề: ${doc.title}\n${excerpt}`;
      })
      .join("\n\n===\n\n");

    const focusLine = parsed.data.focus
      ? `Trọng tâm so sánh người dùng yêu cầu: ${parsed.data.focus}\n\n`
      : "";

    const rawRes = await deps.llm.generateJson(
      {
        system: SYSTEM_PROMPT,
        prompt: `YÊU CẦU SO SÁNH ĐA TÀI LIỆU:\n${focusLine}${contextBlocks}`,
        temperature: 0.2,
        maxOutputTokens: 2560,
        tier: "balanced",
      },
      CompareLlmSchema,
    );

    const matrix: ComparisonMatrix = {
      summary: rawRes.summary,
      documents: valid.map(({ doc }) => ({ id: doc.id, title: doc.title, kind: doc.kind })),
      rows: rawRes.rows.map((r) => ({
        dimension: r.dimension,
        cells: valid.map(({ doc }, idx) => {
          const found = r.cells.find((c) => c.docIndex === idx + 1);
          return {
            documentId: doc.id,
            content: found?.content?.trim() || "Không đề cập",
            unitIndex: found?.unitIndex ?? 0,
          };
        }),
      })),
      generatedAt: new Date().toISOString(),
    };

    return { ok: true, matrix };
  } catch (err) {
    const code = err instanceof Error ? err.message : "unknown";
    log("error", "compare.failed", { code });
    return {
      ok: false,
      error: formatAiActionError(err, "AI chưa thể tạo bảng so sánh lúc này, hãy thử lại."),
    };
  }
}

