"use client";

import { ArrowLeft, BookOpen, Moon, Sun } from "lucide-react";
import { GuidePanel } from "./GuidePanel";
import {
  LanguageProvider,
  LanguageSwitcher,
  useLanguage,
} from "../context/LanguageContext";
import { ThemeProvider, useTheme } from "../context/ThemeContext";

function GuideShell() {
  const { t } = useLanguage();
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-dvh bg-[var(--ui-bg)] text-[var(--ui-ink)]">
      <header className="border-b border-zinc-200 bg-white pt-safe dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand text-white">
              <BookOpen className="h-[18px] w-[18px]" aria-hidden />
            </span>
            <p className="font-display truncate text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-base">
              {t("app.title")}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <LanguageSwitcher />
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={t("app.themeToggle")}
              className="ui-btn inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
            <a
              href="/"
              className="ui-btn-primary inline-flex min-h-[40px] items-center gap-1.5 px-3 text-xs"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
              {t("guide.backToApp")}
            </a>
          </div>
        </div>
      </header>
      <main className="ui-page mx-auto max-w-4xl px-4 py-6 pb-16 sm:px-6">
        <GuidePanel />
      </main>
    </div>
  );
}

export default function GuidePage() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <GuideShell />
      </LanguageProvider>
    </ThemeProvider>
  );
}
