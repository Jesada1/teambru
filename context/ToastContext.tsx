"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type ToastTone = "info" | "success" | "error";

export type ToastItem = {
  id: number;
  message: string;
  tone: ToastTone;
};

type ToastContextValue = {
  toasts: ToastItem[];
  pushToast: (message: string, tone?: ToastTone) => void;
  dismissToast: (id: number) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);

let toastSeq = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (message: string, tone: ToastTone = "info") => {
      const id = ++toastSeq;
      setToasts((prev) => [...prev.slice(-4), { id, message, tone }]);
      if (typeof window !== "undefined") {
        window.setTimeout(() => dismissToast(id), 3800);
      }
    },
    [dismissToast]
  );

  const value = useMemo(
    () => ({ toasts, pushToast, dismissToast }),
    [toasts, pushToast, dismissToast]
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-24 right-3 z-[80] flex w-[min(100%-1.5rem,22rem)] flex-col gap-2 md:bottom-4 md:right-4"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={
              toast.tone === "success"
                ? "ui-toast pointer-events-auto rounded-xl border border-emerald-500/25 bg-emerald-50/95 px-3 py-2.5 text-sm font-medium text-emerald-900 shadow-soft backdrop-blur-sm dark:bg-emerald-950/80 dark:text-emerald-100"
                : toast.tone === "error"
                  ? "ui-toast pointer-events-auto rounded-xl border border-rose-500/25 bg-rose-50/95 px-3 py-2.5 text-sm font-medium text-rose-900 shadow-soft backdrop-blur-sm dark:bg-rose-950/80 dark:text-rose-100"
                  : "ui-toast pointer-events-auto rounded-xl border border-slate-200/80 bg-white/95 px-3 py-2.5 text-sm font-medium text-slate-800 shadow-soft backdrop-blur-sm dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-100"
            }
          >
            <div className="flex items-start justify-between gap-2">
              <p className="leading-relaxed">{toast.message}</p>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="shrink-0 text-xs text-zinc-400 hover:text-zinc-700"
                aria-label="Dismiss"
              >
                ×
              </button>
            </div>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}
