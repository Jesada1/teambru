"use client";

import { useEffect } from "react";
import { BookOpen, ExternalLink, X } from "lucide-react";
import { GuidePanel } from "./GuidePanel";
import { useLanguage } from "../context/LanguageContext";

export type GuideModalProps = {
  open: boolean;
  onClose: () => void;
};

export function GuideModal({ open, onClose }: GuideModalProps) {
  const { t } = useLanguage();

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-[80] flex items-end justify-center md:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-title"
    >
      <button
        type="button"
        className="ui-modal-backdrop absolute inset-0 bg-zinc-950/50 backdrop-blur-md"
        aria-label={t("guide.close")}
        onClick={onClose}
      />
      <aside className="ui-modal-panel relative flex h-[94dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-zinc-200 bg-white pb-safe shadow-2xl dark:border-zinc-700 dark:bg-zinc-950 md:h-[90vh] md:max-w-4xl md:rounded-2xl md:pb-0">
        <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-zinc-200 dark:bg-zinc-700 md:hidden" />
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-zinc-200 px-4 py-3 dark:border-zinc-800 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand text-white">
              <BookOpen className="h-[18px] w-[18px]" aria-hidden />
            </span>
            <h2
              id="guide-title"
              className="font-display truncate text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-lg"
            >
              {t("app.nav.guide")}
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <a
              href="/guide"
              target="_blank"
              rel="noreferrer"
              className="ui-btn hidden min-h-[40px] items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 sm:inline-flex"
            >
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
              {t("guide.newTab")}
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label={t("guide.close")}
              className="ui-btn inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-transparent text-zinc-500 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 scrollbar-thin sm:px-6">
          <GuidePanel />
        </div>
      </aside>
    </div>
  );
}
