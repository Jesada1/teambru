/**
 * Smoke test: รายวิชาสอน.xlsx + room/teacher/group constraints.
 * Run: npx tsx scripts/smoke-thanyalak.ts
 */
import { solveSchedule } from "../engine/solver";
import { generateThanyalakScenario } from "../lib/mockData";

function slotKey(day: string, period: number): string {
  return `${day}_P${period}`;
}

const WED_MORNING = new Set(["WED_P1", "WED_P2", "WED_P3", "WED_P4"]);
const THU_11403_BLOCK = new Set(["THU_P5", "THU_P6"]);
const TUE_11406_BLOCK = new Set(["TUE_P1", "TUE_P2", "TUE_P3", "TUE_P4"]);
const FRI_11406_BLOCK = new Set(["FRI_P6", "FRI_P7"]);

const input = generateThanyalakScenario();
const result = solveSchedule(input, 42);

const subjectsById = new Map(input.subjects.map((s) => [s.id, s]));
const roomsById = new Map(input.rooms.map((r) => [r.id, r]));

const teacherWedMorning = result.assignments.filter((a) =>
  WED_MORNING.has(slotKey(a.timeSlot.day, a.timeSlot.period))
);

const g21WedMorning = result.assignments.filter(
  (a) =>
    a.classGroupId === "G21" &&
    WED_MORNING.has(slotKey(a.timeSlot.day, a.timeSlot.period))
);

const room11403OnBlocked = result.assignments.filter(
  (a) =>
    a.roomId === "R_11403" &&
    THU_11403_BLOCK.has(slotKey(a.timeSlot.day, a.timeSlot.period))
);

const room11406OnBlocked = result.assignments.filter(
  (a) =>
    a.roomId === "R_11406" &&
    (TUE_11406_BLOCK.has(slotKey(a.timeSlot.day, a.timeSlot.period)) ||
      FRI_11406_BLOCK.has(slotKey(a.timeSlot.day, a.timeSlot.period)))
);

const activityAssignments = result.assignments.filter(
  (a) => a.subjectId === "S_ACTIVITY"
);
const activityOnlyIn11406 = activityAssignments.every(
  (a) => a.roomId === "R_11406"
);
const nonActivityIn11406 = result.assignments.filter(
  (a) => a.roomId === "R_11406" && a.subjectId !== "S_ACTIVITY"
);
const nonActivityOnlyIn11403 = result.assignments
  .filter((a) => a.subjectId !== "S_ACTIVITY")
  .every((a) => a.roomId === "R_11403");

const demandedPeriods = input.subjects.reduce(
  (sum, s) => sum + s.periodsPerWeek,
  0
);

const periodRange = input.timeSlots
  .filter((s) => s.day === "MON")
  .sort((a, b) => a.period - b.period)
  .map((s) => `P${s.period} ${s.startTime}-${s.endTime}`);

console.log(
  JSON.stringify(
    {
      hardConflictCount: result.hardConflictCount,
      completionRate: result.completionRate,
      isPartial: result.isPartial,
      timedOut: result.timedOut,
      executionTimeMs: result.executionTimeMs,
      assignmentCount: result.assignments.length,
      demandedPeriods,
      daySpan: periodRange,
      checks: {
        teacherAvoidsWed0815to1215: teacherWedMorning.length === 0,
        g21AvoidsWed0815to1215: g21WedMorning.length === 0,
        room11403AvoidsThu1315to1515: room11403OnBlocked.length === 0,
        room11406AvoidsBlockedWindows: room11406OnBlocked.length === 0,
        activityOnlyIn11406,
        activityPeriodCount: activityAssignments.length,
        noOtherSubjectIn11406: nonActivityIn11406.length === 0,
        nonActivityOnlyIn11403,
      },
      activitySlots: activityAssignments.map((a) => ({
        slot: slotKey(a.timeSlot.day, a.timeSlot.period),
        room: roomsById.get(a.roomId)?.name,
        group: a.classGroupId,
      })),
      sample: result.assignments.slice(0, 8).map((a) => ({
        subject: subjectsById.get(a.subjectId)?.code,
        group: a.classGroupId,
        room: roomsById.get(a.roomId)?.name,
        slot: slotKey(a.timeSlot.day, a.timeSlot.period),
      })),
    },
    null,
    2
  )
);

const ok =
  result.hardConflictCount === 0 &&
  result.assignments.length === demandedPeriods &&
  teacherWedMorning.length === 0 &&
  g21WedMorning.length === 0 &&
  room11403OnBlocked.length === 0 &&
  room11406OnBlocked.length === 0 &&
  activityOnlyIn11406 &&
  activityAssignments.length === 2 &&
  nonActivityIn11406.length === 0 &&
  nonActivityOnlyIn11403;

if (!ok) {
  console.error("SMOKE FAILED");
  process.exit(1);
}

console.log("SMOKE OK");
