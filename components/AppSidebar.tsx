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

  const item =
    "ui-btn flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors";

  return (
    <aside className="app-sidebar no-print fixed inset-y-0 left-0 z-50 hidden w-[220px] flex-col border-r border-zinc-200 bg-white dark:border-[var(--ui-line)] dark:bg-[var(--ui-sidebar)] md:flex">
      <div className="border-b border-zinc-200 px-4 py-4 dark:border-[var(--ui-line)]">
        <p className="font-display text-[0.9375rem] font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
          {t("app.title")}
        </p>
        <p className="mt-0.5 text-[0.6875rem] leading-snug text-zinc-500 dark:text-zinc-400">
          {t("app.subtitle")}
        </p>
      </div>

      <nav aria-label={t("app.navAria")} className="flex flex-1 flex-col gap-0.5 p-2">
        <button
          type="button"
          disabled={!canUpload}
          onClick={onNavigateUpload}
          className={
            view === "upload"
              ? `${item} border-l-2 border-brand bg-brand-soft font-semibold text-brand dark:border-[var(--ui-brand)] dark:bg-[var(--ui-brand-soft)] dark:text-[var(--ui-brand)]`
              : `${item} border-l-2 border-transparent font-medium text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-[var(--ui-bg-muted)] dark:hover:text-zinc-50`
          }
        >
          <Upload className="h-4 w-4 shrink-0" aria-hidden />
          {t("app.nav.upload")}
        </button>
        <button
          type="button"
          disabled={!dashboardReady}
          onClick={onNavigateDashboard}
          className={
            view === "dashboard"
              ? `${item} border-l-2 border-brand bg-brand-soft font-semibold text-brand dark:border-[var(--ui-brand)] dark:bg-[var(--ui-brand-soft)] dark:text-[var(--ui-brand)]`
              : `${item} border-l-2 border-transparent font-medium text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 disabled:cursor-not-allowed disabled:opacity-55 dark:text-zinc-300 dark:hover:bg-[var(--ui-bg-muted)] dark:hover:text-zinc-50`
          }
        >
          <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden />
          {t("app.nav.dashboard")}
        </button>
      </nav>

      <div className="space-y-0.5 border-t border-zinc-200 p-2 dark:border-[var(--ui-line)]">
        <a
          href="/about"
          aria-label={t("about.openAria")}
          className={`${item} border-l-2 border-transparent font-medium text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-[var(--ui-bg-muted)] dark:hover:text-zinc-50`}
        >
          <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
          {t("app.nav.about")}
        </a>
        <button
          type="button"
          onClick={onOpenGuide}
          aria-label={t("guide.openAria")}
          className={`${item} border-l-2 border-transparent font-medium text-brand hover:bg-brand-soft dark:text-[var(--ui-brand)] dark:hover:bg-[var(--ui-brand-soft)]`}
        >
          <BookOpen className="h-4 w-4 shrink-0" aria-hidden />
          {t("app.nav.guide")}
        </button>
        <button
          type="button"
          onClick={toggleTheme}
          className={`${item} w-full border-l-2 border-transparent font-medium text-zinc-600 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-[var(--ui-bg-muted)] dark:hover:text-zinc-50`}
          aria-label={t("app.themeToggle")}
        >
          {theme === "dark" ? (
            <Sun className="h-4 w-4 shrink-0" aria-hidden />
          ) : (
            <Moon className="h-4 w-4 shrink-0" aria-hidden />
          )}
          {theme === "dark" ? t("app.themeLight") : t("app.themeDark")}
        </button>
      </div>
    </aside>
  );
}
