"use client";

import {
  BookOpen,
  LayoutDashboard,
  Moon,
  Sparkles,
  Sun,
  Upload,
} from "lucide-react";
import { useTheme } from "../context/ThemeContext";
import { useLanguage } from "../context/LanguageContext";

export type AppSidebarProps = {
  view: "upload" | "dashboard";
  canUpload: boolean;
  onNavigateUpload: () => void;
  onNavigateDashboard: () => void;
  onOpenGuide: () => void;
  dashboardReady: boolean;
};

export function AppSidebar({
  view,
  canUpload,
  onNavigateUpload,
  onNavigateDashboard,
  onOpenGuide,
  dashboardReady,
}: AppSidebarProps) {
  const { t } = useLanguage();
  const { theme, toggleTheme } = useTheme();

  const itemBase =
    "ui-btn group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors";

  const itemIdle = `${itemBase} text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-white/5 dark:hover:text-zinc-50`;
  const itemActive = `${itemBase} bg-brand-soft font-semibold text-brand dark:bg-[var(--ui-brand-soft)] dark:text-[var(--ui-brand)]`;

  return (
    <aside className="app-sidebar no-print fixed inset-y-0 left-0 z-50 hidden w-[var(--ui-sidebar-w)] flex-col border-r border-[var(--ui-line)] bg-[var(--ui-sidebar)] md:flex">
      <div className="flex items-center gap-3 border-b border-[var(--ui-line)] px-4 py-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand text-sm font-bold tracking-tight text-white shadow-sm">
          AI
        </span>
        <div className="min-w-0">
          <p className="font-display truncate text-sm font-semibold tracking-tight text-[var(--ui-ink)]">
            teamBRU
          </p>
          <p className="mt-0.5 truncate text-[11px] leading-snug text-[var(--ui-muted)]">
            {t("app.subtitle")}
          </p>
        </div>
      </div>

      <nav
        aria-label={t("app.navAria")}
        className="flex flex-1 flex-col gap-6 overflow-y-auto px-3 py-4"
      >
        <div>
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400 dark:text-zinc-500">
            {t("app.nav.menu")}
          </p>
          <div className="flex flex-col gap-1">
            <button
              type="button"
              disabled={!canUpload}
              onClick={onNavigateUpload}
              className={view === "upload" ? itemActive : itemIdle}
            >
              <Upload className="h-[18px] w-[18px] shrink-0 opacity-90" aria-hidden />
              {t("app.nav.upload")}
            </button>
            <button
              type="button"
              disabled={!dashboardReady}
              onClick={onNavigateDashboard}
              className={
                view === "dashboard"
                  ? itemActive
                  : `${itemIdle} disabled:cursor-not-allowed disabled:opacity-50`
              }
            >
              <LayoutDashboard
                className="h-[18px] w-[18px] shrink-0 opacity-90"
                aria-hidden
              />
              {t("app.nav.dashboard")}
            </button>
          </div>
        </div>

        <div>
          <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-zinc-400 dark:text-zinc-500">
            {t("app.nav.more")}
          </p>
          <div className="flex flex-col gap-1">
            <a
              href="/about"
              aria-label={t("about.openAria")}
              className={itemIdle}
            >
              <Sparkles className="h-[18px] w-[18px] shrink-0 opacity-90" aria-hidden />
              {t("app.nav.about")}
            </a>
            <button
              type="button"
              onClick={onOpenGuide}
              aria-label={t("guide.openAria")}
              className={itemIdle}
            >
              <BookOpen className="h-[18px] w-[18px] shrink-0 opacity-90" aria-hidden />
              {t("app.nav.guide")}
            </button>
          </div>
        </div>
      </nav>

      <div className="border-t border-[var(--ui-line)] p-3">
        <button
          type="button"
          onClick={toggleTheme}
          className={itemIdle}
          aria-label={t("app.themeToggle")}
        >
          {theme === "dark" ? (
            <Sun className="h-[18px] w-[18px] shrink-0 opacity-90" aria-hidden />
          ) : (
            <Moon className="h-[18px] w-[18px] shrink-0 opacity-90" aria-hidden />
          )}
          {theme === "dark" ? t("app.themeLight") : t("app.themeDark")}
        </button>
      </div>
    </aside>
  );
}
