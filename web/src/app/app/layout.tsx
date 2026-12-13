import { Suspense } from "react";
import { Logo } from "@/components/logo";
import { ModeBadge } from "@/components/mode-badge";
import { SidebarNav } from "@/features/app-shell/sidebar-nav";
import { ThemeToggle } from "@/features/app-shell/theme-toggle";
import { UserMenu } from "@/features/app-shell/user-menu";

/** Authenticated 2026 App Shell: crisp sidebar + translucent topbar + generous canvas. */
export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <Suspense fallback={<aside className="hidden w-[236px] shrink-0 border-r border-border/70 bg-sidebar md:flex" />}>
        <SidebarNav />
      </Suspense>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border/70 bg-background/80 px-4 backdrop-blur-md sm:px-6">
          <div className="md:hidden">
            <Logo href="/app" />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <ModeBadge />
            <ThemeToggle />
            <Suspense fallback={<div className="h-8 w-28 animate-pulse rounded-lg bg-muted" />}>
              <UserMenu />
            </Suspense>
          </div>
        </header>
        <div className="border-b border-border/70 bg-background md:hidden">
          <Suspense fallback={<div className="h-10" />}>
            <SidebarNav horizontal />
          </Suspense>
        </div>
        <main className="mx-auto w-full max-w-[1520px] flex-1 px-4 py-6 sm:px-6">{children}</main>
      </div>
    </div>
  );
}
