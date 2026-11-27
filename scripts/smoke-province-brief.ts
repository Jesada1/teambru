/**
 * Smoke: provincial contest brief (5 teachers · 4 rooms · 20 subjects · 8 periods).
 * Checks the feasibility numbers derived from the brief and that the solver never
 * returns a hard conflict, even when the brief cannot be fully placed.
 * Run: npx tsx scripts/smoke-province-brief.ts
 */
import { generateProvinceBriefScenario } from "../lib/mockData";
import { checkFeasibility } from "../engine/feasibility";
import { solveSchedule } from "../engine/solver";

function fail(message: string): never {
  throw new Error(message);
}

// ── 1. Structure from the brief ─────────────────────────────────────
const input = generateProvinceBriefScenario();
if (input.timeSlots.length !== 40) fail(`expected 40 slots, got ${input.timeSlots.length}`);
if (input.subjects.length !== 20) fail(`expected 20 subjects, got ${input.subjects.length}`);
if (input.teachers.length !== 5) fail(`expected 5 teachers`);
if (input.rooms.length !== 4) fail(`expected 4 rooms`);
const lunch = input.timeSlots.filter((s) => s.period === 4 && s.day === "MON")[0];
if (!lunch || lunch.endTime !== "12:00") fail("P4 must end 12:00 (lunch 12:00–13:00)");
const p5 = input.timeSlots.find((s) => s.period === 5 && s.day === "MON");
if (!p5 || p5.startTime !== "13:00") fail("P5 must start 13:00");

// ── 2. Feasibility (pinned rooms = brief as written) ────────────────
const pinned = checkFeasibility(input);
console.log("== pinned rooms (brief as written)");
console.log(` demand ${pinned.totalDemandPeriods} · placeable ≤ ${pinned.maxPlaceablePeriods} · unplaceable ≥ ${pinned.unplaceablePeriods}`);
for (const r of pinned.byRoom) {
  console.log(`  ${r.name} ${r.type} avail ${r.available} pinned ${r.pinnedDemand} short ${r.shortfall}`);
}
if (pinned.totalDemandPeriods !== 155) fail("total demand must be 155");
if (pinned.maxPlaceablePeriods !== 126) fail(`pinned placeable expected 126, got ${pinned.maxPlaceablePeriods}`);
if (!pinned.issues.some((i) => i.code === "TEACHER_MIN_TOTAL")) {
  fail("expected TEACHER_MIN_TOTAL (150 > 126)");
}
if (pinned.byRoom.find((r) => r.roomId === "R101")?.shortfall !== 11) fail("R101 shortfall 11");
if (pinned.byRoom.find((r) => r.roomId === "R103")?.shortfall !== 18) fail("R103 shortfall 18");
if (pinned.byRoom.find((r) => r.roomId === "R201")?.shortfall !== 0) fail("R201 must fit SE pins");
if (pinned.byGroup.find((g) => g.groupId === "G_1_1")?.demand !== 40) fail("ปวส.1/1 demand 40");

// ── 3. Feasibility (any LAB room) ───────────────────────────────────
const pooled = checkFeasibility(generateProvinceBriefScenario({ anyLabRoom: true }));
console.log("== any LAB room");
console.log(` placeable ≤ ${pooled.maxPlaceablePeriods} · unplaceable ≥ ${pooled.unplaceablePeriods}`);
if (pooled.maxPlaceablePeriods !== 130) fail(`any-lab placeable expected 130, got ${pooled.maxPlaceablePeriods}`);

// ── 4. Solver on the brief: never a hard conflict, never above the bound ──
const result = solveSchedule(input, 42);
console.log("== solve (pinned)");
console.log(
  ` placed ${result.assignments.length}/${result.totalRequiredSlots} · completion ${result.completionRate.toFixed(1)}% · hardConflicts ${result.hardConflictCount}`
);
if (result.hardConflictCount !== 0) fail(`hard conflicts: ${result.hardConflictCount}`);
if (result.assignments.length > pinned.maxPlaceablePeriods) {
  fail(`placed ${result.assignments.length} exceeds room bound ${pinned.maxPlaceablePeriods}`);
}

const unavailable = new Map(input.teachers.map((t) => [t.id, new Set(t.unavailableSlots)]));
for (const a of result.assignments) {
  const key = `${a.timeSlot.day}_P${a.timeSlot.period}`;
  if (unavailable.get(a.teacherId)?.has(key as never)) fail(`teacher ${a.teacherId} in unavailable ${key}`);
  const room = input.rooms.find((r) => r.id === a.roomId);
  const subject = input.subjects.find((s) => s.id === a.subjectId);
  if (!room || !subject) fail("unknown room/subject in assignment");
  if (room.type !== subject.requiredRoomType) fail(`room type mismatch for ${subject.name}`);
}

const placedBySubject = new Map<string, number>();
for (const a of result.assignments) {
  placedBySubject.set(a.subjectId, (placedBySubject.get(a.subjectId) ?? 0) + 1);
}
const unplaced = input.subjects
  .map((s) => ({ name: s.name, missing: s.periodsPerWeek - (placedBySubject.get(s.id) ?? 0) }))
  .filter((x) => x.missing > 0);
console.log(` subjects with unplaced periods: ${unplaced.length}`);
for (const u of unplaced) console.log(`  - ${u.name}: ${u.missing} คาบ`);

console.log("SMOKE OK");
