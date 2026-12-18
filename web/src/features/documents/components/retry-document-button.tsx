"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { retryDocumentIngestAction } from "../actions";

export function RetryDocumentButton({ id }: { id: string }) {
  const router = useRouter();
  const [retrying, setRetrying] = useState(false);

  async function handleRetry() {
    setRetrying(true);
    const res = await retryDocumentIngestAction(id);
    setRetrying(false);
    if (res.ok) {
      toast.success("Đã khôi phục và kích hoạt thành công toàn bộ công cụ AI cho tài liệu!");
      router.refresh();
    } else if (res.error === "no_stored_units") {
      toast.error("Tài liệu này chưa kịp lưu nội dung văn bản. Hãy xóa và tải tệp lên lại.");
    } else {
      toast.error("Chưa thể kích hoạt lại lúc này, hãy thử lại sau ít giây.");
    }
  }

  return (
    <Button
      type="button"
      size="sm"
      disabled={retrying}
      data-testid="retry-doc-ingest-btn"
      onClick={() => void handleRetry()}
    >
      {retrying ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
      Kích hoạt lại công cụ AI
    </Button>
  );
}

