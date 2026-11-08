"use client";

import { useTransition } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { deleteDocumentAction } from "../actions";

export function DeleteDocumentButton({ id, title }: { id: string; title: string }) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={`Xóa ${title}`}
      disabled={pending}
      onClick={() => {
        if (!confirm(`Xóa tài liệu "${title}"?`)) return;
        startTransition(async () => {
          const res = await deleteDocumentAction(id);
          if (res.ok) toast.success("Đã xóa tài liệu");
          else toast.error("Không xóa được tài liệu, hãy thử lại");
        });
      }}
    >
      <Trash2 />
    </Button>
  );
}
