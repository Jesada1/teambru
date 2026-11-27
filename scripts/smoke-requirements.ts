/**
 * Smoke: NL requirements → unavailable slots / groups.
 * Run: npx tsx scripts/smoke-requirements.ts
 */
import { generateThanyalakScenario } from "../lib/mockData";
import { applyUserRequirements } from "../lib/parseUserRequirements";
import { teachingLoadToEntityRows } from "../lib/parseTeachingLoadPdf";
import { buildParsedUploadState, buildScheduleInputFromState } from "../lib/parseUploadFile";

const text = `
ครูไม่ว่างวันพุธ 08:15-12:15
ห้อง 11403 ไม่ว่างพฤหัส 13:15-15:15
ห้อง 11406 ใช้เฉพาะกิจกรรม
ห้อง 11406 ไม่ว่างอังคารเช้า
ใช้กลุ่ม สทลส.21-22
สทลส.21 ไม่ว่างพุธเช้า
`;

const base = generateThanyalakScenario();
// Reset unavailables so we only test the parser
base.teachers = base.teachers.map((t) => ({ ...t, unavailableSlots: [] }));
base.rooms = base.rooms.map((r) => ({
  ...r,
  unavailableSlots: [],
  type: r.name === "11406" ? "THEORY" : r.type,
}));
base.classGroups = base.classGroups.map((g) => ({
  ...g,
  unavailableSlots: [],
}));

const { input, summary } = applyUserRequirements(base, text);
console.log(JSON.stringify({ summary, teacherOff: input.teachers[0]?.unavailableSlots, rooms: input.rooms.map((r) => ({ name: r.name, type: r.type, off: r.unavailableSlots })), g21: input.classGroups.find((g) => g.groupName === "สทลส.21")?.unavailableSlots }, null, 2));

const teacher = input.teachers[0]!;
if (!teacher.unavailableSlots.includes("WED_P1")) throw new Error("teacher WED_P1");
const r11403 = input.rooms.find((r) => r.name === "11403")!;
if (!r11403.unavailableSlots?.includes("THU_P5")) throw new Error("11403 THU_P5");
const r11406 = input.rooms.find((r) => r.name === "11406")!;
if (r11406.type !== "SPECIFIC") throw new Error("11406 SPECIFIC");
if (!r11406.unavailableSlots?.includes("TUE_P1")) throw new Error("11406 TUE_P1");
const g21 = input.classGroups.find((g) => g.groupName === "สทลส.21")!;
if (!g21.unavailableSlots?.includes("WED_P4")) throw new Error("G21 WED_P4");

// PDF path: placeholder group → assign
const pdfText = `
นางสาวธัญลักษณ์ ปรือปรัง
1 30000-2003 กิจกรรมองค์การวิชาชีพ 0 2 0 2
2 31901-2008 DevOps 1 4 3 5
`;
const rows = teachingLoadToEntityRows(pdfText).rows;
const state = buildParsedUploadState(rows);
const built = buildScheduleInputFromState(state);
if (!built.input) throw new Error("build failed");
const assigned = applyUserRequirements(
  built.input,
  "ใช้กลุ่ม สทลส.22\nครูไม่ว่างพุธเช้า"
);
const subj = assigned.input.subjects[0]!;
const g = assigned.input.classGroups.find((x) => x.id === subj.classGroupId);
if (!g || g.groupName !== "สทลส.22") {
  throw new Error(`group assign failed: ${g?.groupName}`);
}
if (!assigned.input.teachers[0]?.unavailableSlots.includes("WED_P1")) {
  throw new Error("pdf teacher off");
}

console.log("SMOKE OK", assigned.summary);
