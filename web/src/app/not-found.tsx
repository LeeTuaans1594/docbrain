import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-20 text-center">
      <h1 className="text-2xl font-bold">Không tìm thấy trang</h1>
      <p className="mt-2 text-muted-foreground">Tài liệu không tồn tại hoặc bạn không có quyền xem.</p>
      <Link href="/app/documents" className="mt-4 inline-block text-primary hover:underline">
        Về thư viện
      </Link>
    </div>
  );
}

