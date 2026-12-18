"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { deleteDocumentAction } from "../actions";

export function DeleteDocumentButton({
  id,
  title,
  redirectTo,
  showLabel = false,
}: {
  id: string;
  title: string;
  redirectTo?: string;
  showLabel?: boolean;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  if (confirming) {
    return (
      <div className="inline-flex items-center gap-1" data-testid="delete-doc-confirm-bar">
        <Button
          type="button"
          variant="destructive"
          size="xs"
          disabled={pending}
          data-testid="delete-doc-confirm"
          aria-label={`Xác nhận xóa ${title}`}
          onClick={() => {
            startTransition(async () => {
              const res = await deleteDocumentAction(id);
              if (res.ok) {
                toast.success("Đã xóa tài liệu");
                setConfirming(false);
                if (redirectTo) router.push(redirectTo);
              } else {
                toast.error("Không xóa được tài liệu, hãy thử lại");
              }
            });
          }}
        >
          {pending ? <Loader2 className="size-3 animate-spin" /> : <Check className="size-3" />}
          <span>Xóa</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={pending}
          data-testid="delete-doc-cancel"
          aria-label="Hủy xóa"
          onClick={() => setConfirming(false)}
        >
          <X className="size-3" />
        </Button>
      </div>
    );
  }

  return (
    <Button
      type="button"
      variant={showLabel ? "outline" : "ghost"}
      size={showLabel ? "sm" : "icon-sm"}
      aria-label={`Xóa ${title}`}
      title={`Xóa ${title}`}
      data-testid="delete-doc-trigger"
      disabled={pending}
      onClick={() => setConfirming(true)}
    >
      <Trash2 className="size-3.5" />
      {showLabel && <span>Xóa tài liệu</span>}
    </Button>
  );
}
