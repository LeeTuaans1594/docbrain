import { connection } from "next/server";
import { getDeps } from "@/server/container";
import { Badge } from "@/components/ui/badge";

/** Shows a visible marker when running against mock services or temporary local fallback. */
export async function ModeBadge() {
  await connection();
  const deps = await getDeps();
  if (deps.mode === "real") return null;
  if (deps.fallbackReason === "supabase_unreachable") {
    return (
      <Badge
        variant="outline"
        className="whitespace-nowrap border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[11px] text-amber-900 dark:text-amber-200"
        title="Dự án Supabase Free Tier đang tạm dừng hoặc ngoại tuyến — dữ liệu lưu tạm trên bộ nhớ cục bộ với Gemini AI thật"
      >
        <span>Cục bộ</span>
        <span className="hidden sm:inline">&nbsp;· Gemini AI</span>
      </Badge>
    );
  }
  return (
    <Badge
      variant="outline"
      className="whitespace-nowrap border-amber-500/35 bg-amber-500/10 text-amber-800 dark:text-amber-200"
      title="Chưa kết nối Gemini/Supabase thật"
    >
      Chế độ thử (mock)
    </Badge>
  );
}
