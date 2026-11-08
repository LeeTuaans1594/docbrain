import { isMockMode } from "@/server/env";
import { Badge } from "@/components/ui/badge";

/** Shows a visible marker when running against mock services (no API keys). */
export function ModeBadge() {
  if (!isMockMode) return null;
  return (
    <Badge variant="outline" className="border-amber-400 bg-amber-50 text-amber-800" title="Chưa kết nối Gemini/Supabase thật">
      Chế độ thử (mock)
    </Badge>
  );
}

