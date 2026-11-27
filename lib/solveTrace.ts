import type { ScheduleInput } from "../types/schedule";

/** Stages shown on the AI-processing page (mirrors engine/solver.ts flow). */
export type SolveStageId =
  | "ingest"
  | "plan"
  | "model"
  | "search"
  | "repair"
  | "check";

export type SolveStageDef = {
  id: SolveStageId;
  /** Inclusive lower bound of the progress % range where the stage is active */
  from: number;
};

export const SOLVE_STAGES: SolveStageDef[] = [
  { id: "ingest", from: 0 },
  { id: "plan", from: 12 },
  { id: "model", from: 24 },
  { id: "search", from: 38 },
  { id: "repair", from: 82 },
  { id: "check", from: 94 },
];

export function stageIndexForPercent(percent: number): number {
  let idx = 0;
  SOLVE_STAGES.forEach((s, i) => {
    if (percent >= s.from) idx = i;
  });
  return idx;
}

const MAX_ITEMS = 12;

function capped<T>(items: T[]): { items: T[]; omitted: number } {
  return {
    items: items.slice(0, MAX_ITEMS),
    omitted: Math.max(0, items.length - MAX_ITEMS),
  };
}

/**
 * JSON "request" shown while the solver runs: what is being sent to the CSP engine.
 * Long lists are truncated (with an `omitted` count) so the panel stays readable.
 */
export function buildSolveRequestJson(
  input: ScheduleInput,
  meta: { seed: number; prompt?: string; requirements?: string[] }
): Record<string, unknown> {
  const periodsToPlace = input.subjects.reduce(
    (sum, s) => sum + Math.max(0, s.periodsPerWeek || 0),
    0
  );
  const teachers = capped(
    input.teachers.map((t) => ({
      id: t.id,
      name: t.name,
      maxHoursPerWeek: t.maxHoursPerWeek,
      unavailableSlots: t.unavailableSlots,
    }))
  );
  const rooms = capped(
    input.rooms.map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      capacity: r.capacity,
      unavailableSlots: r.unavailableSlots ?? [],
    }))
  );
  const classGroups = capped(
    input.classGroups.map((g) => ({
      id: g.id,
      groupName: g.groupName,
      studentCount: g.studentCount,
      unavailableSlots: g.unavailableSlots ?? [],
    }))
  );
  const subjects = capped(
    input.subjects.map((s) => ({
      id: s.id,
      name: s.name,
      periodsPerWeek: s.periodsPerWeek,
      requiredRoomType: s.requiredRoomType,
      assignedTeacherId: s.assignedTeacherId,
      classGroupId: s.classGroupId,
      ...(s.coGroupIds?.length ? { coGroupIds: s.coGroupIds } : {}),
      ...(s.lockedSlots?.length ? { lockedSlots: s.lockedSlots } : {}),
    }))
  );

  return {
    engine: "csp-backtracking",
    seed: meta.seed,
    prompt: meta.prompt?.trim() || null,
    parsedRequirements: meta.requirements ?? [],
    counts: {
      teachers: input.teachers.length,
      rooms: input.rooms.length,
      classGroups: input.classGroups.length,
      subjects: input.subjects.length,
      timeSlots: input.timeSlots.length,
      periodsToPlace,
    },
    constraints: {
      hard: [
        "H1 teacher overlap",
        "H2 room overlap",
        "H3 class group overlap",
        "H4 room capacity",
        "H5 room type",
        "H6 teacher unavailable",
        "H7 teacher max hours/day",
        "H8 teacher max hours/week",
        "H9 class group unavailable",
        "H10 room unavailable",
        "H11 locked slots",
        "H12 weekly hours as one same-day block",
      ],
      soft: ["S1", "S2", "S3", "S4"],
    },
    teachers: teachers.items,
    rooms: rooms.items,
    classGroups: classGroups.items,
    subjects: subjects.items,
    omitted: {
      teachers: teachers.omitted,
      rooms: rooms.omitted,
      classGroups: classGroups.omitted,
      subjects: subjects.omitted,
    },
  };
}
