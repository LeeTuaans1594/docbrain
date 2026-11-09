"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  BookOpenText,
  FileText,
  GitBranch,
  HelpCircle,
  Layers,
  LayoutDashboard,
  Library,
  MessageCircleQuestion,
  PanelLeftClose,
  PanelLeftOpen,
  Repeat,
  Settings,
  Tags,
} from "lucide-react";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/utils";
import { DOCUMENT_CATEGORIES } from "@/features/classification/classifier";
import { setWorkspaceTab, useWorkspaceState, type WorkspaceTab } from "@/features/study/workspace-state";

const GLOBAL_ITEMS = [
  { href: "/app", label: "Bảng điều khiển", icon: LayoutDashboard, exact: true },
  { href: "/app/documents", label: "Thư viện tài liệu", icon: Library, exact: true },
  { href: "/app/review", label: "Ôn tập SM-2", icon: Repeat },
  { href: "/app/settings", label: "Cài đặt", icon: Settings },
];

const DOC_TOOL_ITEMS: { id: WorkspaceTab; label: string; badge?: string; icon: typeof MessageCircleQuestion }[] = [
  { id: "chat", label: "Hỏi đáp & Đối chiếu", badge: "RAG", icon: MessageCircleQuestion },
  { id: "reader", label: "Đọc toàn màn hình", icon: BookOpenText },
  { id: "summary", label: "Tóm tắt 3 cấp độ", icon: FileText },
  { id: "quiz", label: "Trắc nghiệm (Quiz)", icon: HelpCircle },
  { id: "flashcards", label: "Thẻ ghi nhớ (SM-2)", icon: Layers },
  { id: "glossary", label: "Từ điển thuật ngữ", icon: BookOpen },
  { id: "mindmap", label: "Sơ đồ tư duy", icon: GitBranch },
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
        "hidden shrink-0 flex-col border-r bg-card/60 transition-[width] duration-200 md:flex",
        collapsed ? "w-14" : "w-60",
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

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-2.5">
        {/* Section 1: Không gian chung */}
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

        {/* Section 2: Phòng học tài liệu (hiển thị khi đang mở 1 tài liệu) */}
        {isDocWorkspace && (
          <nav
            aria-label="Công cụ phân tích tài liệu"
            data-testid="sidebar-doc-tools"
            className="flex flex-col gap-0.5 border-t pt-3"
          >
            {!collapsed && (
              <p className="mb-1 px-2.5 text-[11px] font-semibold tracking-wider text-primary">
                Công cụ tài liệu
              </p>
            )}
            {DOC_TOOL_ITEMS.map((tool) => {
              const active = activeTab === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  title={tool.label}
                  data-testid={`sidebar-tool-${tool.id}`}
                  aria-current={active ? "true" : undefined}
                  onClick={() => setWorkspaceTab(tool.id)}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-lg py-2 text-left text-[13.5px] whitespace-nowrap transition-colors",
                    collapsed ? "justify-center px-2" : "px-2.5",
                    active
                      ? "bg-primary text-primary-foreground font-medium shadow-2xs"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <tool.icon className="size-4 shrink-0" aria-hidden />
                  <span className={cn("min-w-0 flex-1 truncate", collapsed && "sr-only")}>{tool.label}</span>
                  {!collapsed && tool.badge && (
                    <span
                      className={cn(
                        "rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold",
                        active ? "bg-primary-foreground/20 text-primary-foreground" : "bg-primary/10 text-primary",
                      )}
                    >
                      {tool.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        )}

        {/* Section 3: Nhãn chủ đề AI (ML04) */}
        {!collapsed && (
          <nav
            aria-label="Nhãn chủ đề AI"
            data-testid="sidebar-topic-tags"
            className="flex flex-col gap-0.5 border-t pt-3"
          >
            <p className="mb-1 flex items-center gap-1.5 px-2.5 text-[11px] font-semibold tracking-wider text-muted-foreground/80">
              <Tags className="size-3 text-primary" aria-hidden />
              <span>Nhãn chủ đề AI</span>
            </p>
            {DOCUMENT_CATEGORIES.map((meta) => {
              return (
                <Link
                  key={meta.id}
                  href={`/app/documents?cat=${meta.id}`}
                  data-testid={`sidebar-cat-${meta.id}`}
                  title={meta.description}
                  className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <span aria-hidden className="text-sm leading-none">
                    {meta.icon}
                  </span>
                  <span className="truncate">{meta.shortLabel}</span>
                </Link>
              );
            })}
          </nav>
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
