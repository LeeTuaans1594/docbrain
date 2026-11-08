import { Badge } from "@/components/ui/badge";
import type { DocumentStatus } from "../types";

const MAP: Record<DocumentStatus, { label: string; className: string }> = {
  uploaded: { label: "Đã tải lên", className: "bg-slate-100 text-slate-700" },
  parsing: { label: "Đang đọc", className: "bg-sky-100 text-sky-800" },
  embedding: { label: "Đang xử lý", className: "bg-indigo-100 text-indigo-800" },
  ready: { label: "Sẵn sàng", className: "bg-emerald-100 text-emerald-800" },
  failed: { label: "Lỗi", className: "bg-red-100 text-red-800" },
};

export function StatusBadge({ status }: { status: DocumentStatus }) {
  const s = MAP[status];
  return (
    <Badge variant="secondary" className={s.className} data-status={status}>
      {s.label}
    </Badge>
  );
}

