import { Suspense } from "react";
import { connection } from "next/server";
import { Settings } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/server/dal/session";
import { SettingsPanel } from "@/features/settings/components/settings-panel";

export default function SettingsPage() {
  return (
    <div className="space-y-6" data-testid="settings-page">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold">
          <Settings className="size-6 text-primary" aria-hidden /> Cài đặt tài khoản
        </h1>
        <p className="text-sm text-muted-foreground">
          Quản lý thông tin hồ sơ, bảo mật mật khẩu và dữ liệu học tập cá nhân của bạn.
        </p>
      </div>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <SettingsContent />
      </Suspense>
    </div>
  );
}

async function SettingsContent() {
  await connection();
  const user = await requireUser();
  return <SettingsPanel email={user.email} userId={user.id} />;
}

