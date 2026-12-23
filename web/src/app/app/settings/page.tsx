import { Suspense } from "react";
import { connection } from "next/server";
import { Settings } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { requireUser } from "@/server/dal/session";
import { getAiOperatingModeStatus, getPersonalGeminiKeyStatus } from "@/features/auth/byok-actions";
import { SettingsPanel } from "@/features/settings/components/settings-panel";

export default function SettingsPage() {
  return (
    <div className="space-y-6" data-testid="settings-page">
      <div>
        <h1 className="flex items-center gap-2 font-serif text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
          <Settings className="size-6 text-primary" aria-hidden /> Cài đặt tài khoản &amp; Trí tuệ AI
        </h1>
        <p className="text-sm text-muted-foreground">
          Quản lý chế độ tự chủ AI không phụ thuộc token, khóa Gemini cá nhân miễn phí (BYOK), mật khẩu và dữ liệu học tập.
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
  const [user, byok, aiMode] = await Promise.all([
    requireUser(),
    getPersonalGeminiKeyStatus(),
    getAiOperatingModeStatus(),
  ]);
  return <SettingsPanel email={user.email} userId={user.id} initialByok={byok} initialAiMode={aiMode} />;
}

