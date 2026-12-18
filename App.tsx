"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  LayoutDashboard,
  Moon,
  RotateCcw,
  Sparkles,
  Sun,
  Upload,
} from "lucide-react";
import { AppSidebar } from "./components/AppSidebar";
import {
  FileUpload,
  type ScheduleGeneratedMeta,
} from "./components/FileUpload";
import {
  emptyRequirementsForm,
  type RequirementsFormState,
} from "./services/uploadService";
import { GuideModal } from "./components/GuideModal";
import { DashboardErrorBoundary } from "./components/DashboardErrorBoundary";
import { JudgeDemoBar } from "./components/JudgeDemoBar";
import { LoginPage } from "./components/LoginPage";
import { ScheduleDashboard } from "./components/ScheduleDashboard";
import {
  StepIndicator,
  type WorkflowStep,
} from "./components/StepIndicator";
import {
  DemoAuthProvider,
  useDemoAuth,
} from "./context/DemoAuthContext";
import {
  LanguageProvider,
  LanguageSwitcher,
  useLanguage,
} from "./context/LanguageContext";
import { ThemeProvider, useTheme } from "./context/ThemeContext";
import { ToastProvider, useToast } from "./context/ToastContext";
import { withStudents } from "./lib/students";
import {
  handleExportExcel,
  handleExportPdf,
  type ExportMeta,
} from "./services/exportService";
import { generateSmallDataset } from "./services/scenarioService";
import { solveSchedule } from "./services/solveService";
import { warmSolverWorker } from "./services/solveAsyncService";
import type { ScheduleInput, ScheduleResult } from "./types/schedule";

export type AppView = "upload" | "dashboard";

const SEED_PRESETS = [42, 7, 123, 2026] as const;

function AppShell() {
  const { t, lang } = useLanguage();
  const { pushToast } = useToast();
  const { permissions, account, user, ready, isAuthenticated } = useDemoAuth();
  const { theme, toggleTheme } = useTheme();
  const [view, setView] = useState<AppView>("upload");
  const [scheduleResult, setScheduleResult] = useState<ScheduleResult | null>(
    null
  );
  const [scheduleInput, setScheduleInput] = useState<ScheduleInput | null>(
    null
  );
  const [savedRequirementsText, setSavedRequirementsText] = useState("");
  const [savedRequirementsForm, setSavedRequirementsForm] =
    useState<RequirementsFormState>(emptyRequirementsForm);
  const [seed, setSeed] = useState<number>(42);
  const [customSeed, setCustomSeed] = useState("42");
  const [busy, setBusy] = useState(false);
  const [dbSaving, setDbSaving] = useState(false);
  const [busyProgress, setBusyProgress] = useState(0);
  const [hasPreviewData, setHasPreviewData] = useState(false);
  const [hasPreviewErrors, setHasPreviewErrors] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const openGuide = useCallback(() => setGuideOpen(true), []);
  const closeGuide = useCallback(() => setGuideOpen(false), []);

  const workflowStep: WorkflowStep = useMemo(() => {
    if (view === "dashboard") return 4;
    if (busy) return 3;
    if (hasPreviewData) return hasPreviewErrors ? 2 : 2;
    return 1;
  }, [view, busy, hasPreviewData, hasPreviewErrors]);

  const onScheduleGenerated = useCallback(
    (
      result: ScheduleResult,
      input: ScheduleInput,
      meta?: ScheduleGeneratedMeta
    ) => {
      setScheduleResult(result);
      setScheduleInput(withStudents(input));
      setSavedRequirementsText(meta?.requirementsText ?? "");
      setSavedRequirementsForm(
        meta?.requirementsForm ?? emptyRequirementsForm()
      );
      setView("dashboard");
      setBusy(false);
    },
    []
  );

  useEffect(() => {
    warmSolverWorker();
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    window.dispatchEvent(
      new CustomEvent("teambru:motion-rebind", { detail: { view } })
    );
  }, [view]);

  useEffect(() => {
    if (permissions.canUpload || scheduleResult) return;
    const input = withStudents(generateSmallDataset());
    const result = solveSchedule(input, seed);
    setScheduleInput(input);
    setScheduleResult(result);
    setView("dashboard");
    setHasPreviewData(true);
    setHasPreviewErrors(false);
  }, [permissions.canUpload, scheduleResult, seed]);

  const resetToUpload = useCallback(() => {
    if (!permissions.canUpload) {
      pushToast(t("judge.readonly"), "info");
      return;
    }
    setScheduleResult(null);
    setScheduleInput(null);
    setSavedRequirementsText("");
    setSavedRequirementsForm(emptyRequirementsForm());
    setView("upload");
    setBusy(false);
    setHasPreviewData(false);
    setHasPreviewErrors(false);
  }, [permissions.canUpload, pushToast, t]);

  const exportExcel = useCallback(
    async (
      meta?: ExportMeta & {
        viewLabel?: string;
        entityLabel?: string;
        viewMode?: "teacher" | "room" | "classGroup" | "student" | "subject";
        entityId?: string;
      }
    ) => {
      if (!scheduleResult || !scheduleInput) return;
      if (typeof window === "undefined") return;
      try {
        const teacherName =
          meta?.viewMode === "teacher" && meta.entityId
            ? scheduleInput.teachers.find((x) => x.id === meta.entityId)?.name
            : undefined;
        const safeName = (teacherName ?? "Teachers")
          .replace(/[\\/:*?"<>|]/g, "_")
          .replace(/\s+/g, "_")
          .slice(0, 40);
        await handleExportExcel(scheduleResult, scheduleInput, {
          ...meta,
          filename:
            meta?.viewMode === "teacher" && meta.entityId
              ? `Teacher_Timetable_${safeName}_${new Date().getFullYear()}.xlsx`
              : `Teacher_Timetable_All_${new Date().getFullYear()}.xlsx`,
        });
        pushToast(t("toast.exportOk"), "success");
      } catch {
        pushToast(t("toast.exportFail"), "error");
      }
    },
    [scheduleResult, scheduleInput, pushToast, t]
  );

  const exportPdf = useCallback(
    async (
      meta?: ExportMeta & {
        viewLabel?: string;
        entityLabel?: string;
        viewMode?: "teacher" | "room" | "classGroup" | "student" | "subject";
        entityId?: string;
      }
    ) => {
      if (typeof window === "undefined") return;
      if (!scheduleResult || !scheduleInput) {
        pushToast(t("toast.exportFail"), "error");
        return;
      }
      try {
        await handleExportPdf(scheduleResult, scheduleInput, meta);
        pushToast(t("toast.exportOk"), "success");
      } catch (err) {
        console.error("exportPdf failed", err);
        pushToast(t("toast.exportFail"), "error");
      }
    },
    [scheduleResult, scheduleInput, pushToast, t]
  );

  const saveToDatabase = useCallback(async () => {
    if (!scheduleResult || !scheduleInput) return;
    setDbSaving(true);
    try {
      const res = await fetch("/api/schedule/runs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: scheduleInput, result: scheduleResult }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        runId?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.runId) {
        pushToast(data.error ?? t("toast.dbSaveFail"), "error");
        return;
      }
      pushToast(t("toast.dbSaveOk", { id: data.runId.slice(-8) }), "success");
    } catch {
      pushToast(t("toast.dbSaveFail"), "error");
    } finally {
      setDbSaving(false);
    }
  }, [scheduleResult, scheduleInput, pushToast, t]);

  const applySeedInput = useCallback(() => {
    const parsed = Number.parseInt(customSeed, 10);
    if (Number.isFinite(parsed)) setSeed(parsed);
  }, [customSeed]);

  const status = useMemo(() => {
    if (busy) {
      return { label: t("steps.process"), tone: "neutral" as const };
    }
    if (view === "upload") {
      return { label: t("app.statusAwaiting"), tone: "neutral" as const };
    }
    if (!scheduleResult) {
      return { label: t("app.statusNoResult"), tone: "neutral" as const };
    }
    if (scheduleResult.hardConflictCount === 0) {
      return { label: t("app.statusZeroConflicts"), tone: "ok" as const };
    }
    return {
      label: t("app.statusHardConflicts", {
        count: scheduleResult.hardConflictCount,
      }),
      tone: "bad" as const,
    };
  }, [view, scheduleResult, busy, t]);

  if (!ready) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--ui-bg)] text-sm font-medium text-zinc-500 dark:bg-[var(--ui-bg)] dark:text-zinc-400">
        …
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginPage />;
  }

  return (
    <div className="print-root min-h-screen min-w-0 overflow-x-clip bg-[var(--ui-bg)] text-[var(--ui-ink)]">
      <AppSidebar
        view={view}
        canUpload={permissions.canUpload}
        dashboardReady={Boolean(scheduleResult && scheduleInput)}
        onNavigateUpload={() => {
          if (!permissions.canUpload) {
            pushToast(t("judge.readonly"), "info");
            return;
          }
          setView("upload");
        }}
        onNavigateDashboard={() => {
          if (scheduleResult && scheduleInput) setView("dashboard");
        }}
        onOpenGuide={openGuide}
      />

      <GuideModal open={guideOpen} onClose={closeGuide} />

      <div className="app-frame flex min-h-dvh min-w-0 flex-col md:pl-[var(--ui-sidebar-w)]">
        <div className="app-shell-nav sticky top-0 z-40 bg-[var(--ui-bg)]">
        <JudgeDemoBar />

        <header className="shrink-0 border-b border-[var(--ui-line)] bg-[var(--ui-surface)] pt-safe shadow-[var(--ui-shadow-xs)]">
          {busy ? (
            <div className="h-0.5 w-full overflow-hidden bg-zinc-100 dark:bg-zinc-800">
              <div
                className="h-full w-full origin-left rounded-full bg-brand transition-transform duration-150 ease-linear"
                style={{
                  transform: `scaleX(${Math.max(0.02, Math.min(1, busyProgress / 100))})`,
                }}
              />
            </div>
          ) : null}
          <div className="flex flex-col gap-2.5 px-3 py-2.5 sm:px-5 sm:py-3">
            <div className="flex min-w-0 items-center justify-between gap-2 sm:gap-3">
              <div className="min-w-0 flex-1 md:hidden">
                <p className="font-display truncate text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                  {t("app.title")}
                </p>
              </div>
              <div className="hidden min-w-0 items-center gap-2.5 md:flex">
                <span className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand/15 text-xs font-bold text-brand ring-1 ring-brand/20">
                  {user.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={user.avatarUrl}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    (user.displayName || account.username).slice(0, 1).toUpperCase()
                  )}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-zinc-800 dark:text-zinc-100">
                    {user.mode === "db"
                      ? user.displayName
                      : (lang === "th"
                          ? account.displayNameTh
                          : account.displayNameEn
                        ).replace(/\s*\(.*\)\s*$/, "")}
                  </p>
                  <p className="truncate text-[11px] text-[var(--ui-muted)]">
                    {user.username}
                    {user.accountKind === "SYSTEM" ? " · system" : ""}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <span
                  className={
                    status.tone === "ok"
                      ? "inline-flex items-center gap-1.5 truncate rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300"
                      : status.tone === "bad"
                        ? "inline-flex items-center gap-1.5 truncate rounded-full border border-rose-500/20 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300"
                        : "inline-flex items-center gap-1.5 truncate rounded-full border border-[var(--ui-line)] bg-[var(--ui-bg-muted)] px-2.5 py-1 text-[11px] font-medium text-zinc-600 dark:text-zinc-300"
                  }
                >
                  {status.tone === "ok" ? (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                  ) : (
                    <span
                      className={
                        status.tone === "bad"
                          ? "h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500"
                          : "h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-400"
                      }
                    />
                  )}
                  <span className="max-w-[6.5rem] truncate sm:max-w-[12rem] md:max-w-none">
                    {status.label}
                  </span>
                </span>

                <button
                  type="button"
                  onClick={toggleTheme}
                  className="ui-btn inline-flex h-8 w-8 items-center justify-center rounded-md border border-zinc-200 bg-white text-zinc-600 md:hidden dark:border-[var(--ui-line)] dark:bg-[var(--ui-surface)] dark:text-zinc-200"
                  aria-label={t("app.themeToggle")}
                >
                  {theme === "dark" ? (
                    <Sun className="h-4 w-4" />
                  ) : (
                    <Moon className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain scrollbar-thin pb-0.5">
              <LanguageSwitcher />

              <a
                href="/about"
                aria-label={t("about.openAria")}
                className="ui-btn hidden min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border border-[var(--ui-line)] bg-[var(--ui-bg)] px-2.5 py-1 text-[11px] font-semibold text-zinc-700 hover:bg-zinc-100 md:inline-flex dark:bg-[var(--ui-bg-muted)] dark:text-zinc-200 dark:hover:bg-white/5"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden />
                {t("app.nav.about")}
              </a>

              <button
                type="button"
                onClick={openGuide}
                aria-label={t("guide.openAria")}
                className="ui-btn hidden min-h-[34px] shrink-0 items-center gap-1.5 rounded-lg border border-brand/20 bg-brand-soft px-2.5 py-1 text-[11px] font-semibold text-brand hover:bg-brand/10 md:inline-flex dark:border-[color:var(--ui-brand)]/35 dark:bg-[var(--ui-brand-soft)] dark:text-[var(--ui-brand)]"
              >
                <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden />
                {t("app.nav.guide")}
              </button>

              <details className="shrink-0 rounded-lg border border-[var(--ui-line)] bg-[var(--ui-bg)] dark:bg-[var(--ui-bg-muted)]">
                <summary className="cursor-pointer list-none px-2.5 py-1.5 text-[11px] font-semibold text-zinc-500 marker:content-none [&::-webkit-details-marker]:hidden">
                  {t("app.advanced")}
                </summary>
                <div className="border-t border-zinc-100 px-2 py-1.5 dark:border-[var(--ui-line)]">
                  <label className="flex min-h-[32px] items-center gap-1.5">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      {t("app.seed")}
                    </span>
                    <select
                      value={
                        SEED_PRESETS.includes(
                          seed as (typeof SEED_PRESETS)[number]
                        )
                          ? seed
                          : "custom"
                      }
                      onChange={(e) => {
                        if (e.target.value === "custom") return;
                        const next = Number(e.target.value);
                        setSeed(next);
                        setCustomSeed(String(next));
                      }}
                      className="bg-transparent text-xs font-semibold text-slate-800 outline-none dark:text-slate-100"
                      aria-label={t("app.seedAria")}
                    >
                      {SEED_PRESETS.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                      <option value="custom">{t("app.seedCustom")}</option>
                    </select>
                    <input
                      type="number"
                      value={customSeed}
                      onChange={(e) => setCustomSeed(e.target.value)}
                      onBlur={applySeedInput}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") applySeedInput();
                      }}
                      className="w-14 rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-xs tabular-nums text-zinc-900 outline-none focus:border-brand/40 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 sm:w-16"
                      aria-label={t("app.seedCustomAria")}
                    />
                  </label>
                </div>
              </details>

              {view === "dashboard" && permissions.canUpload ? (
                <button
                  type="button"
                  onClick={resetToUpload}
                  className="ui-btn inline-flex min-h-[32px] shrink-0 items-center rounded-md border border-transparent px-2 py-1 text-xs font-medium text-zinc-600 hover:border-zinc-200 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-900"
                >
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5 shrink-0" />
                  {t("app.newUpload")}
                </button>
              ) : null}
            </div>
          </div>
        </header>
        </div>

        <StepIndicator current={workflowStep} />

        <p className="print-only-title px-4 pt-2">
          {t("app.printTitle", { seed: scheduleResult?.seed ?? seed })}
        </p>

        <main
          key={view}
          className={`ui-page flex min-w-0 flex-1 flex-col max-md:pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] ${view === "dashboard" ? "print-schedule" : ""}`}
        >
          {view === "upload" ? (
            permissions.canUpload ? (
            <FileUpload
              seed={seed}
              onScheduleGenerated={onScheduleGenerated}
              onBusyChange={(isBusy) => {
                setBusy(isBusy);
                if (!isBusy) setBusyProgress(0);
              }}
              onProgressChange={setBusyProgress}
              onPreviewStateChange={(hasData, hasErrors) => {
                setHasPreviewData(hasData);
                setHasPreviewErrors(hasErrors);
              }}
            />
            ) : (
              <div className="mx-auto max-w-lg p-8">
                <div
                  data-hero=""
                  className="ui-surface border-amber-500/30 bg-amber-50 p-6 dark:bg-amber-950/40"
                >
                  <h2
                    data-hero-item=""
                    className="font-display text-lg font-semibold tracking-tight text-amber-950 dark:text-amber-100"
                  >
                    {t("judge.readonly")}
                  </h2>
                  <p
                    data-hero-item=""
                    className="mt-2 text-sm leading-relaxed text-amber-900 dark:text-amber-200"
                  >
                    {t("judge.title")}
                  </p>
                </div>
              </div>
            )
          ) : scheduleResult && scheduleInput ? (
            <DashboardErrorBoundary>
              <ScheduleDashboard
                result={scheduleResult}
                input={scheduleInput}
                initialRequirementsText={savedRequirementsText}
                initialRequirementsForm={savedRequirementsForm}
                onExportExcel={exportExcel}
                onExportPdf={exportPdf}
                onSaveToDatabase={saveToDatabase}
                savingToDatabase={dbSaving}
                onReset={permissions.canUpload ? resetToUpload : undefined}
                onResultChange={setScheduleResult}
                onInputChange={setScheduleInput}
              />
            </DashboardErrorBoundary>
          ) : (
            <div className="mx-auto max-w-lg p-8">
              <div data-hero="" className="ui-surface p-6">
                <h2
                  data-hero-item=""
                  className="font-display text-lg font-semibold tracking-tight"
                >
                  {t("app.noScheduleTitle")}
                </h2>
                <p
                  data-hero-item=""
                  className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400"
                >
                  {t("app.noScheduleBody")}
                </p>
                {permissions.canUpload ? (
                  <button
                    type="button"
                    data-hero-item=""
                    onClick={resetToUpload}
                    className="ui-btn-primary mt-4"
                  >
                    {t("app.goUpload")}
                  </button>
                ) : null}
              </div>
            </div>
          )}
        </main>

        <nav className="no-print fixed inset-x-0 bottom-0 z-50 border-t border-zinc-200 bg-white px-2 pt-1.5 md:hidden dark:border-[var(--ui-line)] dark:bg-[var(--ui-bg)] pb-safe">
          <div className="mx-auto flex max-w-lg gap-1">
            <button
              type="button"
              disabled={!permissions.canUpload}
              onClick={() => {
                if (!permissions.canUpload) {
                  pushToast(t("judge.readonly"), "info");
                  return;
                }
                setView("upload");
              }}
              className={
                view === "upload"
                  ? "ui-btn flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-md bg-brand-soft text-[10px] font-semibold text-brand dark:bg-[var(--ui-brand-soft)] dark:text-[var(--ui-brand)]"
                  : "ui-btn flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-md text-[10px] font-medium text-zinc-500 dark:text-zinc-400"
              }
            >
              <Upload className="h-4 w-4" />
              {t("app.nav.upload")}
            </button>
            <button
              type="button"
              disabled={!(scheduleResult && scheduleInput)}
              onClick={() => {
                if (scheduleResult && scheduleInput) setView("dashboard");
              }}
              className={
                view === "dashboard"
                  ? "ui-btn flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-md bg-brand-soft text-[10px] font-semibold text-brand dark:bg-[var(--ui-brand-soft)] dark:text-[var(--ui-brand)]"
                  : "ui-btn flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-md text-[10px] font-medium text-zinc-500 disabled:opacity-40 dark:text-zinc-400"
              }
            >
              <LayoutDashboard className="h-4 w-4" />
              {t("app.nav.dashboard")}
            </button>
            <a
              href="/about"
              aria-label={t("about.openAria")}
              className="ui-btn flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-md text-[10px] font-medium text-zinc-500 dark:text-zinc-400"
            >
              <Sparkles className="h-4 w-4" />
              {t("app.nav.about")}
            </a>
            <button
              type="button"
              onClick={openGuide}
              aria-label={t("guide.openAria")}
              className="ui-btn flex min-h-[48px] flex-1 flex-col items-center justify-center gap-0.5 rounded-md text-[10px] font-medium text-zinc-500 dark:text-zinc-400"
            >
              <BookOpen className="h-4 w-4" />
              {t("app.nav.guide")}
            </button>
          </div>
        </nav>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <ToastProvider>
          <DemoAuthProvider>
            <AppShell />
          </DemoAuthProvider>
        </ToastProvider>
      </LanguageProvider>
    </ThemeProvider>
  );
}
