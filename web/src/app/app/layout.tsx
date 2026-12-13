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
        <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border/75 bg-background/85 px-3 backdrop-blur-md sm:gap-3 sm:px-6">
          <div className="shrink-0 md:hidden">
            <Logo href="/app" />
          </div>
          <div className="ml-auto flex min-w-0 items-center gap-1.5 sm:gap-2">
            <Suspense fallback={null}>
              <ModeBadge />
            </Suspense>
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
