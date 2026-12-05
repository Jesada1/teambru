"use client";

import { useCallback, useEffect, useState, type AnimationEvent } from "react";
import { createPortal } from "react-dom";
import { BookOpen, ExternalLink, X } from "lucide-react";
import { GuidePanel } from "./GuidePanel";
import { useLanguage } from "../context/LanguageContext";

export type GuideModalProps = {
  open: boolean;
  onClose: () => void;
};

export function GuideModal({ open, onClose }: GuideModalProps) {
  const { t } = useLanguage();
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Keep sheet mounted while open / closing for enter+exit motion.
  useEffect(() => {
    if (open) {
      setVisible(true);
      setClosing(false);
      return;
    }
    if (visible) setClosing(true);
  }, [open, visible]);

  useEffect(() => {
    if (!visible) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const lenis = (
      window as Window & {
        __teambruLenis?: { stop: () => void; start: () => void };
      }
    ).__teambruLenis;
    lenis?.stop();
    return () => {
      document.body.style.overflow = prev;
      lenis?.start();
    };
  }, [visible]);

  const requestClose = useCallback(() => {
    if (closing) return;
    setClosing(true);
  }, [closing]);

  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, requestClose]);

  const onSheetAnimEnd = (e: AnimationEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return;
    if (!closing) return;
    setVisible(false);
    setClosing(false);
    onClose();
  };

  if (!mounted || !visible) return null;

  return createPortal(
    <div
      className="no-print fixed inset-0 z-[90] flex items-end justify-center md:items-end md:justify-center md:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guide-title"
    >
      <button
        type="button"
        className={`guide-modal-backdrop absolute inset-0${
          closing ? " is-closing" : ""
        }`}
        aria-label={t("guide.close")}
        onClick={requestClose}
        disabled={closing}
      />
      <aside
        className={`guide-modal-sheet relative flex h-[94dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-zinc-200 bg-white pb-safe shadow-2xl dark:border-zinc-700 dark:bg-zinc-950 md:h-[min(90vh,880px)] md:max-w-4xl md:rounded-2xl md:pb-0${
          closing ? " is-closing" : ""
        }`}
        onAnimationEnd={onSheetAnimEnd}
      >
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
              onClick={requestClose}
              disabled={closing}
              aria-label={t("guide.close")}
              className="ui-btn inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-transparent text-zinc-500 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800 disabled:opacity-50"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          </div>
        </header>
        <div
          data-lenis-prevent=""
          data-lenis-prevent-wheel=""
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-5 pt-0 scrollbar-thin sm:px-6 [scrollbar-gutter:stable] [-webkit-overflow-scrolling:touch]"
        >
          {/* pt on inner wrapper — padding on the overflow parent leaves a sticky gap */}
          <div className="pt-5">
            <GuidePanel />
          </div>
        </div>
      </aside>
    </div>,
    document.body
  );
}
