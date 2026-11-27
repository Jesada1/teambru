import { teachingLoadToEntityRows } from "../lib/parseTeachingLoadPdf";
import {
  buildParsedUploadState,
  buildScheduleInputFromState,
} from "../lib/parseUploadFile";
import { applyUserRequirements } from "../lib/parseUserRequirements";
import { solveSchedule } from "../engine/solver";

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

async function main() {
  const rows = teachingLoadToEntityRows(pdfLike).rows;
  const state = buildParsedUploadState(rows);
  const built = buildScheduleInputFromState(state);
  if (!built.input) {
    console.log("BUILD FAIL", built.blockingErrors);
    process.exit(1);
  }
  const { input, summary } = applyUserRequirements(built.input, req);

  const g11 = input.classGroups.find((g) => g.groupName === "สทลส.11")!;
  const g12 = input.classGroups.find((g) => g.groupName === "สทลส.12")!;
  const checks: string[] = [];

  const subj11 = input.subjects.filter((s) => s.classGroupId === g11.id);
  const subj12 = input.subjects.filter((s) => s.classGroupId === g12.id);
  if (subj12.length < 5) checks.push(`สทลส.12 subjects ${subj12.length}`);
  if (!g11.unavailableSlots?.includes("TUE_P5")) checks.push("g11 Tue off");
  if (g12.unavailableSlots?.includes("TUE_P5"))
    checks.push("g12 must stay free Tue afternoon");

  const result = solveSchedule(input, 42);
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

  if (tuePm11.length > 0) checks.push("สทลส.11 must not have Tue PM class");
  if (tuePm12.length === 0) {
    checks.push("สทลส.12 should get Tue PM while 11 is off-dept");
  }

  console.log(
    JSON.stringify(
      {
        summary,
        counts: { subj11: subj11.length, subj12: subj12.length },
        tuePm12: tuePm12.map(
          (a) => `${a.timeSlot.day}_P${a.timeSlot.period}:${a.subjectId}`
        ),
        placed: result.assignments.length,
        completion: result.completionRate,
        checks,
      },
      null,
      2
    )
  );

  if (checks.length) {
    console.error("FAIL", checks);
    process.exit(1);
  }
  console.log("SMOKE OK");
}

main();
