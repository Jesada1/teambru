"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowLeftRight,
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
import { RevealLines } from "./RevealLines";
import { SolveLoadingOverlay } from "./SolveLoadingOverlay";
import { useLanguage } from "../context/LanguageContext";
import { useToast } from "../context/ToastContext";
import { checkFeasibility } from "../engine/feasibility";
import {
  checkHardConstraints,
  recomputeScheduleMetrics,
} from "../engine/solver";
import { teacherLoadRows } from "../lib/teacherLoad";
import {
  runAlgorithmComparison,
  type AgentPipelineLog,
  type AlgorithmComparison,
} from "../lib/csp-engine";
import { useDemoAuth } from "../context/DemoAuthContext";
import {
  formatTeachingGroupsLabel,
  handleExportCsv,
  type ExportMeta,
} from "../lib/exportSchedule";
import type {
  ClassGroup,
  ConstraintCode,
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

export type ScheduleViewMode = "teacher" | "room" | "classGroup" | "student";

export type ScheduleDashboardProps = {
  result: ScheduleResult;
  input: ScheduleInput;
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
};

const DAYS: DayOfWeek[] = ["MON", "TUE", "WED", "THU", "FRI"];

const DAY_KEYS: Record<DayOfWeek, TranslationKey> = {
  MON: "dash.day.MON",
  TUE: "dash.day.TUE",
  WED: "dash.day.WED",
  THU: "dash.day.THU",
  FRI: "dash.day.FRI",
};

const DAY_SHORT_KEYS: Record<DayOfWeek, TranslationKey> = {
  MON: "dash.dayShort.MON",
  TUE: "dash.dayShort.TUE",
  WED: "dash.dayShort.WED",
  THU: "dash.dayShort.THU",
  FRI: "dash.dayShort.FRI",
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

type TimetableDisplayRow =
  | { type: "period"; period: number; rowIndex: number }
  | {
      type: "break";
      periods: number[];
      rowIndex: number;
      startTime: string;
      endTime: string;
    };

/** Collapse lunch slots + insert a visual gap when morning → afternoon jumps */
function buildDisplayRows(
  periods: number[],
  timeSlots: TimeSlot[]
): TimetableDisplayRow[] {
  const rows: TimetableDisplayRow[] = [];
  let rowIndex = 0;
  let i = 0;
  while (i < periods.length) {
    const period = periods[i]!;
    if (isBreakPeriod(timeSlots, period)) {
      const run: number[] = [period];
      while (
        i + 1 < periods.length &&
        isBreakPeriod(timeSlots, periods[i + 1]!)
      ) {
        i += 1;
        run.push(periods[i]!);
      }
      const first = timeSlots.find((s) => s.period === run[0]);
      const last = timeSlots.find((s) => s.period === run[run.length - 1]);
      rows.push({
        type: "break",
        periods: run,
        rowIndex,
        startTime: first?.startTime ?? "12:15",
        endTime: last?.endTime ?? "13:15",
      });
      rowIndex += 1;
    } else {
      rows.push({ type: "period", period, rowIndex });
      rowIndex += 1;

      const nextPeriod = periods[i + 1];
      if (nextPeriod != null && !isBreakPeriod(timeSlots, nextPeriod)) {
        const curSlot = timeSlots.find((s) => s.period === period);
        const nextSlot = timeSlots.find((s) => s.period === nextPeriod);
        const curEnd = curSlot ? toMinutes(curSlot.endTime) : -1;
        const nextStart = nextSlot ? toMinutes(nextSlot.startTime) : -1;
        // Morning ends ≤12:30 and afternoon starts ≥13:00 → show lunch strip
        if (curEnd >= 0 && nextStart >= 0 && curEnd <= 12 * 60 + 30 && nextStart >= 13 * 60) {
          rows.push({
            type: "break",
            periods: [],
            rowIndex,
            startTime: curSlot?.endTime ?? "12:15",
            endTime: nextSlot?.startTime ?? "13:15",
          });
          rowIndex += 1;
        }
      }
    }
    i += 1;
  }
  return rows;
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

const CONFLICT_KEYS: Partial<Record<ConstraintCode, TranslationKey>> = {
  H1: "dash.conflict.H1",
  H2: "dash.conflict.H2",
  H3: "dash.conflict.H3",
  H4: "dash.conflict.H4",
  H5: "dash.conflict.H5",
  H6: "dash.conflict.H6",
  H7: "dash.conflict.H7",
  H8: "dash.conflict.H8",
  H9: "dash.conflict.H9",
  H10: "dash.conflict.H10",
  H11: "dash.conflict.H11",
  H12: "dash.conflict.H12",
};

export function ScheduleDashboard({
  result,
  input,
  onExportPdf,
  onExportExcel,
  onSaveToDatabase,
  savingToDatabase = false,
  onReset,
  onResultChange,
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
  const [swapSourceId, setSwapSourceId] = useState<string | null>(null);
  const [invalidTargetKey, setInvalidTargetKey] = useState<string | null>(null);
  const [invalidReason, setInvalidReason] = useState<string | null>(null);
  const [mobileDay, setMobileDay] = useState<DayOfWeek>("MON");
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

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const visibleDays = isMobile ? [mobileDay] : DAYS;

  useEffect(() => {
    if (skipResultSyncRef.current) {
      skipResultSyncRef.current = false;
      return;
    }
    setWorkingResult(result);
    setPast([]);
    setFuture([]);
    setSwapSourceId(null);
    setInvalidTargetKey(null);
    setInvalidReason(null);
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
    // Student view = by class group / ห้องเรียน (not individual students)
    if (view === "student" || view === "classGroup") {
      return input.classGroups
        .filter(
          (g) => match(g.groupName) || match(g.id) || match(g.department)
        )
        .map((g) => ({ id: g.id, label: g.groupName }));
    }
    return [];
  }, [view, input, query]);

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

  const displayRows = useMemo(
    () => buildDisplayRows(periods, input.timeSlots),
    [periods, input.timeSlots]
  );

  const gridColsClass =
    visibleDays.length === 1
      ? "grid-cols-[4.5rem_1fr] sm:grid-cols-[5.5rem_1fr] md:grid-cols-[112px_1fr]"
      : visibleDays.length === 5
        ? "grid-cols-[112px_repeat(5,minmax(140px,1fr))]"
        : `grid-cols-[112px_repeat(${visibleDays.length},minmax(140px,1fr))]`;

  // Teacher / room / class-group views only. The "student" view is kept just for
  // the student role (forcedView), which has no other tabs.
  const tabs = (
    permissions.forcedView === "student"
      ? [{ id: "student", labelKey: "dash.tab.student" }]
      : [
          { id: "room", labelKey: "dash.tab.room" },
          { id: "classGroup", labelKey: "dash.tab.classGroup" },
          { id: "teacher", labelKey: "dash.tab.teacher" },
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
    const placedBySubject = new Map<string, number>();
    for (const assignment of workingResult.assignments) {
      placedBySubject.set(
        assignment.subjectId,
        (placedBySubject.get(assignment.subjectId) ?? 0) + 1
      );
    }
    const lines: IssueLine[] = [];
    report.issues
      .filter((issue) => issue.severity === "ERROR")
      .forEach((issue, index) => {
        lines.push(describeFeasibilityIssue(issue, index, t));
      });
    for (const subject of input.subjects) {
      const placed = placedBySubject.get(subject.id) ?? 0;
      if (placed >= subject.periodsPerWeek) continue;
      lines.push({
        id: `subject-${subject.id}`,
        text: t("issue.subjectShort", {
          code: subject.code,
          name: subject.name,
          placed,
          required: subject.periodsPerWeek,
          room: t(
            subject.requiredRoomType === "LAB" ? "issue.roomLab" : "issue.roomTheory"
          ),
        }),
        hint: t("issue.subjectHint"),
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
    // Explain the real bottleneck: the room ceiling, or the search not reaching it.
    const placedTotal = workingResult.assignments.length;
    const roomLimit = report.maxPlaceablePeriods;
    let intro: { key: TranslationKey; vars?: TranslateVars };
    if (!report.ok && placedTotal >= roomLimit) {
      intro = { key: "issue.introRoomLimit", vars: { limit: roomLimit, placed: placedTotal } };
    } else if (!report.ok) {
      intro = {
        key: "issue.introSearchGap",
        vars: { limit: roomLimit, missing: Math.max(0, roomLimit - placedTotal) },
      };
    } else {
      intro = { key: "issue.introSearch" };
    }
    return {
      lines,
      missing,
      required: workingResult.totalRequiredSlots ?? report.totalDemandPeriods,
      capacityBlocked: !report.ok,
      intro,
      teachers: teacherLoadRows(input, workingResult),
    };
  }, [input, t, workingResult]);
  const visibleIssueLines = scheduleIssues.lines.slice(0, 8);
  const hiddenIssueCount = Math.max(0, scheduleIssues.lines.length - visibleIssueLines.length);
  const activeEntityLabel =
    entityOptions.find((e) => e.id === activeEntityId)?.label ?? "—";
  const hasFilter = query.trim().length > 0 || selectedEntityId !== "";
  const swapSource = swapSourceId
    ? workingResult.assignments.find((a) => a.id === swapSourceId)
    : undefined;

  const clearFilter = () => {
    setQuery("");
    setSelectedEntityId("");
  };

  const filterToTeacher = (teacherId: string) => {
    setView("teacher");
    setSelectedEntityId(teacherId);
    setQuery("");
    setDetail(null);
  };

  const filterToRoom = (roomId: string) => {
    setView("room");
    setSelectedEntityId(roomId);
    setQuery("");
    setDetail(null);
  };

  const conflictReason = (code?: ConstraintCode) => {
    if (code && CONFLICT_KEYS[code]) return t(CONFLICT_KEYS[code]!);
    return t("dash.conflict.generic");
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
      setSwapSourceId(null);
      setInvalidTargetKey(null);
      setInvalidReason(null);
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
      setSwapSourceId(null);
      setInvalidTargetKey(null);
      setInvalidReason(null);
      pushToast(t("dash.redoOk"), "success");
      return prevFuture.slice(1);
    });
  }, [publishResult, pushToast, t]);

  const canUndo = past.length > 0;
  const canRedo = future.length > 0;

  const attemptSwap = (sourceId: string, targetId: string) => {
    const source = workingResult.assignments.find((a) => a.id === sourceId);
    const target = workingResult.assignments.find((a) => a.id === targetId);
    if (!source || !target) return;

    const nextAssignments = workingResult.assignments.map((a) => {
      if (a.id === source.id) return { ...a, timeSlot: { ...target.timeSlot } };
      if (a.id === target.id) return { ...a, timeSlot: { ...source.timeSlot } };
      return a;
    });

    const check = checkHardConstraints(input, nextAssignments);
    const targetKey = `${target.timeSlot.day}|${target.timeSlot.period}`;
    if (!check.ok) {
      setInvalidTargetKey(targetKey);
      setInvalidReason(
        conflictReason(check.conflicts[0]?.code)
      );
      pushToast(
        t("dash.swap.invalid", {
          reason: conflictReason(check.conflicts[0]?.code),
        }),
        "error"
      );
      if (typeof window !== "undefined") {
        window.setTimeout(() => {
          setInvalidTargetKey(null);
          setInvalidReason(null);
        }, 3200);
      }
      return;
    }

    commitAssignments(nextAssignments);
    setSwapSourceId(null);
    setInvalidTargetKey(null);
    setInvalidReason(null);
    pushToast(t("dash.swap.success"), "success");
  };

  const attemptMove = (sourceId: string, day: DayOfWeek, period: number) => {
    const source = workingResult.assignments.find((a) => a.id === sourceId);
    const slot = input.timeSlots.find(
      (s) => s.day === day && s.period === period
    );
    if (!source || !slot) return;

    const nextAssignments = workingResult.assignments.map((a) =>
      a.id === source.id ? { ...a, timeSlot: { ...slot } } : a
    );

    const check = checkHardConstraints(input, nextAssignments);
    const targetKey = `${day}|${period}`;
    if (!check.ok) {
      setInvalidTargetKey(targetKey);
      setInvalidReason(conflictReason(check.conflicts[0]?.code));
      pushToast(
        t("dash.swap.invalid", {
          reason: conflictReason(check.conflicts[0]?.code),
        }),
        "error"
      );
      if (typeof window !== "undefined") {
        window.setTimeout(() => {
          setInvalidTargetKey(null);
          setInvalidReason(null);
        }, 3200);
      }
      return;
    }

    commitAssignments(nextAssignments);
    setSwapSourceId(null);
    setInvalidTargetKey(null);
    setInvalidReason(null);
    pushToast(t("dash.swap.moveSuccess"), "success");
  };

  const onSlotCardClick = (assignment: ScheduleAssignment) => {
    if (!permissions.canEditSchedule) {
      setDetail({ assignment });
      return;
    }
    if (!swapSourceId) {
      setSwapSourceId(assignment.id);
      setInvalidTargetKey(null);
      setInvalidReason(null);
      return;
    }
    if (swapSourceId === assignment.id) {
      setDetail({ assignment });
      setSwapSourceId(null);
      return;
    }
    attemptSwap(swapSourceId, assignment.id);
  };

  const onEmptyCellClick = (day: DayOfWeek, period: number) => {
    if (!permissions.canEditSchedule || !swapSourceId) return;
    attemptMove(swapSourceId, day, period);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDetail(null);
        setSwapSourceId(null);
        setInvalidTargetKey(null);
        setInvalidReason(null);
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
  }, [undo, redo, past.length, future.length]);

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
          : t("dash.tab.classGroup");

  return (
    <div className="ui-stagger mx-auto flex w-full min-w-0 max-w-[1400px] flex-col gap-3 p-3 pb-36 sm:p-5 md:pb-5 [&_.dash-order-1]:order-1 [&_.dash-order-2]:order-2 [&_.dash-order-3]:order-3 [&_.dash-order-4]:order-4 [&_.dash-order-5]:order-5 [&_.dash-order-end]:order-10">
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
            fixLabel={t("issue.fix")}
            aiLabel={t("issue.aiKeep")}
            fixDisabled={!onReset}
            onFix={() => onReset?.()}
            onAccept={() => setBestEffortAccepted(true)}
          />
        </div>
      ) : null}

      <header className="dash-order-1 flex flex-col gap-3 pb-1">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <RevealLines className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            {t("dash.eyebrow")}
          </p>
          <h1 className="font-display mt-0.5 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            {t("dash.title")}
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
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
        </RevealLines>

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

        <div className="no-print mt-3 flex flex-wrap items-end gap-x-6 gap-y-2 border-y border-zinc-200 py-3 dark:border-zinc-800">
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

        {permissions.canEditSchedule ? (
        <div className="no-print flex flex-wrap items-center gap-2 rounded-md border border-zinc-200/80 bg-zinc-50 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-900">
          <ArrowLeftRight className="h-4 w-4 shrink-0 text-emerald-600" />
          <p className="flex-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
            {swapSource
              ? t("dash.swap.selected", {
                  code:
                    subjectsById.get(swapSource.subjectId)?.code ??
                    swapSource.subjectId,
                })
              : t("dash.swap.hint")}
          </p>
          {swapSourceId ? (
            <button
              type="button"
              onClick={() => setSwapSourceId(null)}
              className="inline-flex items-center rounded-md border border-zinc-200/80 bg-white px-2 py-1 text-xs font-medium text-zinc-600 transition-all hover:bg-zinc-100 active:scale-[0.98] dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
            >
              <X className="mr-1 h-3.5 w-3.5 shrink-0" />
              {t("dash.swap.cancel")}
            </button>
          ) : null}
        </div>
        ) : null}

        {invalidReason ? (
          <p className="no-print rounded-md border border-rose-500/25 bg-rose-500/10 px-3 py-2 text-sm font-medium text-rose-700">
            {invalidReason}
          </p>
        ) : null}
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
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
      <section className="dash-order-2 no-print ui-surface p-3">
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
      <section className="dash-order-3 print-grid w-full overflow-hidden rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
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

        {/* Mobile day switcher */}
        <div
          className="no-print border-b border-zinc-200/80 px-3 py-2 md:hidden"
          role="tablist"
          aria-label={t("dash.mobileDayPicker")}
        >
          <div className="flex gap-1 overflow-x-auto overflow-y-hidden overscroll-x-contain scrollbar-thin rounded-md border border-zinc-200/80 bg-zinc-50 p-0.5 dark:border-zinc-700 dark:bg-zinc-900">
            {DAYS.map((day) => {
              const active = mobileDay === day;
              return (
                <button
                  key={day}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setMobileDay(day)}
                  className={
                    active
                      ? "min-h-[44px] flex-1 rounded-xl bg-brand px-2 py-2 text-xs font-semibold text-white transition-transform active:scale-95"
                      : "min-h-[44px] flex-1 rounded-md px-2 py-2 text-xs font-semibold text-zinc-600 transition-transform hover:text-zinc-900 active:scale-95 dark:text-zinc-400 dark:hover:text-zinc-100"
                  }
                >
                  <span className="sm:hidden">{t(DAY_SHORT_KEYS[day])}</span>
                  <span className="hidden sm:inline">{t(DAY_KEYS[day])}</span>
                </button>
              );
            })}
          </div>
        </div>

        {entityOptions.length === 0 ? (
          <EmptyState
            title={t("dash.emptyFilterTitle")}
            description={t("dash.emptyFilterBody")}
            actionLabel={t("dash.clearFilter")}
            onAction={clearFilter}
          />
        ) : (
          <div className="w-full min-w-0 overflow-x-auto overflow-y-hidden overscroll-x-contain scrollbar-thin [-webkit-overflow-scrolling:touch]">
            <div
              className={`timetable-grid w-full gap-px bg-zinc-300/60 ${
                isMobile ? "min-w-0" : "min-w-[720px]"
              } ${gridColsClass}`}
              style={{
                display: "grid",
                gridAutoRows: isMobile
                  ? "minmax(88px, auto)"
                  : "minmax(104px, auto)",
              }}
            >
              {/* Header */}
              <div className="sticky left-0 z-20 flex items-center border-b border-zinc-300/80 bg-zinc-100 px-1.5 py-2 text-[10px] font-bold uppercase tracking-wider text-zinc-500 sm:px-3 sm:py-3 sm:text-[11px] dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                {t("dash.period")}
              </div>
              {visibleDays.map((day) => (
                <div
                  key={`h-${day}`}
                  className="flex items-center justify-center border-b border-zinc-300/80 bg-zinc-100 px-2 py-3 text-center text-sm font-bold tracking-tight text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                >
                  {t(DAY_KEYS[day])}
                </div>
              ))}

              {displayRows.map((row) => {
                const gridRow = row.rowIndex + 2;

                if (row.type === "break") {
                  const range =
                    row.startTime && row.endTime
                      ? `${row.startTime}–${row.endTime}`
                      : "12:15–13:15";
                  return (
                    <Fragment key={`break-${row.periods.join("-") || "lunch"}`}>
                      <div
                        className="break-slot sticky left-0 z-10 flex min-h-[48px] flex-col justify-center px-3 py-2"
                        style={{ gridRow, gridColumn: 1 }}
                      >
                        <span className="text-xs font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                          พักเที่ยง
                        </span>
                        <span className="text-[11px] font-medium tabular-nums text-zinc-600 dark:text-zinc-400">
                          {range}
                        </span>
                      </div>
                      <div
                        className="break-slot flex min-h-[48px] items-center justify-center px-3 py-2"
                        style={{
                          gridRow,
                          gridColumn: `2 / span ${visibleDays.length}`,
                        }}
                      >
                        <span className="sr-only">{t("dash.breakLabel")}</span>
                      </div>
                    </Fragment>
                  );
                }

                const period = row.period;
                const meta = periodMeta(input.timeSlots, period);
                const zebra = period % 2 === 0;

                return (
                  <Fragment key={`period-${period}`}>
                    <div
                      className={`sticky left-0 z-10 flex min-h-[104px] flex-col justify-center border-b border-zinc-200/90 px-3 py-2.5 ${
                        zebra ? "bg-zinc-50 dark:bg-zinc-900/80" : "bg-white dark:bg-zinc-950"
                      }`}
                      style={{ gridRow, gridColumn: 1 }}
                    >
                      <span className="text-sm font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                        {meta.title}
                      </span>
                      <span className="mt-0.5 text-[11px] font-medium tabular-nums text-zinc-500">
                        {meta.range}
                      </span>
                    </div>
                    {visibleDays.map((day, dayIdx) => {
                      const cellKey = `${day}|${period}`;
                      if (!isMobile && coveredKeys.has(cellKey)) return null;

                      const merged = blocksByStart.get(cellKey);
                      const cells = cellMap.get(cellKey) ?? [];
                      const isInvalidTarget = invalidTargetKey === cellKey;
                      const rowSpan =
                        !isMobile && merged && merged.span > 1
                          ? merged.span
                          : 1;
                      const useMergedCard = !isMobile && Boolean(merged);
                      const col = dayIdx + 2;

                      return (
                        <div
                          key={`${day}-${period}`}
                          className={`timetable-cell flex min-h-[88px] flex-col border-b border-r border-zinc-200/80 p-1.5 transition-colors sm:min-h-[104px] sm:p-2 ${
                            zebra ? "bg-zinc-50/80 dark:bg-zinc-900/60" : "bg-white dark:bg-zinc-950"
                          } ${
                            isInvalidTarget
                              ? "bg-rose-500/10 ring-2 ring-inset ring-rose-500/60"
                              : "hover:bg-emerald-50/40"
                          }`}
                          style={{
                            gridColumn: col,
                            gridRow:
                              rowSpan > 1
                                ? `${gridRow} / span ${rowSpan}`
                                : gridRow,
                          }}
                        >
                          {useMergedCard && merged ? (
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
                              minHeightClass="min-h-[96px] h-full w-full"
                              isSource={
                                swapSourceId === merged.assignment.id ||
                                merged.memberIds.includes(swapSourceId ?? "")
                              }
                              isTargetCandidate={Boolean(
                                swapSourceId &&
                                  !merged.memberIds.includes(swapSourceId)
                              )}
                              isInvalid={isInvalidTarget}
                              invalidReason={invalidReason}
                              highlighted={
                                view === "student" &&
                                enrolledSubjectIds.has(
                                  merged.assignment.subjectId
                                )
                              }
                              onClick={() =>
                                onSlotCardClick(merged.assignment)
                              }
                              onDoubleClick={() =>
                                setDetail({
                                  assignment: merged.assignment,
                                })
                              }
                            />
                          ) : cells.length === 0 ? (
                            <button
                              type="button"
                              disabled={
                                !permissions.canEditSchedule || !swapSourceId
                              }
                              onClick={() => onEmptyCellClick(day, period)}
                              className={`flex h-full min-h-[96px] w-full items-center justify-center rounded-md border border-dashed transition-transform duration-150 ${
                                isInvalidTarget
                                  ? "border-rose-400 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                                  : permissions.canEditSchedule && swapSourceId
                                    ? "border-emerald-400/50 bg-emerald-500/5 text-emerald-700 hover:border-emerald-500 hover:bg-emerald-500/10 active:scale-95 dark:text-emerald-300"
                                    : "cursor-default border-zinc-200/70 bg-transparent text-transparent dark:border-zinc-600/50"
                              }`}
                              aria-label={
                                permissions.canEditSchedule && swapSourceId
                                  ? t("dash.swap.moveHere")
                                  : undefined
                              }
                            >
                              {isInvalidTarget ? (
                                <span className="px-1 text-center text-[10px] font-semibold leading-snug">
                                  {invalidReason}
                                </span>
                              ) : permissions.canEditSchedule &&
                                swapSourceId ? (
                                <ArrowLeftRight className="h-4 w-4 shrink-0 opacity-70" />
                              ) : null}
                            </button>
                          ) : (
                            <div className="flex h-full min-h-[96px] w-full flex-col gap-1.5">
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
                                  minHeightClass="min-h-[96px] h-full w-full"
                                  isSource={swapSourceId === a.id}
                                  isTargetCandidate={Boolean(
                                    swapSourceId && swapSourceId !== a.id
                                  )}
                                  isInvalid={isInvalidTarget}
                                  invalidReason={invalidReason}
                                  highlighted={
                                    view === "student" &&
                                    enrolledSubjectIds.has(a.subjectId)
                                  }
                                  onClick={() => onSlotCardClick(a)}
                                  onDoubleClick={() =>
                                    setDetail({ assignment: a })
                                  }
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
        className={`dash-order-end no-print ui-bar-enter fixed inset-x-0 bottom-[3.75rem] z-40 border-t border-zinc-200 bg-white md:hidden dark:border-zinc-800 dark:bg-zinc-950 ${
          exportSheetOpen ? "pointer-events-none invisible" : ""
        }`}
      >
        <div className="mx-auto flex max-w-[1400px] gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain scrollbar-thin px-3 py-2">
          {permissions.canEditSchedule ? (
          <button
            type="button"
            onClick={() => {
              if (swapSourceId) setSwapSourceId(null);
              else
                pushToast(t("dash.swap.hint"), "info");
            }}
            className={`inline-flex min-h-[44px] shrink-0 items-center rounded-md px-3 text-sm font-semibold transition-transform active:scale-95 ${
              swapSourceId
                ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200"
                : "border border-zinc-200/80 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
            }`}
          >
            <ArrowLeftRight className="mr-2 h-4 w-4 shrink-0" />
            {swapSourceId ? t("dash.swap.cancel") : t("dash.swap.arm")}
          </button>
          ) : null}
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

      {/* Details drawer — bottom sheet on mobile, side panel on desktop */}
      {detail ? (
        <div className="no-print fixed inset-0 z-50 flex items-end justify-center md:items-stretch md:justify-end">
          <button
            type="button"
            className="ui-modal-backdrop absolute inset-0 bg-zinc-900/35 backdrop-blur-sm"
            aria-label={t("dash.drawer.close")}
            onClick={() => setDetail(null)}
          />
          <aside className="ui-drawer-responsive relative flex max-h-[85vh] w-full flex-col rounded-t-2xl border border-zinc-200/80 bg-white/95 shadow-lift backdrop-blur-sm pb-safe dark:border-zinc-700 dark:bg-zinc-950/95 md:h-full md:max-h-none md:max-w-md md:rounded-none md:border-l md:pb-0">
            <div className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-zinc-200 md:hidden" />
            <div className="flex items-start justify-between gap-3 border-b border-zinc-200/80 px-4 py-3">
              <RevealLines
                key={detail.assignment.id}
                className="min-w-0 flex-1"
              >
                <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  {t("dash.drawer.title")}
                </p>
                <h3 className="font-display mt-1 text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                  {detailSubject?.name ?? detail.assignment.subjectId}
                </h3>
              </RevealLines>
              <button
                type="button"
                onClick={() => setDetail(null)}
                className="ui-btn min-h-[44px] min-w-[44px] rounded-lg border border-transparent text-sm font-medium text-zinc-500 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                <X className="mx-auto h-4 w-4" />
              </button>
            </div>

            <div
              key={`rows-${detail.assignment.id}`}
              className="ui-reveal-lines flex-1 space-y-3 overflow-y-auto p-4"
            >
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

            <div className="ui-reveal-lines flex flex-col gap-2 border-t border-zinc-200/80 p-4">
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
          </aside>
        </div>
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
  isSource,
  isTargetCandidate,
  isInvalid,
  invalidReason,
  highlighted,
  onClick,
  onDoubleClick,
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
  isSource: boolean;
  isTargetCandidate: boolean;
  isInvalid: boolean;
  invalidReason: string | null;
  highlighted?: boolean;
  onClick: () => void;
  onDoubleClick: () => void;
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
      onDoubleClick={onDoubleClick}
      className={`relative flex h-full w-full flex-col gap-1.5 rounded-lg border p-2.5 text-left transition-all duration-150 hover:border-emerald-500/45 hover:shadow-sm active:scale-[0.99] touch-manipulation ${minHeightClass} ${SLOT_TYPE_STYLE[roomType]} ${
        isSource
          ? "border-emerald-500 ring-2 ring-emerald-500/60 ring-offset-1 ring-offset-white dark:ring-offset-zinc-950"
          : ""
      } ${isTargetCandidate ? "ring-1 ring-zinc-400/40" : ""} ${
        isInvalid
          ? "ring-2 ring-rose-400 ring-offset-1 ring-offset-white dark:ring-offset-zinc-950"
          : ""
      } ${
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
      {isSource ? (
        <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-zinc-900" />
      ) : null}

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

      {isInvalid && invalidReason ? (
        <p className="rounded bg-rose-500 px-1.5 py-0.5 text-[10px] font-semibold leading-snug text-white">
          {invalidReason}
        </p>
      ) : null}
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
