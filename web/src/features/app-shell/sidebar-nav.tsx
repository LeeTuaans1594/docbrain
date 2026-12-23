"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Columns3,
  FileText,
  GitBranch,
  HelpCircle,
  Layers,
  LayoutDashboard,
  Library,
  Lightbulb,
  MessageCircleQuestion,
  PanelLeftClose,
  PanelLeftOpen,
  Repeat,
  Settings,
} from "lucide-react";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/utils";
import { setWorkspaceTab, useWorkspaceState, type WorkspaceTab } from "@/features/study/workspace-state";

const GLOBAL_ITEMS = [
  { href: "/app", label: "Bảng điều khiển", mobileLabel: "Tổng quan", icon: LayoutDashboard, exact: true },
  { href: "/app/documents", label: "Thư viện tài liệu", mobileLabel: "Thư viện", icon: Library, exact: true },
  { href: "/app/compare", label: "So sánh tài liệu", mobileLabel: "So sánh", icon: Columns3 },
  { href: "/app/review", label: "Ôn tập SM-2", mobileLabel: "Ôn tập", icon: Repeat },
  { href: "/app/settings", label: "Cài đặt", mobileLabel: "Cài đặt", icon: Settings },
];

export const DOC_TOOL_GROUPS: {
  groupLabel: string;
  items: { id: WorkspaceTab; testId: string; label: string; icon: typeof MessageCircleQuestion }[];
}[] = [
  {
    groupLabel: "Tra cứu",
    items: [
      { id: "chat", testId: "tab-chat", label: "Hỏi đáp & Đối chiếu", icon: MessageCircleQuestion },
    ],
  },
  {
    groupLabel: "Phân tích & Hệ thống",
    items: [
      { id: "concepts", testId: "tab-concepts", label: "Kiến thức trọng tâm", icon: Lightbulb },
      { id: "summary", testId: "tab-summary", label: "Tóm tắt 3 cấp độ", icon: FileText },
      { id: "mindmap", testId: "tab-mindmap", label: "Sơ đồ tư duy", icon: GitBranch },
    ],
  },
  {
    groupLabel: "Luyện tập & Ghi nhớ",
    items: [
      { id: "quiz", testId: "tab-quiz", label: "Giải đề & Trắc nghiệm", icon: HelpCircle },
      { id: "flashcards", testId: "tab-flashcards", label: "Thẻ nhớ SM-2", icon: Layers },
    ],
  },
];

export function SidebarNav({ horizontal = false }: { horizontal?: boolean }) {
  const pathname = usePathname();
  if (horizontal) {
    return (
      <nav aria-label="Điều hướng chính" className="grid grid-cols-5 gap-1 bg-sidebar/75 px-2 py-1.5">
        {GLOBAL_ITEMS.map((it) => {
          const active = it.exact ? pathname === it.href : pathname.startsWith(it.href);
          return (
            <Link
              key={it.href}
              href={it.href}
              aria-label={it.label}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-11 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[11px] leading-tight transition-colors",
                active
                  ? "bg-card font-semibold text-primary shadow-2xs ring-1 ring-border/80"
                  : "font-medium text-muted-foreground hover:bg-card/60 hover:text-foreground",
              )}
            >
              <it.icon className="size-4 shrink-0" aria-hidden />
              <span className="max-w-full truncate">{it.mobileLabel}</span>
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
  const [collapsed, setCollapsed] = useState(false);
  const { tab: activeTab } = useWorkspaceState();

  return (
    <aside
      data-testid="app-sidebar"
      className={cn(
        "hidden shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground transition-[width] duration-200 md:flex",
        collapsed ? "w-15" : "w-[240px]",
      )}
    >
      <div
        className={cn(
          "flex h-14 items-center border-b border-sidebar-border/80",
          collapsed ? "justify-center px-2" : "px-4",
        )}
      >
        {collapsed ? (
          <Link
            href="/app"
            aria-label="DocBrain"
            className="flex size-8 items-center justify-center rounded-lg bg-primary font-bold text-primary-foreground shadow-2xs"
          >
            D
          </Link>
        ) : (
          <Logo href="/app" />
        )}
      </div>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-2.5">
        {/* Không gian chung */}
        <nav aria-label="Điều hướng chính" className="flex flex-col gap-0.5">
          {!collapsed && (
            <p className="mb-1 px-2.5 text-[11px] font-semibold tracking-wider text-muted-foreground">
              Không gian chung
            </p>
          )}
          {GLOBAL_ITEMS.map((it) => {
            const active = it.exact ? pathname === it.href : pathname.startsWith(it.href);
            return (
              <Link
                key={it.href}
                href={it.href}
                title={it.label}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-9 items-center gap-2.5 rounded-xl py-2 text-[13.5px] whitespace-nowrap transition-all",
                  collapsed ? "justify-center px-2" : "px-3",
                  active
                    ? "bg-card font-semibold text-primary shadow-2xs ring-1 ring-sidebar-border dark:bg-[#1D2340] dark:text-[#C7CEFF] dark:shadow-none dark:ring-[#8B95FF]/25"
                    : "text-muted-foreground hover:bg-sidebar-accent/70 hover:text-sidebar-foreground",
                )}
              >
                <it.icon className="size-4 shrink-0" aria-hidden />
                <span className={cn(collapsed && "sr-only")}>{it.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Các phân khu chức năng của tài liệu */}
        {isDocWorkspace && (
          <div data-testid="sidebar-doc-tools" className="flex flex-col gap-3.5 border-t border-sidebar-border pt-3">
            {DOC_TOOL_GROUPS.map((group) => (
              <nav key={group.groupLabel} aria-label={group.groupLabel} className="flex flex-col gap-0.5">
                {!collapsed && (
                  <p className="mb-1 px-2.5 text-[11px] font-semibold tracking-wider text-primary">
                    {group.groupLabel}
                  </p>
                )}
                {group.items.map((tool) => {
                  const active = activeTab === tool.id;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      title={tool.label}
                      data-testid={tool.testId}
                      onClick={() => setWorkspaceTab(tool.id)}
                      className={cn(
                        "flex min-h-9 w-full items-center gap-2.5 rounded-xl py-2 text-left text-[13.5px] whitespace-nowrap transition-all",
                        collapsed ? "justify-center px-2" : "px-3",
                        active
                          ? "bg-primary font-medium text-primary-foreground shadow-xs dark:bg-[#23294A] dark:text-[#D5DBFF] dark:shadow-none dark:ring-1 dark:ring-[#8B95FF]/35"
                          : "text-muted-foreground hover:bg-sidebar-accent/70 hover:text-sidebar-foreground",
                      )}
                    >
                      <tool.icon className="size-4 shrink-0" aria-hidden />
                      <span className={cn("min-w-0 flex-1 truncate", collapsed && "sr-only")}>{tool.label}</span>
                    </button>
                  );
                })}
              </nav>
            ))}
          </div>
        )}
      </div>

      <div className="border-t border-sidebar-border p-2">
        <button
          type="button"
          data-testid="sidebar-collapse-toggle"
          onClick={() => setCollapsed(!collapsed)}
          title={collapsed ? "Mở rộng thanh điều hướng" : "Thu gọn thanh điều hướng"}
          className={cn(
            "flex min-h-8 w-full items-center gap-2 rounded-lg py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent/70 hover:text-sidebar-foreground",
            collapsed ? "justify-center px-2" : "px-3",
          )}
        >
          {collapsed ? <PanelLeftOpen className="size-4 shrink-0" /> : <PanelLeftClose className="size-4 shrink-0" />}
          <span className={cn(collapsed && "sr-only")}>Thu gọn thanh bên</span>
        </button>
      </div>
    </aside>
  );
}
