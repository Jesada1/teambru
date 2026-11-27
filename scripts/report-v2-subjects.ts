/**
 * Per-subject placed vs required for the provincial brief v2.
 * Shows exactly which subject periods the solver could not place.
 * Run: SEED=7 npx tsx scripts/report-v2-subjects.ts
 */
import { generateProvinceBriefV2Scenario } from "../lib/mockData";
import { checkFeasibility } from "../engine/feasibility";
import { solveSchedule } from "../engine/solver";

const seed = Number(process.env.SEED ?? 7);
const input = generateProvinceBriefV2Scenario();
const report = checkFeasibility(input);
console.log(
  `demand ${report.totalDemandPeriods} · room max ${report.maxPlaceablePeriods} · unplaceable ≥ ${report.unplaceablePeriods}`
);

const result = solveSchedule(input, seed);
const placed = new Map<string, number>();
for (const a of result.assignments) placed.set(a.subjectId, (placed.get(a.subjectId) ?? 0) + 1);

console.log(`\nseed ${seed}: placed ${result.assignments.length} · hard conflicts ${result.hardConflictCount}\n`);
for (const teacher of input.teachers) {
  const subjects = input.subjects.filter((s) => s.assignedTeacherId === teacher.id);
  const total = subjects.reduce((n, s) => n + (placed.get(s.id) ?? 0), 0);
  console.log(`${teacher.id} ${teacher.name} — placed ${total} / required ${subjects.reduce((n, s) => n + s.periodsPerWeek, 0)}`);
  for (const s of subjects) {
    const got = placed.get(s.id) ?? 0;
    const flag = got === s.periodsPerWeek ? "  " : "!!";
    console.log(`  ${flag} ${s.code.padEnd(12)} ${s.name.padEnd(42)} ${String(got).padStart(2)} / ${s.periodsPerWeek}  ${s.requiredRoomType}`);
  }
}
