/**
 * Smoke: Regional contest pack → solve → contest CSV shape.
 * Run: npx tsx scripts/smoke-regional.ts
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { checkHardConstraints, solveSchedule } from "../engine/solver";
import { buildRegionalJobsCsv } from "../lib/exportSchedule";
import {
  buildScheduleInputFromRegionalTables,
  REGIONAL_FILE_KEYS,
  scheduleInputToEntityRows,
  type RegionalFileKey,
} from "../lib/parseRegionalPack";
import {
  buildParsedUploadState,
  buildScheduleInputFromState,
} from "../lib/parseUploadFile";

function parseCsvText(text: string): Record<string, string>[] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0]!.split(",").map((h) => h.trim().toLowerCase());
  return lines.slice(1).map((line) => {
    const cells = line.split(",");
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = (cells[i] ?? "").trim();
    });
    return row;
  });
}

const packDir =
  process.env.REGIONAL_DIR ||
  join(process.env.USERPROFILE || "", "Downloads", "Regional_Team");

const files = readdirSync(packDir).filter((f) => f.toLowerCase().endsWith(".csv"));
const tables: Record<RegionalFileKey, Record<string, string>[]> = {
  teachers: [],
  rooms: [],
  groups: [],
  subjects: [],
  jobs: [],
  slots: [],
  blocked: [],
};

for (const name of files) {
  const key = name.replace(/\.csv$/i, "").toLowerCase() as RegionalFileKey;
  if (!(REGIONAL_FILE_KEYS as readonly string[]).includes(key)) continue;
  tables[key] = parseCsvText(readFileSync(join(packDir, name), "utf8"));
}

const built = buildScheduleInputFromRegionalTables(tables);
if (built.errors.length) {
  console.error("PARSE ERRORS", built.errors);
  process.exit(1);
}

const { input } = built;
console.log("parsed", {
  teachers: input.teachers.length,
  rooms: input.rooms.length,
  groups: input.classGroups.length,
  jobs: input.subjects.length,
  slots: input.timeSlots.length,
  demand: input.subjects.reduce((s, x) => s + x.periodsPerWeek, 0),
  strict: input.strictContiguousBlocks,
});

// Round-trip through preview pipeline
const rows = scheduleInputToEntityRows(input);
const state = buildParsedUploadState(rows);
const rebuilt = buildScheduleInputFromState(state);
if (!rebuilt.input) {
  console.error("rebuild failed", rebuilt.blockingErrors);
  process.exit(1);
}
if (!rebuilt.input.strictContiguousBlocks) {
  throw new Error("strictContiguousBlocks lost after rebuild");
}
if (
  rebuilt.input.classGroups.some(
    (g) => g.maxPeriodsPerDay !== 5
  )
) {
  throw new Error("maxPeriodsPerDay lost after rebuild");
}

const result = solveSchedule(rebuilt.input, 42);
const hard = checkHardConstraints(rebuilt.input, result.assignments);
const csv = buildRegionalJobsCsv(result, rebuilt.input);
const csvLines = csv.trim().split(/\r?\n/);
const header = csvLines[0];

console.log("solve", {
  assigned: result.assignments.length,
  required: result.totalRequiredSlots,
  completion: result.completionRate,
  hardConflicts: result.hardConflictCount,
  hardCheck: hard.conflicts.length,
  timedOut: result.timedOut,
  isPartial: result.isPartial,
  ms: result.executionTimeMs,
  jobsCsvRows: csvLines.length - 1,
  header,
});

if (header !== "job,group_id,subject,teacher,day,first,last,room") {
  throw new Error(`bad contest CSV header: ${header}`);
}

if (hard.conflicts.length > 0) {
  console.error(
    "HARD",
    hard.conflicts.slice(0, 5).map((c) => `${c.code}: ${c.message}`)
  );
  process.exit(1);
}

if (result.completionRate < 100) {
  console.error("INCOMPLETE", {
    completion: result.completionRate,
    assigned: result.assignments.length,
    required: result.totalRequiredSlots,
  });
  process.exit(1);
}

if (csvLines.length - 1 !== input.subjects.length) {
  throw new Error(
    `CSV jobs ${csvLines.length - 1} != subjects ${input.subjects.length}`
  );
}

// Group ≤5 periods/day
const byGroupDay = new Map<string, number>();
for (const a of result.assignments) {
  const key = `${a.classGroupId}|${a.timeSlot.day}`;
  byGroupDay.set(key, (byGroupDay.get(key) ?? 0) + 1);
}
for (const [key, n] of byGroupDay) {
  if (n > 5) throw new Error(`group day overload ${key} = ${n}`);
}

console.log("SMOKE OK regional");
