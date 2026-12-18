/** Core domain types for the AI Automatic Timetable Generator */

export type DayOfWeek = "MON" | "TUE" | "WED" | "THU" | "FRI";

/** RFC 5545 weekday codes for iCalendar RRULE BYDAY */
export type IcalWeekday = "MO" | "TU" | "WE" | "TH" | "FR";

export const DAY_TO_ICAL_WEEKDAY: Record<DayOfWeek, IcalWeekday> = {
  MON: "MO",
  TUE: "TU",
  WED: "WE",
  THU: "TH",
  FRI: "FR",
};

export type RoomType = "THEORY" | "LAB" | "SPECIFIC";

export type ConstraintSeverity = "HARD" | "SOFT";

export type ConstraintCode =
  | "H1"
  | "H2"
  | "H3"
  | "H4"
  | "H5"
  | "H6"
  | "H7"
  | "H8"
  | "H9"
  | "H10"
  | "H11"
  | "H12"
  | "H13"
  | "S1"
  | "S2"
  | "S3"
  | "S4";

/** Compact slot id used in unavailableSlots, e.g. "MON_P1" */
export type TimeSlotId = `${DayOfWeek}_P${number}`;

export interface TimeSlot {
  day: DayOfWeek;
  /** Period index within the day (1–12; default school day uses 1–10) */
  period: number;
  startTime: string; // "HH:MM"
  endTime: string; // "HH:MM"
}

export interface Teacher {
  id: string;
  name: string;
  maxHoursPerDay: number;
  maxHoursPerWeek: number;
  /** Minimum teaching periods per week the brief requires (e.g. 30). Checked by feasibility, not H-rules. */
  minHoursPerWeek?: number;
  unavailableSlots: TimeSlotId[];
}

/**
 * How a subject's weekly periods may be split.
 * - SAME_DAY_BLOCK (default): all ช periods form one consecutive block on one day (H12).
 * - FLEXIBLE: periods may be split across days (e.g. 4+4, 4+2+2, 3+3+2 per brief).
 */
export type SplitPolicy = "SAME_DAY_BLOCK" | "FLEXIBLE";

export interface Subject {
  id: string;
  code: string;
  name: string;
  periodsPerWeek: number;
  requiredRoomType: RoomType;
  assignedTeacherId: string;
  /** Class group that takes this subject (used for CSP demand expansion) */
  classGroupId: string;
  /**
   * Extra groups occupied by this lesson (joint activity / Home Room
   * e.g. สทลส.21-22). Unlike parallelGroupIds, normal classes of these
   * groups may still run at the same time when this subject is not placed.
   */
  coGroupIds?: string[];
  /**
   * Hard-locked periods for this subject (e.g. activity FRI_P7|FRI_P8).
   * When set, the subject may only be placed in these slots, and other
   * subjects may not occupy them (H11).
   */
  lockedSlots?: TimeSlotId[];
  /**
   * Preferred / forced room for this subject (e.g. from requirements form).
   * When set, the solver may only place the subject in this room.
   */
  preferredRoomId?: string;
  /** Default SAME_DAY_BLOCK. FLEXIBLE allows splitting the weekly periods across days. */
  splitPolicy?: SplitPolicy;
}

export interface Room {
  id: string;
  name: string;
  type: RoomType;
  capacity: number;
  /** Slots when this room cannot be used (H10) */
  unavailableSlots?: TimeSlotId[];
}

export interface ClassGroup {
  id: string;
  groupName: string;
  studentCount: number;
  department: string;
  /** Parallel groups that must not overlap in time */
  parallelGroupIds: string[];
  /** Slots when this class group cannot attend (H9) */
  unavailableSlots?: TimeSlotId[];
  /**
   * Max teaching periods per weekday (contest Regional: 5).
   * When omitted, only H3 overlap applies (no daily cap).
   */
  maxPeriodsPerDay?: number;
}

/** Individual student enrolled in a class group */
export interface Student {
  id: string;
  name: string;
  classGroupId: string;
}

/** A single placed lesson in a generated timetable */
export interface ScheduleAssignment {
  id: string;
  subjectId: string;
  teacherId: string;
  roomId: string;
  classGroupId: string;
  timeSlot: TimeSlot;
  /** Optional run / generation batch this assignment belongs to */
  scheduleRunId?: string;
}

export interface ConflictReport {
  id: string;
  code: ConstraintCode;
  severity: ConstraintSeverity;
  message: string;
  /** Assignment ids involved in the conflict */
  assignmentIds: string[];
  /** Optional entity ids for UI highlighting */
  entityIds?: {
    teacherId?: string;
    roomId?: string;
    classGroupId?: string;
    subjectId?: string;
  };
  /** Soft-constraint penalty weight (0 for hard) */
  penalty: number;
}

/** Aggregated input set fed to the scheduling engine */
export interface ScheduleInput {
  teachers: Teacher[];
  subjects: Subject[];
  rooms: Room[];
  classGroups: ClassGroup[];
  timeSlots: TimeSlot[];
  /** Optional individual student roster (synthesized for demos when absent) */
  students?: Student[];
  /**
   * When true, SAME_DAY_BLOCK subjects must stay wall-clock contiguous
   * (no lunch skip). Used by Regional contest packs.
   */
  strictContiguousBlocks?: boolean;
}

/** Engine output after a solve attempt */
export interface ScheduleResult {
  assignments: ScheduleAssignment[];
  conflicts: ConflictReport[];
  hardConflictCount: number;
  softPenaltyTotal: number;
  fitnessScore: number;
  seed: number;
  /** Alias of wall-clock solve duration (same value as executionTimeMs) */
  elapsedMs: number;
  executionTimeMs: number;
  /** Unique used room-slots / (rooms × timeSlots) × 100 */
  roomUtilizationPercent: number;
  /** 1 - (stdev / mean) of teacher hours, clamped to [0, 1] */
  teacherWorkloadBalance: number;
  /** assignedSlots / totalRequiredSlots × 100 */
  completionRate: number;
  /** True when solver returned a feasible partial (timeout / incomplete) */
  isPartial: boolean;
  /** True when wall-clock budget was exhausted during search */
  timedOut?: boolean;
  /** Total lesson demands expanded from subjects */
  totalRequiredSlots?: number;
}
