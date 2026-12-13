import { connection } from "next/server";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/server/dal/session";
import { signOutAction } from "@/features/auth/actions";

/** Reads the session (request-time) -> calls connection() inside <Suspense>. */
export async function UserMenu() {
  await connection();
  const user = await getCurrentUser();
  if (!user) return null;
  const initial = (user.email || "?").charAt(0).toUpperCase();
  return (
    <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
      <span
        className="hidden size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground shadow-2xs sm:flex"
        aria-hidden
      >
        {initial}
      </span>
      <span className="hidden max-w-44 truncate text-xs font-medium text-foreground/90 sm:inline" data-testid="user-email">
        {user.email}
      </span>
      <form action={signOutAction}>
        <Button type="submit" variant="ghost" size="icon-sm" aria-label="Đăng xuất" title="Đăng xuất">
          <LogOut className="size-4" />
        </Button>
      </form>
    </div>
  );
}
