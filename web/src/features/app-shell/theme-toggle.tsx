"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Moon, Palette, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

export type StudioThemeId = "paper" | "sage" | "nordic" | "dark";

const STORAGE_KEY = "docbrain-theme";
const DAY_STORAGE_KEY = "docbrain-day-theme";
const THEME_EVENT = "docbrain-theme-change";

export const STUDIO_THEMES: {
  id: StudioThemeId;
  name: string;
  shortName: string;
  hint: string;
  canvasHex: string;
  cardHex: string;
  accentHex: string;
}[] = [
  {
    id: "paper",
    name: "Giấy ấm học thuật",
    shortName: "Giấy ấm",
    hint: "Mặc định · Dịu mắt khi đọc giáo trình dài",
    canvasHex: "#F4EFE6",
    cardHex: "#FFFDF9",
    accentHex: "#3D369E",
  },
  {
    id: "sage",
    name: "Xanh ngọc tập trung",
    shortName: "Xanh ngọc",
    hint: "Thư giãn thị giác khi ôn thi & luyện SM-2",
    canvasHex: "#EBF2ED",
    cardHex: "#FAFDFB",
    accentHex: "#0F6A5E",
  },
  {
    id: "nordic",
    name: "Xanh lam hiện đại",
    shortName: "Xanh lam",
    hint: "Sắc nét ban ngày cho code, toán & đối chiếu",
    canvasHex: "#EDF2F8",
    cardHex: "#FFFFFF",
    accentHex: "#3546B8",
  },
  {
    id: "dark",
    name: "Đêm sâu dịu mắt",
    shortName: "Đêm sâu",
    hint: "Chống lóa khi học buổi tối thiếu sáng",
    canvasHex: "#0F131D",
    cardHex: "#171C29",
    accentHex: "#8B95FF",
  },
];

function normalizeTheme(raw: string | null): StudioThemeId {
  if (raw === "sage" || raw === "nordic" || raw === "dark" || raw === "paper") return raw;
  if (raw === "light") return "paper";
  return "paper";
}

export function applyStudioTheme(next: StudioThemeId) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-theme", next);
  document.documentElement.classList.toggle("dark", next === "dark");
  window.localStorage.setItem(STORAGE_KEY, next);
  if (next !== "dark") {
    window.localStorage.setItem(DAY_STORAGE_KEY, next);
  }
  window.dispatchEvent(new CustomEvent<StudioThemeId>(THEME_EVENT, { detail: next }));
}

export function useStudioTheme() {
  const [theme, setTheme] = useState<StudioThemeId>("paper");

  useEffect(() => {
    const sync = () => {
      const current = normalizeTheme(
        document.documentElement.getAttribute("data-theme") ?? window.localStorage.getItem(STORAGE_KEY),
      );
      setTheme(current);
    };
    sync();
    const onCustom = (e: Event) => setTheme((e as CustomEvent<StudioThemeId>).detail);
    window.addEventListener(THEME_EVENT, onCustom);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(THEME_EVENT, onCustom);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const toggleDayNight = () => {
    if (theme === "dark") {
      const savedDay = normalizeTheme(window.localStorage.getItem(DAY_STORAGE_KEY));
      applyStudioTheme(savedDay === "dark" ? "paper" : savedDay);
    } else {
      applyStudioTheme("dark");
    }
  };

  return { theme, setStudioTheme: applyStudioTheme, toggleDayNight };
}

/**
 * Compact 2026 Studio Theme Switcher in Header:
 * - Left segment opens the 4-palette cognitive theme picker (`paper` / `sage` / `nordic` / `dark`)
 * - Right button (`data-testid="theme-toggle"`) toggles Day <-> Night in 1 click
 */
export function ThemeToggle() {
  const { theme, setStudioTheme, toggleDayNight } = useStudioTheme();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const activeMeta = STUDIO_THEMES.find((t) => t.id === theme) ?? STUDIO_THEMES[0];
  const isDark = theme === "dark";

  return (
    <div className="relative flex items-center" ref={wrapRef}>
      <div className="inline-flex items-center rounded-lg border border-border/80 bg-card/90 p-0.5 shadow-2xs">
        <button
          type="button"
          data-testid="theme-palette-trigger"
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-label="Chọn bảng màu không gian học"
          title={`Chủ đề hiện tại: ${activeMeta.name}`}
          onClick={() => setOpen((v) => !v)}
          className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-foreground transition-colors hover:bg-muted"
        >
          <span
            aria-hidden
            className="size-3 shrink-0 rounded-full ring-1 ring-black/15 dark:ring-white/25"
            style={{
              background: `linear-gradient(135deg, ${activeMeta.canvasHex} 50%, ${activeMeta.accentHex} 50%)`,
            }}
          />
          <span className="hidden sm:inline">{activeMeta.shortName}</span>
          <Palette className="size-3.5 text-muted-foreground sm:hidden" aria-hidden />
        </button>

        <span aria-hidden className="mx-0.5 h-4 w-px bg-border/80" />

        <button
          type="button"
          onClick={toggleDayNight}
          data-testid="theme-toggle"
          aria-label={isDark ? "Chuyển sang giao diện ban ngày" : "Chuyển sang giao diện ban đêm"}
          title={isDark ? "Chuyển về chủ đề ban ngày" : "Bật chủ đề Đêm sâu dịu mắt"}
          className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          {isDark ? <Sun className="size-3.5 text-amber-300" /> : <Moon className="size-3.5" />}
        </button>
      </div>

      {open && (
        <div
          role="listbox"
          aria-label="Bảng màu không gian học DocBrain"
          data-testid="theme-palette-popover"
          className="absolute right-0 top-10 z-50 w-72 space-y-1.5 rounded-2xl border border-border bg-popover p-2.5 text-popover-foreground shadow-xl"
        >
          <p className="px-2 pt-0.5 text-[11px] font-semibold tracking-wide text-muted-foreground">
            Chủ đề không gian học tập
          </p>
          {STUDIO_THEMES.map((t) => {
            const selected = t.id === theme;
            return (
              <button
                key={t.id}
                type="button"
                role="option"
                aria-selected={selected}
                data-testid={`theme-option-${t.id}`}
                onClick={() => {
                  setStudioTheme(t.id);
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center gap-3 rounded-xl border px-2.5 py-2 text-left transition-colors",
                  selected
                    ? "border-primary/45 bg-accent/65 text-accent-foreground"
                    : "border-transparent hover:bg-muted/70",
                )}
              >
                <span
                  aria-hidden
                  className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-black/10 shadow-2xs dark:border-white/15"
                  style={{ backgroundColor: t.canvasHex }}
                >
                  <span
                    className="size-3.5 rounded-full"
                    style={{ backgroundColor: t.accentHex }}
                  />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold text-foreground">{t.name}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">{t.hint}</span>
                </span>
                {selected && <Check className="size-4 shrink-0 text-primary" aria-hidden />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Full visual 4-card theme gallery for `/app/settings`. */
export function ThemeGallerySelector() {
  const { theme, setStudioTheme } = useStudioTheme();
  return (
    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4" data-testid="settings-theme-gallery">
      {STUDIO_THEMES.map((t) => {
        const selected = t.id === theme;
        return (
          <button
            key={t.id}
            type="button"
            data-testid={`settings-theme-${t.id}`}
            onClick={() => setStudioTheme(t.id)}
            className={cn(
              "flex flex-col justify-between gap-3 rounded-xl border p-3.5 text-left transition-all",
              selected
                ? "border-primary bg-accent/45 ring-2 ring-primary/25"
                : "border-border bg-background/60 hover:border-primary/40 hover:bg-muted/40",
            )}
          >
            <div
              aria-hidden
              className="flex h-12 w-full items-end justify-between rounded-lg border border-black/10 p-2 dark:border-white/15"
              style={{ backgroundColor: t.canvasHex }}
            >
              <span
                className="h-6 w-2/3 rounded border border-black/8 shadow-2xs"
                style={{ backgroundColor: t.cardHex }}
              />
              <span className="size-4 rounded-full" style={{ backgroundColor: t.accentHex }} />
            </div>
            <div className="space-y-0.5">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold text-foreground">{t.name}</span>
                {selected && <Check className="size-3.5 shrink-0 text-primary" aria-hidden />}
              </div>
              <p className="text-[11px] leading-snug text-muted-foreground">{t.hint}</p>
            </div>
          </button>
        );
      })}
    </div>
  );
}
