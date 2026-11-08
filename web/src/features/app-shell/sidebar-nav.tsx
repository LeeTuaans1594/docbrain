"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Library, Repeat } from "lucide-react";
import { cn } from "@/lib/utils";

const ITEMS = [
  { href: "/app", label: "Bảng điều khiển", icon: LayoutDashboard, exact: true },
  { href: "/app/documents", label: "Thư viện", icon: Library },
  { href: "/app/review", label: "Ôn tập", icon: Repeat, soon: true },
];

export function SidebarNav({ horizontal = false }: { horizontal?: boolean }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Điều hướng chính" className={cn(horizontal ? "flex gap-1 overflow-x-auto px-2 py-1" : "flex flex-col gap-1 p-3")}>
      {ITEMS.map((it) => {
        const active = it.exact ? pathname === it.href : pathname.startsWith(it.href);
        const cls = cn(
          "flex items-center gap-2 rounded-md px-3 py-2 text-sm whitespace-nowrap",
          active ? "bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground",
          it.soon && "pointer-events-none opacity-50",
        );
        return it.soon ? (
          <span key={it.href} className={cls} aria-disabled>
            <it.icon className="size-4" aria-hidden /> {it.label}
            <span className="ml-auto text-[10px] uppercase">sắp có</span>
          </span>
        ) : (
          <Link key={it.href} href={it.href} className={cls} aria-current={active ? "page" : undefined}>
            <it.icon className="size-4" aria-hidden /> {it.label}
          </Link>
        );
      })}
    </nav>
  );
}

