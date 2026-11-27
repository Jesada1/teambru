"use client";

import {
  Calendar,
  Check,
  ChevronRight,
  Cpu,
  FileCheck,
  Upload,
  type LucideIcon,
} from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import type { TranslationKey } from "../lib/i18n";

export type WorkflowStep = 1 | 2 | 3 | 4;

const STEPS: Array<{
  step: WorkflowStep;
  key: TranslationKey;
  Icon: LucideIcon;
}> = [
  { step: 1, key: "steps.upload", Icon: Upload },
  { step: 2, key: "steps.review", Icon: FileCheck },
  { step: 3, key: "steps.process", Icon: Cpu },
  { step: 4, key: "steps.report", Icon: Calendar },
];

export function StepIndicator({ current }: { current: WorkflowStep }) {
  const { t } = useLanguage();

  return (
    <nav
      aria-label={t("steps.aria")}
      className="no-print step-indicator shrink-0 border-b border-zinc-200 bg-zinc-50/80 dark:border-zinc-800 dark:bg-zinc-950/50"
    >
      <ol className="flex items-center gap-1 overflow-x-auto overflow-y-hidden overscroll-x-contain scrollbar-thin px-3 py-2 sm:gap-1.5 sm:px-5">
        {STEPS.map((item, index) => {
          const active = current === item.step;
          const done = current > item.step;
          const Icon = item.Icon;
          return (
            <li
              key={item.step}
              className="flex shrink-0 items-center gap-1 sm:gap-1.5"
            >
              {index > 0 ? (
                <ChevronRight
                  className="h-3.5 w-3.5 shrink-0 text-zinc-300 dark:text-zinc-500"
                  aria-hidden
                />
              ) : null}
              <div
                className={
                  active
                    ? "inline-flex items-center gap-1.5 rounded-md bg-white px-2 py-1 ring-1 ring-brand/25 dark:bg-zinc-900 dark:ring-blue-400/40"
                    : done
                      ? "inline-flex items-center gap-1.5 rounded-md px-2 py-1"
                      : "inline-flex items-center gap-1.5 rounded-md px-2 py-1 opacity-70"
                }
              >
                <span
                  className={
                    active
                      ? "flex h-4 w-4 items-center justify-center rounded-full bg-brand text-white dark:bg-blue-500"
                      : done
                        ? "flex h-4 w-4 items-center justify-center rounded-full bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900"
                        : "flex h-4 w-4 items-center justify-center rounded-full bg-zinc-200 text-zinc-600 dark:bg-zinc-600 dark:text-zinc-100"
                  }
                >
                  {done ? (
                    <Check className="h-2.5 w-2.5 shrink-0" strokeWidth={2.5} />
                  ) : (
                    <Icon className="h-2.5 w-2.5 shrink-0" />
                  )}
                </span>
                <span
                  className={
                    active
                      ? "max-w-[5.5rem] truncate text-xs font-semibold tracking-tight text-brand dark:text-blue-300 sm:max-w-none sm:text-[13px]"
                      : "max-w-[5.5rem] truncate text-xs font-medium tracking-tight text-zinc-600 dark:text-zinc-300 sm:max-w-none sm:text-[13px]"
                  }
                >
                  {t(item.key)}
                </span>
              </div>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
