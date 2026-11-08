"use client";

export default function ErrorPage({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <div className="py-20 text-center" role="alert">
      <h1 className="text-2xl font-bold">Đã có lỗi xảy ra</h1>
      <p className="mt-2 text-muted-foreground">Mã lỗi: {error.digest ?? "không rõ"}</p>
      <button onClick={() => retry()} className="mt-4 text-primary hover:underline">
        Thử lại
      </button>
    </div>
  );
}
