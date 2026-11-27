/**
 * Smoke: free-form commands (with spaces, other days/times) must REPLACE the
 * built-in scenario constraints and be honoured by the solver.
 * Run: npx tsx scripts/smoke-new-commands.ts
 */
import { generateContestBriefScenario } from "../lib/mockData";
import { applyUserRequirements } from "../lib/parseUserRequirements";
import { solveSchedule } from "../engine/solver";

const PROMPT = `ครูฐารรรฎร ไม่ว่าง วันพุธ บ่าย
ครูธัญลักษณ์ ไม่ว่าง วันอังคาร ทั้งวัน
ครูอภิชาติ ไม่ว่าง วันจันทร์ เช้า
กลุ่ม สทลส.11 ไม่ว่าง วันอังคาร 08:15-10:15
Home Room เรียนช่วง วันพุธ เวลา 15:15-16:15
กิจกรรมองค์การวิชาชีพ2 เรียนช่วง วันพฤหัสบดี เวลา 14:15-16:15
โครงงานด้านเทคโนโลยีสารสนเทศ ใช้ห้อง 11406`;

const base = generateContestBriefScenario();
const { input, summary } = applyUserRequirements(base, PROMPT);
console.log(summary.join("\n"));

const fail = (m: string): never => {
  throw new Error(m);
};
const teacher = (re: RegExp) =>
  input.teachers.find((t) => re.test(t.name)) ?? fail(`teacher ${re}`);

const thanya = teacher(/ธัญลักษณ์/);
const abhi = teacher(/อภิชาติ/);
const tharn = teacher(/ฐารรรฎร/);

const sameSet = (a: string[], b: string[]) =>
  a.length === b.length && b.every((x) => a.includes(x));
const range = (d: string, ps: number[]) => ps.map((p) => `${d}_P${p}`);

if (!sameSet(thanya.unavailableSlots ?? [], [
  ...range("TUE", [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
])) fail("ธัญลักษณ์ must be unavailable ONLY on Tuesday (Monday replaced)");
if (!sameSet(abhi.unavailableSlots ?? [], range("MON", [1, 2, 3, 4])))
  fail("อภิชาติ must be unavailable only Mon morning");
if (!sameSet(tharn.unavailableSlots ?? [], range("WED", [5, 6, 7, 8, 9, 10])
  .filter((s) => /P[5-8]$/.test(s))))
  fail("ฐารรรฎร must be unavailable only Wed afternoon");

const hr = input.subjects.filter((s) => /home\s*room/i.test(s.name));
for (const s of hr) {
  if (!sameSet(s.lockedSlots ?? [], ["WED_P7"])) fail(`HomeRoom lock ${s.lockedSlots}`);
}
const act = input.subjects.filter((s) => /กิจกรรมองค์การวิชาชีพ2/.test(s.name));
for (const s of act) {
  if (!sameSet(s.lockedSlots ?? [], ["THU_P6", "THU_P7"]))
    fail(`activity lock ${s.lockedSlots}`);
}
const proj = input.subjects.filter((s) => /โครงงาน/.test(s.name));
if (!proj.length || proj.some((s) => s.preferredRoomId !== "R_11406"))
  fail("project must use R_11406");

const result = solveSchedule(input, 7);
const byTeacher = (id: string) =>
  result.assignments.filter((a) => a.teacherId === id);
for (const [t, banned] of [
  [thanya, thanya.unavailableSlots],
  [abhi, abhi.unavailableSlots],
  [tharn, tharn.unavailableSlots],
] as const) {
  const bad = byTeacher(t.id).filter((a) => (banned ?? []).includes(a.timeSlotId));
  if (bad.length) fail(`${t.name} scheduled in unavailable slot ${bad[0]!.timeSlotId}`);
}
console.log(
  "placed",
  result.assignments.length,
  "hardConflicts",
  result.hardConflictCount
);
console.log("SMOKE OK");
