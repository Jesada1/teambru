"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type AnimationEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  Bot,
  CalendarX,
  CheckCircle2,
  Coffee,
  Database,
  FileSpreadsheet,
  Info,
  MapPin,
  Printer,
  Redo2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  User,
  Users,
  X,
} from "lucide-react";
import {
  DataIssueNotice,
  describeFeasibilityIssue,
  type IssueLine,
} from "./DataIssueNotice";
import { RequirementsFormModal } from "./RequirementsFormModal";
import { RevealLines } from "./RevealLines";
import { SolveLoadingOverlay } from "./SolveLoadingOverlay";
import { useLanguage } from "../context/LanguageContext";
import { useToast } from "../context/ToastContext";
import { checkFeasibility, explainLeftovers } from "../services/feasibilityService";
import {
  buildHardChecklist,
  recomputeScheduleMetrics,
} from "../services/scheduleMetricsService";
import { solveScheduleAsync } from "../services/solveAsyncService";
import { teacherLoadRows } from "../lib/teacherLoad";
import {
  runAlgorithmComparison,
  type AgentPipelineLog,
  type AlgorithmComparison,
} from "../services/algorithmService";
import { useDemoAuth } from "../context/DemoAuthContext";
import {
  formatTeachingGroupsLabel,
  handleExportCsv,
  handleExportRegionalCsv,
  type ExportMeta,
} from "../services/exportService";
import {
  applyUserRequirements,
  buildParsedUploadState,
  countFormConstraints,
  emptyRequirementsForm,
  formOptionsFromUploadState,
  isRegionalScheduleInput,
  requirementsTextToForm,
  scheduleInputToEntityRows,
  type RequirementsFormState,
} from "../services/uploadService";
import { lunchRangeLabel, morningAfternoonPeriods } from "../lib/timeProfiles";
import type {
  ClassGroup,
  DayOfWeek,
  Room,
  RoomType,
  ScheduleAssignment,
  ScheduleInput,
  ScheduleResult,
  Subject,
  Teacher,
  TimeSlot,
  TimeSlotId,
} from "../types/schedule";
import type { TranslationKey, TranslateVars } from "../lib/i18n";

const HISTORY_LIMIT = 40;

export type ScheduleViewMode =
  | "teacher"
  | "room"
  | "classGroup"
  | "student"
  | "subject";

export type ScheduleDashboardProps = {
  result: ScheduleResult;
  input: ScheduleInput;
  /** Advanced-edit settings carried from the upload step */
  initialRequirementsText?: string;
  initialRequirementsForm?: RequirementsFormState;
  onExportPdf?: (meta: ExportMeta & {
    viewLabel?: string;
    entityLabel?: string;
    viewMode?: ScheduleViewMode;
    entityId?: string;
  }) => void | Promise<void>;
  onExportExcel?: (meta: ExportMeta & {
    viewLabel?: string;
    entityLabel?: string;
    viewMode?: ScheduleViewMode;
    entityId?: string;
  }) => void | Promise<void>;
  /** Saves the current run to PostgreSQL (POST /api/schedule/runs). */
  onSaveToDatabase?: () => void | Promise<void>;
  savingToDatabase?: boolean;
  onReset?: () => void;
  onResultChange?: (result: ScheduleResult) => void;
  /** Update the schedule input after advanced-edit re-solve */
  onInputChange?: (input: ScheduleInput) => void;
};

const DAYS: DayOfWeek[] = ["MON", "TUE", "WED", "THU", "FRI"];

const DAY_KEYS: Record<DayOfWeek, TranslationKey> = {
  MON: "dash.day.MON",
  TUE: "dash.day.TUE",
  WED: "dash.day.WED",
  THU: "dash.day.THU",
  FRI: "dash.day.FRI",
};


const ROOM_TYPE_STYLE: Record<RoomType, string> = {
  THEORY:
    "border-zinc-300 bg-zinc-100 text-zinc-700 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-200",
  LAB: "border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:border-emerald-400/40 dark:bg-emerald-500/15 dark:text-emerald-200",
  SPECIFIC:
    "border-violet-500/30 bg-violet-500/10 text-violet-800 dark:border-violet-400/40 dark:bg-violet-500/15 dark:text-violet-200",
};

/** Slot card surfaces — pastel in light, muted fills in dark */
const SLOT_TYPE_STYLE: Record<RoomType, string> = {
  THEORY:
    "border-zinc-300 bg-[#f4f4f5] text-zinc-900 shadow-[inset_4px_0_0_0_#71717a] dark:border-zinc-600 dark:bg-zinc-800/90 dark:text-zinc-50 dark:shadow-[inset_4px_0_0_0_#a1a1aa]",
  LAB: "border-emerald-300/80 bg-[#ecfdf5] text-zinc-900 shadow-[inset_4px_0_0_0_#059669] dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-zinc-50 dark:shadow-[inset_4px_0_0_0_#34d399]",
  SPECIFIC:
    "border-violet-300/80 bg-[#f5f3ff] text-zinc-900 shadow-[inset_4px_0_0_0_#7c3aed] dark:border-violet-500/40 dark:bg-violet-950/50 dark:text-zinc-50 dark:shadow-[inset_4px_0_0_0_#a78bfa]",
};

const SLOT_TYPE_BADGE: Record<RoomType, string> = {
  THEORY: "bg-zinc-200 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-100",
  LAB: "bg-emerald-200/80 text-emerald-900 dark:bg-emerald-500/25 dark:text-emerald-100",
  SPECIFIC:
    "bg-violet-200/80 text-violet-900 dark:bg-violet-500/25 dark:text-violet-100",
};

type EntityOption = { id: string; label: string };

type DetailSelection = {
  assignment: ScheduleAssignment;
};

type MergedSlotBlock = {
  day: DayOfWeek;
  startPeriod: number;
  span: number;
  assignment: ScheduleAssignment;
  memberIds: string[];
};

function uniquePeriods(timeSlots: TimeSlot[]): number[] {
  return [...new Set(timeSlots.map((s) => s.period))].sort((a, b) => a - b);
}

function periodMeta(timeSlots: TimeSlot[], period: number) {
  const slot = timeSlots.find((s) => s.period === period);
  return {
    title: `P${period}`,
    range: slot ? `${slot.startTime}–${slot.endTime}` : "",
  };
}

function assignmentKey(a: ScheduleAssignment): string {
  return `${a.timeSlot.day}|${a.timeSlot.period}`;
}

function toMinutes(hm: string): number {
  const [h, m] = hm.split(":").map((x) => Number.parseInt(x, 10));
  if (!Number.isFinite(h) || !Number.isFinite(m)) return -1;
  return h * 60 + m;
}

/** True only for slots that sit inside the lunch window (12:15–13:15) */
function isBreakPeriod(timeSlots: TimeSlot[], period: number): boolean {
  const slot = timeSlots.find((s) => s.period === period);
  if (!slot) return false;
  const start = toMinutes(slot.startTime);
  const end = toMinutes(slot.endTime);
  if (start < 0 || end < 0) return false;
  const lunchStart = 12 * 60 + 15;
  const lunchEnd = 13 * 60 + 15;
  return start >= lunchStart && end <= lunchEnd;
}

function sameLessonBlock(a: ScheduleAssignment, b: ScheduleAssignment): boolean {
  return (
    a.subjectId === b.subjectId &&
    a.teacherId === b.teacherId &&
    a.roomId === b.roomId &&
    a.classGroupId === b.classGroupId
  );
}

/** Same-day merge only when wall-clock is contiguous (never across พักเที่ยง). */
function isClockContiguousPeriod(
  timeSlots: TimeSlot[],
  prevPeriod: number,
  nextPeriod: number
): boolean {
  if (nextPeriod !== prevPeriod + 1) return false;
  const prev = timeSlots.find((s) => s.period === prevPeriod);
  const next = timeSlots.find((s) => s.period === nextPeriod);
  if (!prev || !next) return true;
  return prev.endTime === next.startTime;
}

/**
 * Merge contiguous same-lesson periods on a day into rowspan blocks.
 * Break periods and lunch gap (P4→P5) interrupt merging — ห้ามทับพักเที่ยง.
 */
function buildMergedBlocks(
  assignments: ScheduleAssignment[],
  periods: number[],
  timeSlots: TimeSlot[]
): {
  blocksByStart: Map<string, MergedSlotBlock>;
  coveredKeys: Set<string>;
} {
  const byDayPeriod = new Map<string, ScheduleAssignment[]>();
  for (const a of assignments) {
    const key = assignmentKey(a);
    const list = byDayPeriod.get(key) ?? [];
    list.push(a);
    byDayPeriod.set(key, list);
  }

  const blocksByStart = new Map<string, MergedSlotBlock>();
  const coveredKeys = new Set<string>();
  const consumed = new Set<string>();

  for (const day of DAYS) {
    for (let i = 0; i < periods.length; i++) {
      const period = periods[i]!;
      const startKey = `${day}|${period}`;
      if (consumed.has(startKey) || isBreakPeriod(timeSlots, period)) continue;

      const cells = byDayPeriod.get(startKey) ?? [];
      if (cells.length !== 1) continue;
      const head = cells[0]!;

      let span = 1;
      const memberIds = [head.id];
      let lastPeriod = period;
      for (let j = i + 1; j < periods.length; j++) {
        const nextPeriod = periods[j]!;
        if (!isClockContiguousPeriod(timeSlots, lastPeriod, nextPeriod)) break;
        if (isBreakPeriod(timeSlots, nextPeriod)) break;
        const nextKey = `${day}|${nextPeriod}`;
        const nextCells = byDayPeriod.get(nextKey) ?? [];
        if (nextCells.length !== 1) break;
        const next = nextCells[0]!;
        if (!sameLessonBlock(head, next)) break;
        span += 1;
        memberIds.push(next.id);
        consumed.add(nextKey);
        coveredKeys.add(nextKey);
        lastPeriod = nextPeriod;
      }

      if (span > 1) {
        for (let k = 1; k < span; k++) {
          coveredKeys.add(`${day}|${period + k}`);
        }
      }

      blocksByStart.set(startKey, {
        day,
        startPeriod: period,
        span,
        assignment: head,
        memberIds,
      });
      consumed.add(startKey);
    }
  }

  return { blocksByStart, coveredKeys };
}

function speedTone(ms: number): "fast" | "ok" | "slow" {
  if (ms < 500) return "fast";
  if (ms <= 2000) return "ok";
  return "slow";
}

function InfoTip({ text }: { text: string }) {
  return (
    <span className="group relative inline-flex">
      <button
        type="button"
        className="inline-flex items-center justify-center rounded-md p-0.5 transition-colors"
        aria-label="info"
      >
        <Info className="h-4 w-4 text-zinc-400 transition-colors hover:text-zinc-600" />
      </button>
      <span className="pointer-events-none absolute left-1/2 top-full z-20 mt-1 hidden w-56 -translate-x-1/2 rounded-md border border-zinc-200/80 bg-white px-2.5 py-2 text-left text-[11px] font-medium leading-relaxed text-zinc-600 group-hover:block group-focus-within:block dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200">
        {text}
      </span>
    </span>
  );
}

function resolveInitialRequirementsForm(
  input: ScheduleInput,
  initialForm: RequirementsFormState | undefined,
  initialText: string | undefined
): RequirementsFormState {
  if (initialForm && countFormConstraints(initialForm) > 0) {
    return initialForm;
  }
  const text = (initialText ?? "").trim();
  if (!text) return initialForm ?? emptyRequirementsForm();
  const options = formOptionsFromUploadState(
    buildParsedUploadState(scheduleInputToEntityRows(input))
  );
  return requirementsTextToForm(text, options).form;
}

export function ScheduleDashboard({
  result,
  input,
  initialRequirementsText = "",
  initialRequirementsForm,
  onExportPdf,
  onExportExcel,
  onSaveToDatabase,
  savingToDatabase = false,
  onReset,
  onResultChange,
  onInputChange,
}: ScheduleDashboardProps) {
  const { t } = useLanguage();
  const { pushToast } = useToast();
  const { permissions, role, account } = useDemoAuth();
  const [workingResult, setWorkingResult] = useState(result);
  const [past, setPast] = useState<ScheduleResult[]>([]);
  const [future, setFuture] = useState<ScheduleResult[]>([]);
  const skipResultSyncRef = useRef(false);
  const workingRef = useRef(workingResult);
  workingRef.current = workingResult;
  const [institutionName, setInstitutionName] = useState(
    "วิทยาลัยเทคนิคบุรีรัมย์"
  );
  const [semesterLabel, setSemesterLabel] = useState("2/2569");
  const [view, setView] = useState<ScheduleViewMode>(
    permissions.forcedView === "student" ? "student" : "teacher"
  );
  const [selectedEntityId, setSelectedEntityId] = useState("");
  const [teacherUnavailableDraft, setTeacherUnavailableDraft] = useState<
    Record<string, TimeSlotId[]>
  >({});
  const [query, setQuery] = useState("");
  const [detail, setDetail] = useState<DetailSelection | null>(null);
  const [detailClosing, setDetailClosing] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [exportSheetOpen, setExportSheetOpen] = useState(false);
  const [agentPrompt, setAgentPrompt] = useState("");
  const [agentBusy, setAgentBusy] = useState(false);
  const [agentProgress, setAgentProgress] = useState(0);
  const [agentStatus, setAgentStatus] = useState<
    "idle" | "applied" | "rollback" | "zero"
  >("idle");
  const [agentPipeline, setAgentPipeline] = useState<AgentPipelineLog | null>(
    null
  );
  const [lastAgentPrompt, setLastAgentPrompt] = useState("");
  const agentAbortRef = useRef<AbortController | null>(null);
  const [benchmark, setBenchmark] = useState<AlgorithmComparison | null>(null);
  const [benchmarkBusy, setBenchmarkBusy] = useState(false);
  const [requirementsOpen, setRequirementsOpen] = useState(false);
  const [requirementsForm, setRequirementsForm] =
    useState<RequirementsFormState>(() =>
      resolveInitialRequirementsForm(
        input,
        initialRequirementsForm,
        initialRequirementsText
      )
    );
  const [requirementsText, setRequirementsText] = useState(
    initialRequirementsText
  );
  const [pendingReschedule, setPendingReschedule] = useState(false);
  const [rescheduleBusy, setRescheduleBusy] = useState(false);
  const [rescheduleProgress, setRescheduleProgress] = useState(0);
  const baseInputRef = useRef(input);
  const skipInputSyncRef = useRef(false);
  const rescheduleAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (skipInputSyncRef.current) {
      skipInputSyncRef.current = false;
      return;
    }
    baseInputRef.current = input;
  }, [input]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  // Pause Lenis while the detail drawer is open so scroll/compositor stay free.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const lenis = (
      window as Window & {
        __teambruLenis?: { stop: () => void; start: () => void };
      }
    ).__teambruLenis;
    if (!detail) return;
    lenis?.stop();
    return () => {
      lenis?.start();
    };
  }, [detail]);

  useEffect(() => {
    if (skipResultSyncRef.current) {
      skipResultSyncRef.current = false;
      return;
    }
    setWorkingResult(result);
    setPast([]);
    setFuture([]);
  }, [result]);

  const exportMeta: ExportMeta = useMemo(
    () => ({
      institutionName: institutionName.trim() || undefined,
      semesterLabel: semesterLabel.trim() || undefined,
    }),
    [institutionName, semesterLabel]
  );

  const subjectsById = useMemo(
    () => new Map(input.subjects.map((s) => [s.id, s])),
    [input.subjects]
  );
  const teachersById = useMemo(
    () => new Map(input.teachers.map((teacher) => [teacher.id, teacher])),
    [input.teachers]
  );
  const roomsById = useMemo(
    () => new Map(input.rooms.map((room) => [room.id, room])),
    [input.rooms]
  );
  const groupsById = useMemo(
    () => new Map(input.classGroups.map((g) => [g.id, g])),
    [input.classGroups]
  );

  useEffect(() => {
    if (permissions.forcedView === "student" && view !== "student") {
      setView("student");
      setSelectedEntityId("");
    }
  }, [permissions.forcedView, view]);

  const entityOptions = useMemo<EntityOption[]>(() => {
    const q = query.trim().toLowerCase();
    const match = (label: string) => !q || label.toLowerCase().includes(q);

    if (view === "teacher") {
      return input.teachers
        .filter((teacher) => match(teacher.name) || match(teacher.id))
        .map((teacher) => ({ id: teacher.id, label: teacher.name }));
    }
    if (view === "room") {
      return input.rooms
        .filter((room) => match(room.name) || match(room.id))
        .map((room) => ({ id: room.id, label: room.name }));
    }
    if (view === "subject") {
      return input.subjects
        .filter(
          (s) =>
            match(s.code) ||
            match(s.name) ||
            match(s.id) ||
            match(s.classGroupId)
        )
        .map((s) => {
          const group = groupsById.get(s.classGroupId);
          const groupLabel = group?.groupName ?? s.classGroupId;
          return {
            id: s.id,
            label: `${s.code} · ${s.name} · ${groupLabel}`,
          };
        });
    }
    // Student view = by class group / ห้องเรียน (not individual students)
    if (view === "student" || view === "classGroup") {
      return input.classGroups
        .filter(
          (g) => match(g.groupName) || match(g.id) || match(g.department)
        )
        .map((g) => ({ id: g.id, label: g.groupName }));
    }
    return [];
  }, [view, input, query, groupsById]);

  const activeEntityId =
    selectedEntityId && entityOptions.some((e) => e.id === selectedEntityId)
      ? selectedEntityId
      : entityOptions[0]?.id ?? "";

  const activeClassGroup =
    view === "student" || view === "classGroup"
      ? groupsById.get(activeEntityId)
      : undefined;

  const enrolledSubjectIds = useMemo(() => {
    if (!activeClassGroup) return new Set<string>();
    return new Set(
      input.subjects
        .filter((s) => {
          if (s.classGroupId === activeClassGroup.id) return true;
          if (s.coGroupIds?.includes(activeClassGroup.id)) return true;
          // Legacy parallel peer link
          const owner = groupsById.get(s.classGroupId);
          return (
            owner?.parallelGroupIds?.includes(activeClassGroup.id) === true
          );
        })
        .map((s) => s.id)
    );
  }, [activeClassGroup, input.subjects, groupsById]);

  const filteredAssignments = useMemo(() => {
    if (!activeEntityId) return [];
    return workingResult.assignments.filter((a) => {
      if (view === "teacher") return a.teacherId === activeEntityId;
      if (view === "room") return a.roomId === activeEntityId;
      if (view === "subject") return a.subjectId === activeEntityId;
      if (a.classGroupId === activeEntityId) return true;
      const subject = input.subjects.find((s) => s.id === a.subjectId);
      if (subject?.coGroupIds?.includes(activeEntityId)) return true;
      const owner = groupsById.get(a.classGroupId);
      return owner?.parallelGroupIds?.includes(activeEntityId) === true;
    });
  }, [
    workingResult.assignments,
    view,
    activeEntityId,
    groupsById,
    input.subjects,
  ]);

  const cellMap = useMemo(() => {
    const map = new Map<string, ScheduleAssignment[]>();
    for (const a of filteredAssignments) {
      const key = assignmentKey(a);
      const list = map.get(key) ?? [];
      list.push(a);
      map.set(key, list);
    }
    return map;
  }, [filteredAssignments]);

  const periods = useMemo(
    () => uniquePeriods(input.timeSlots),
    [input.timeSlots]
  );

  const { blocksByStart, coveredKeys } = useMemo(
    () =>
      buildMergedBlocks(filteredAssignments, periods, input.timeSlots),
    [filteredAssignments, periods, input.timeSlots]
  );

  /** Horizontal college layout: day rows × period columns (+ lunch column). */
  const horizontalLayout = useMemo(() => {
    const split = morningAfternoonPeriods(input.timeSlots);
    const morning = periods.filter((p) => split.morning.includes(p));
    const afternoon = periods.filter((p) => split.afternoon.includes(p));
    const hasLunch = morning.length > 0 && afternoon.length > 0;
    const lunchLabel = lunchRangeLabel(input.timeSlots);

    type Col =
      | { kind: "day" }
      | { kind: "flag" }
      | { kind: "period"; period: number }
      | { kind: "lunch" };

    const columns: Col[] = [{ kind: "day" }, { kind: "flag" }];
    if (morning.length === 0 && afternoon.length === 0) {
      for (const p of periods) columns.push({ kind: "period", period: p });
    } else {
      for (const p of morning) columns.push({ kind: "period", period: p });
      if (hasLunch) columns.push({ kind: "lunch" });
      for (const p of afternoon) columns.push({ kind: "period", period: p });
    }

    const periodColIndex = new Map<number, number>();
    columns.forEach((col, idx) => {
      if (col.kind === "period") periodColIndex.set(col.period, idx + 1);
    });

    const template = columns
      .map((col) => {
        if (col.kind === "day") return "minmax(72px, 96px)";
        if (col.kind === "flag") return "minmax(64px, 78px)";
        if (col.kind === "lunch") return "minmax(56px, 72px)";
        return "minmax(108px, 1fr)";
      })
      .join(" ");

    return {
      columns,
      periodColIndex,
      template,
      lunchLabel,
      hasLunch,
      colCount: columns.length,
    };
  }, [input.timeSlots, periods]);

  // Teacher / room / class-group / subject views. The "student" view is kept
  // just for the student role (forcedView), which has no other tabs.
  const tabs = (
    permissions.forcedView === "student"
      ? [{ id: "student", labelKey: "dash.tab.student" }]
      : [
          { id: "room", labelKey: "dash.tab.room" },
          { id: "classGroup", labelKey: "dash.tab.classGroup" },
          { id: "teacher", labelKey: "dash.tab.teacher" },
          { id: "subject", labelKey: "dash.tab.subject" },
        ]
  ) as Array<{ id: ScheduleViewMode; labelKey: TranslationKey }>;

  const tone = speedTone(workingResult.executionTimeMs);
  const speedLabel =
    tone === "fast"
      ? t("dash.speed.fast")
      : tone === "ok"
        ? t("dash.speed.ok")
        : t("dash.speed.slow");

  const utilization = Math.min(
    100,
    Math.max(0, workingResult.roomUtilizationPercent)
  );
  const balance = Math.min(1, Math.max(0, workingResult.teacherWorkloadBalance));
  const hardConflicts = workingResult.hardConflictCount;
  const conflictOk = hardConflicts === 0;
  const [bestEffortAccepted, setBestEffortAccepted] = useState(false);
  const issueKey = `${workingResult.seed}:${workingResult.assignments.length}:${workingResult.completionRate}:${workingResult.hardConflictCount}`;
  useEffect(() => {
    setBestEffortAccepted(false);
  }, [issueKey]);

  const scheduleIssues = useMemo(() => {
    const report = checkFeasibility(input);
    const lines: IssueLine[] = [];
    report.issues
      .filter((issue) => issue.severity === "ERROR")
      .forEach((issue, index) => {
        lines.push(describeFeasibilityIssue(issue, index, t));
      });
    for (const leftover of explainLeftovers(input, workingResult.assignments, report)) {
      const causeParams: TranslateVars = { ...leftover.params };
      if (causeParams.type === "LAB") causeParams.type = t("issue.roomLab");
      else if (causeParams.type === "THEORY") causeParams.type = t("issue.roomTheory");
      lines.push({
        id: `subject-${leftover.subjectId}`,
        text: t("issue.subjectShort", {
          code: leftover.code,
          name: leftover.name,
          placed: leftover.placed,
          required: leftover.required,
          room: t(
            leftover.roomType === "LAB" ? "issue.roomLab" : "issue.roomTheory"
          ),
        }),
        hint: t(`issue.cause.${leftover.cause}` as TranslationKey, causeParams),
      });
    }
    for (const row of teacherLoadRows(input, workingResult)) {
      const belowMin = row.meetsMin === false;
      const belowRequired = row.placed < row.required;
      if (!belowMin && !belowRequired) continue;
      lines.push({
        id: `teacher-${row.teacherId}`,
        text: t("issue.teacherShort", {
          name: row.name,
          placed: row.placed,
          required: row.required,
          minNote:
            row.minHours != null
              ? t("issue.teacherMinNote", { min: row.minHours })
              : "",
        }),
        hint: t("issue.teacherHint"),
      });
    }
    for (const conflict of workingResult.conflicts) {
      if (conflict.severity !== "HARD") continue;
      lines.push({
        id: `conflict-${conflict.id}`,
        text: conflict.message,
      });
    }
    const missing = Math.max(
      0,
      (workingResult.totalRequiredSlots ?? report.totalDemandPeriods) -
        workingResult.assignments.length
    );
    // Separate proven infeasible (data) from search timeout (not proven).
    const placedTotal = workingResult.assignments.length;
    const roomLimit = report.maxPlaceablePeriods;
    const provenInfeasible = !report.ok;
    const timedOut = Boolean(workingResult.timedOut);
    let intro: { key: TranslationKey; vars?: TranslateVars };
    if (provenInfeasible && placedTotal >= roomLimit) {
      intro = {
        key: "issue.introRoomLimit",
        vars: { limit: roomLimit, placed: placedTotal },
      };
    } else if (provenInfeasible) {
      intro = { key: "issue.introInfeasible" };
    } else if (timedOut) {
      intro = { key: "issue.introTimedOut" };
    } else {
      intro = { key: "issue.introSearch" };
    }
    return {
      lines,
      missing,
      required: workingResult.totalRequiredSlots ?? report.totalDemandPeriods,
      capacityBlocked: provenInfeasible,
      timedOut,
      provenInfeasible,
      intro,
      teachers: teacherLoadRows(input, workingResult),
    };
  }, [input, t, workingResult]);
  const hardChecks = useMemo(
    () => buildHardChecklist(input, workingResult.assignments),
    [input, workingResult.assignments]
  );
  const hardChecksPassed = hardChecks.filter((item) => item.passed).length;
  const visibleIssueLines = scheduleIssues.lines.slice(0, 8);
  const hiddenIssueCount = Math.max(0, scheduleIssues.lines.length - visibleIssueLines.length);
  const activeEntityLabel =
    entityOptions.find((e) => e.id === activeEntityId)?.label ?? "—";
  const hasFilter = query.trim().length > 0 || selectedEntityId !== "";

  const clearFilter = () => {
    setQuery("");
    setSelectedEntityId("");
  };

  const closeDetail = useCallback(() => {
    if (!detail || detailClosing) return;
    setDetailClosing(true);
  }, [detail, detailClosing]);

  const openDetail = useCallback((assignment: ScheduleAssignment) => {
    setDetailClosing(false);
    setDetail({ assignment });
  }, []);

  const onDetailDrawerAnimEnd = (e: AnimationEvent<HTMLElement>) => {
    if (e.target !== e.currentTarget) return;
    if (!detailClosing) return;
    setDetail(null);
    setDetailClosing(false);
  };

  const filterToTeacher = (teacherId: string) => {
    setView("teacher");
    setSelectedEntityId(teacherId);
    setQuery("");
    closeDetail();
  };

  const filterToRoom = (roomId: string) => {
    setView("room");
    setSelectedEntityId(roomId);
    setQuery("");
    closeDetail();
  };

  const publishResult = useCallback(
    (next: ScheduleResult) => {
      skipResultSyncRef.current = true;
      setWorkingResult(next);
      onResultChange?.(next);
    },
    [onResultChange]
  );

  const commitAssignments = (nextAssignments: ScheduleAssignment[]) => {
    const next = recomputeScheduleMetrics(
      input,
      nextAssignments,
      workingResult.seed,
      workingResult.executionTimeMs
    );
    setPast((p) => [...p, workingRef.current].slice(-HISTORY_LIMIT));
    setFuture([]);
    workingRef.current = next;
    publishResult(next);
    return next;
  };

  const undo = useCallback(() => {
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const previous = prevPast[prevPast.length - 1]!;
      const current = workingRef.current;
      setFuture((f) => [current, ...f].slice(0, HISTORY_LIMIT));
      workingRef.current = previous;
      publishResult(previous);
      pushToast(t("dash.undoOk"), "success");
      return prevPast.slice(0, -1);
    });
  }, [publishResult, pushToast, t]);

  const redo = useCallback(() => {
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const next = prevFuture[0]!;
      const current = workingRef.current;
      setPast((p) => [...p, current].slice(-HISTORY_LIMIT));
      workingRef.current = next;
      publishResult(next);
      pushToast(t("dash.redoOk"), "success");
      return prevFuture.slice(1);
    });
  }, [publishResult, pushToast, t]);

  const canUndo = past.length > 0;
  const canRedo = future.length > 0;

  /** Cards are view-only: click opens details (no swap / move). */
  const onSlotCardClick = (assignment: ScheduleAssignment) => {
    openDetail(assignment);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        closeDetail();
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable
      ) {
        return;
      }

      const key = e.key.toLowerCase();
      if (key === "z" && !e.shiftKey) {
        e.preventDefault();
        if (past.length > 0) undo();
        return;
      }
      if (key === "y" || (key === "z" && e.shiftKey)) {
        e.preventDefault();
        if (future.length > 0) redo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo, past.length, future.length, closeDetail]);

  const cancelAgent = useCallback(() => {
    agentAbortRef.current?.abort();
    agentAbortRef.current = null;
    setAgentBusy(false);
    setAgentProgress(0);
    setAgentStatus("rollback");
    pushToast(t("dash.agent.cancel"), "info");
  }, [pushToast, t]);

  const runAgent = useCallback(
    async (promptOverride?: string) => {
      const prompt = (promptOverride ?? agentPrompt).trim();
      if (!prompt || agentBusy) return;
      setLastAgentPrompt(prompt);
      setAgentBusy(true);
      setAgentProgress(12);
      setAgentPipeline(null);
      const controller = new AbortController();
      agentAbortRef.current = controller;
      const tick = window.setInterval(() => {
        setAgentProgress((p) => Math.min(92, p + 8));
      }, 180);
      try {
        const res = await fetch("/api/schedule/agent", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            prompt,
            input,
            result: workingResult,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          error?: string;
          message?: string;
          status?: string;
          result?: ScheduleResult;
          hardConflictCount?: number;
          pipeline?: AgentPipelineLog;
        };

        if (data.pipeline) setAgentPipeline(data.pipeline);

        if (!res.ok || !data.ok || !data.result) {
          setAgentStatus("rollback");
          setAgentProgress(100);
          pushToast(data.error || t("dash.agent.fail"), "error");
          return;
        }

        setPast((p) => [...p, workingRef.current].slice(-HISTORY_LIMIT));
        setFuture([]);
        workingRef.current = data.result;
        publishResult(data.result);
        setAgentStatus(
          data.result.hardConflictCount === 0 ? "zero" : "applied"
        );
        setAgentProgress(100);
        pushToast(data.message || t("dash.agent.applied"), "success");
        if (promptOverride) setAgentPrompt(promptOverride);
      } catch (err) {
        if ((err as Error)?.name === "AbortError") return;
        setAgentStatus("rollback");
        pushToast(t("dash.agent.fail"), "error");
      } finally {
        window.clearInterval(tick);
        agentAbortRef.current = null;
        setAgentBusy(false);
        window.setTimeout(() => setAgentProgress(0), 400);
      }
    },
    [
      agentPrompt,
      agentBusy,
      input,
      workingResult,
      publishResult,
      pushToast,
      t,
    ]
  );

  const runBenchmark = useCallback(() => {
    if (benchmarkBusy) return;
    setBenchmarkBusy(true);
    window.setTimeout(() => {
      try {
        const comparison = runAlgorithmComparison(input, workingResult.seed);
        setBenchmark(comparison);
      } finally {
        setBenchmarkBusy(false);
      }
    }, 30);
  }, [benchmarkBusy, input, workingResult.seed]);

  const teacherWorkloadRows = useMemo(() => {
    return input.teachers.map((teacher) => {
      const byDay = DAYS.map((day) => {
        const used = workingResult.assignments.filter(
          (a) => a.teacherId === teacher.id && a.timeSlot.day === day
        ).length;
        return { day, used, max: teacher.maxHoursPerDay, over: used > teacher.maxHoursPerDay };
      });
      const totalUsed = byDay.reduce((s, d) => s + d.used, 0);
      const gaps = byDay.reduce((s, d) => s + Math.max(0, d.max - d.used), 0);
      return { teacher, byDay, totalUsed, gaps };
    });
  }, [input.teachers, workingResult.assignments]);

  const handleExportCsvClick = () => {
    if (!permissions.canExport) return;
    if (workingResult.assignments.length === 0) {
      pushToast(t("dash.exportCsvEmpty"), "error");
      return;
    }
    void handleExportCsv(workingResult, input, exportMeta)
      .then(() => pushToast(t("dash.exportCsvOk"), "success"))
      .catch(() => pushToast(t("toast.exportFail"), "error"));
  };

  const showRegionalExport = isRegionalScheduleInput(input);
  const handleExportRegionalCsvClick = () => {
    if (!permissions.canExport) return;
    if (workingResult.assignments.length === 0) {
      pushToast(t("dash.exportCsvEmpty"), "error");
      return;
    }
    void handleExportRegionalCsv(workingResult, input)
      .then(() => pushToast(t("dash.exportRegionalCsvOk"), "success"))
      .catch(() => pushToast(t("toast.exportFail"), "error"));
  };

  const uploadStateForForm = useMemo(
    () => buildParsedUploadState(scheduleInputToEntityRows(input)),
    [input]
  );

  const canAdvancedEdit = Boolean(permissions.canUpload && onInputChange);

  const handleReschedule = useCallback(async () => {
    if (!canAdvancedEdit || rescheduleBusy) return;
    const controller = new AbortController();
    rescheduleAbortRef.current?.abort();
    rescheduleAbortRef.current = controller;
    setRescheduleBusy(true);
    setRescheduleProgress(4);
    try {
      const { input: withReqs, summary } = applyUserRequirements(
        baseInputRef.current,
        requirementsText
      );
      if (summary.length) {
        pushToast(
          t("upload.msg.requirementsApplied", { n: summary.length }),
          "info"
        );
      }
      const next = await solveScheduleAsync(withReqs, {
        seed: workingResult.seed,
        signal: controller.signal,
        onProgress: (info) => setRescheduleProgress(info.percent),
      });
      if (controller.signal.aborted) return;
      skipInputSyncRef.current = true;
      skipResultSyncRef.current = true;
      setWorkingResult(next);
      setPast([]);
      setFuture([]);
      setBestEffortAccepted(false);
      setPendingReschedule(false);
      onInputChange?.(withReqs);
      onResultChange?.(next);
      pushToast(t("dash.rescheduleOk"), "success");
    } catch (err) {
      if ((err as DOMException)?.name === "AbortError") return;
      pushToast(
        err instanceof Error ? err.message : t("upload.msg.solverFail"),
        "error"
      );
    } finally {
      if (rescheduleAbortRef.current === controller) {
        rescheduleAbortRef.current = null;
      }
      setRescheduleBusy(false);
      setRescheduleProgress(0);
    }
  }, [
    canAdvancedEdit,
    rescheduleBusy,
    requirementsText,
    workingResult.seed,
    onInputChange,
    onResultChange,
    pushToast,
    t,
  ]);

  const detailSubject = detail
    ? subjectsById.get(detail.assignment.subjectId)
    : undefined;
  const detailTeacher = detail
    ? teachersById.get(detail.assignment.teacherId)
    : undefined;
  const detailRoom = detail
    ? roomsById.get(detail.assignment.roomId)
    : undefined;
  const detailGroup = detail
    ? groupsById.get(detail.assignment.classGroupId)
    : undefined;

  const handleExportExcel = () => {
    if (!permissions.canExport) return;
    onExportExcel?.({
      ...exportMeta,
      viewMode: view,
      entityId: activeEntityId || undefined,
      entityLabel: activeEntityLabel,
      viewLabel:
        view === "teacher"
          ? t("dash.tab.teacher")
          : view === "classGroup"
            ? t("dash.tab.classGroup")
            : view === "student"
              ? t("dash.tab.student")
              : view === "subject"
                ? t("dash.tab.subject")
                : t("dash.tab.room"),
    });
  };

  const handleExportPdf = () => {
    if (!permissions.canExport) return;
    const viewLabel =
      view === "teacher"
        ? t("dash.tab.teacher")
        : view === "classGroup"
          ? t("dash.tab.classGroup")
          : view === "student"
            ? t("dash.tab.student")
            : view === "subject"
              ? t("dash.tab.subject")
              : t("dash.tab.room");
    if (onExportPdf) {
      void onExportPdf({
        ...exportMeta,
        viewLabel,
        entityLabel: activeEntityLabel,
        viewMode: view,
        entityId: activeEntityId || undefined,
      });
      return;
    }
  };

  const markTeacherUnavailable = () => {
    if (!permissions.canUpdateAvailability || view !== "teacher" || !activeEntityId) {
      return;
    }
    const teacher = teachersById.get(activeEntityId);
    if (!teacher) return;
    const current =
      teacherUnavailableDraft[activeEntityId] ??
      ([...teacher.unavailableSlots] as TimeSlotId[]);
    const candidate = "MON_P1" as TimeSlotId;
    const next = current.includes(candidate)
      ? current.filter((s) => s !== candidate)
      : [...current, candidate];
    setTeacherUnavailableDraft((prev) => ({
      ...prev,
      [activeEntityId]: next,
    }));
    pushToast(t("judge.availabilityOk"), "success");
  };

  const printGeneratedAt = useMemo(() => {
    try {
      return new Intl.DateTimeFormat("th-TH", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(new Date());
    } catch {
      return new Date().toLocaleString();
    }
  }, [workingResult.seed, workingResult.assignments.length]);

  const printEntityTitle =
    view === "teacher"
      ? t("dash.tab.teacher")
      : view === "room"
        ? t("dash.tab.room")
        : view === "student"
          ? t("dash.tab.student")
          : view === "subject"
            ? t("dash.tab.subject")
            : t("dash.tab.classGroup");

  return (
    <div className="mx-auto flex w-full min-w-0 max-w-[1400px] flex-col gap-3 p-3 pb-36 sm:p-5 md:pb-5 [&_.dash-order-1]:order-1 [&_.dash-order-2]:order-2 [&_.dash-order-3]:order-3 [&_.dash-order-4]:order-4 [&_.dash-order-5]:order-5 [&_.dash-order-end]:order-10">
      {agentBusy ? (
        <SolveLoadingOverlay
          progress={agentProgress}
          message={t("dash.agent.running")}
          onCancel={cancelAgent}
          mode="agent"
          payload={{
            endpoint: "POST /api/schedule/agent",
            pipeline: ["Plan", "Act", "Check"],
            prompt: lastAgentPrompt || agentPrompt,
            current: {
              assignments: workingResult.assignments.length,
              completionRate: workingResult.completionRate,
              hardConflictCount: workingResult.hardConflictCount,
            },
          }}
        />
      ) : null}
      {rescheduleBusy ? (
        <SolveLoadingOverlay
          progress={rescheduleProgress}
          message={t("dash.rescheduleBusy")}
          onCancel={() => {
            rescheduleAbortRef.current?.abort();
            rescheduleAbortRef.current = null;
            setRescheduleBusy(false);
            setRescheduleProgress(0);
          }}
        />
      ) : null}
      <div className="print-document-header" aria-hidden="true">
        <p className="print-doc-kicker">{t("dash.print.docTitle")}</p>
        <p className="print-institution-name">
          {institutionName.trim() || t("dash.print.institutionFallback")}
        </p>
        <p className="print-semester-label">
          {t("dash.print.semesterLine", {
            semester: semesterLabel.trim() || t("dash.print.semesterFallback"),
          })}
        </p>
        <p className="print-doc-subtitle">{t("dash.print.weeklyTitle")}</p>
        <div className="print-doc-meta">
          <span>
            {t("dash.print.viewLine", {
              view: printEntityTitle,
              name: activeEntityLabel,
            })}
          </span>
          <span>
            {t("dash.print.seedLine", { seed: workingResult.seed })}
          </span>
          <span>
            {t("dash.print.generatedLine", { at: printGeneratedAt })}
          </span>
          <span>
            {t("dash.print.statsLine", {
              count: workingResult.assignments.length,
              rate: Number(workingResult.completionRate ?? 0).toFixed(0),
              hard: workingResult.hardConflictCount,
            })}
          </span>
        </div>
      </div>

      {scheduleIssues.lines.length > 0 && bestEffortAccepted ? (
        <p className="no-print dash-order-1 flex flex-wrap items-center gap-2 rounded-md border border-amber-500/30 bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:border-amber-400/30 dark:bg-amber-950/30 dark:text-amber-100">
          <span>
            {t("issue.accepted", {
              missing: scheduleIssues.missing,
              required: scheduleIssues.required,
            })}
          </span>
          <button
            type="button"
            onClick={() => setBestEffortAccepted(false)}
            className="font-semibold underline underline-offset-2"
          >
            {t("issue.showAgain")}
          </button>
        </p>
      ) : null}
      {scheduleIssues.lines.length > 0 && !bestEffortAccepted ? (
        <div className="dash-order-1">
          <DataIssueNotice
            variant="banner"
            title={t("issue.title")}
            intro={t(scheduleIssues.intro.key, scheduleIssues.intro.vars)}
            sectionLabel={t("issue.section")}
            lines={visibleIssueLines}
            moreLabel={
              hiddenIssueCount > 0
                ? t("issue.more", { count: hiddenIssueCount })
                : undefined
            }
            fixLabel={
              canAdvancedEdit ? t("dash.advancedEdit") : t("issue.fix")
            }
            aiLabel={t("issue.aiKeep")}
            fixDisabled={
              canAdvancedEdit ? rescheduleBusy : !onReset
            }
            onFix={() => {
              if (canAdvancedEdit) {
                setRequirementsOpen(true);
                return;
              }
              onReset?.();
            }}
            onAccept={() => setBestEffortAccepted(true)}
          />
        </div>
      ) : null}

      <header data-hero="" className="dash-order-1 flex flex-col gap-3 pb-1">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p
            data-hero-item=""
            className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
          >
            {t("dash.eyebrow")}
          </p>
          <h1
            data-hero-item=""
            className="font-display mt-0.5 text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-2xl"
          >
            {t("dash.title")}
          </h1>
          <p
            data-hero-item=""
            className="mt-1 max-w-2xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-400"
          >
            {t(
              (workingResult.completionRate ?? 100) < 100
                ? "dash.metaPartial"
                : "dash.meta",
              {
                count: workingResult.assignments.length,
                rate: Number(workingResult.completionRate ?? 0).toFixed(0),
              }
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={
              conflictOk
                ? "inline-flex items-center rounded-md border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
                : "inline-flex items-center rounded-md border border-rose-500/20 bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-700 dark:text-rose-300"
            }
          >
            {conflictOk ? (
              <CheckCircle2 className="mr-1.5 h-4 w-4 shrink-0 text-emerald-500" />
            ) : (
              <span className="mr-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />
            )}
            {conflictOk
              ? t("dash.zeroConflicts")
              : t("dash.hardConflicts", { count: hardConflicts })}
          </span>
          {(workingResult.isPartial ||
            (workingResult.completionRate ?? 100) < 100) && (
            <span className="inline-flex items-center rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-800 dark:text-amber-200">
              {t("dash.partialBadge", {
                rate: Number(workingResult.completionRate ?? 0).toFixed(1),
              })}
            </span>
          )}
          {scheduleIssues.provenInfeasible ? (
            <span className="inline-flex items-center rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-semibold text-rose-800 dark:text-rose-200">
              {t("dash.infeasibleBadge")}
            </span>
          ) : scheduleIssues.timedOut ? (
            <span className="inline-flex items-center rounded-md border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-xs font-semibold text-sky-900 dark:text-sky-200">
              {t("dash.timedOutBadge")}
            </span>
          ) : null}
          {canAdvancedEdit ? (
            <button
              type="button"
              onClick={() => setRequirementsOpen(true)}
              disabled={rescheduleBusy}
              className="no-print inline-flex items-center rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 transition-all duration-150 hover:bg-zinc-50 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <SlidersHorizontal className="mr-2 h-4 w-4 shrink-0" />
              {t("dash.advancedEdit")}
            </button>
          ) : null}
          {canAdvancedEdit ? (
            <button
              type="button"
              onClick={() => void handleReschedule()}
              disabled={rescheduleBusy}
              className={
                pendingReschedule
                  ? "no-print inline-flex items-center rounded-md bg-brand px-3 py-1.5 text-sm font-semibold text-white transition-all duration-150 hover:bg-brand-dark active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
                  : "no-print inline-flex items-center rounded-md border border-brand/30 bg-brand/10 px-3 py-1.5 text-sm font-semibold text-brand transition-all duration-150 hover:bg-brand/15 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 dark:text-blue-300"
              }
            >
              <Sparkles className="mr-2 h-4 w-4 shrink-0" />
              {rescheduleBusy ? t("dash.rescheduleBusy") : t("dash.reschedule")}
            </button>
          ) : null}
          <button
            type="button"
            onClick={onReset}
            disabled={!onReset}
            className="no-print inline-flex items-center rounded-md border border-transparent px-3 py-1.5 text-sm font-medium text-zinc-600 transition-all duration-150 hover:border-zinc-200 hover:bg-zinc-100 hover:text-zinc-900 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 dark:text-zinc-300 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-50"
          >
            <RotateCcw className="mr-2 h-4 w-4 shrink-0" />
            {t("dash.reset")}
          </button>
        </div>
        </div>

        <div
          data-hero-cards=""
          className="no-print mt-3 flex flex-wrap items-end gap-x-6 gap-y-2 border-y border-zinc-200 py-3 dark:border-zinc-800"
        >
          <div className="ui-metric">
            <p className="ui-metric-label">{t("dash.metric.hard")}</p>
            <p
              className={`ui-metric-value ${
                conflictOk ? "text-brand" : "text-rose-600"
              }`}
            >
              {hardConflicts}
            </p>
          </div>
          <div className="ui-metric">
            <p className="ui-metric-label">{t("dash.metric.completion")}</p>
            <p className="ui-metric-value">
              {Number(workingResult.completionRate ?? 0).toFixed(0)}%
            </p>
          </div>
          <div className="ui-metric">
            <p className="ui-metric-label">{t("dash.metric.assignments")}</p>
            <p className="ui-metric-value">
              {workingResult.assignments.length}
            </p>
          </div>
        </div>

        <section className="no-print mt-3" aria-label={t("check.title")}>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            {t("check.title")}
            <span
              className={
                hardChecksPassed === hardChecks.length
                  ? "ml-2 font-semibold normal-case tracking-normal text-emerald-700 dark:text-emerald-300"
                  : "ml-2 font-semibold normal-case tracking-normal text-rose-700 dark:text-rose-300"
              }
            >
              {t("check.passed", { ok: hardChecksPassed, total: hardChecks.length })}
            </span>
          </p>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {hardChecks.map((item) => (
              <li
                key={item.code}
                className={
                  item.passed
                    ? "rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-200"
                    : "rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-800 dark:text-rose-200"
                }
              >
                {item.passed ? "✓ " : "✕ "}
                {t(`check.${item.code}` as TranslationKey)}
                {item.count > 0 ? ` · ${item.count}` : ""}
              </li>
            ))}
          </ul>
        </section>

        <div className="no-print hidden gap-2 md:grid md:grid-cols-2">
          <label className="block">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {t("dash.institution")}
            </span>
            <input
              type="text"
              value={institutionName}
              onChange={(e) => setInstitutionName(e.target.value)}
              placeholder={t("dash.institutionPlaceholder")}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-brand/50 focus:ring-2 focus:ring-brand/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </label>
          <label className="block">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {t("dash.semester")}
            </span>
            <input
              type="text"
              value={semesterLabel}
              onChange={(e) => setSemesterLabel(e.target.value)}
              placeholder={t("dash.semesterPlaceholder")}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-brand/50 focus:ring-2 focus:ring-brand/15 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </label>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2 rounded-md border border-zinc-200/80 bg-zinc-50 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900">
          <p className="flex-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
            {t("dash.card.clickHint")}
          </p>
        </div>
      </header>

        {/* Natural-language AI Agent — after timetable for real-user focus */}
        {permissions.canRunAgent ? (
        <div className="dash-order-4 no-print ui-surface p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Bot className="h-4 w-4 shrink-0 text-emerald-600" />
              <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                {t("dash.agent.title")}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={
                  workingResult.hardConflictCount === 0
                    ? "inline-flex items-center rounded-md border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
                    : "inline-flex items-center rounded-md border border-rose-500/20 bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold text-rose-700"
                }
              >
                <CheckCircle2 className="mr-1 h-3.5 w-3.5 shrink-0" />
                {workingResult.hardConflictCount === 0
                  ? t("dash.agent.zero")
                  : t("dash.hardConflicts", {
                      count: workingResult.hardConflictCount,
                    })}
              </span>
              {agentStatus === "applied" || agentStatus === "zero" ? (
                <span className="inline-flex items-center rounded-md border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                  <Sparkles className="mr-1 h-3.5 w-3.5 shrink-0" />
                  {t("dash.agent.applied")}
                </span>
              ) : null}
              {agentStatus === "rollback" ? (
                <span className="inline-flex items-center rounded-md border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                  {t("dash.agent.rollback")}
                </span>
              ) : null}
            </div>
          </div>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={agentPrompt}
              onChange={(e) => setAgentPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void runAgent();
              }}
              placeholder={t("dash.agent.placeholder")}
              className="min-h-[44px] w-full flex-1 rounded-md border border-zinc-200/80 bg-zinc-50 px-3 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-emerald-600/50 focus:ring-2 focus:ring-emerald-600/15 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            />
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={agentBusy || !agentPrompt.trim()}
                onClick={() => void runAgent()}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-md bg-emerald-700 px-4 text-sm font-semibold text-white transition-transform active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:flex-none"
              >
                <Sparkles className="mr-2 h-4 w-4 shrink-0" />
                {agentBusy ? t("dash.agent.running") : t("dash.agent.run")}
              </button>
              {agentBusy ? (
                <button
                  type="button"
                  onClick={cancelAgent}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-zinc-200/80 bg-white px-3 text-sm font-medium text-zinc-700 transition-transform active:scale-95 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  {t("dash.agent.cancel")}
                </button>
              ) : lastAgentPrompt ? (
                <button
                  type="button"
                  onClick={() => void runAgent(lastAgentPrompt)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-md border border-zinc-200/80 bg-white px-3 text-sm font-medium text-zinc-700 transition-transform active:scale-95 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
                >
                  <RotateCcw className="mr-1.5 h-3.5 w-3.5 shrink-0" />
                  {t("dash.agent.retry")}
                </button>
              ) : null}
            </div>
          </div>
          {agentBusy || agentProgress > 0 ? (
            <div className="mt-2">
              <div className="h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                <div
                  className="h-full w-full origin-left rounded-full bg-brand transition-transform duration-200 ease-linear"
                  style={{
                    transform: `scaleX(${Math.max(0, Math.min(100, agentProgress)) / 100})`,
                  }}
                />
              </div>
              <p className="mt-1 text-[11px] text-zinc-500">
                {t("dash.progress.solving")}
              </p>
            </div>
          ) : null}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(
              [
                "dash.agent.chip.sub",
                "dash.agent.chip.swap",
                "dash.agent.chip.lock",
              ] as const
            ).map((key) => (
              <button
                key={key}
                type="button"
                disabled={agentBusy}
                onClick={() => {
                  const chip = t(key);
                  setAgentPrompt(chip);
                  void runAgent(chip);
                }}
                className="rounded-md border border-zinc-200/80 bg-zinc-50 px-2.5 py-1.5 text-[11px] font-medium text-zinc-600 transition-transform hover:bg-zinc-100 active:scale-95 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                {t(key)}
              </button>
            ))}
          </div>
          {agentPipeline ? (
            <div className="mt-3 rounded-md border border-zinc-200/80 bg-zinc-50 p-2.5 dark:border-zinc-700 dark:bg-zinc-900">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                {t("dash.agent.pipeline")}
              </p>
              <ol className="mt-2 space-y-1.5">
                {agentPipeline.steps.map((step, idx) => (
                  <li
                    key={`${step.stage}-${idx}`}
                    className="flex items-start gap-2 text-xs text-zinc-700 dark:text-zinc-300"
                  >
                    <span
                      className={
                        step.status === "ok"
                          ? "mt-0.5 inline-flex min-w-[52px] justify-center rounded border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700"
                          : step.status === "fail"
                            ? "mt-0.5 inline-flex min-w-[52px] justify-center rounded border border-rose-500/25 bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-bold text-rose-700"
                            : "mt-0.5 inline-flex min-w-[52px] justify-center rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-[10px] font-bold text-zinc-500"
                      }
                    >
                      {step.stage}
                    </span>
                    <span className="leading-relaxed">{step.message}</span>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
        </div>
        ) : null}

      {/* KPI + workload — collapsed by default so timetable comes first */}
      <details className="dash-order-5 no-print ui-surface group">
        <summary className="cursor-pointer list-none px-3 py-3 text-sm font-semibold text-zinc-800 marker:content-none dark:text-zinc-100 [&::-webkit-details-marker]:hidden">
          <span className="inline-flex items-center gap-2">
            {t("dash.details")}
            <span className="text-xs font-medium text-zinc-400 group-open:hidden">
              ▾
            </span>
            <span className="hidden text-xs font-medium text-zinc-400 group-open:inline">
              ▴
            </span>
          </span>
        </summary>
        <div className="space-y-3 border-t border-zinc-100 px-3 pb-3 pt-3 dark:border-zinc-800">
      <section
        data-reveal-grid=""
        className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
      >
        <article className="ui-surface ui-surface-hover p-3 sm:col-span-2 lg:col-span-1">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              {t("dash.kpi.exec")}
            </p>
            <span
              className={
                tone === "fast"
                  ? "inline-flex items-center gap-1.5 rounded-md border border-emerald-500/20 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
                  : tone === "ok"
                    ? "inline-flex items-center gap-1.5 rounded-md border border-amber-500/20 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-700"
                    : "inline-flex items-center gap-1.5 rounded-md border border-rose-500/20 bg-rose-500/10 px-2 py-0.5 text-[11px] font-semibold text-rose-700"
              }
            >
              <span
                className={
                  tone === "fast"
                    ? "h-1.5 w-1.5 rounded-full bg-emerald-500"
                    : tone === "ok"
                      ? "h-1.5 w-1.5 rounded-full bg-amber-500"
                      : "h-1.5 w-1.5 rounded-full bg-rose-500"
                }
              />
              {speedLabel}
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-zinc-900 dark:text-zinc-50">
            {workingResult.executionTimeMs}
            <span className="ml-1 text-sm font-semibold text-zinc-400">ms</span>
          </p>
          <p className="mt-1 text-xs text-zinc-500">{t("dash.kpi.execHint")}</p>
        </article>

        <article className="ui-surface ui-surface-hover p-3">
          <div className="flex items-center gap-1.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              {t("dash.kpi.util")}
            </p>
            <InfoTip text={t("dash.kpi.utilTip")} />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-zinc-900 dark:text-zinc-50">
            {utilization.toFixed(1)}
            <span className="ml-1 text-sm font-semibold text-zinc-400">%</span>
          </p>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-zinc-100">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${utilization}%` }}
            />
          </div>
          <p className="mt-2 text-xs text-zinc-500">{t("dash.kpi.utilHint")}</p>
        </article>

        <article className="ui-surface ui-surface-hover p-3">
          <div className="flex items-center gap-1.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              {t("dash.kpi.balance")}
            </p>
            <InfoTip text={t("dash.kpi.balanceTip")} />
          </div>
          <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-zinc-900 dark:text-zinc-50">
            {balance.toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {t("dash.kpi.balanceHint")}
          </p>
          <div className="mt-3 flex gap-0.5">
            {Array.from({ length: 10 }).map((_, i) => (
              <span
                key={i}
                className={
                  i < Math.round(balance * 10)
                    ? "h-1.5 flex-1 rounded-sm bg-emerald-600"
                    : "h-1.5 flex-1 rounded-sm bg-zinc-100"
                }
              />
            ))}
          </div>
        </article>
      </section>

      {!permissions.canRunBenchmark && !permissions.canEditSchedule ? (
        <p className="no-print rounded-md border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-sm text-amber-900 dark:text-amber-100">
          {t("judge.readonly")} · {account.username} ({role})
        </p>
      ) : null}

      {view === "student" && activeClassGroup ? (
        <div className="no-print rounded-md border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-900 dark:text-emerald-100">
          <p className="font-semibold">
            {t("dash.student.classTitle", { name: activeClassGroup.groupName })}
          </p>
          <p className="mt-0.5 text-xs">
            {t("dash.student.classHint", {
              dept: activeClassGroup.department || "—",
              count: activeClassGroup.studentCount,
            })}
          </p>
        </div>
      ) : null}

      {/* Benchmark + Teacher workload */}
      <section
        data-reveal-section=""
        data-reveal-grid=""
        className={
          permissions.canRunBenchmark
            ? "no-print grid grid-cols-1 gap-3 lg:grid-cols-2"
            : "no-print grid grid-cols-1 gap-3"
        }
      >
        {permissions.canRunBenchmark ? (
        <article className="ui-surface ui-surface-hover p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              {t("dash.benchmark.title")}
            </p>
            <button
              type="button"
              disabled={benchmarkBusy}
              onClick={runBenchmark}
              className="inline-flex min-h-[36px] items-center rounded-md border border-zinc-200/80 bg-zinc-50 px-3 text-xs font-semibold text-zinc-700 transition-transform hover:bg-zinc-100 active:scale-95 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              {benchmarkBusy
                ? t("dash.benchmark.running")
                : t("dash.benchmark.run")}
            </button>
          </div>
          {benchmark ? (
            <div className="mt-3 space-y-2">
              <div className="grid grid-cols-3 gap-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                <span />
                <span>{t("dash.benchmark.csp")}</span>
                <span>{t("dash.benchmark.naive")}</span>
              </div>
              {(
                [
                  [
                    "dash.benchmark.conflicts",
                    benchmark.csp.hardConflictCount,
                    benchmark.naive.hardConflictCount,
                  ],
                  [
                    "dash.benchmark.time",
                    benchmark.csp.executionTimeMs,
                    benchmark.naive.executionTimeMs,
                  ],
                  [
                    "dash.benchmark.fitness",
                    Number.isFinite(benchmark.csp.fitnessScore)
                      ? benchmark.csp.fitnessScore.toFixed(1)
                      : "n/a",
                    Number.isFinite(benchmark.naive.fitnessScore)
                      ? benchmark.naive.fitnessScore.toFixed(1)
                      : "n/a",
                  ],
                  [
                    "dash.benchmark.completion",
                    `${benchmark.csp.completionRate}%`,
                    `${benchmark.naive.completionRate}%`,
                  ],
                ] as const
              ).map(([labelKey, cspVal, naiveVal]) => (
                <div
                  key={labelKey}
                  className="grid grid-cols-3 gap-2 rounded-md border border-zinc-100 bg-zinc-50/80 px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900/80"
                >
                  <span className="text-xs font-medium text-zinc-500">
                    {t(labelKey)}
                  </span>
                  <span className="tabular-nums font-semibold text-emerald-700">
                    {cspVal}
                  </span>
                  <span className="tabular-nums font-semibold text-zinc-700 dark:text-zinc-200">
                    {naiveVal}
                  </span>
                </div>
              ))}
              <p className="text-xs font-semibold text-zinc-600">
                {t("dash.benchmark.winner", {
                  name:
                    benchmark.winner === "CSP"
                      ? t("dash.benchmark.csp")
                      : benchmark.winner === "NaiveGreedy"
                        ? t("dash.benchmark.naive")
                        : "TIE",
                })}
              </p>
            </div>
          ) : (
            <p className="mt-3 text-sm text-zinc-500">
              {t("dash.benchmark.run")}
            </p>
          )}
        </article>
        ) : null}

        <article className="ui-surface ui-surface-hover p-3">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            {t("dash.workload.title")}
          </p>
          <div className="mt-2 space-y-2">
            {teacherWorkloadRows.slice(0, 12).map(({ teacher, byDay, gaps }) => (
              <div
                key={teacher.id}
                className="rounded-md border border-zinc-100 bg-zinc-50/70 px-2.5 py-2 dark:border-zinc-700 dark:bg-zinc-900/70"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-medium text-zinc-800 dark:text-zinc-100">
                    {teacher.name}
                  </p>
                  <p className="shrink-0 text-[11px] text-zinc-500">
                    {t("dash.workload.gaps", { gaps })}
                  </p>
                </div>
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {byDay.map((d) => (
                    <span
                      key={d.day}
                      className={
                        d.over
                          ? "inline-flex items-center rounded border border-rose-500/25 bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700"
                          : "inline-flex items-center rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                      }
                      title={d.over ? t("dash.workload.over") : undefined}
                    >
                      {t(`dash.dayShort.${d.day}` as TranslationKey)}{" "}
                      {t("dash.workload.hours", {
                        used: d.used,
                        max: d.max,
                      })}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </article>
      </section>
        </div>
      </details>

      {/* Toolbar */}
      <section
        data-reveal-section=""
        className="dash-order-2 no-print ui-surface p-3"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="tablist"
            className="flex w-full max-w-full gap-0.5 overflow-x-auto overflow-y-hidden overscroll-x-contain scrollbar-thin rounded-md border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-700 dark:bg-zinc-900"
          >
            {tabs.map((tab) => {
              const active = view === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setView(tab.id);
                    setSelectedEntityId("");
                  }}
                  className={
                    active
                      ? "min-h-[40px] shrink-0 rounded-md bg-brand px-3 py-1.5 text-sm font-medium text-white transition-all duration-150 active:scale-[0.98]"
                      : "min-h-[40px] shrink-0 rounded-md px-3 py-1.5 text-sm font-medium text-zinc-600 transition-all duration-150 hover:text-zinc-900 active:scale-[0.98] dark:text-zinc-400"
                  }
                >
                  {t(tab.labelKey)}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {permissions.canEditSchedule ? (
              <>
                <button
                  type="button"
                  onClick={undo}
                  disabled={!canUndo}
                  title="Ctrl+Z"
                  className="inline-flex min-h-[44px] items-center rounded-md border border-zinc-200/80 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 transition-transform duration-150 hover:bg-zinc-50 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  <Undo2 className="mr-2 h-4 w-4 shrink-0" />
                  {t("dash.undo")}
                </button>
                <button
                  type="button"
                  onClick={redo}
                  disabled={!canRedo}
                  title="Ctrl+Y"
                  className="inline-flex min-h-[44px] items-center rounded-md border border-zinc-200/80 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 transition-transform duration-150 hover:bg-zinc-50 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  <Redo2 className="mr-2 h-4 w-4 shrink-0" />
                  {t("dash.redo")}
                </button>
              </>
            ) : null}
            {view === "teacher" && permissions.canUpdateAvailability ? (
              <button
                type="button"
                onClick={markTeacherUnavailable}
                disabled={!activeEntityId}
                className="inline-flex min-h-[44px] items-center rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-sm font-medium text-amber-900 transition-transform duration-150 hover:bg-amber-500/15 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 dark:text-amber-100"
              >
                <CalendarX className="mr-2 h-4 w-4 shrink-0" />
                {t("judge.availability")}
              </button>
            ) : null}
            {onSaveToDatabase ? (
              <button
                type="button"
                onClick={() => void onSaveToDatabase()}
                disabled={!permissions.canExport || savingToDatabase}
                className="hidden min-h-[44px] items-center rounded-md border border-sky-500/30 bg-sky-500/10 px-3 py-1.5 text-sm font-medium text-sky-900 transition-transform duration-150 hover:bg-sky-500/15 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 md:inline-flex dark:text-sky-100"
              >
                <Database className="mr-2 h-4 w-4 shrink-0" />
                {savingToDatabase ? t("dash.saveDbBusy") : t("dash.saveDb")}
              </button>
            ) : null}
            <button
              type="button"
              onClick={handleExportCsvClick}
              disabled={!permissions.canExport}
              className="hidden min-h-[44px] items-center rounded-md bg-brand px-3 py-1.5 text-sm font-medium text-white transition-transform duration-150 hover:bg-brand-dark active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 md:inline-flex"
            >
              <FileSpreadsheet className="mr-2 h-4 w-4 shrink-0" />
              {t("dash.exportCsv")}
            </button>
            {showRegionalExport ? (
              <button
                type="button"
                onClick={handleExportRegionalCsvClick}
                disabled={!permissions.canExport}
                className="hidden min-h-[44px] items-center rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-sm font-medium text-emerald-900 transition-transform duration-150 hover:bg-emerald-500/15 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 md:inline-flex dark:text-emerald-100"
              >
                <FileSpreadsheet className="mr-2 h-4 w-4 shrink-0" />
                {t("dash.exportRegionalCsv")}
              </button>
            ) : null}
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={!onExportExcel || !permissions.canExport}
              className="hidden min-h-[44px] items-center rounded-md border border-zinc-200/80 bg-white px-3 py-1.5 text-sm font-medium text-zinc-700 transition-transform duration-150 hover:bg-zinc-50 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 md:inline-flex dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <FileSpreadsheet className="mr-2 h-4 w-4 shrink-0" />
              {t("dash.exportExcel")}
            </button>
            <button
              type="button"
              onClick={handleExportPdf}
              disabled={!permissions.canExport}
              className="hidden min-h-[44px] items-center rounded-md bg-brand px-3 py-1.5 text-sm font-medium text-white transition-transform duration-150 hover:bg-brand-dark active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 md:inline-flex"
            >
              <Printer className="mr-2 h-4 w-4 shrink-0" />
              {view === "teacher"
                ? t("dash.exportPdfTeacher")
                : t("dash.exportPdf")}
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <SlidersHorizontal className="h-4 w-4 shrink-0 text-zinc-400" />
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            {t("dash.legend")}
          </span>
          {(
            [
              ["THEORY", "dash.legend.theory"],
              ["LAB", "dash.legend.lab"],
              ["SPECIFIC", "dash.legend.specific"],
            ] as const
          ).map(([type, key]) => (
            <span
              key={type}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${ROOM_TYPE_STYLE[type]}`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
              {t(key)}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5 rounded-md border border-dashed border-zinc-500/50 bg-zinc-900/40 px-2 py-0.5 text-[11px] font-semibold text-zinc-200">
            <Coffee className="h-3 w-3 shrink-0" />
            {t("dash.legend.break")}
          </span>
        </div>

        <div className="mt-3 grid gap-2 md:grid-cols-[minmax(0,1fr)_220px_auto]">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelectedEntityId("");
              }}
              placeholder={
                view === "teacher"
                  ? t("dash.searchTeacher")
                  : view === "room"
                    ? t("dash.searchRoom")
                    : view === "subject"
                      ? t("dash.searchSubject")
                      : t("dash.searchGroup")
                }
              className="w-full rounded-md border border-zinc-200/80 bg-white py-2 pl-9 pr-3 text-sm text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-emerald-600/50 focus:ring-2 focus:ring-emerald-600/15 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </label>
          <select
            value={activeEntityId}
            onChange={(e) => setSelectedEntityId(e.target.value)}
            aria-label={t("dash.selectEntity")}
            className="w-full rounded-md border border-zinc-200/80 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-emerald-600/50 focus:ring-2 focus:ring-emerald-600/15 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
          >
            {entityOptions.length === 0 ? (
              <option value="">{t("dash.noMatches")}</option>
            ) : (
              entityOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            onClick={clearFilter}
            disabled={!hasFilter}
            className="inline-flex items-center justify-center rounded-md border border-zinc-200/80 bg-white px-3 py-2 text-sm font-medium text-zinc-700 transition-all duration-150 hover:bg-zinc-50 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <RotateCcw className="mr-2 h-4 w-4 shrink-0" />
            {t("dash.clearFilter")}
          </button>
        </div>
      </section>

      {/* Weekly grid */}
      <section
        data-reveal-section=""
        className="dash-order-3 print-grid w-full overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
      >
        <div className="flex items-center justify-between gap-2 border-b border-zinc-200/80 px-3 py-2">
          <div>
            <h2 className="text-sm font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
              {t("dash.gridTitle")}
            </h2>
            <p className="text-xs text-zinc-500">
              {t("dash.viewing")}{" "}
              <span className="font-medium text-zinc-700 dark:text-zinc-200">
                {activeEntityLabel}
              </span>
            </p>
            {view === "teacher"
              ? (() => {
                  const row = scheduleIssues.teachers.find(
                    (teacher) => teacher.teacherId === activeEntityId
                  );
                  if (!row || (row.meetsMin !== false && row.placed >= row.required)) {
                    return null;
                  }
                  return (
                    <p className="no-print mt-1 text-xs font-medium text-amber-800 dark:text-amber-200">
                      {t("issue.viewingShort", {
                        placed: row.placed,
                        required: row.required,
                        minNote:
                          row.minHours != null
                            ? t("issue.teacherMinNote", { min: row.minHours })
                            : "",
                      })}
                    </p>
                  );
                })()
              : null}
          </div>
          <p className="text-xs tabular-nums text-zinc-400">
            {t("dash.slots", { count: filteredAssignments.length })}
          </p>
        </div>

        {entityOptions.length === 0 ? (
          <EmptyState
            title={t("dash.emptyFilterTitle")}
            description={t("dash.emptyFilterBody")}
            actionLabel={t("dash.clearFilter")}
            onAction={clearFilter}
          />
        ) : (
          <div className="w-full min-w-0">
            {isMobile ? (
              <p className="no-print border-b border-zinc-100 px-3 py-1.5 text-[11px] text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                {t("dash.scrollHint")}
              </p>
            ) : null}
            <div className="w-full min-w-0 overflow-x-auto overflow-y-hidden overscroll-x-contain scrollbar-thin [-webkit-overflow-scrolling:touch]">
            <div
              className="timetable-grid w-full min-w-[920px] gap-px bg-zinc-300/60 dark:bg-zinc-700"
              style={{
                display: "grid",
                gridTemplateColumns: horizontalLayout.template,
                gridAutoRows: isMobile ? "minmax(84px, auto)" : "minmax(96px, auto)",
              }}
            >
              {/* Header — same orientation as college export (day rows × period cols) */}
              {horizontalLayout.columns.map((col, idx) => {
                if (col.kind === "day") {
                  return (
                    <div
                      key="h-day"
                      className="sticky left-0 z-20 flex items-center justify-center border-b border-zinc-300/80 bg-zinc-100 px-2 py-2 text-center text-[11px] font-bold tracking-tight text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
                      style={{ gridColumn: idx + 1, gridRow: 1 }}
                    >
                      {t("dash.dayTime")}
                    </div>
                  );
                }
                if (col.kind === "flag") {
                  return (
                    <div
                      key="h-flag"
                      className="flex flex-col items-center justify-center border-b border-zinc-300/80 bg-zinc-100 px-1 py-2 text-center dark:border-zinc-700 dark:bg-zinc-800"
                      style={{ gridColumn: idx + 1, gridRow: 1 }}
                    >
                      <span className="text-[10px] font-semibold tabular-nums text-zinc-500">
                        {t("dash.flagHour")}
                      </span>
                    </div>
                  );
                }
                if (col.kind === "lunch") {
                  return (
                    <div
                      key="h-lunch"
                      className="break-slot flex flex-col items-center justify-center border-b border-zinc-300/80 px-1 py-2 text-center"
                      style={{ gridColumn: idx + 1, gridRow: 1 }}
                    >
                      <span className="text-[11px] font-bold text-zinc-900 dark:text-zinc-50">
                        {t("dash.lunchShort")}
                      </span>
                      <span className="mt-0.5 text-[10px] font-medium tabular-nums text-zinc-600 dark:text-zinc-400">
                        {horizontalLayout.lunchLabel}
                      </span>
                    </div>
                  );
                }
                const meta = periodMeta(input.timeSlots, col.period);
                return (
                  <div
                    key={`h-p-${col.period}`}
                    className="flex flex-col items-center justify-center border-b border-zinc-300/80 bg-zinc-100 px-1 py-2 text-center dark:border-zinc-700 dark:bg-zinc-800"
                    style={{ gridColumn: idx + 1, gridRow: 1 }}
                  >
                    <span className="text-[10px] font-semibold tabular-nums text-zinc-500">
                      {meta.range}
                    </span>
                    <span className="mt-0.5 text-sm font-bold tracking-tight text-zinc-800 dark:text-zinc-100">
                      {col.period}
                    </span>
                  </div>
                );
              })}

              {DAYS.map((day, dayIdx) => {
                const gridRow = dayIdx + 2;
                const zebra = dayIdx % 2 === 1;

                return (
                  <Fragment key={`day-${day}`}>
                    <div
                      className={`sticky left-0 z-10 flex items-center justify-center border-b border-r border-zinc-200/90 px-2 py-2 text-center ${
                        zebra
                          ? "bg-zinc-50 dark:bg-zinc-900/80"
                          : "bg-white dark:bg-zinc-950"
                      }`}
                      style={{ gridColumn: 1, gridRow }}
                    >
                      <span className="text-sm font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                        {t(DAY_KEYS[day])}
                      </span>
                    </div>

                    <div
                      className={`border-b border-r border-zinc-200/80 ${
                        zebra
                          ? "bg-zinc-50/80 dark:bg-zinc-900/60"
                          : "bg-white dark:bg-zinc-950"
                      }`}
                      style={{ gridColumn: 2, gridRow }}
                      aria-hidden
                    />

                    {horizontalLayout.columns.map((col, colIdx) => {
                      if (col.kind !== "period" && col.kind !== "lunch") return null;

                      if (col.kind === "lunch") {
                        return (
                          <div
                            key={`${day}-lunch`}
                            className="break-slot border-b border-r border-zinc-200/80"
                            style={{ gridColumn: colIdx + 1, gridRow }}
                            aria-hidden
                          />
                        );
                      }

                      const period = col.period;
                      const cellKey = `${day}|${period}`;
                      if (coveredKeys.has(cellKey)) return null;

                      const merged = blocksByStart.get(cellKey);
                      const cells = cellMap.get(cellKey) ?? [];
                      const colSpan =
                        merged && merged.span > 1 ? merged.span : 1;
                      const startCol =
                        horizontalLayout.periodColIndex.get(period) ??
                        colIdx + 1;

                      return (
                        <div
                          key={`${day}-${period}`}
                          className={`timetable-cell flex min-h-[84px] flex-col border-b border-r border-zinc-200/80 p-1.5 transition-colors hover:bg-emerald-50/40 sm:min-h-[96px] sm:p-2 ${
                            zebra
                              ? "bg-zinc-50/80 dark:bg-zinc-900/60"
                              : "bg-white dark:bg-zinc-950"
                          }`}
                          style={{
                            gridColumn:
                              colSpan > 1
                                ? `${startCol} / span ${colSpan}`
                                : startCol,
                            gridRow,
                          }}
                        >
                          {merged && colSpan >= 1 ? (
                            <SlotCard
                              assignment={merged.assignment}
                              subject={subjectsById.get(
                                merged.assignment.subjectId
                              )}
                              teacher={teachersById.get(
                                merged.assignment.teacherId
                              )}
                              room={roomsById.get(merged.assignment.roomId)}
                              group={groupsById.get(
                                merged.assignment.classGroupId
                              )}
                              groupsById={groupsById}
                              viewMode={view}
                              span={merged.span}
                              minHeightClass="min-h-[76px] h-full w-full"
                              highlighted={
                                view === "student" &&
                                enrolledSubjectIds.has(
                                  merged.assignment.subjectId
                                )
                              }
                              onClick={() =>
                                onSlotCardClick(merged.assignment)
                              }
                            />
                          ) : cells.length === 0 ? (
                            <div
                              className="flex h-full min-h-[76px] w-full cursor-default items-center justify-center rounded-md border border-dashed border-zinc-200/70 bg-transparent dark:border-zinc-600/50"
                              aria-hidden
                            />
                          ) : (
                            <div className="flex h-full min-h-[76px] w-full flex-col gap-1.5">
                              {cells.map((a) => (
                                <SlotCard
                                  key={a.id}
                                  assignment={a}
                                  subject={subjectsById.get(a.subjectId)}
                                  teacher={teachersById.get(a.teacherId)}
                                  room={roomsById.get(a.roomId)}
                                  group={groupsById.get(a.classGroupId)}
                                  groupsById={groupsById}
                                  viewMode={view}
                                  span={1}
                                  minHeightClass="min-h-[76px] h-full w-full"
                                  highlighted={
                                    view === "student" &&
                                    enrolledSubjectIds.has(a.subjectId)
                                  }
                                  onClick={() => onSlotCardClick(a)}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </Fragment>
                );
              })}
            </div>
            </div>
          </div>
        )}

        {entityOptions.length > 0 &&
          filteredAssignments.length === 0 &&
          periods.length > 0 && (
            <EmptyState
              title={t("dash.emptyViewTitle")}
              description={t("dash.emptyViewBody", {
                name: activeEntityLabel,
              })}
              actionLabel={t("dash.reset")}
              onAction={onReset}
            />
          )}
      </section>

      {/* Mobile sticky action bar — hidden while export sheet is open */}
      <div
        className={`dash-order-end no-print ui-bar-enter fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom,0px))] z-40 border-t border-zinc-200 bg-white md:hidden dark:border-zinc-800 dark:bg-zinc-950 ${
          exportSheetOpen ? "pointer-events-none invisible" : ""
        }`}
      >
        <div className="mx-auto flex max-w-[1400px] gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain scrollbar-thin px-3 py-2">
          <button
            type="button"
            onClick={() => setExportSheetOpen(true)}
            className="inline-flex min-h-[44px] shrink-0 items-center rounded-md bg-brand px-3 text-sm font-semibold text-white transition-transform hover:bg-brand-dark active:scale-95"
          >
            <FileSpreadsheet className="mr-2 h-4 w-4 shrink-0" />
            {t("dash.exportSheet")}
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={!onExportExcel}
            className="inline-flex min-h-[44px] shrink-0 items-center rounded-md border border-zinc-200/80 bg-white px-3 text-sm font-medium text-zinc-700 transition-transform active:scale-95 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
          >
            {t("dash.exportExcel")}
          </button>
        </div>
      </div>

      {/* Export settings — bottom sheet (mobile) / dialog (desktop) */}
      {exportSheetOpen ? (
        <div className="no-print fixed inset-0 z-50 flex items-end justify-center md:items-center">
          <button
            type="button"
            className="ui-modal-backdrop absolute inset-0 bg-zinc-900/35 backdrop-blur-sm"
            aria-label={t("dash.drawer.close")}
            onClick={() => setExportSheetOpen(false)}
          />
          <aside className="ui-modal-panel relative flex max-h-[85vh] w-full flex-col rounded-t-2xl border border-zinc-200/80 bg-white/95 shadow-lift backdrop-blur-sm pb-[calc(4.25rem+env(safe-area-inset-bottom))] dark:border-zinc-700 dark:bg-zinc-950/95 md:max-h-[90vh] md:max-w-lg md:rounded-2xl md:pb-0">
            <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-zinc-200 md:hidden" />
            <div className="flex items-start justify-between gap-3 border-b border-zinc-200/80 px-4 py-3">
              <RevealLines className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  {t("dash.mobileActions")}
                </p>
                <h3 className="font-display mt-1 text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                  {t("dash.exportSheet")}
                </h3>
              </RevealLines>
              <button
                type="button"
                onClick={() => setExportSheetOpen(false)}
                className="ui-btn min-h-[44px] min-w-[44px] rounded-lg border border-transparent text-sm font-medium text-zinc-500 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <X className="mx-auto h-4 w-4" />
              </button>
            </div>
            <div className="ui-reveal-lines space-y-3 overflow-y-auto p-4">
              <label className="block">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  {t("dash.institution")}
                </span>
                <input
                  type="text"
                  value={institutionName}
                  onChange={(e) => setInstitutionName(e.target.value)}
                  placeholder={t("dash.institutionPlaceholder")}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-zinc-200/80 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600/50 focus:ring-2 focus:ring-emerald-600/15 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
              </label>
              <label className="block">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  {t("dash.semester")}
                </span>
                <input
                  type="text"
                  value={semesterLabel}
                  onChange={(e) => setSemesterLabel(e.target.value)}
                  placeholder={t("dash.semesterPlaceholder")}
                  className="mt-1 min-h-[44px] w-full rounded-lg border border-zinc-200/80 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-600/50 focus:ring-2 focus:ring-emerald-600/15 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                />
              </label>
              <div className="ui-reveal-lines flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    handleExportExcel();
                    setExportSheetOpen(false);
                  }}
                  disabled={!onExportExcel}
                  className="ui-btn inline-flex min-h-[48px] items-center justify-center rounded-lg bg-brand px-4 text-sm font-semibold text-white disabled:opacity-40"
                >
                  <FileSpreadsheet className="mr-2 h-4 w-4 shrink-0" />
                  {t("dash.exportExcel")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleExportPdf();
                    setExportSheetOpen(false);
                  }}
                  className="ui-btn inline-flex min-h-[48px] items-center justify-center rounded-lg border border-zinc-200/80 bg-white px-4 text-sm font-semibold text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                >
                  <Printer className="mr-2 h-4 w-4 shrink-0" />
                  {view === "teacher"
                    ? t("dash.exportPdfTeacher")
                    : t("dash.exportPdf")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleExportCsvClick();
                    setExportSheetOpen(false);
                  }}
                  disabled={!permissions.canExport}
                  className="ui-btn inline-flex min-h-[48px] items-center justify-center rounded-lg bg-emerald-700 px-4 text-sm font-semibold text-white disabled:opacity-40"
                >
                  <FileSpreadsheet className="mr-2 h-4 w-4 shrink-0" />
                  {t("dash.exportCsv")}
                </button>
              </div>
            </div>
          </aside>
        </div>
      ) : null}

      {/* Portal to body so sticky app header (z-40) cannot cover the drawer */}
      {detail && typeof document !== "undefined"
        ? createPortal(
        <div className="no-print fixed inset-0 z-[90] flex items-end justify-center md:items-stretch md:justify-end">
          <button
            type="button"
            className={`dash-detail-backdrop absolute inset-0${
              detailClosing ? " is-closing" : ""
            }`}
            aria-label={t("dash.drawer.close")}
            onClick={closeDetail}
            disabled={detailClosing}
          />
          <aside
            className={`dash-detail-drawer relative flex max-h-[85vh] w-full flex-col rounded-t-2xl border border-zinc-200/80 bg-white shadow-lift pb-safe dark:border-zinc-700 dark:bg-zinc-950 md:h-full md:max-h-none md:max-w-md md:rounded-none md:border-l md:pb-0${
              detailClosing ? " is-closing" : ""
            }`}
            onAnimationEnd={onDetailDrawerAnimEnd}
          >
            <div className="dash-detail-body flex min-h-0 flex-1 flex-col">
            <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-zinc-200 md:hidden" />
            <div className="flex items-start justify-between gap-3 border-b border-zinc-200/80 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  {t("dash.drawer.title")}
                </p>
                <h3 className="font-display mt-1 text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                  {detailSubject?.name ?? detail.assignment.subjectId}
                </h3>
              </div>
              <button
                type="button"
                onClick={closeDetail}
                disabled={detailClosing}
                className="ui-btn min-h-[44px] min-w-[44px] rounded-lg border border-transparent text-sm font-medium text-zinc-500 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800 disabled:opacity-50"
              >
                <X className="mx-auto h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain p-4 [scrollbar-gutter:stable]">
              <DetailRow
                label={t("dash.drawer.code")}
                value={detailSubject?.code ?? detail.assignment.subjectId}
              />
              <DetailRow
                label={t("dash.drawer.subject")}
                value={detailSubject?.name ?? "—"}
              />
              <DetailRow
                label={t("dash.drawer.teacher")}
                value={detailTeacher?.name ?? detail.assignment.teacherId}
              />
              <DetailRow
                label={t("dash.drawer.room")}
                value={`${detailRoom?.name ?? detail.assignment.roomId}${
                  detailRoom
                    ? ` · ${detailRoom.type} · ${detailRoom.capacity}`
                    : ""
                }`}
              />
              <DetailRow
                label={t("dash.drawer.group")}
                value={formatTeachingGroupsLabel(
                  detail.assignment.classGroupId,
                  detailSubject,
                  groupsById
                )}
              />
              <DetailRow
                label={t("dash.drawer.slot")}
                value={`${t(DAY_KEYS[detail.assignment.timeSlot.day])} · P${
                  detail.assignment.timeSlot.period
                } (${detail.assignment.timeSlot.startTime}–${
                  detail.assignment.timeSlot.endTime
                })`}
              />
              {detailSubject ? (
                <span
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold ${ROOM_TYPE_STYLE[detailSubject.requiredRoomType]}`}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
                  {detailSubject.requiredRoomType === "THEORY"
                    ? t("dash.legend.theory")
                    : detailSubject.requiredRoomType === "LAB"
                      ? t("dash.legend.lab")
                      : t("dash.legend.specific")}
                </span>
              ) : null}
            </div>

            <div className="flex flex-col gap-2 border-t border-zinc-200/80 p-4">
              <button
                type="button"
                onClick={() => filterToTeacher(detail.assignment.teacherId)}
                className="ui-btn rounded-lg bg-brand px-3 py-2 text-sm font-medium text-white hover:bg-brand-dark"
              >
                {t("dash.drawer.filterTeacher")}
              </button>
              <button
                type="button"
                onClick={() => filterToRoom(detail.assignment.roomId)}
                className="ui-btn rounded-lg border border-zinc-200/80 bg-white px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
              >
                {t("dash.drawer.filterRoom")}
              </button>
            </div>
            </div>
          </aside>
        </div>,
        document.body
      )
        : null}

      {canAdvancedEdit ? (
        <RequirementsFormModal
          open={requirementsOpen}
          state={uploadStateForForm}
          initialForm={requirementsForm}
          onClose={() => setRequirementsOpen(false)}
          onApply={(text, form) => {
            setRequirementsText(text);
            setRequirementsForm(form);
            setPendingReschedule(true);
            pushToast(t("dash.advancedApplied"), "info");
          }}
        />
      ) : null}
    </div>
  );
}

function SlotCard({
  assignment,
  subject,
  teacher,
  room,
  group,
  groupsById,
  viewMode = "teacher",
  span,
  minHeightClass,
  highlighted,
  onClick,
}: {
  assignment: ScheduleAssignment;
  subject?: Subject;
  teacher?: Teacher;
  room?: Room;
  group?: ClassGroup;
  groupsById?: Map<string, ClassGroup>;
  viewMode?: ScheduleViewMode;
  span: number;
  minHeightClass: string;
  highlighted?: boolean;
  onClick: () => void;
}) {
  const roomType = subject?.requiredRoomType ?? "THEORY";
  const typeLabel =
    roomType === "LAB" ? "LAB" : roomType === "SPECIFIC" ? "SPEC" : "ทฤษฎี";
  const showTeacher = viewMode !== "teacher";
  const showGroup = viewMode !== "classGroup" && viewMode !== "student";
  const showRoom = viewMode !== "room";
  const groupLabel =
    groupsById && groupsById.size > 0
      ? formatTeachingGroupsLabel(
          assignment.classGroupId,
          subject,
          groupsById
        )
      : group?.groupName ?? assignment.classGroupId;

  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex h-full w-full flex-col gap-1.5 rounded-lg border p-2.5 text-left transition-all duration-150 hover:border-brand/45 hover:shadow-sm active:scale-[0.99] touch-manipulation ${minHeightClass} ${SLOT_TYPE_STYLE[roomType]} ${
        highlighted
          ? "border-sky-400 ring-2 ring-sky-400/80 ring-offset-1 ring-offset-white dark:ring-offset-zinc-950"
          : ""
      }`}
      title={[
        subject?.code,
        subject?.name ?? assignment.subjectId,
        teacher?.name ?? assignment.teacherId,
        room?.name ?? assignment.roomId,
        groupLabel,
        span > 1 ? `${span} periods` : "",
      ]
        .filter(Boolean)
        .join(" · ")}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        <span
          className={`inline-flex rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${SLOT_TYPE_BADGE[roomType]}`}
        >
          {typeLabel}
        </span>
        <span className="inline-flex rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-zinc-700 ring-1 ring-zinc-200/80 dark:bg-zinc-950/50 dark:text-zinc-100 dark:ring-zinc-600">
          {subject?.code ?? assignment.subjectId}
        </span>
        {span > 1 ? (
          <span className="inline-flex rounded bg-zinc-900/90 px-1.5 py-0.5 text-[10px] font-bold text-white dark:bg-zinc-100/90 dark:text-zinc-900">
            ×{span}
          </span>
        ) : null}
      </div>

      <p className="line-clamp-2 min-w-0 text-[0.8125rem] font-bold leading-snug tracking-tight text-zinc-900 dark:text-zinc-50">
        {subject?.name ?? subject?.code ?? assignment.subjectId}
      </p>

      <div className="mt-auto flex min-w-0 flex-col gap-0.5 border-t border-zinc-900/10 pt-1.5 text-[0.6875rem] leading-snug text-zinc-600 dark:border-white/15 dark:text-zinc-200">
        {showTeacher ? (
          <p className="flex min-w-0 items-center gap-1">
            <User className="h-3 w-3 shrink-0 text-zinc-400 dark:text-zinc-400" />
            <span className="truncate font-medium">
              {teacher?.name ?? assignment.teacherId}
            </span>
          </p>
        ) : null}
        {showRoom ? (
          <p className="flex min-w-0 items-center gap-1">
            <MapPin className="h-3 w-3 shrink-0 text-zinc-400 dark:text-zinc-400" />
            <span className="truncate font-medium">
              {room?.name ?? assignment.roomId}
            </span>
          </p>
        ) : null}
        {showGroup ? (
          <p className="flex min-w-0 items-center gap-1">
            <Users className="h-3 w-3 shrink-0 text-zinc-400 dark:text-zinc-400" />
            <span className="truncate font-medium" title={groupLabel}>
              {groupLabel}
            </span>
          </p>
        ) : null}
      </div>

    </button>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-zinc-200/80 bg-zinc-50/70 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900/70">
      <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
        {label}
      </p>
      <p className="mt-1 text-sm font-medium leading-relaxed text-zinc-900 dark:text-zinc-100">
        {value}
      </p>
    </div>
  );
}

function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel: string;
  onAction?: () => void;
}) {
  return (
    <div className="ui-reveal-lines flex flex-col items-start gap-3 px-4 py-10">
      <div className="flex h-10 w-10 items-center justify-center rounded-md border border-zinc-200/80 bg-zinc-50 text-zinc-400 dark:border-zinc-700 dark:bg-zinc-900">
        <CalendarX className="h-5 w-5 text-emerald-500" />
      </div>
      <div>
        <h3 className="text-sm font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          {title}
        </h3>
        <p className="mt-1 max-w-md text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
          {description}
        </p>
      </div>
      {onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="rounded-xl bg-brand px-3 py-1.5 text-sm font-medium text-white transition-all duration-150 hover:bg-brand-dark active:scale-[0.98]"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

export default ScheduleDashboard;
