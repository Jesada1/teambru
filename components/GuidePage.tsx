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
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-6 sm:py-3">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand text-white sm:h-9 sm:w-9">
              <BookOpen className="h-4 w-4 sm:h-[18px] sm:w-[18px]" aria-hidden />
            </span>
            <p className="font-display truncate text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-base">
              {t("app.title")}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <LanguageSwitcher />
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={t("app.themeToggle")}
              className="ui-btn inline-flex h-10 w-10 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 sm:h-8 sm:w-8"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
            <a
              href="/"
              aria-label={t("guide.backToApp")}
              className="ui-btn-primary inline-flex min-h-[40px] items-center gap-1.5 px-2.5 text-xs sm:px-3"
              onClick={(e) => {
                // Prefer returning to the opener tab (guide opened from the app).
                if (
                  typeof window !== "undefined" &&
                  window.opener &&
                  !window.opener.closed
                ) {
                  e.preventDefault();
                  try {
                    window.opener.focus();
                    window.close();
                    return;
                  } catch {
                    /* fall through to same-tab navigation */
                  }
                }
              }}
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
              <span className="hidden sm:inline">{t("guide.backToApp")}</span>
            </a>
          </div>
        </div>
      </header>
      <main className="ui-page mx-auto max-w-4xl px-4 py-5 pb-safe sm:px-6 sm:py-6">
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
