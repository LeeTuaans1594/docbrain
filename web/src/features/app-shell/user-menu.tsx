import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/server/dal/session";
import { signOutAction } from "@/features/auth/actions";

/** Reads the session (request-time) → must be rendered inside <Suspense>. */
export async function UserMenu() {
  const user = await getCurrentUser();
  if (!user) return null;
  const initial = (user.email || "?").charAt(0).toUpperCase();
  return (
    <div className="flex items-center gap-2">
      <span
        className="flex size-8 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground"
        aria-hidden
      >
        {initial}
      </span>
      <span className="hidden max-w-48 truncate text-sm sm:inline" data-testid="user-email">
        {user.email}
      </span>
      <form action={signOutAction}>
        <Button type="submit" variant="ghost" size="icon-sm" aria-label="Đăng xuất" title="Đăng xuất">
          <LogOut />
        </Button>
      </form>
    </div>
  );
}

