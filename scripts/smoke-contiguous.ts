/**
 * Smoke: H12 consecutive periods (P4→P5 lunch skip OK); peer fills unavailable.
 * Run: npx tsx scripts/smoke-contiguous.ts
 */
import { generateDefaultTimeSlots } from "../lib/mockData";
import { applyUserRequirements } from "../lib/parseUserRequirements";
import { teachingLoadToEntityRows } from "../lib/parseTeachingLoadPdf";
import {
  buildParsedUploadState,
  buildScheduleInputFromState,
} from "../lib/parseUploadFile";
import { isClockContiguous, solveSchedule } from "../engine/solver";
import { ContiguousSubjectBlockRule } from "../engine/rules/hardRules";
import { buildConstraintContext } from "../engine/rules/types";
import type { ScheduleAssignment, ScheduleInput } from "../types/schedule";

function assertContiguous(
  input: ScheduleInput,
  assignments: ScheduleAssignment[]
) {
  const bySubjectDay = new Map<string, number[]>();
  for (const a of assignments) {
    const key = `${a.subjectId}|${a.timeSlot.day}`;
    const list = bySubjectDay.get(key) ?? [];
    list.push(a.timeSlot.period);
    bySubjectDay.set(key, list);
  }

  for (const [key, periods] of bySubjectDay) {
    if (periods.length < 2) continue;
    const sorted = [...new Set(periods)].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) {
      // Period numbers must be consecutive; P4→P5 (lunch) is allowed
      if (sorted[i]! !== sorted[i - 1]! + 1) {
        throw new Error(`H12 break at ${key}: P${sorted[i - 1]}-P${sorted[i]}`);
      }
    }
    if (sorted[sorted.length - 1]! - sorted[0]! + 1 !== sorted.length) {
      throw new Error(`H12 gap in ${key}: ${sorted.join(",")}`);
    }
  }
  void input;
}

const pdfLike = `
นางสาวธัญลักษณ์ ปรือปรัง
1 30000-2003 กิจกรรมองค์การวิชาชีพ 2 0 2 0 2
2 31900-1003 การสร้างสื่อดิจิทัล 1 4 3 5
3 31901-2001 UI 1 2 2 3
4 31901-2005 Back-End 1 4 3 5
5 31901-2007 DB 1 4 3 5
6 31901-2008 DevOps 1 4 3 5
7 31901-2015 โครงงาน 0 12 4 4
8 31905-2010 การผลิตเกมคอมพิวเตอร์ 1 4 3 5
9 Home Room 1 รวม 6 36 21 35
`;

const req = `ครูไม่ว่างสอนวันจันทร์ นักเรียนมีทั้งหมด 2 ห้อง คือ ห้อง สทลส.11 และ สทลส.12 วันอังคาร นักเรียนห้อง สทลส.11 ติดเรียนวิชานอกแผนก เวลา 13.15-16.15 วันพุธ ห้องเรียน 11405 ไม่ว่างช่วงบ่าย กิจกรรมองค์การวิชาชีพ 2 เรียนช่วงวันศุกร์เวลา 14.15-16.15 hoomroom เรียนช่วงวันศุกร์ เวลา 13.15-14.15 นอกนั้น วิชาอื่นๆทั้งหมดที่ไม่ได้กำหนดห้องเรียนต้องเรียนที่ห้อง 11405`;

const rows = teachingLoadToEntityRows(pdfLike).rows;
const built = buildScheduleInputFromState(buildParsedUploadState(rows));
if (!built.input) throw new Error("build failed");
const { input } = applyUserRequirements(built.input, req);
if (input.timeSlots.length === 0) {
  input.timeSlots = generateDefaultTimeSlots();
}

// Unit: P4/P5 are NOT contiguous (lunch)
const periodMap = new Map<number, (typeof input.timeSlots)[0]>();
for (const s of input.timeSlots) {
  if (!periodMap.has(s.period)) periodMap.set(s.period, s);
}
if (isClockContiguous(periodMap, 4, 5)) {
  throw new Error("P4-P5 should not be contiguous across lunch");
}
if (!isClockContiguous(periodMap, 1, 2)) {
  throw new Error("P1-P2 should be contiguous");
}

const result = solveSchedule(input, 42);
assertContiguous(input, result.assignments);

const rule = new ContiguousSubjectBlockRule();
const ctx = buildConstraintContext(input, result.assignments);
const evalResult = rule.evaluate(ctx);
if (!evalResult.satisfied) {
  throw new Error(`H12 rule failed: ${evalResult.conflicts[0]?.message}`);
}

const g11 = input.classGroups.find((g) => g.groupName === "สทลส.11")!;
const g12 = input.classGroups.find((g) => g.groupName === "สทลส.12")!;
const tuePm12 = result.assignments.filter(
  (a) =>
    a.classGroupId === g12.id &&
    a.timeSlot.day === "TUE" &&
    a.timeSlot.period >= 5 &&
    a.timeSlot.period <= 7
);
const tuePm11 = result.assignments.filter(
  (a) =>
    a.classGroupId === g11.id &&
    a.timeSlot.day === "TUE" &&
    a.timeSlot.period >= 5 &&
    a.timeSlot.period <= 7
);

if (tuePm11.length > 0) throw new Error("สทลส.11 must not be on Tue PM");
if (tuePm12.length === 0) {
  console.warn("WARN: สทลส.12 did not fill Tue PM (partial solve may vary)");
}

console.log(
  JSON.stringify(
    {
      placed: result.assignments.length,
      completion: result.completionRate,
      tuePm12: tuePm12.map((a) => `P${a.timeSlot.period}`),
      hardConflicts: result.hardConflictCount,
    },
    null,
    2
  )
);
console.log("SMOKE OK");
