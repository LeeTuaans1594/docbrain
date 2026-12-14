"use client";

import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";

const STORAGE_KEY = "docbrain-theme";

/** Simple 1-click Light (Warm Paper) / Dark (Midnight Obsidian) mode toggle. */
export function ThemeToggle({ testId = "theme-toggle" }: { testId?: string }) {
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    const isDark = saved === "dark" || document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", isDark);
    document.documentElement.removeAttribute("data-theme");
    if (saved && saved !== "dark" && saved !== "light") {
      window.localStorage.setItem(STORAGE_KEY, "light");
    }
    const timer = window.setTimeout(() => setDark(isDark), 0);
    return () => window.clearTimeout(timer);
  }, []);

  function toggle() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    document.documentElement.removeAttribute("data-theme");
    window.localStorage.setItem(STORAGE_KEY, next ? "dark" : "light");
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="icon-sm"
      onClick={toggle}
      data-testid={testId}
      aria-label={dark ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối"}
      title={dark ? "Giao diện sáng (Giấy ấm)" : "Giao diện tối (Đêm sâu)"}
      className="border-border/80 bg-card/90 shadow-2xs"
    >
      {dark ? <Sun className="size-4 text-amber-300" /> : <Moon className="size-4" />}
    </Button>
  );
}
