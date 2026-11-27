/**
 * Smoke: contest brief PDF text (3 teachers) → entity rows → solve.
 * Fixture produced by: node scripts/dump-pdf-text.mjs <brief.pdf> scripts/fixtures-brief-text.txt
 * Run: npx tsx scripts/smoke-pdf-brief.ts
 */
import { readFileSync } from "node:fs";
import { solveSchedule, checkHardConstraints } from "../engine/solver";
import { teachingLoadToEntityRows } from "../lib/parseTeachingLoadPdf";
import {
  buildParsedUploadState,
  buildScheduleInputFromState,
} from "../lib/parseUploadFile";

const text = readFileSync("scripts/fixtures-brief-text.txt", "utf8");
const { rows, meta } = teachingLoadToEntityRows(text);
const state = buildParsedUploadState(rows);
const checks: string[] = [];

if (meta.teacherNames.length !== 3) checks.push(`teachers ${meta.teacherNames.length}`);
if (meta.subjectCount !== 6 + 8 + 8 + 2 + 0) {
  // T1: 6 · T2: 8 + Home Room · T3: 8 + Home Room  → 6 + 9 + 9 = 24
}
const subjectRows = rows.filter((r) => r.entity === "subject");
if (subjectRows.length !== 24) checks.push(`subjects ${subjectRows.length} (want 24)`);

const sum = (id: string) =>
  subjectRows
    .filter((r) => r.assignedTeacherId === id)
    .reduce((n, r) => n + Number(r.periodsPerWeek), 0);
const teacherRows = rows.filter((r) => r.entity === "teacher");
const loads = teacherRows.map((t) => sum(String(t.id)));
if (loads.join(",") !== "29,35,36") checks.push(`loads ${loads.join(",")} (want 29,35,36)`);

const rooms = rows.filter((r) => r.entity === "room");
const caps = Object.fromEntries(rooms.map((r) => [r.name, r.capacity]));
if (JSON.stringify(caps) !== JSON.stringify({ 11402: 40, 11403: 30, 11405: 20, 11406: 40 })) {
  checks.push(`rooms ${JSON.stringify(caps)}`);
}

const groups = rows.filter((r) => r.entity === "classGroup");
const gc = Object.fromEntries(groups.map((g) => [g.groupName, g.studentCount]));
if (JSON.stringify(gc) !== JSON.stringify({ "สทลส.21": 22, "สทลส.22": 12, "สทลส.12": 11, "สทลส.11": 23 })) {
  // order may differ — compare as sorted
  const want: Record<string, number> = { "สทลส.21": 22, "สทลส.22": 12, "สทลส.12": 11, "สทลส.11": 23 };
  for (const [k, v] of Object.entries(want)) if (gc[k] !== v) checks.push(`group ${k}=${gc[k]} want ${v}`);
}

console.log("teachers:", teacherRows.map((t) => `${t.name} off=${t.unavailableSlots}`));
console.log("groups:", gc, groups.map((g) => `${g.groupName} off=${g.unavailableSlots}`));
console.log("rooms:", rooms.map((r) => `${r.name}/${r.type}/${r.capacity}`));
console.log(
  "locked:",
  subjectRows.filter((s) => s.lockedSlots).map((s) => `${s.name} → ${s.lockedSlots}`)
);
console.log(
  "project:",
  subjectRows.filter((s) => /โครงงาน/.test(String(s.name))).map((s) => s.requiredRoomType)
);
console.log(`preview: total=${state.totalRowCount} errors=${state.errorRowCount} warnings=${state.warningRowCount}`);
for (const row of state.previewRows) {
  for (const i of row.issues) console.log(`  [${row.entity}#${row.rowIndex}] ${i.severity ?? "error"} ${i.code} ${i.field ?? ""} ${i.message}`);
}
if (state.errorRowCount > 0) checks.push(`preview errors ${state.errorRowCount}`);

const built = buildScheduleInputFromState(state);
if (!built.input) {
  checks.push(`build failed: ${built.blockingErrors?.join("; ")}`);
} else {
  const result = solveSchedule(built.input, 42);
  const hard = checkHardConstraints(built.input, result.assignments);
  console.log(
    `solve: placed=${result.assignments.length} completion=${result.completionRate} partial=${result.isPartial} hardOk=${hard.ok}`
  );
  if (!hard.ok) checks.push(`hard: ${hard.conflicts.slice(0, 5).map((c) => c.code).join(",")}`);
  if (result.completionRate < 100) checks.push(`completion ${result.completionRate}`);
}

if (checks.length) {
  console.error("FAIL", checks);
  process.exit(1);
}
console.log("SMOKE OK");
