/**
 * Smoke: contest brief scenario (3 teachers) → CSP constraints.
 * Run: npx tsx scripts/smoke-contest-brief.ts
 */
import { generateContestBriefScenario } from "../lib/mockData";
import { solveSchedule } from "../engine/solver";
import { checkHardConstraints } from "../engine/solver";

const input = generateContestBriefScenario();

const checks: string[] = [];

if (input.teachers.length !== 3) checks.push(`teachers ${input.teachers.length}`);
if (input.rooms.length !== 4) checks.push(`rooms ${input.rooms.length}`);
if (input.classGroups.length !== 4) checks.push(`groups ${input.classGroups.length}`);
if (input.subjects.length < 20) checks.push(`subjects ${input.subjects.length}`);

const g11 = input.classGroups.find((g) => g.groupName === "สทลส.11");
if (!g11 || g11.studentCount !== 23) checks.push("G11 headcount");
if (!g11?.unavailableSlots?.includes("WED_P1")) checks.push("G11 Wed off");

const r11402 = input.rooms.find((r) => r.name === "11402");
if (!r11402 || r11402.capacity !== 40) checks.push("11402 capacity 40");
const r11406 = input.rooms.find((r) => r.name === "11406");
if (!r11406 || r11406.type !== "SPECIFIC" || r11406.capacity !== 40) {
  checks.push("11406 SPECIFIC/40");
}

const projects = input.subjects.filter((s) => s.code === "31901-2015");
if (projects.length < 2) checks.push("project rows");
if (!projects.every((s) => s.requiredRoomType === "SPECIFIC")) {
  checks.push("project must be SPECIFIC");
}

const homeRooms = input.subjects.filter((s) => /home\s*room/i.test(s.name));
const activities = input.subjects.filter((s) => /กิจกรรม/.test(s.name));
if (homeRooms.length < 2) checks.push("home room rows");
if (activities.length < 2) checks.push("activity rows");
if (!homeRooms.every((s) => s.lockedSlots?.includes("FRI_P5"))) {
  checks.push("Home Room lock FRI_P5");
}
if (
  !activities.every(
    (s) =>
      s.lockedSlots?.includes("FRI_P6") && s.lockedSlots?.includes("FRI_P7")
  )
) {
  checks.push("activity lock FRI_P6-P7");
}

const thara = input.teachers.find((t) => t.id === "T_THARA");
const thanya = input.teachers.find((t) => t.id === "T_THANYALAK");
const apichat = input.teachers.find((t) => t.id === "T_APICHAT");
if (!thara?.unavailableSlots.includes("FRI_P1")) checks.push("Thara Fri AM");
if (!thanya?.unavailableSlots.includes("MON_P1")) checks.push("Thanya Mon");
if (!apichat?.unavailableSlots.includes("THU_P5")) checks.push("Apichat Thu PM");

const result = solveSchedule(input, 42);
const hard = checkHardConstraints(input, result.assignments);
if (!hard.ok) {
  checks.push(
    `hard conflicts after solve: ${hard.conflicts
      .slice(0, 5)
      .map((c) => c.code)
      .join(",")}`
  );
}

for (const a of result.assignments) {
  const subj = input.subjects.find((s) => s.id === a.subjectId);
  if (!subj) continue;
  if (/home\s*room/i.test(subj.name)) {
    if (a.timeSlot.day !== "FRI" || a.timeSlot.period !== 5) {
      checks.push(`Home Room not FRI_P5: ${a.subjectId}`);
    }
  }
  if (/กิจกรรม/.test(subj.name)) {
    if (
      a.timeSlot.day !== "FRI" ||
      (a.timeSlot.period !== 6 && a.timeSlot.period !== 7)
    ) {
      checks.push(`activity not FRI_P6/7: ${a.subjectId}`);
    }
  }
  if (subj.code === "31901-2015" && a.roomId !== "R_11406") {
    checks.push(`project not in 11406: ${a.subjectId}→${a.roomId}`);
  }
}

// Occupancy sanity: no duplicate teacher/room/group in same slot
const seenT = new Set<string>();
const seenR = new Set<string>();
const seenG = new Set<string>();
for (const a of result.assignments) {
  const key = `${a.timeSlot.day}_P${a.timeSlot.period}`;
  const tk = `${a.teacherId}|${key}`;
  const rk = `${a.roomId}|${key}`;
  const gk = `${a.classGroupId}|${key}`;
  if (seenT.has(tk)) checks.push(`teacher overlap ${tk}`);
  if (seenR.has(rk)) checks.push(`room overlap ${rk}`);
  if (seenG.has(gk)) checks.push(`group overlap ${gk}`);
  seenT.add(tk);
  seenR.add(rk);
  seenG.add(gk);
}

console.log(
  JSON.stringify(
    {
      teachers: input.teachers.length,
      rooms: input.rooms.length,
      groups: input.classGroups.map((g) => ({
        name: g.groupName,
        n: g.studentCount,
      })),
      subjects: input.subjects.length,
      placed: result.assignments.length,
      completion: result.completionRate,
      isPartial: result.isPartial,
      hardOk: hard.ok,
      homePlaced: result.assignments.filter((a) =>
        /home\s*room/i.test(
          input.subjects.find((s) => s.id === a.subjectId)?.name ?? ""
        )
      ).length,
      activityPlaced: result.assignments.filter((a) =>
        /กิจกรรม/.test(
          input.subjects.find((s) => s.id === a.subjectId)?.name ?? ""
        )
      ).length,
      projectRooms: [
        ...new Set(
          result.assignments
            .filter(
              (a) =>
                input.subjects.find((s) => s.id === a.subjectId)?.code ===
                "31901-2015"
            )
            .map((a) => a.roomId)
        ),
      ],
      checks,
    },
    null,
    2
  )
);

if (result.completionRate < 100 || result.isPartial) {
  checks.push(`completion ${result.completionRate}% (want 100%)`);
}

if (checks.length) {
  console.error("FAIL", checks);
  process.exit(1);
}
console.log("SMOKE OK");
