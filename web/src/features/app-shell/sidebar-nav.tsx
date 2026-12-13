"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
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
  { href: "/app", label: "Bảng điều khiển", icon: LayoutDashboard, exact: true },
  { href: "/app/documents", label: "Thư viện tài liệu", icon: Library, exact: true },
  { href: "/app/compare", label: "So sánh tài liệu", icon: Columns3 },
  { href: "/app/review", label: "Ôn tập SM-2", icon: Repeat },
  { href: "/app/settings", label: "Cài đặt", icon: Settings },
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
      { id: "concepts", testId: "tab-concepts", label: "Điều cần nắm", icon: Lightbulb },
      { id: "summary", testId: "tab-summary", label: "Tóm tắt 3 cấp độ", icon: FileText },
      { id: "mindmap", testId: "tab-mindmap", label: "Sơ đồ tư duy", icon: GitBranch },
      { id: "glossary", testId: "tab-glossary", label: "Từ điển thuật ngữ", icon: BookOpen },
    ],
  },
  {
    groupLabel: "Luyện tập & Ghi nhớ",
    items: [
      { id: "quiz", testId: "tab-quiz", label: "Trắc nghiệm (Quiz)", icon: HelpCircle },
      { id: "flashcards", testId: "tab-flashcards", label: "Thẻ ghi nhớ (Flashcard)", icon: Layers },
    ],
  },
];

export function SidebarNav({ horizontal = false }: { horizontal?: boolean }) {
  const pathname = usePathname();
  if (horizontal) {
    return (
      <nav aria-label="Điều hướng chính" className="flex gap-1 overflow-x-auto px-2 py-1">
        {GLOBAL_ITEMS.map((it) => {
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
  const [collapsed, setCollapsed] = useState(false);
  const { tab: activeTab } = useWorkspaceState();

  return (
    <aside
      data-testid="app-sidebar"
      className={cn(
        "hidden shrink-0 flex-col border-r border-border/70 bg-sidebar transition-[width] duration-200 md:flex",
        collapsed ? "w-14" : "w-[236px]",
      )}
    >
      <div className={cn("flex h-14 items-center border-b border-border/70", collapsed ? "justify-center px-2" : "px-4")}>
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

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-2.5">
        {/* Không gian chung */}
        <nav aria-label="Điều hướng chính" className="flex flex-col gap-0.5">
          {!collapsed && (
            <p className="mb-1 px-2.5 text-[11px] font-semibold tracking-wider text-muted-foreground/80">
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
                  "flex items-center gap-2.5 rounded-lg py-2 text-[13.5px] whitespace-nowrap transition-colors",
                  collapsed ? "justify-center px-2" : "px-2.5",
                  active
                    ? "bg-primary/10 font-semibold text-primary"
                    : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <it.icon className="size-4 shrink-0" aria-hidden />
                <span className={cn(collapsed && "sr-only")}>{it.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Các phân khu chức năng của tài liệu (hiển thị khi mở 1 tài liệu) */}
        {isDocWorkspace && (
          <div data-testid="sidebar-doc-tools" className="flex flex-col gap-3.5 border-t pt-3">
            {DOC_TOOL_GROUPS.map((group) => (
              <nav
                key={group.groupLabel}
                aria-label={group.groupLabel}
                className="flex flex-col gap-0.5"
              >
                {!collapsed && (
                  <p className="mb-1 px-2.5 text-[11px] font-semibold tracking-wider text-primary/85">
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
                        "flex w-full items-center gap-2.5 rounded-lg py-2 text-left text-[13.5px] whitespace-nowrap transition-colors",
                        collapsed ? "justify-center px-2" : "px-2.5",
                        active
                          ? "bg-primary font-medium text-primary-foreground shadow-2xs"
                          : "text-muted-foreground hover:bg-muted hover:text-foreground",
                      )}
                    >
                      <tool.icon className="size-4 shrink-0" aria-hidden />
                      <span className={cn("min-w-0 flex-1 truncate", collapsed && "sr-only")}>
                        {tool.label}
                      </span>
                    </button>
                  );
                })}
              </nav>
            ))}
          </div>
        )}
      </div>

      <div className="border-t p-2">
        <button
          type="button"
          data-testid="sidebar-collapse-toggle"
          onClick={() => setCollapsed(!collapsed)}
          title={collapsed ? "Mở rộng thanh điều hướng" : "Thu gọn thanh điều hướng"}
          className={cn(
            "flex w-full items-center gap-2 rounded-md py-1.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground",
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
