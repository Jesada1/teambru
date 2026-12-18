"use client";

import { AlertTriangle } from "lucide-react";
import type { FeasibilityIssue } from "../services/feasibilityService";
import type { TranslationKey, TranslateVars } from "../lib/i18n";

export type IssueLine = { id: string; text: string; hint?: string };

type Translate = (key: TranslationKey, vars?: TranslateVars) => string;

type DataIssueNoticeProps = {
  title: string;
  intro: string;
  sectionLabel: string;
  lines: IssueLine[];
  moreLabel?: string;
  fixLabel: string;
  aiLabel: string;
  onFix: () => void;
  fixDisabled?: boolean;
  onAccept: () => void;
  /** When false, "go back and edit" is the primary action. */
  acceptPrimary?: boolean;
  /** Modal blocks the page until the user chooses. Banner sits in the result. */
  variant: "modal" | "banner";
};

const FEASIBILITY_CODES = new Set([
  "UNKNOWN_TEACHER",
  "UNKNOWN_GROUP",
  "UNKNOWN_ROOM",
  "PINNED_ROOM_TYPE",
  "NO_ROOM_TYPE",
  "CAPACITY",
  "ROOM_PINNED_SHORTAGE",
  "ROOM_TYPE_SHORTAGE",
  "TEACHER_OVERLOAD",
  "TEACHER_MIN_UNREACHABLE",
  "TEACHER_MIN_TOTAL",
  "TOTAL_UNPLACEABLE",
  "GROUP_OVERLOAD",
  "GROUP_NO_SLACK",
  "TEACHER_NO_SLACK",
  "ROOM_NO_SLACK",
  "CAPACITY_UNKNOWN",
]);

/**
 * Turn a feasibility issue into a localized line with a fix hint.
 * Room-type codes are localized before being passed into the sentence.
 */
export function describeFeasibilityIssue(
  issue: FeasibilityIssue,
  index: number,
  t: Translate
): IssueLine {
  const id = `data-${issue.code}-${index}`;
  if (!FEASIBILITY_CODES.has(issue.code)) {
    return { id, text: issue.message };
  }
  const params: TranslateVars = { ...issue.params };
  for (const field of ["type", "requiredType", "roomType"] as const) {
    const raw = params[field];
    if (raw === "LAB") params[field] = t("issue.roomLab");
    else if (raw === "THEORY") params[field] = t("issue.roomTheory");
  }
  return {
    id,
    text: t(`feas.${issue.code}` as TranslationKey, params),
    hint: t(`feas.hint.${issue.code}` as TranslationKey),
  };
}

function NoticeBody({
  title,
  intro,
  sectionLabel,
  lines,
  moreLabel,
  fixLabel,
  aiLabel,
  onFix,
  fixDisabled,
  onAccept,
  acceptPrimary = true,
}: Omit<DataIssueNoticeProps, "variant">) {
  return (
    <>
      <div className="flex items-start gap-3">
        <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300">
          <AlertTriangle className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id="data-issue-title" className="font-display text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            {title}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
            {intro}
          </p>
        </div>
      </div>
      {lines.length > 0 ? (
        <div className="mt-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            {sectionLabel}
          </p>
          <ul className="mt-1.5 max-h-64 space-y-1.5 overflow-y-auto pr-1">
            {lines.map((line) => (
              <li
                key={line.id}
                className="rounded-md border border-amber-500/25 bg-white px-2.5 py-1.5 text-sm leading-snug text-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
              >
                <span>{line.text}</span>
                {line.hint ? (
                  <span className="mt-0.5 block text-xs text-zinc-500 dark:text-zinc-400">
                    {line.hint}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
          {moreLabel ? (
            <p className="mt-1.5 text-xs text-zinc-500">{moreLabel}</p>
          ) : null}
        </div>
      ) : null}
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={onFix}
          disabled={fixDisabled}
          className={
            acceptPrimary
              ? "ui-btn inline-flex min-h-[40px] flex-1 items-center justify-center rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-800 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
              : "ui-btn-primary inline-flex min-h-[40px] flex-1 items-center justify-center disabled:cursor-not-allowed disabled:opacity-40"
          }
        >
          {fixLabel}
        </button>
        <button
          type="button"
          onClick={onAccept}
          className={
            acceptPrimary
              ? "ui-btn-primary inline-flex min-h-[40px] flex-1 items-center justify-center"
              : "ui-btn inline-flex min-h-[40px] flex-1 items-center justify-center rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-semibold text-zinc-800 hover:bg-zinc-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
          }
        >
          {aiLabel}
        </button>
      </div>
    </>
  );
}

export function DataIssueNotice(props: DataIssueNoticeProps) {
  if (props.variant === "modal") {
    return (
      <div
        className="no-print fixed inset-0 z-[60] flex items-end justify-center bg-zinc-950/45 p-3 sm:items-center"
        role="dialog"
        aria-modal="true"
        aria-labelledby="data-issue-title"
      >
        <div className="ui-modal-panel w-full max-w-lg rounded-xl border border-amber-500/40 bg-amber-50 p-4 shadow-2xl dark:border-amber-400/30 dark:bg-zinc-900">
          <NoticeBody {...props} />
        </div>
      </div>
    );
  }

  return (
    <section
      id="data-issue-notice"
      aria-labelledby="data-issue-title"
      className="no-print scroll-mt-32 rounded-lg border border-amber-500/40 bg-amber-50 p-4 dark:border-amber-400/30 dark:bg-amber-950/30"
    >
      <NoticeBody {...props} />
    </section>
  );
}
