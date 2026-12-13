import { Badge } from "@/components/ui/badge";
import type { DocumentStatus } from "../types";

const MAP: Record<DocumentStatus, { label: string; className: string }> = {
  uploaded: {
    label: "Đã tải lên",
    className: "border border-border bg-muted text-muted-foreground",
  },
  parsing: {
    label: "Đang đọc",
    className: "border border-sky-500/30 bg-sky-500/12 text-sky-800 dark:text-sky-300",
  },
  embedding: {
    label: "Đang xử lý",
    className: "border border-primary/30 bg-primary/12 text-primary",
  },
  ready: {
    label: "Sẵn sàng",
    className: "border border-emerald-500/30 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300",
  },
  failed: {
    label: "Lỗi",
    className: "border border-destructive/30 bg-destructive/12 text-destructive",
  },
};

export function StatusBadge({ status }: { status: DocumentStatus }) {
  const s = MAP[status];
  return (
    <Badge variant="secondary" className={`whitespace-nowrap ${s.className}`} data-status={status}>
      {s.label}
    </Badge>
  );
}
