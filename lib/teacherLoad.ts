import type { ScheduleInput, ScheduleResult } from "../types/schedule";

/** Per-teacher view of required periods (from subjects) vs periods actually placed. */
export interface TeacherLoadRow {
  teacherId: string;
  name: string;
  /** Periods the subjects of this teacher require per week */
  required: number;
  /** Periods that were actually placed in the timetable */
  placed: number;
  /** Brief minimum (minHoursPerWeek) or null when not set */
  minHours: number | null;
  /** True when minHours is set and placed ≥ minHours */
  meetsMin: boolean | null;
}

export function teacherLoadRows(
  input: ScheduleInput,
  result: Pick<ScheduleResult, "assignments">
): TeacherLoadRow[] {
  const placedBy = new Map<string, number>();
  for (const a of result.assignments) {
    placedBy.set(a.teacherId, (placedBy.get(a.teacherId) ?? 0) + 1);
  }
  const requiredBy = new Map<string, number>();
  for (const s of input.subjects) {
    requiredBy.set(
      s.assignedTeacherId,
      (requiredBy.get(s.assignedTeacherId) ?? 0) + s.periodsPerWeek
    );
  }
  return input.teachers.map((t) => {
    const placed = placedBy.get(t.id) ?? 0;
    const minHours = t.minHoursPerWeek ?? null;
    return {
      teacherId: t.id,
      name: t.name,
      required: requiredBy.get(t.id) ?? 0,
      placed,
      minHours,
      meetsMin: minHours == null ? null : placed >= minHours,
    };
  });
}

/**
 * Ranking key for comparing solver results (higher is better for every field):
 * - teachersMet: how many teachers reach their minimum (the brief checks each teacher)
 * - coverage: Σ min(placed, minHours) — progress toward every teacher's minimum
 * - placedTotal: total periods placed
 * - minPlaced: the least-loaded teacher's placed periods (fairness tie-break)
 */
export function teacherRankKey(
  input: ScheduleInput,
  result: Pick<ScheduleResult, "assignments">
): { teachersMet: number; coverage: number; placedTotal: number; minPlaced: number } {
  const rows = teacherLoadRows(input, result).filter((r) => r.minHours != null);
  const teachersMet = rows.filter((r) => r.placed >= (r.minHours ?? 0)).length;
  const coverage = rows.reduce(
    (sum, r) => sum + Math.min(r.placed, r.minHours ?? 0),
    0
  );
  const placedTotal = result.assignments.length;
  const minPlaced = rows.length
    ? Math.min(...rows.map((r) => r.placed))
    : 0;
  return { teachersMet, coverage, placedTotal, minPlaced };
}
