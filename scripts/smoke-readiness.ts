/**
 * Readiness layer: pre-solve shortage, leftover cause, hard-rule checklist.
 * Run: npx tsx scripts/smoke-readiness.ts
 */
import { checkFeasibility } from "../services/feasibilityService";
import { explainLeftovers } from "../services/feasibilityService";
import { buildHardChecklist } from "../services/scheduleMetricsService";
import { generateSmallDataset } from "../services/scenarioService";
import { solveSchedule } from "../services/solveService";
import type { ScheduleInput } from "../types/schedule";

function fail(msg: string): never {
  throw new Error(msg);
}

const base = generateSmallDataset();
const solved = solveSchedule(base, 42);
const checks = buildHardChecklist(base, solved.assignments);
const failed = checks.filter((c) => !c.passed);
if (solved.hardConflictCount !== 0 || failed.length) {
  fail(`small dataset should pass hard checks, failed ${failed.map((c) => c.code).join(",")}`);
}

const room = base.rooms[0]!;
const overloaded: ScheduleInput = {
  ...base,
  subjects: base.subjects.map((s) => ({
    ...s,
    preferredRoomId: room.id,
    requiredRoomType: room.type,
  })),
  rooms: base.rooms.map((r) =>
    r.id === room.id
      ? {
          ...r,
          unavailableSlots: base.timeSlots.map(
            (s) => `${s.day}_P${s.period}` as (typeof r.unavailableSlots & unknown[])[number]
          ),
        }
      : r
  ),
};
const report = checkFeasibility(overloaded);
if (report.ok) fail("overloaded room should be an ERROR");
if (!report.issues.some((i) => i.code === "ROOM_PINNED_SHORTAGE" || i.code === "TOTAL_UNPLACEABLE")) {
  fail(`expected a room shortage, got ${report.issues.map((i) => i.code).join(",")}`);
}
const leftovers = explainLeftovers(overloaded, [], report);
if (!leftovers.length) fail("unplaced subjects should be explained");
const pinned = leftovers.filter((l) => l.cause === "ROOM_PINNED");
if (!pinned.length) fail(`expected ROOM_PINNED cause, got ${leftovers.map((l) => l.cause).join(",")}`);

console.log("SMOKE OK", {
  smallChecks: `${checks.filter((c) => c.passed).length}/${checks.length}`,
  shortageCodes: report.issues.filter((i) => i.severity === "ERROR").map((i) => i.code),
  leftoverCause: pinned[0]?.cause,
});
