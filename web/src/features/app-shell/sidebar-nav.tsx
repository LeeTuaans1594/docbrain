"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Library, PanelLeftClose, PanelLeftOpen, Repeat, Settings } from "lucide-react";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/app", label: "Bảng điều khiển", icon: LayoutDashboard, exact: true },
  { href: "/app/documents", label: "Thư viện", icon: Library },
  { href: "/app/review", label: "Ôn tập", icon: Repeat },
  { href: "/app/settings", label: "Cài đặt", icon: Settings },
];

export function SidebarNav({ horizontal = false }: { horizontal?: boolean }) {
  const pathname = usePathname();
  if (horizontal) {
    return (
      <nav aria-label="Điều hướng chính" className="flex gap-1 overflow-x-auto px-2 py-1">
        {ITEMS.map((it) => {
          const active = it.exact ? pathname === it.href : pathname.startsWith(it.href);
          return (
            <Link
              key={it.href}
              href={it.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2 rounded-md px-3 py-2 text-sm whitespace-nowrap",
                active
                  ? "bg-primary/10 font-medium text-primary"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <it.icon className="size-4 shrink-0" aria-hidden />
              <span>{it.label}</span>
            </Link>
          );
        })}
      </nav>
    );
  }

  return <DesktopSidebar pathname={pathname} />;
}

function DesktopSidebar({ pathname }: { pathname: string }) {
  const isDocWorkspace = /^\/app\/documents\/[^/]+/.test(pathname);
  const [manualCollapsed, setManualCollapsed] = useState<boolean | null>(null);
  const collapsed = manualCollapsed ?? isDocWorkspace;

  return (
    <aside
      data-testid="app-sidebar"
      className={cn(
        "hidden shrink-0 flex-col border-r bg-background transition-[width] duration-200 md:flex",
        collapsed ? "w-14" : "w-48",
      )}
    >
      <div className={cn("flex h-14 items-center border-b", collapsed ? "justify-center px-2" : "px-4")}>
        {collapsed ? (
          <Link
            href="/app"
            aria-label="DocBrain"
            className="flex size-8 items-center justify-center rounded-md bg-primary/10 font-bold text-primary"
          >
            D
          </Link>
        ) : (
          <Logo href="/app" />
        )}
      </div>
      <nav aria-label="Điều hướng chính" className="flex flex-1 flex-col gap-1 p-2">
        {ITEMS.map((it) => {
          const active = it.exact ? pathname === it.href : pathname.startsWith(it.href);
          return (
            <Link
              key={it.href}
              href={it.href}
              title={it.label}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-md py-2 text-sm whitespace-nowrap transition-colors",
                collapsed ? "justify-center px-2" : "px-3",
                active
                  ? "bg-primary/10 font-medium text-primary"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <it.icon className="size-4 shrink-0" aria-hidden />
              <span className={cn(collapsed && "sr-only")}>{it.label}</span>
            </Link>
          );
        })}
      </nav>
      <div className="border-t p-2">
        <button
          type="button"
          data-testid="sidebar-collapse-toggle"
          onClick={() => setManualCollapsed(!collapsed)}
          title={collapsed ? "Mở rộng thanh điều hướng" : "Thu gọn thanh điều hướng"}
          className={cn(
            "flex w-full items-center gap-2 rounded-md py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground",
            collapsed ? "justify-center px-2" : "px-3",
          )}
        >
          {collapsed ? <PanelLeftOpen className="size-4 shrink-0" /> : <PanelLeftClose className="size-4 shrink-0" />}
          <span className={cn(collapsed && "sr-only")}>Thu gọn</span>
        </button>
      </div>
    </aside>
  );
}


