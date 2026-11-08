import { Suspense } from "react";
import { Logo } from "@/components/logo";
import { ModeBadge } from "@/components/mode-badge";
import { SidebarNav } from "@/features/app-shell/sidebar-nav";
import { ThemeToggle } from "@/features/app-shell/theme-toggle";
import { UserMenu } from "@/features/app-shell/user-menu";

/** F14: authenticated app shell (sidebar + top bar). Session-dependent UI streams in Suspense. */
export default function AppLayout({ children }: LayoutProps<"/app">) {
  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside className="hidden w-56 shrink-0 flex-col border-r bg-background md:flex">
        <div className="flex h-14 items-center border-b px-4">
          <Logo href="/app" />
        </div>
        <Suspense fallback={<div className="p-3" />}>
          <SidebarNav />
        </Suspense>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b bg-background/90 px-4 backdrop-blur">
          <div className="md:hidden">
            <Logo href="/app" />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <ModeBadge />
            <ThemeToggle />
            <Suspense fallback={<div className="h-8 w-32 animate-pulse rounded bg-muted" />}>
              <UserMenu />
            </Suspense>
          </div>
        </header>
        <div className="border-b bg-background md:hidden">
          <Suspense fallback={<div className="h-10" />}>
            <SidebarNav horizontal />
          </Suspense>
        </div>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">{children}</main>
      </div>
    </div>
  );
}

