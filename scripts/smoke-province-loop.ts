/**
 * Loop test: provincial brief solved with several seeds.
 * Every run must have 0 hard conflicts, respect teacher / room / group availability,
 * never exceed the room-capacity bound, and never over-place a subject.
 * Prints per-teacher placed vs required so fairness can be checked.
 * Run: SEEDS=1,42,2024 npx tsx scripts/smoke-province-loop.ts
 */
import { generateProvinceBriefScenario, generateProvinceBriefV2Scenario } from "../lib/mockData";
import { checkFeasibility } from "../engine/feasibility";
import { solveSchedule } from "../engine/solver";
import { teacherLoadRows } from "../lib/teacherLoad";

function fail(message: string): never {
  throw new Error(message);
}

const seeds = (process.env.SEEDS ?? "1,42,2024")
  .split(",")
  .map((s) => Number(s.trim()))
  .filter((n) => Number.isFinite(n));

const variant = process.env.VARIANT ?? "brief";
const input =
  variant === "v2"
    ? generateProvinceBriefV2Scenario()
    : generateProvinceBriefScenario({ cleaned: variant === "cleaned" });
console.log(`variant = ${variant}`);
const bound = checkFeasibility(input).maxPlaceablePeriods;
const teacherBlocked = new Map(
  input.teachers.map((t) => [t.id, new Set<string>(t.unavailableSlots)])
);
const roomBlocked = new Map(
  input.rooms.map((r) => [r.id, new Set<string>(r.unavailableSlots ?? [])])
);
const groupBlocked = new Map(
  input.classGroups.map((g) => [g.id, new Set<string>(g.unavailableSlots ?? [])])
);

type Row = { seed: number; placed: number; minPlaced: number; unmet: number; hard: number; ms: number };
const rows: Row[] = [];
let best: { seed: number; result: ReturnType<typeof solveSchedule> } | null = null;

for (const seed of seeds) {
  const started = Date.now();
  const result = solveSchedule(input, seed);
  const ms = Date.now() - started;

  if (result.hardConflictCount !== 0) fail(`seed ${seed}: hard conflicts ${result.hardConflictCount}`);
  if (result.assignments.length > bound) fail(`seed ${seed}: placed ${result.assignments.length} > bound ${bound}`);

  const perSlot = new Set<string>();
  const perSubject = new Map<string, number>();
  for (const a of result.assignments) {
    const key = `${a.timeSlot.day}_P${a.timeSlot.period}`;
    const subjectKey = `${a.subjectId}`;
    if (teacherBlocked.get(a.teacherId)?.has(key)) fail(`seed ${seed}: teacher ${a.teacherId} in ${key}`);
    if (roomBlocked.get(a.roomId)?.has(key)) fail(`seed ${seed}: room ${a.roomId} in ${key}`);
    if (groupBlocked.get(a.classGroupId)?.has(key)) fail(`seed ${seed}: group ${a.classGroupId} in ${key}`);
    const roomKey = `R|${a.roomId}|${key}`;
    const teacherKey = `T|${a.teacherId}|${key}`;
    const groupKey = `G|${a.classGroupId}|${key}`;
    for (const k of [roomKey, teacherKey, groupKey]) {
      if (perSlot.has(k)) fail(`seed ${seed}: double booking ${k}`);
      perSlot.add(k);
    }
    perSubject.set(subjectKey, (perSubject.get(subjectKey) ?? 0) + 1);
  }
  for (const s of input.subjects) {
    if ((perSubject.get(s.id) ?? 0) > s.periodsPerWeek) fail(`seed ${seed}: over-placed ${s.name}`);
  }

  const load = teacherLoadRows(input, result);
  const placedValues = load.map((r) => r.placed);
  const minPlaced = Math.min(...placedValues);
  const unmet = load.filter((r) => r.meetsMin === false).length;
  rows.push({ seed, placed: result.assignments.length, minPlaced, unmet, hard: result.hardConflictCount, ms });
  if (!best || result.assignments.length > best.result.assignments.length) best = { seed, result };
}

console.log("seed   placed  minTeacher  teachersBelowMin  hard  ms");
for (const r of rows) {
  console.log(
    `${String(r.seed).padEnd(6)} ${String(r.placed).padEnd(7)} ${String(r.minPlaced).padEnd(11)} ${String(r.unmet).padEnd(17)} ${String(r.hard).padEnd(5)} ${r.ms}`
  );
}
console.log(`bound (room capacity) = ${bound}`);

if (best) {
  console.log(`\nper-teacher (best seed ${best.seed}):`);
  for (const r of teacherLoadRows(input, best.result)) {
    console.log(
      `  ${r.name.padEnd(24)} placed ${String(r.placed).padStart(2)} / required ${r.required}` +
        (r.minHours != null ? ` (min ${r.minHours}, ${r.meetsMin ? "ok" : "below"})` : "")
    );
  }
}
console.log("LOOP OK");
