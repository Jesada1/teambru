"use client";

import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Check, Loader2, X } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import type { TranslationKey } from "../lib/i18n";
import { SOLVE_STAGES, stageIndexForPercent } from "../lib/solveTrace";

const TIP_KEYS: TranslationKey[] = [
  "loading.tip.constraints",
  "loading.tip.blocks",
  "loading.tip.rooms",
  "loading.tip.optimize",
];

export type SolveLoadingOverlayProps = {
  progress: number;
  message?: string | null;
  onCancel?: () => void;
  /** JSON request shown in the "Request" tab (what is sent to the CSP engine) */
  payload?: Record<string, unknown> | null;
  /** "agent" = natural-language edit (Plan → Act → Check); default full solve */
  mode?: "solve" | "agent";
};

type SolveEvent = { tMs: number; percent: number; stage: string };

function formatMs(ms: number): string {
  return ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** Tiny JSON syntax highlighter → HTML string (avoids thousands of React nodes). */
const JSON_TOKEN_RE =
  /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function highlightJsonHtml(text: string): string {
  let out = "";
  let last = 0;
  for (const m of text.matchAll(JSON_TOKEN_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) out += escapeHtml(text.slice(last, idx));
    const [full, str, colon, lit, num] = m;
    if (str && colon) {
      out += `<span class="text-sky-300">${escapeHtml(str)}</span>${escapeHtml(colon)}`;
    } else if (str) {
      out += `<span class="text-emerald-300">${escapeHtml(str)}</span>`;
    } else if (lit) {
      out += `<span class="text-fuchsia-300">${escapeHtml(lit)}</span>`;
    } else if (num) {
      out += `<span class="text-amber-300">${escapeHtml(num)}</span>`;
    } else {
      out += escapeHtml(full);
    }
    last = idx + full.length;
  }
  if (last < text.length) out += escapeHtml(text.slice(last));
  return out;
}

type LenisCtl = { stop: () => void; start: () => void };

function getLenis(): LenisCtl | undefined {
  return (window as Window & { __teambruLenis?: LenisCtl }).__teambruLenis;
}

/** Isolated JSON pane — does not re-render on progress RAF ticks. */
const JsonCodePane = memo(function JsonCodePane({
  html,
  fileName,
  pinToBottom,
}: {
  html: string;
  fileName: string;
  pinToBottom: boolean;
}) {
  const preRef = useRef<HTMLPreElement | null>(null);
  const pinnedRef = useRef(true);

  const onScroll = useCallback(() => {
    const el = preRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    pinnedRef.current = dist < 48;
  }, []);

  useEffect(() => {
    const el = preRef.current;
    if (!el || !pinToBottom || !pinnedRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [html, pinToBottom]);

  return (
    <div className="solve-json-shell overflow-hidden rounded-lg border border-zinc-800 bg-zinc-950">
      <div className="flex items-center gap-1.5 border-b border-zinc-800 bg-zinc-900 px-3 py-1.5">
        <span className="h-2 w-2 rounded-full bg-rose-400/80" />
        <span className="h-2 w-2 rounded-full bg-amber-400/80" />
        <span className="h-2 w-2 rounded-full bg-emerald-400/80" />
        <span className="ml-2 font-mono text-[10px] text-zinc-400">{fileName}</span>
      </div>
      <pre
        ref={preRef}
        data-testid="solve-json"
        data-lenis-prevent=""
        data-lenis-prevent-wheel=""
        onScroll={onScroll}
        className="solve-json-scroll max-h-52 min-h-[9rem] overflow-auto overscroll-contain p-3 font-mono text-[11px] leading-relaxed text-zinc-300 sm:max-h-[22rem]"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </div>
  );
});

/** Full-viewport loading page while the CSP solver builds the timetable. */
export function SolveLoadingOverlay({
  progress,
  message,
  onCancel,
  payload,
  mode = "solve",
}: SolveLoadingOverlayProps) {
  const { t } = useLanguage();
  const [tipIndex, setTipIndex] = useState(0);
  const target = Math.max(0, Math.min(100, progress));
  const visualRef = useRef(0);
  const [visualPct, setVisualPct] = useState(0);

  const startedRef = useRef<number | null>(null);
  const stageStartsRef = useRef<number[]>([]);
  const [events, setEvents] = useState<SolveEvent[]>([]);
  const [jsonTab, setJsonTab] = useState<"request" | "log">("request");
  const [elapsed, setElapsed] = useState(0);

  /** Smoothly chase the real percent so the bar slides with the number. */
  useEffect(() => {
    let raf = 0;
    const step = () => {
      const cur = visualRef.current;
      const diff = target - cur;
      const next =
        Math.abs(diff) < 0.08 ? target : cur + diff * (target >= cur ? 0.38 : 0.5);
      visualRef.current = next;
      setVisualPct(next);
      if (next !== target) raf = window.requestAnimationFrame(step);
    };
    raf = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(raf);
  }, [target]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setTipIndex((i) => (i + 1) % TIP_KEYS.length);
    }, 2200);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const lenis = getLenis();
    lenis?.stop();
    return () => {
      document.body.style.overflow = prev;
      lenis?.start();
    };
  }, []);

  const stageIdx = stageIndexForPercent(target);

  /** Record stage start times + a JSON event whenever the whole percent changes. */
  useEffect(() => {
    if (startedRef.current == null) startedRef.current = performance.now();
    const tMs = Math.round(performance.now() - startedRef.current);
    for (let i = 0; i <= stageIdx; i += 1) {
      if (stageStartsRef.current[i] == null) stageStartsRef.current[i] = tMs;
    }
    const percent = Math.floor(target);
    setElapsed(tMs);
    setEvents((prev) => {
      const last = prev[prev.length - 1];
      if (last && last.percent === percent) return prev;
      const next = [
        ...prev,
        { tMs, percent, stage: SOLVE_STAGES[stageIdx]!.id },
      ];
      return next.slice(-40);
    });
  }, [target, stageIdx]);

  const displayPct = visualPct >= 99.5 ? 100 : Math.floor(visualPct);
  const fill = Math.max(0, Math.min(100, visualPct)) / 100;
  const finished = target >= 100;

  const requestHtml = useMemo(
    () =>
      highlightJsonHtml(
        JSON.stringify(payload ?? { note: "no payload" }, null, 2)
      ),
    [payload]
  );

  const logHtml = useMemo(
    () =>
      highlightJsonHtml(
        JSON.stringify(
          {
            status: finished ? "done" : "running",
            progress: Math.floor(target),
            stage: SOLVE_STAGES[stageIdx]!.id,
            elapsedMs: elapsed,
            events,
          },
          null,
          2
        )
      ),
    [finished, target, stageIdx, elapsed, events]
  );

  const jsonHtml = jsonTab === "request" ? requestHtml : logHtml;

  const stageLabel = (id: string) =>
    t(
      `loading.${mode === "agent" ? "agentStage" : "stage"}.${id}` as TranslationKey
    );

  const tabClass = (active: boolean) =>
    active
      ? "rounded-md bg-white px-3 py-1 text-xs font-semibold text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-zinc-50"
      : "rounded-md px-3 py-1 text-xs font-semibold text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100";

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-zinc-950/60 p-3 sm:p-4"
      role="alertdialog"
      aria-busy="true"
      aria-live="polite"
      aria-labelledby="solve-loading-title"
      aria-describedby="solve-loading-desc"
      aria-valuenow={displayPct}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className="flex max-h-full w-full max-w-md flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900 sm:max-w-3xl">
        {/* Header + progress (always visible) */}
        <div className="shrink-0 space-y-3 border-b border-zinc-100 bg-zinc-50/70 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900 sm:px-5 sm:py-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-brand text-xs font-bold tracking-tight text-white">
                AI
              </div>
              <div className="min-w-0">
                <p
                  id="solve-loading-title"
                  className="font-display text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-base"
                >
                  {t("loading.title")}
                </p>
                <p
                  id="solve-loading-desc"
                  className="truncate text-xs text-zinc-500 dark:text-zinc-400 sm:text-sm"
                >
                  {message?.trim() || t("dash.progress.solving")}
                </p>
              </div>
            </div>
            {onCancel ? (
              <button
                type="button"
                onClick={onCancel}
                aria-label={t("dash.progress.cancel")}
                className="ui-btn inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200"
              >
                <X className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span className="hidden sm:inline">{t("dash.progress.cancel")}</span>
              </button>
            ) : null}
          </div>

          <div>
            <div className="mb-1 flex items-baseline justify-between gap-2 text-xs tabular-nums text-zinc-500 dark:text-zinc-400">
              <span className="font-semibold">{t("loading.progressLabel")}</span>
              <span>
                <span
                  className={
                    finished
                      ? "text-base font-bold text-emerald-600 dark:text-emerald-400"
                      : "text-base font-bold text-brand dark:text-sky-300"
                  }
                >
                  {displayPct}%
                </span>
                <span className="ml-2">{formatMs(elapsed)}</span>
              </span>
            </div>
            <div
              className="h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
              role="progressbar"
              aria-valuenow={displayPct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className={
                  finished
                    ? "h-full w-full origin-left rounded-full bg-emerald-500 will-change-transform"
                    : "h-full w-full origin-left rounded-full bg-gradient-to-r from-brand to-sky-400 will-change-transform"
                }
                style={{
                  transform: `scaleX(${fill})`,
                  transition: "transform 160ms linear",
                }}
              />
            </div>
          </div>
        </div>

        {/* Body: steps + JSON (scrolls on small screens) */}
        <div
          data-lenis-prevent=""
          data-lenis-prevent-wheel=""
          className="grid min-h-0 flex-1 gap-4 overflow-y-auto overscroll-contain px-4 py-4 sm:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] sm:px-5"
        >
          <div className="min-w-0">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              {t("loading.stagesTitle")}
            </p>
            <ol className="relative">
              {SOLVE_STAGES.map((stage, i) => {
                const done = i < stageIdx || finished;
                const active = i === stageIdx && !finished;
                const startedAt = stageStartsRef.current[i];
                const nextAt = stageStartsRef.current[i + 1];
                const duration =
                  done && startedAt != null && nextAt != null
                    ? nextAt - startedAt
                    : null;
                const lastStep = i === SOLVE_STAGES.length - 1;
                return (
                  <li key={stage.id} className="relative flex gap-3 pb-3 last:pb-0">
                    {!lastStep ? (
                      <span
                        aria-hidden
                        className={
                          done
                            ? "absolute left-[11px] top-6 bottom-0 w-0.5 bg-emerald-400/70"
                            : "absolute left-[11px] top-6 bottom-0 w-0.5 bg-zinc-200 dark:bg-zinc-700"
                        }
                      />
                    ) : null}
                    <span
                      className={
                        done
                          ? "relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white"
                          : active
                            ? "relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand text-white ring-4 ring-brand/20 dark:bg-sky-600 dark:ring-sky-500/25"
                            : "relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-zinc-300 bg-white text-[10px] font-bold text-zinc-400 dark:border-zinc-600 dark:bg-zinc-900"
                      }
                    >
                      {done ? (
                        <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden />
                      ) : active ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                      ) : (
                        i + 1
                      )}
                    </span>
                    <div className="flex min-w-0 flex-1 items-start justify-between gap-2 pt-0.5">
                      <span
                        className={
                          active
                            ? "text-sm font-semibold leading-snug text-brand dark:text-sky-300"
                            : done
                              ? "text-sm leading-snug text-zinc-700 dark:text-zinc-200"
                              : "text-sm leading-snug text-zinc-400 dark:text-zinc-500"
                        }
                      >
                        {stageLabel(stage.id)}
                      </span>
                      {duration != null ? (
                        <span className="shrink-0 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
                          {formatMs(duration)}
                        </span>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
            <p
              key={tipIndex}
              className="ui-line-reveal mt-3 rounded-lg bg-brand-soft px-3 py-2 text-xs leading-relaxed text-brand dark:bg-sky-950/50 dark:text-sky-200"
              style={{ ["--reveal-i" as string]: 0 }}
            >
              {t(TIP_KEYS[tipIndex]!)}
            </p>
          </div>

          <div className="flex min-w-0 flex-col">
            <div className="mb-2 inline-flex self-start rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-800">
              <button
                type="button"
                onClick={() => setJsonTab("request")}
                className={tabClass(jsonTab === "request")}
              >
                {t("loading.json.request")}
              </button>
              <button
                type="button"
                onClick={() => setJsonTab("log")}
                className={tabClass(jsonTab === "log")}
              >
                {t("loading.json.log")}
              </button>
            </div>
            <JsonCodePane
              html={jsonHtml}
              fileName={
                jsonTab === "request" ? "request.json" : "progress.log.json"
              }
              pinToBottom={jsonTab === "log"}
            />
          </div>
        </div>

        {onCancel ? (
          <p className="shrink-0 border-t border-zinc-100 px-4 py-2 text-center text-[11px] leading-relaxed text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
            {t("loading.cancelHint")}
          </p>
        ) : null}
      </div>
    </div>
  );
}
