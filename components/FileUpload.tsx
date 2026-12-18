"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import {
  AlertTriangle,
  FileSpreadsheet,
  FileJson,
  ClipboardList,
  Sparkles,
  Upload,
  Wand2,
  Zap,
} from "lucide-react";
import { RequirementsFormModal } from "./RequirementsFormModal";
import { RevealTextLines } from "./RevealLines";
import { SolveLoadingOverlay } from "./SolveLoadingOverlay";
import { useLanguage } from "../context/LanguageContext";
import { useToast } from "../context/ToastContext";
import { DataIssueNotice, describeFeasibilityIssue } from "./DataIssueNotice";
import { checkFeasibility, type FeasibilityReport } from "../services/feasibilityService";
import {
  generateContestBriefScenario,
  generateMediumDataset,
  generateProvinceBriefV2Scenario,
  generateThanyalakScenario,
  DATASET_ROW_TARGETS,
  type DatasetSize,
} from "../services/scenarioService";
import { solveScheduleAsync } from "../services/solveAsyncService";
import {
  REQUIREMENTS_CATEGORIES,
  applyUserRequirements,
  autoFixRows,
  buildParsedUploadState,
  buildRequirementsText,
  buildScheduleInputFromState,
  buildSolveRequestJson,
  countByCategory,
  downloadExcelTemplate,
  downloadJsonTemplate,
  downloadMockDataset,
  emptyRequirementsForm,
  formOptionsFromUploadState,
  isBlockingIssue,
  looksLikeRegionalPack,
  parseRegionalPackFiles,
  parseUploadFile,
  requirementsTextToForm,
  scheduleInputToEntityRows,
  type InvalidRow,
  type ParsedUploadState,
  type PreviewRow,
  type RequirementsCategory,
  type RequirementsFormState,
  type RowValidationIssue,
} from "../services/uploadService";
import type { ScheduleInput, ScheduleResult } from "../types/schedule";
import type { TranslationKey } from "../lib/i18n";

export type ScheduleGeneratedMeta = {
  requirementsText: string;
  requirementsForm: RequirementsFormState;
};

export type FileUploadProps = {
  seed?: number;
  onScheduleGenerated?: (
    result: ScheduleResult,
    input: ScheduleInput,
    meta?: ScheduleGeneratedMeta
  ) => void;
  onBusyChange?: (busy: boolean) => void;
  onProgressChange?: (percent: number) => void;
  onPreviewStateChange?: (hasData: boolean, hasErrors: boolean) => void;
};

const PREVIEW_COLUMNS = [
  "entity",
  "id",
  "name",
  "code",
  "type",
  "groupName",
  "day",
  "period",
  "startTime",
  "endTime",
  "capacity",
  "studentCount",
  "requiredRoomType",
  "assignedTeacherId",
  "classGroupId",
  "lockedSlots",
  "unavailableSlots",
] as const;

const ISSUE_KEY: Record<RowValidationIssue["code"], TranslationKey> = {
  duplicate_id: "upload.issue.duplicate_id",
  missing_field: "upload.issue.missing_field",
  invalid_format: "upload.issue.invalid_format",
  capacity: "upload.issue.capacity",
  teacher_capacity: "upload.issue.teacher_capacity",
};

type TFn = (key: TranslationKey, vars?: Record<string, string | number>) => string;

const FIELD_HINT: Record<string, TranslationKey> = {
  maxHoursPerDay: "upload.hint.positiveInt",
  maxHoursPerWeek: "upload.hint.positiveInt",
  periodsPerWeek: "upload.hint.positiveInt",
  capacity: "upload.hint.positiveInt",
  period: "upload.hint.positiveInt",
  studentCount: "upload.hint.nonNegInt",
  type: "upload.hint.roomType",
  requiredRoomType: "upload.hint.roomType",
  day: "upload.hint.day",
  unavailableSlots: "upload.hint.slot",
  lockedSlots: "upload.hint.slot",
  startTime: "upload.hint.time",
  endTime: "upload.hint.time",
};

function fieldLabel(t: TFn, field?: string): string {
  const top = (field ?? "").split(".")[0];
  if (!top) return "—";
  const key = `upload.field.${top}` as TranslationKey;
  const label = t(key);
  return label === key ? top : label;
}

/** Human-readable (localized) sentence for one validation issue. */
function describeIssue(
  t: TFn,
  issue: RowValidationIssue,
  entity: PreviewRow["entity"],
  rowNumberOf: (entity: PreviewRow["entity"], rowIndex: number) => number
): string {
  const field = fieldLabel(t, issue.field);
  switch (issue.code) {
    case "missing_field":
      return t("upload.issueMsg.missing_field", { field });
    case "duplicate_id":
      return t("upload.issueMsg.duplicate_id", {
        field,
        value: issue.value ?? "",
        entity: t(`upload.entity.${entity}` as TranslationKey),
        row: issue.refRow != null ? rowNumberOf(entity, issue.refRow) : "?",
      });
    case "invalid_format": {
      const top = (issue.field ?? "").split(".")[0];
      return t("upload.issueMsg.invalid_format", {
        field,
        hint: t(FIELD_HINT[top] ?? "upload.hint.generic"),
      });
    }
    case "capacity":
      return t("upload.issueMsg.capacity", issue.params ?? {});
    case "teacher_capacity":
      return t("upload.issueMsg.teacher_capacity", issue.params ?? {});
  }
}

/** Contest-brief NL block for one-click AI Prompt fill (demo / judges). */
const CONTEST_PROMPT_TH = `ครูฐารรรฎร ไม่ว่างวันศุกร์ เช้า
ครูธัญลักษณ์ ไม่ว่างวันจันทร์ ทั้งวัน
ครูอภิชาติ ไม่ว่างวันพฤหัสบดี 13:15-19:15
กลุ่ม สทลส.11 ไม่ว่างวันพุธ 08:15-11:15
Home Room เรียนช่วงวันศุกร์ เวลา 13:15-14:15
กิจกรรมองค์การวิชาชีพ2 เรียนช่วงวันศุกร์ เวลา 14:15-16:15`;

const SAMPLE_PROMPT_TH = `ครูไม่ว่างวันพุธ 08:15-12:15
ห้อง 11403 ไม่ว่างพฤหัส 13:15-15:15
ห้อง 11406 ใช้เฉพาะกิจกรรม
ใช้กลุ่ม สทลส.21-22`;

function fieldHasError(issues: RowValidationIssue[], field: string): boolean {
  return issues.some(
    (i) => !i.field || i.field === field || i.field.startsWith(`${field}.`)
  );
}

function emptyState(): ParsedUploadState {
  return {
    teachers: [],
    subjects: [],
    rooms: [],
    classGroups: [],
    timeSlots: [],
    previewRows: [],
    errorRowCount: 0,
    warningRowCount: 0,
    totalRowCount: 0,
  };
}

function runAutoFixOnState(state: ParsedUploadState): ParsedUploadState {
  if (!state.previewRows.length) return state;
  const allRows: InvalidRow[] = state.previewRows.map((row) => ({
    rowIndex: row.rowIndex,
    entity: row.entity,
    raw: row.raw,
    issues: row.issues,
  }));
  const { fixedRows, remainingErrors } = autoFixRows(allRows);
  const rebuiltRaw: Record<string, unknown>[] = [
    ...fixedRows.map((fixed) => ({
      ...(fixed.data as Record<string, unknown>),
      entity: fixed.entity,
    })),
    ...remainingErrors.map((err) => ({
      ...err.raw,
      entity: err.entity,
    })),
  ];
  // Teacher overload: raise weekly cap to the assigned load (Auto-Fix default)
  const load = new Map<string, number>();
  for (const r of rebuiltRaw) {
    if (r.entity !== "subject") continue;
    const id = String(r.assignedTeacherId ?? "").trim();
    const periods = Number(r.periodsPerWeek);
    if (id && periods > 0) load.set(id, (load.get(id) ?? 0) + periods);
  }
  for (const r of rebuiltRaw) {
    if (r.entity !== "teacher") continue;
    const need = load.get(String(r.id ?? "").trim()) ?? 0;
    if (need > Number(r.maxHoursPerWeek)) r.maxHoursPerWeek = need;
  }
  return buildParsedUploadState(rebuiltRaw);
}

export function FileUpload({
  seed = 42,
  onScheduleGenerated,
  onBusyChange,
  onProgressChange,
  onPreviewStateChange,
}: FileUploadProps) {
  const { t } = useLanguage();
  const { pushToast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const aiPromptRef = useRef<HTMLElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [state, setState] = useState<ParsedUploadState>(emptyState);
  const [solving, setSolving] = useState(false);
  const [solveProgress, setSolveProgress] = useState(0);
  const [solveMessage, setSolveMessage] = useState<string | null>(null);
  const [requirementsText, setRequirementsText] = useState("");
  const requirementsTextRef = useRef("");
  requirementsTextRef.current = requirementsText;
  const requirementsFormRef = useRef(emptyRequirementsForm());
  const [solvePayload, setSolvePayload] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [requirementsForm, setRequirementsForm] =
    useState<RequirementsFormState>(emptyRequirementsForm());
  requirementsFormRef.current = requirementsForm;
  const [requirementsOpen, setRequirementsOpen] = useState(false);
  const [requirementsCategory, setRequirementsCategory] = useState<
    RequirementsCategory | undefined
  >(undefined);
  const [pendingSolve, setPendingSolve] = useState<{
    input: ScheduleInput;
    report: FeasibilityReport;
    successToastKey: TranslationKey;
    meta?: { requirements?: string[] };
  } | null>(null);
  const [lastSolveInput, setLastSolveInput] = useState<ScheduleInput | null>(
    null
  );
  const solveAbortRef = useRef<AbortController | null>(null);

  const setBusy = useCallback(
    (busy: boolean) => {
      setSolving(busy);
      onBusyChange?.(busy);
    },
    [onBusyChange]
  );

  const cancelSolve = useCallback(() => {
    solveAbortRef.current?.abort();
    solveAbortRef.current = null;
    setBusy(false);
    setSolveProgress(0);
    onProgressChange?.(0);
    setSolveMessage(t("dash.progress.cancelled"));
    pushToast(t("dash.progress.cancelled"), "info");
  }, [setBusy, onProgressChange, pushToast, t]);

  useEffect(() => {
    return () => {
      solveAbortRef.current?.abort();
      solveAbortRef.current = null;
    };
  }, []);

  const publishPreview = useCallback(
    (next: ParsedUploadState) => {
      setState(next);
      onPreviewStateChange?.(next.totalRowCount > 0, next.errorRowCount > 0);
    },
    [onPreviewStateChange]
  );

  const resetUpload = useCallback(() => {
    setFileName(null);
    setParseError(null);
    setSolveMessage(null);
    setRequirementsText("");
    setRequirementsForm(emptyRequirementsForm());
    setRequirementsOpen(false);
    publishPreview(emptyState());
    if (inputRef.current) inputRef.current.value = "";
  }, [publishPreview]);

  const prevRowCountRef = useRef(0);
  /** After data first becomes ready, bring AI Prompt into view. */
  useEffect(() => {
    const prev = prevRowCountRef.current;
    prevRowCountRef.current = state.totalRowCount;
    if (prev > 0 || state.totalRowCount <= 0) return;
    const el = aiPromptRef.current;
    if (!el) return;
    const timer = window.setTimeout(() => {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      const area = el.querySelector("textarea");
      if (area instanceof HTMLTextAreaElement) {
        try {
          area.focus({ preventScroll: true });
        } catch {
          area.focus();
        }
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [state.totalRowCount]);

  const ingestRows = useCallback(
    (rows: Record<string, unknown>[], name: string) => {
      const next = buildParsedUploadState(rows);
      if (next.totalRowCount === 0) {
        setParseError(t("upload.msg.noRecognizable"));
        publishPreview(emptyState());
        setFileName(name);
        return;
      }
      setParseError(null);
      setSolveMessage(null);
      setFileName(name);
      publishPreview(next);
    },
    [t, publishPreview]
  );

  const handleFiles = useCallback(
    async (files: FileList | File[] | null) => {
      if (!files || files.length === 0) return;
      const list = Array.from(files);
      try {
        setParseError(null);

        // Regional contest pack: multiple CSVs (teachers/rooms/…/blocked)
        const csvOnly = list.filter((f) =>
          f.name.toLowerCase().endsWith(".csv")
        );
        if (
          list.length >= 2 &&
          csvOnly.length >= 2 &&
          looksLikeRegionalPack(csvOnly)
        ) {
          pushToast(t("upload.msg.regionalReading"), "info");
          const pack = await parseRegionalPackFiles(csvOnly);
          if (pack.errors.length) {
            setParseError(pack.errors.join(" · "));
            setFileName(pack.fileLabel);
            return;
          }
          const rows = scheduleInputToEntityRows(pack.input);
          ingestRows(rows, pack.fileLabel);
          pushToast(
            t("upload.msg.regionalOk", {
              jobs: pack.input.subjects.length,
              files: Object.keys(pack.matched).length,
            }),
            "success"
          );
          for (const w of pack.warnings.slice(0, 3)) {
            pushToast(w, "info");
          }
          return;
        }

        if (list.length > 1 && csvOnly.length === list.length) {
          setParseError(t("upload.msg.regionalIncomplete"));
          setFileName(list.map((f) => f.name).join(", "));
          return;
        }

        const file = list[0]!;
        const isPdf =
          file.name.toLowerCase().endsWith(".pdf") ||
          file.type === "application/pdf";
        if (isPdf) {
          pushToast(t("upload.msg.pdfReading"), "info");
          const { parseTeachingLoadPdf } = await import(
            "../lib/parseTeachingLoadPdf"
          );
          const { rows, meta } = await parseTeachingLoadPdf(file);
          ingestRows(rows, file.name);
          pushToast(
            t("upload.msg.pdfOk", {
              source:
                meta.source === "ocr"
                  ? t("upload.msg.pdfOcr")
                  : t("upload.msg.pdfText"),
              teacher: meta.teacherName ?? "—",
              n: meta.subjectCount,
            }),
            "success"
          );
          return;
        }

        const lower = file.name.toLowerCase();
        const isExcel =
          lower.endsWith(".xlsx") ||
          lower.endsWith(".xls") ||
          file.type ===
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
          file.type === "application/vnd.ms-excel";
        if (isExcel) {
          pushToast(t("upload.msg.excelReading"), "info");
          const buffer = await file.arrayBuffer();
          try {
            const { parseTeachingLoadExcel } = await import(
              "../lib/parseTeachingLoadExcel"
            );
            const { rows, meta } = await parseTeachingLoadExcel(buffer);
            ingestRows(rows, file.name);
            pushToast(
              t("upload.msg.excelOk", {
                sheets: meta.sheetCount,
                teachers: meta.teacherNames.join(", "),
                n: meta.subjectCount,
              }),
              "success"
            );
            return;
          } catch (err) {
            if (
              !(err instanceof Error && err.message === "NOT_TEACHING_LOAD_EXCEL")
            ) {
              throw err;
            }
          }
          const { parseExcel } = await import("../lib/parseUploadFile");
          const rows = await parseExcel(buffer);
          ingestRows(rows, file.name);
          return;
        }

        const rows = await parseUploadFile(file);
        ingestRows(rows, file.name);
      } catch (err) {
        resetUpload();
        setParseError(
          err instanceof Error ? err.message : t("upload.msg.parseFail")
        );
        setFileName(list.map((f) => f.name).join(", "));
      }
    },
    [ingestRows, resetUpload, t, pushToast]
  );

  const onDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      setDragOver(false);
      void handleFiles(e.dataTransfer.files);
    },
    [handleFiles]
  );

  const handleApplyAutoFix = useCallback(() => {
    if (state.previewRows.length === 0) {
      setSolveMessage(t("upload.msg.noRows"));
      return;
    }
    const errorCountBefore = state.errorRowCount;
    const next = runAutoFixOnState(state);
    const removed = Math.max(0, state.totalRowCount - next.totalRowCount);
    const cleared = Math.max(0, errorCountBefore - next.errorRowCount);
    const removedText =
      removed > 0 ? t("upload.msg.removedDup", { n: removed }) : "";
    publishPreview(next);
    if (next.errorRowCount === 0) {
      setSolveMessage(
        t("upload.msg.autofixOk", { cleared, removed: removedText })
      );
    } else {
      setSolveMessage(
        t("upload.msg.autofixPartial", {
          errors: next.errorRowCount,
          removed: removedText,
        })
      );
    }
  }, [state, t, publishPreview]);

  // Bring the data-issue notice into view when a solve is blocked.
  useEffect(() => {
    if (!pendingSolve) return;
    document
      .getElementById("data-issue-notice")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [pendingSolve]);

  const solveFromInput = useCallback(
    (
      input: ScheduleInput,
      successToastKey: TranslationKey = "toast.scheduleReady",
      meta?: { requirements?: string[] },
      options?: { force?: boolean }
    ) => {
      if (!options?.force) {
        const report = checkFeasibility(input);
        if (!report.ok) {
          setPendingSolve({ input, report, successToastKey, meta });
          return;
        }
      }
      setPendingSolve(null);
      solveAbortRef.current?.abort();
      const controller = new AbortController();
      solveAbortRef.current = controller;
      setLastSolveInput(input);
      setSolvePayload(
        buildSolveRequestJson(input, {
          seed,
          prompt: requirementsTextRef.current,
          requirements: meta?.requirements,
        })
      );
      setBusy(true);
      setSolveProgress(4);
      onProgressChange?.(4);
      setSolveMessage(t("upload.msg.solving"));

      void (async () => {
        try {
          const result = await solveScheduleAsync(input, {
            seed,
            signal: controller.signal,
            onProgress: ({ percent }) => {
              if (controller.signal.aborted) return;
              setSolveProgress(percent);
              onProgressChange?.(percent);
              if (percent < 35) setSolveMessage(t("loading.tip.constraints"));
              else if (percent < 70) setSolveMessage(t("loading.tip.blocks"));
              else if (percent < 90) setSolveMessage(t("loading.tip.rooms"));
              else setSolveMessage(t("loading.tip.optimize"));
            },
          });
          if (controller.signal.aborted) return;
          setSolveProgress(100);
          onProgressChange?.(100);
          const partialNote =
            result.isPartial || result.completionRate < 100
              ? ` · ${t("dash.partialBadge", {
                  rate: result.completionRate.toFixed(1),
                })}`
              : "";
          setSolveMessage(
            result.assignments.length === 0
              ? t("upload.msg.solvedEmpty", { ms: result.executionTimeMs })
              : `${t("upload.msg.solvedOk", {
                  count: result.assignments.length,
                  ms: result.executionTimeMs,
                })}${partialNote}`
          );
          pushToast(t(successToastKey), "success");
          onScheduleGenerated?.(result, input, {
            requirementsText: requirementsTextRef.current,
            requirementsForm: requirementsFormRef.current,
          });
        } catch (err) {
          if ((err as DOMException)?.name === "AbortError") return;
          const msg =
            err instanceof Error ? err.message : t("upload.msg.solverFail");
          setSolveMessage(msg);
          pushToast(msg, "error");
        } finally {
          if (solveAbortRef.current === controller) {
            solveAbortRef.current = null;
          }
          if (!controller.signal.aborted) {
            setBusy(false);
            window.setTimeout(() => {
              setSolveProgress(0);
              onProgressChange?.(0);
            }, 160);
          }
        }
      })();
    },
    [seed, onScheduleGenerated, onProgressChange, pushToast, setBusy, t]
  );

  const confirmAndSolve = useCallback(() => {
    const { input, blockingErrors } = buildScheduleInputFromState(state);
    if (!input) {
      const msg = t("upload.msg.cannotSolve", {
        errors: blockingErrors.join(" "),
      });
      setSolveMessage(msg);
      pushToast(msg, "error");
      return;
    }
    const { input: withReqs, summary } = applyUserRequirements(
      input,
      requirementsText
    );
    if (summary.length) {
      pushToast(
        t("upload.msg.requirementsApplied", { n: summary.length }),
        "info"
      );
      setSolveMessage(summary.join(" · "));
    }
    solveFromInput(withReqs, "toast.scheduleReady", { requirements: summary });
  }, [state, requirementsText, t, pushToast, solveFromInput]);

  const handleAutoFixAndGenerate = useCallback(() => {
    pushToast(t("toast.autofixGenerate"), "info");
    const cleaned = runAutoFixOnState(state);
    publishPreview(cleaned);
    const { input, blockingErrors } = buildScheduleInputFromState(cleaned);
    if (!input) {
      const msg = t("upload.msg.cannotSolve", {
        errors: blockingErrors.join(" "),
      });
      setSolveMessage(msg);
      pushToast(msg, "error");
      return;
    }
    const { input: withReqs, summary } = applyUserRequirements(
      input,
      requirementsText
    );
    solveFromInput(withReqs, "toast.scheduleReady", { requirements: summary });
  }, [state, requirementsText, t, pushToast, publishPreview, solveFromInput]);

  const handleQuickDemo = useCallback(() => {
    pushToast(t("toast.demoStart"), "info");
    const input = generateMediumDataset();
    solveFromInput(input, "toast.demoDone");
  }, [pushToast, t, solveFromInput]);

  const handleThanyalakScenario = useCallback(() => {
    pushToast(t("upload.scenarioThanyalakHint"), "info");
    const input = generateThanyalakScenario();
    solveFromInput(input, "toast.demoDone");
  }, [pushToast, t, solveFromInput]);

  const handleContestBriefScenario = useCallback(() => {
    pushToast(t("upload.scenarioContestHint"), "info");
    const input = generateContestBriefScenario();
    solveFromInput(input, "toast.demoDone");
  }, [pushToast, t, solveFromInput]);

  const handleProvinceBriefScenario = useCallback(() => {
    pushToast(t("upload.scenarioProvinceHint"), "info");
    const input = generateProvinceBriefV2Scenario();
    solveFromInput(input, "toast.demoDone");
  }, [pushToast, t, solveFromInput]);

  const templates: Array<{ size: DatasetSize; labelKey: TranslationKey }> = [
    { size: "small", labelKey: "upload.templateSmall" },
    { size: "medium", labelKey: "upload.templateMedium" },
    { size: "large", labelKey: "upload.templateLarge" },
  ];

  const visibleColumns = useMemo(() => {
    const used = new Set<string>(["entity"]);
    for (const row of state.previewRows) {
      for (const [key, value] of Object.entries(row.values)) {
        if (value) used.add(key);
      }
    }
    return PREVIEW_COLUMNS.filter((c) => used.has(c));
  }, [state.previewRows]);

  const rowNumberOf = useMemo(() => {
    const map = new Map<string, number>();
    state.previewRows.forEach((row, idx) => {
      map.set(`${row.entity}:${row.rowIndex}`, idx + 1);
    });
    return (entity: PreviewRow["entity"], rowIndex: number) =>
      map.get(`${entity}:${rowIndex}`) ?? rowIndex + 1;
  }, [state.previewRows]);

  const issueTypeCounts = useMemo(() => {
    const counts = new Map<RowValidationIssue["code"], number>();
    for (const row of state.previewRows) {
      for (const issue of row.issues) {
        counts.set(issue.code, (counts.get(issue.code) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries());
  }, [state.previewRows]);

  const canSolve =
    state.totalRowCount > 0 && state.errorRowCount === 0 && !solving;
  const hasErrors = state.errorRowCount > 0;

  const requirementsPreview = useMemo(() => {
    if (!requirementsText.trim() || state.totalRowCount === 0) return [];
    const { input } = buildScheduleInputFromState(state);
    if (!input) return [];
    return applyUserRequirements(input, requirementsText).summary;
  }, [requirementsText, state]);

  const readiness = useMemo(() => {
    if (state.totalRowCount === 0 || state.errorRowCount > 0) return null;
    const { input } = buildScheduleInputFromState(state);
    if (!input) return null;
    const applied = requirementsText.trim()
      ? applyUserRequirements(input, requirementsText).input
      : input;
    return checkFeasibility(applied);
  }, [state, requirementsText]);

  // Free-typed prompt → advanced-settings form draft. When the prompt was
  // produced by the form itself, keep the user's form rows as-is.
  const formOptions = useMemo(() => formOptionsFromUploadState(state), [state]);
  const promptMatchesForm = useMemo(
    () =>
      requirementsText.trim() ===
      buildRequirementsText(requirementsForm).trim(),
    [requirementsText, requirementsForm]
  );
  const promptDraft = useMemo(() => {
    if (promptMatchesForm || !requirementsText.trim()) return null;
    if (state.totalRowCount === 0) return null;
    return requirementsTextToForm(requirementsText, formOptions);
  }, [promptMatchesForm, requirementsText, formOptions, state.totalRowCount]);
  const modalForm = promptDraft?.form ?? requirementsForm;
  const promptCategoryCounts = useMemo(
    () => countByCategory(modalForm),
    [modalForm]
  );
  const promptCategories = requirementsText.trim()
    ? REQUIREMENTS_CATEGORIES.filter((c) => promptCategoryCounts[c] > 0)
    : [];
  const openRequirementsForm = useCallback(
    (category?: RequirementsCategory) => {
      setRequirementsCategory(category);
      setRequirementsOpen(true);
    },
    []
  );

  const isEmptyHome = state.totalRowCount === 0;

  return (
    <div
      className={`mx-auto flex w-full min-w-0 max-w-7xl flex-col gap-3 p-3 sm:gap-4 sm:p-5 ${
        isEmptyHome ? "min-h-0 flex-1" : "pb-36 md:pb-5"
      }`}
    >
      {pendingSolve ? (() => {
        const errorIssues = pendingSolve.report.issues.filter(
          (issue) => issue.severity === "ERROR"
        );
        const shown = errorIssues.slice(0, 8);
        return (
          <DataIssueNotice
            variant="banner"
            title={t("issue.title")}
            intro={t("issue.introBefore")}
            sectionLabel={t("issue.section")}
            lines={shown.map((issue, index) =>
              describeFeasibilityIssue(issue, index, t)
            )}
            moreLabel={
              errorIssues.length > shown.length
                ? t("issue.more", { count: errorIssues.length - shown.length })
                : undefined
            }
            fixLabel={t("issue.fix")}
            aiLabel={t("issue.aiRun")}
            acceptPrimary={false}
            onFix={() => {
              setPendingSolve(null);
              document
                .getElementById("upload-section")
                ?.scrollIntoView({ behavior: "smooth", block: "start" });
            }}
            onAccept={() => {
              const pending = pendingSolve;
              setPendingSolve(null);
              solveFromInput(pending.input, pending.successToastKey, pending.meta, {
                force: true,
              });
            }}
          />
        );
      })() : null}
      {/* Primary: upload your own file */}
      <section
        id="upload-section"
        data-hero=""
        data-hero-card={isEmptyHome ? "" : undefined}
        className={
          isEmptyHome
            ? "home-upload-card"
            : "ui-surface p-4"
        }
      >
        <div className="min-w-0">
          {isEmptyHome ? (
            <>
              <p data-hero-item="" className="home-upload-badge">
                {t("steps.upload")}
              </p>
              <h2 data-hero-item="" className="home-upload-title font-display">
                {t("upload.title")}
              </h2>
              <p data-hero-item="" className="home-upload-hint">
                {t("upload.heroHint")}
              </p>
            </>
          ) : (
            <>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                {t("steps.upload")}
              </p>
              <h2 className="font-display mt-1 text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-lg">
                {t("upload.title")}
              </h2>
            </>
          )}
        </div>

        <div
          data-hero-item={isEmptyHome ? "" : undefined}
          role="button"
          tabIndex={0}
          onKeyDown={(e: KeyboardEvent<HTMLDivElement>) => {
            if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
          }}
          onDragEnter={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setDragOver(false);
          }}
          onDrop={onDrop}
          onClick={() => inputRef.current?.click()}
          className={
            isEmptyHome
              ? `home-upload-drop touch-manipulation${dragOver ? " is-over" : ""}`
              : dragOver
                ? "mt-3 flex min-h-[56px] cursor-pointer items-center justify-between gap-3 rounded-lg border border-dashed border-brand bg-brand-soft px-3 py-2.5 touch-manipulation dark:bg-brand/20"
                : "mt-3 flex min-h-[56px] cursor-pointer items-center justify-between gap-3 rounded-lg border border-dashed border-emerald-500/40 bg-emerald-500/5 px-3 py-2.5 touch-manipulation hover:border-brand/40 dark:border-emerald-400/30 dark:bg-emerald-500/10"
          }
        >
          {isEmptyHome ? (
            <>
              <span className="home-upload-drop__icon" aria-hidden>
                <Upload className="h-5 w-5" />
              </span>
              <p className="home-upload-drop__title hidden sm:block">
                {t("upload.dropzoneTitle")}
              </p>
              <p className="home-upload-drop__title sm:hidden">
                {t("upload.tapToSelect")}
              </p>
              <p className="home-upload-drop__hint">{t("upload.dropzoneHint")}</p>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  inputRef.current?.click();
                }}
                className="ui-btn-primary mt-3 inline-flex min-h-[44px] items-center justify-center px-4 sm:hidden"
              >
                <FileSpreadsheet className="mr-2 h-4 w-4 shrink-0" />
                {t("upload.tapToSelect")}
              </button>
            </>
          ) : (
            <>
              <div className="min-w-0 flex-1 text-left">
                <p className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                  {fileName
                    ? t("upload.loaded", { name: fileName })
                    : t("upload.dropzoneTitle")}
                </p>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {state.errorRowCount > 0
                    ? t("upload.rowErrors", { count: state.errorRowCount })
                    : t("upload.allValid", { total: state.totalRowCount })}
                </p>
              </div>
              <span className="shrink-0 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-zinc-700 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200">
                {t("upload.reupload")}
              </span>
            </>
          )}
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".csv,.json,.xlsx,.xls,.pdf,text/csv,application/json,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
            className="hidden"
            onChange={(e) => void handleFiles(e.target.files)}
          />
        </div>

        {isEmptyHome ? (
          <div data-hero-item="" className="home-upload-tools">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {t("upload.subtitle")}
            </p>
            <div className="flex flex-wrap gap-2">
              {templates.map((tmpl) => (
                <button
                  key={tmpl.size}
                  type="button"
                  onClick={() => downloadMockDataset(tmpl.size)}
                  className="home-upload-chip"
                >
                  {t(tmpl.labelKey, { n: DATASET_ROW_TARGETS[tmpl.size] })}
                </button>
              ))}
              <button
                type="button"
                onClick={() => downloadExcelTemplate("medium")}
                className="home-upload-chip home-upload-chip--excel"
              >
                <FileSpreadsheet className="mr-2 h-4 w-4 shrink-0" />
                {t("upload.templateExcel")}
              </button>
              <button
                type="button"
                onClick={() => downloadJsonTemplate("small")}
                className="home-upload-chip home-upload-chip--json"
              >
                <FileJson className="mr-2 h-4 w-4 shrink-0" />
                {t("upload.templateJson")}
              </button>
            </div>
          </div>
        ) : null}

        {parseError ? (
          <p className="mt-3 rounded-md border border-rose-500/20 bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-300">
            {parseError}
          </p>
        ) : null}
      </section>

      {state.totalRowCount > 0 ? (
        <section
          ref={aiPromptRef}
          id="ai-prompt"
          data-reveal-section=""
          className="scroll-mt-32 rounded-xl border border-brand/20 bg-gradient-to-b from-brand-soft/80 to-white p-4 shadow-soft dark:from-blue-950/40 dark:to-zinc-950 dark:border-blue-500/25"
        >
          <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-brand dark:text-blue-300">
                <Sparkles className="h-3.5 w-3.5" aria-hidden />
                Step 2 · AI
              </p>
              <h3 className="font-display mt-1 text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-lg">
                {t("upload.requirements.title")}
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                {t("upload.requirements.hint")}
              </p>
              <p className="mt-1.5 text-xs font-semibold text-brand/80 dark:text-blue-300/90">
                {t("upload.requirements.pipeline")}
              </p>
            </div>
            <p className="shrink-0 text-xs text-zinc-500 dark:text-zinc-400">
              {t("upload.requirements.optional")}
            </p>
          </div>

          <label className="mt-3 block">
            <span className="sr-only">{t("upload.requirements.title")}</span>
            <textarea
              value={requirementsText}
              onChange={(e) => setRequirementsText(e.target.value)}
              rows={6}
              placeholder={t("upload.requirements.placeholder")}
              disabled={solving}
              className="w-full resize-y rounded-lg border border-brand/25 bg-white px-3.5 py-3 text-sm leading-relaxed text-zinc-900 shadow-sm outline-none transition-colors placeholder:text-zinc-400 focus:border-brand/50 focus:ring-2 focus:ring-brand/15 disabled:opacity-50 dark:border-blue-500/30 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
            />
          </label>

          <div className="mt-2.5 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={solving}
              onClick={() => setRequirementsText(CONTEST_PROMPT_TH)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-sky-500/40 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-950 hover:bg-sky-100 disabled:opacity-50 dark:border-sky-400/40 dark:bg-sky-500/15 dark:text-sky-100 dark:hover:bg-sky-500/25"
            >
              <Zap className="h-3.5 w-3.5 shrink-0" aria-hidden />
              {t("upload.requirements.chipContest")}
            </button>
            <button
              type="button"
              disabled={solving}
              onClick={() => setRequirementsText(SAMPLE_PROMPT_TH)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Wand2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
              {t("upload.requirements.chipSample")}
            </button>
            {requirementsText.trim() ? (
              <button
                type="button"
                disabled={solving}
                onClick={() => {
                  setRequirementsText("");
                  setRequirementsForm(emptyRequirementsForm());
                }}
                className="inline-flex min-h-[40px] items-center justify-center rounded-md border border-transparent px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:text-rose-300 dark:hover:bg-rose-500/10"
              >
                {t("upload.requirements.clear")}
              </button>
            ) : null}
          </div>

          {requirementsPreview.length > 0 ? (
            <div className="mt-3 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2.5 dark:bg-emerald-500/10">
              <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                {t("upload.requirements.understood", {
                  n: requirementsPreview.length,
                })}
              </p>
              <RevealTextLines
                text={requirementsPreview.join("\n")}
                className="mt-1 space-y-0.5"
                lineClassName="text-xs leading-relaxed text-emerald-900/85 before:mr-1.5 before:content-['•'] dark:text-emerald-100/85"
              />
            </div>
          ) : null}

          {promptCategories.length > 0 ? (
            <div className="mt-2.5">
              <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                {t("upload.requirements.categorized")}
                <span className="ml-1.5 font-normal text-zinc-500 dark:text-zinc-400">
                  · {t("upload.requirements.categorizedHint")}
                </span>
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {promptCategories.map((c) => (
                  <button
                    key={c}
                    type="button"
                    disabled={solving}
                    onClick={() => openRequirementsForm(c)}
                    className={
                      c === "notes"
                        ? "inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 dark:border-amber-400/30 dark:bg-amber-500/10 dark:text-amber-100"
                        : "inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-brand/25 bg-white px-3 py-1 text-xs font-semibold text-zinc-800 hover:bg-brand-soft disabled:opacity-50 dark:border-blue-500/30 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-blue-950/40"
                    }
                  >
                    {t(`reqForm.cat.${c}` as TranslationKey)}
                    <span className="rounded-full bg-zinc-900/5 px-1.5 text-[11px] tabular-nums dark:bg-white/10">
                      {promptCategoryCounts[c]}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {readiness ? (
            <div
              className={
                readiness.ok
                  ? readiness.issues.some((i) => i.severity === "WARN")
                    ? "mt-3 rounded-lg border border-amber-500/30 bg-amber-50 px-3 py-2.5 dark:border-amber-400/30 dark:bg-amber-950/30"
                    : "mt-3 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2.5"
                  : "mt-3 rounded-lg border border-rose-500/30 bg-rose-50 px-3 py-2.5 dark:border-rose-400/30 dark:bg-rose-950/30"
              }
              role="status"
            >
              <p
                className={
                  readiness.ok
                    ? readiness.issues.some((i) => i.severity === "WARN")
                      ? "text-sm font-semibold text-amber-950 dark:text-amber-100"
                      : "text-sm font-semibold text-emerald-900 dark:text-emerald-100"
                    : "text-sm font-semibold text-rose-900 dark:text-rose-100"
                }
              >
                {readiness.ok
                  ? readiness.issues.some((i) => i.severity === "WARN")
                    ? t("ready.warn", {
                        n: readiness.issues.filter((i) => i.severity === "WARN").length,
                      })
                    : t("ready.ok")
                  : t("ready.error")}
              </p>
              <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-300">
                {t("ready.summary", {
                  demand: readiness.totalDemandPeriods,
                  max: readiness.maxPlaceablePeriods,
                })}
                {!readiness.ok
                  ? ` · ${t("ready.short", { n: readiness.unplaceablePeriods })}`
                  : ""}
              </p>
              {!readiness.ok || readiness.issues.some((i) => i.severity === "WARN") ? (
                <ul className="mt-1.5 space-y-1">
                  {readiness.issues
                    .filter((issue) => !readiness.ok ? issue.severity === "ERROR" : issue.severity === "WARN")
                    .slice(0, 4)
                    .map((issue, index) => {
                      const line = describeFeasibilityIssue(issue, index, t);
                      return (
                        <li key={line.id} className="text-xs leading-relaxed text-zinc-800 dark:text-zinc-100">
                          {line.text}
                          {line.hint ? (
                            <span className="mt-0.5 block text-zinc-500 dark:text-zinc-400">{line.hint}</span>
                          ) : null}
                        </li>
                      );
                    })}
                </ul>
              ) : null}
            </div>
          ) : null}

          <div className="mt-3 flex flex-col gap-2 border-t border-brand/10 pt-3 dark:border-blue-500/15 sm:flex-row sm:flex-wrap sm:items-center">
            <button
              type="button"
              onClick={confirmAndSolve}
              disabled={!canSolve}
              className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-md bg-brand px-4 py-2.5 text-sm font-semibold text-white transition-transform duration-150 hover:bg-brand-dark active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none sm:min-w-[14rem]"
            >
              <Sparkles className="h-4 w-4 shrink-0" aria-hidden />
              {solving ? t("upload.generating") : t("upload.confirm")}
            </button>
            <button
              type="button"
              disabled={solving}
              onClick={() => openRequirementsForm()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-zinc-200 bg-white/90 px-4 py-2 text-sm font-semibold text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <ClipboardList className="h-4 w-4 shrink-0" aria-hidden />
              {requirementsText.trim()
                ? t("upload.requirements.editForm")
                : t("upload.requirements.openForm")}
            </button>
            <button
              type="button"
              onClick={resetUpload}
              className="min-h-[44px] rounded-md border border-transparent px-4 py-2 text-sm font-medium text-zinc-600 transition-transform duration-150 hover:border-zinc-200 hover:bg-zinc-50 hover:text-zinc-900 active:scale-95 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
            >
              {t("upload.reupload")}
            </button>
          </div>
        </section>
      ) : (
        <section data-hero-card="" className="home-upload-samples shrink-0">
          <div data-hero-item="" className="min-w-0">
            <p className="home-upload-badge">{t("upload.trySamples")}</p>
            <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
              {t("upload.quickDemoHint")}
            </p>
          </div>
          <div data-hero-item="" className="home-upload-samples__grid">
            <button
              type="button"
              onClick={handleQuickDemo}
              disabled={solving}
              className="home-scenario home-scenario--primary"
            >
              {solving ? (
                <Sparkles className="h-4 w-4 shrink-0 text-blue-100" />
              ) : (
                <Zap className="h-4 w-4 shrink-0 text-amber-200" />
              )}
              <span className="min-w-0 truncate">
                {solving ? t("upload.generating") : t("upload.quickDemo")}
              </span>
            </button>
            <button
              type="button"
              onClick={handleThanyalakScenario}
              disabled={solving}
              className="home-scenario home-scenario--amber"
              title={t("upload.scenarioThanyalakHint")}
            >
              <span className="min-w-0 truncate">
                {t("upload.scenarioThanyalak")}
              </span>
            </button>
            <button
              type="button"
              onClick={handleContestBriefScenario}
              disabled={solving}
              className="home-scenario home-scenario--sky"
              title={t("upload.scenarioContestHint")}
            >
              <span className="min-w-0 truncate">
                {t("upload.scenarioContest")}
              </span>
            </button>
            <button
              type="button"
              onClick={handleProvinceBriefScenario}
              disabled={solving}
              className="home-scenario home-scenario--emerald"
              title={t("upload.scenarioProvinceHint")}
            >
              <span className="min-w-0 truncate">
                {t("upload.scenarioProvince")}
              </span>
            </button>
          </div>
        </section>
      )}

      <RequirementsFormModal
        open={requirementsOpen}
        state={state}
        initialForm={modalForm}
        initialCategory={requirementsCategory}
        importInfo={
          promptDraft
            ? {
                mapped: promptDraft.mappedClauses,
                unmapped: promptDraft.unmappedClauses.length,
              }
            : null
        }
        onClose={() => setRequirementsOpen(false)}
        onApply={(text, form) => {
          setRequirementsText(text);
          setRequirementsForm(form);
        }}
      />

      {state.totalRowCount > 0 ? (
        <section data-reveal-section="" className="ui-surface overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200/80 px-3 py-2.5 dark:border-zinc-800">
            <div>
              <h3 className="text-sm font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                {t("upload.previewTitle")}
              </h3>
              <p
                className={
                  state.errorRowCount > 0
                    ? "mt-0.5 text-sm text-rose-700 dark:text-rose-300"
                    : "mt-0.5 text-sm text-emerald-700 dark:text-emerald-300"
                }
              >
                {state.errorRowCount > 0
                  ? t("upload.errorsFound", {
                      errors: state.errorRowCount,
                      total: state.totalRowCount,
                    })
                  : t("upload.allValid", { total: state.totalRowCount })}
              </p>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                {t("upload.counts", {
                  total: state.totalRowCount,
                  valid: Math.max(
                    0,
                    state.totalRowCount -
                      state.errorRowCount -
                      state.warningRowCount
                  ),
                  errors: state.errorRowCount,
                  warnings: state.warningRowCount,
                })}
              </p>
              {state.errorRowCount > 0 ? (
                <p className="mt-0.5 text-xs font-medium text-rose-700 dark:text-rose-300">
                  {t("upload.blockedHint")}
                </p>
              ) : null}
            </div>
            {issueTypeCounts.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                  {t("upload.issueSummaryTitle")}:
                </span>
                {issueTypeCounts.map(([code, count]) => (
                  <span
                    key={code}
                    className={
                      code === "capacity"
                        ? "inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-200"
                        : "inline-flex items-center rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-xs font-semibold text-rose-700 dark:text-rose-200"
                    }
                  >
                    {t(ISSUE_KEY[code])} × {count}
                  </span>
                ))}
              </div>
            ) : null}
          </div>

          <div className="w-full max-w-full overflow-x-hidden">
            <table className="w-full table-fixed border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-semibold uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-white">
                  <th className="w-10 px-1.5 py-2 sm:w-12 sm:px-2">#</th>
                  {visibleColumns.map((col) => (
                    <th
                      key={col}
                      className="truncate px-1.5 py-2 sm:px-2"
                      title={col}
                    >
                      {col}
                    </th>
                  ))}
                  <th className="w-[5.5rem] px-1.5 py-2 sm:w-28 sm:px-2">
                    {t("upload.statusCol")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {state.previewRows.map((row, idx) => (
                  <PreviewTableRow
                    key={row.key}
                    row={row}
                    displayIndex={idx + 1}
                    columns={visibleColumns}
                    rowNumberOf={rowNumberOf}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {state.totalRowCount > 0 ? (
      <section className="hidden flex-col gap-2 sm:flex sm:flex-row sm:flex-wrap sm:items-center">
        {hasErrors ? (
          <button
            type="button"
            onClick={handleAutoFixAndGenerate}
            disabled={solving}
            className="inline-flex min-h-[44px] items-center rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white transition-transform duration-150 hover:bg-brand-dark active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            <Wand2 className="mr-2 h-4 w-4 shrink-0 text-emerald-200" />
            {solving ? t("upload.generating") : t("upload.autoFixGenerate")}
          </button>
        ) : null}

        <button
          type="button"
          onClick={resetUpload}
          className="min-h-[44px] rounded-md border border-zinc-200 px-4 py-2 text-sm font-medium text-zinc-700 transition-transform duration-150 hover:bg-zinc-50 active:scale-95 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          {t("upload.reupload")}
        </button>
        <button
          type="button"
          onClick={handleApplyAutoFix}
          disabled={solving}
          className="inline-flex min-h-[44px] items-center rounded-md border border-zinc-200/80 bg-white px-4 py-2 text-sm font-medium text-zinc-700 transition-transform duration-150 hover:bg-zinc-50 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
        >
          <Wand2 className="mr-2 h-4 w-4 shrink-0 text-emerald-500 dark:text-emerald-300" />
          {t("upload.autoFix")}
        </button>
        <button
          type="button"
          onClick={confirmAndSolve}
          disabled={!canSolve}
          className={
            hasErrors
              ? "min-h-[44px] rounded-md border border-zinc-200/80 bg-white px-4 py-2 text-sm font-medium text-zinc-700 transition-transform duration-150 hover:bg-zinc-50 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
              : "min-h-[44px] rounded-md bg-brand px-4 py-2 text-sm font-semibold text-white transition-transform duration-150 hover:bg-brand-dark active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
          }
        >
          {solving ? t("upload.generating") : t("upload.confirm")}
        </button>
      </section>
      ) : null}

      {solving ? (
        <SolveLoadingOverlay
          progress={solveProgress}
          message={solveMessage}
          onCancel={cancelSolve}
          payload={solvePayload}
        />
      ) : null}

      {!solving && lastSolveInput && solveProgress === 0 && solveMessage ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-zinc-200/80 bg-zinc-50 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900">
          <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-200">{solveMessage}</p>
          <button
            type="button"
            onClick={() => solveFromInput(lastSolveInput)}
            className="rounded-md border border-zinc-200/80 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
          >
            {t("dash.progress.retry")}
          </button>
        </div>
      ) : !solving && solveMessage ? (
        <p className="rounded-md border border-zinc-200/80 bg-zinc-50 px-3 py-2 text-sm leading-relaxed text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200">
          {solveMessage}
        </p>
      ) : null}

      {/* Mobile sticky actions — only when a file is loaded */}
      {state.totalRowCount > 0 ? (
      <div className="ui-bar-enter fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom,0px))] z-40 border-t border-zinc-200 bg-white md:hidden dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto flex max-w-7xl gap-2 px-3 py-2">
          <button
            type="button"
            onClick={handleApplyAutoFix}
            disabled={solving}
            className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-md border border-zinc-200 bg-white px-2 text-sm font-semibold text-zinc-800 transition-transform active:scale-95 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          >
            <Wand2 className="mr-1.5 h-4 w-4 shrink-0 text-brand" />
            <span className="truncate">{t("upload.autoFix")}</span>
          </button>
          {hasErrors ? (
            <button
              type="button"
              onClick={handleAutoFixAndGenerate}
              disabled={solving}
              className="inline-flex min-h-[44px] flex-[1.4] items-center justify-center rounded-md bg-brand px-2 text-sm font-semibold text-white transition-transform hover:bg-brand-dark active:scale-95 disabled:opacity-40"
            >
              <Wand2 className="mr-1.5 h-4 w-4 shrink-0 text-blue-200" />
              <span className="truncate">
                {solving ? t("upload.generating") : t("upload.autoFixGenerate")}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={confirmAndSolve}
              disabled={!canSolve}
              className="inline-flex min-h-[44px] flex-[1.4] items-center justify-center rounded-md bg-brand px-2 text-sm font-semibold text-white transition-transform hover:bg-brand-dark active:scale-95 disabled:opacity-40"
            >
              <span className="truncate">
                {solving ? t("upload.generating") : t("upload.confirm")}
              </span>
            </button>
          )}
        </div>
      </div>
      ) : null}
    </div>
  );
}

function PreviewTableRow({
  row,
  displayIndex,
  columns,
  rowNumberOf,
}: {
  row: PreviewRow;
  displayIndex: number;
  columns: readonly string[];
  rowNumberOf: (entity: PreviewRow["entity"], rowIndex: number) => number;
}) {
  const { t } = useLanguage();
  const hasIssues = row.issues.length > 0;
  const hasError = row.issues.some(isBlockingIssue);
  const errorCount = row.issues.filter(isBlockingIssue).length;
  const warnCount = row.issues.length - errorCount;

  const issueTitle = (issues: RowValidationIssue[], field?: string) => {
    const relevant = field
      ? issues.filter(
          (i) =>
            !i.field || i.field === field || i.field.startsWith(`${field}.`)
        )
      : issues;
    if (!relevant.length) return "";
    return relevant
      .map(
        (i) =>
          `${t(ISSUE_KEY[i.code])}: ${describeIssue(t, i, row.entity, rowNumberOf)}`
      )
      .join("\n");
  };

  return (
    <>
    <tr
      className={
        hasError
          ? "border-b border-rose-100 bg-rose-50/40 dark:border-rose-900/50 dark:bg-rose-950/40"
          : hasIssues
            ? "border-b border-amber-100 bg-amber-50/50 dark:border-amber-900/50 dark:bg-amber-950/30"
            : "border-b border-zinc-100 bg-white dark:border-zinc-800 dark:bg-zinc-950"
      }
    >
      <td className="px-1.5 py-2 align-top tabular-nums text-zinc-500 dark:text-zinc-300 sm:px-2">
        {displayIndex}
      </td>
      {columns.map((col) => {
        const value = row.values[col] ?? "";
        const errored = fieldHasError(row.issues, col);
        const title = errored ? issueTitle(row.issues, col) : String(value);
        const cellIssue = row.issues.find(
          (i) => !i.field || i.field === col || i.field.startsWith(`${col}.`)
        );
        const code = cellIssue?.code;
        const cellWarn = cellIssue ? !isBlockingIssue(cellIssue) : false;

        return (
          <td key={col} className="max-w-0 px-1.5 py-2 align-top sm:px-2">
            {errored ? (
              <span
                title={title}
                className={
                  cellWarn
                    ? "inline-flex w-full min-w-0 max-w-full items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-1 py-0.5 text-amber-900 dark:text-amber-100"
                    : "inline-flex w-full min-w-0 max-w-full items-center gap-1 rounded-md border border-rose-500/20 bg-rose-500/10 px-1 py-0.5 text-rose-800 dark:text-rose-100"
                }
              >
                <AlertTriangle
                  className={
                    cellWarn
                      ? "h-3.5 w-3.5 shrink-0 text-amber-500"
                      : "h-3.5 w-3.5 shrink-0 text-rose-500"
                  }
                />
                <span className="min-w-0 flex-1 truncate text-xs sm:text-sm">
                  {value || "—"}
                </span>
                <span
                  className={
                    cellWarn
                      ? "shrink-0 rounded bg-amber-600 px-1 text-[10px] font-semibold text-white"
                      : "shrink-0 rounded bg-rose-600 px-1 text-[10px] font-semibold text-white"
                  }
                >
                  {code ? t(ISSUE_KEY[code]) : t("upload.badgeErr")}
                </span>
              </span>
            ) : (
              <span
                title={String(value)}
                className="block truncate text-xs text-zinc-800 dark:text-white sm:text-sm"
              >
                {value}
              </span>
            )}
          </td>
        );
      })}
      <td className="px-1.5 py-2 align-top sm:px-2">
        {hasError ? (
          <span
            title={issueTitle(row.issues)}
            className="inline-flex max-w-full items-center gap-1 rounded-md border border-rose-500/20 bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:text-rose-200 sm:gap-1.5 sm:text-[11px]"
          >
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-500" />
            <span className="truncate">
              {t("upload.rowErrors", { count: errorCount })}
            </span>
          </span>
        ) : hasIssues ? (
          <span
            title={issueTitle(row.issues)}
            className="inline-flex max-w-full items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-200 sm:gap-1.5 sm:text-[11px]"
          >
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-500" />
            <span className="truncate">
              {t("upload.issueWarnTag")} {warnCount}
            </span>
          </span>
        ) : (
          <span className="inline-flex max-w-full items-center gap-1 rounded-md border border-emerald-500/20 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:border-emerald-400/30 dark:text-emerald-200 sm:gap-1.5 sm:text-[11px]">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />
            <span className="truncate">{t("upload.rowOk")}</span>
          </span>
        )}
      </td>
    </tr>
    {hasIssues ? (
      <tr
        className={
          hasError
            ? "border-b border-rose-100 bg-rose-50/70 dark:border-rose-900/50 dark:bg-rose-950/50"
            : "border-b border-amber-100 bg-amber-50/70 dark:border-amber-900/50 dark:bg-amber-950/40"
        }
      >
        <td />
        <td colSpan={columns.length + 1} className="px-1.5 pb-2 sm:px-2">
          <ul className="space-y-1">
            {row.issues.map((issue, i) => {
              const warn = !isBlockingIssue(issue);
              return (
                <li
                  key={`${issue.code}-${issue.field ?? ""}-${i}`}
                  className={
                    warn
                      ? "flex items-start gap-1.5 text-xs text-amber-900 dark:text-amber-100 sm:text-sm"
                      : "flex items-start gap-1.5 text-xs text-rose-800 dark:text-rose-100 sm:text-sm"
                  }
                >
                  <AlertTriangle
                    className={
                      warn
                        ? "mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500"
                        : "mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500"
                    }
                  />
                  <span className="min-w-0 break-words">
                    <span className="font-semibold">
                      {t("upload.rowLabel", { n: displayIndex })} ·{" "}
                      {t(`upload.entity.${row.entity}` as TranslationKey)} ·{" "}
                      {t(ISSUE_KEY[issue.code])}:
                    </span>{" "}
                    {describeIssue(t, issue, row.entity, rowNumberOf)}
                  </span>
                </li>
              );
            })}
          </ul>
        </td>
      </tr>
    ) : null}
    </>
  );
}

export default FileUpload;
