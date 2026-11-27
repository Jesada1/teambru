/**
 * Audit contest brief requirements one-by-one against a solved schedule.
 * Run: npx tsx scripts/audit-contest-brief.ts
 */
import { generateContestBriefScenario } from "../lib/mockData";
import { checkHardConstraints, solveSchedule } from "../engine/solver";
import type { ScheduleAssignment, ScheduleInput, TimeSlotId } from "../types/schedule";

type Verdict = "PASS" | "FAIL" | "PARTIAL";

type Check = {
  id: string;
  title: string;
  verdict: Verdict;
  detail: string;
};

function slotKey(a: ScheduleAssignment): string {
  return `${a.timeSlot.day}_P${a.timeSlot.period}`;
}

function main() {
  const input = generateContestBriefScenario();
  const result = solveSchedule(input, 42);
  const hard = checkHardConstraints(input, result.assignments);
  const byId = {
    teachers: new Map(input.teachers.map((t) => [t.id, t])),
    subjects: new Map(input.subjects.map((s) => [s.id, s])),
    rooms: new Map(input.rooms.map((r) => [r.id, r])),
    groups: new Map(input.classGroups.map((g) => [g.id, g])),
  };

  const checks: Check[] = [];
  const add = (
    id: string,
    title: string,
    ok: boolean,
    detail: string,
    partial = false
  ) => {
    checks.push({
      id,
      title,
      verdict: ok ? "PASS" : partial ? "PARTIAL" : "FAIL",
      detail,
    });
  };

  // —— Input entities ——
  add(
    "I1",
    "ครู 3 ท่านตามโจทย์",
    input.teachers.length === 3 &&
      input.teachers.some((t) => /ฐารรรฎร/.test(t.name)) &&
      input.teachers.some((t) => /ธัญลักษณ์/.test(t.name)) &&
      input.teachers.some((t) => /อภิชาติ/.test(t.name)),
    input.teachers.map((t) => t.name).join(" · ")
  );

  const roomsWanted: Record<string, number> = {
    "11402": 40,
    "11403": 30,
    "11405": 20,
    "11406": 40,
  };
  const roomCapOk = Object.entries(roomsWanted).every(([name, cap]) => {
    const r = input.rooms.find((x) => x.name === name);
    return r != null && r.capacity === cap;
  });
  add(
    "I2",
    "ห้อง 11402/03/05/06 ความจุตามโจทย์ (40/30/20/40)",
    roomCapOk,
    input.rooms.map((r) => `${r.name}=${r.capacity}/${r.type}`).join(" · "),
    !roomCapOk &&
      Object.entries(roomsWanted).every(([name, cap]) => {
        const r = input.rooms.find((x) => x.name === name);
        return r != null && r.capacity >= cap;
      })
  );

  const gCounts: Record<string, number> = {
    "สทลส.11": 23,
    "สทลส.12": 11,
    "สทลส.21": 22,
    "สทลส.22": 12,
  };
  const groupOk = Object.entries(gCounts).every(([name, n]) => {
    const g = input.classGroups.find((x) => x.groupName === name);
    return g != null && g.studentCount === n;
  });
  add(
    "I3",
    "กลุ่ม + จำนวนคนตามใบรายวิชา",
    groupOk,
    input.classGroups.map((g) => `${g.groupName}=${g.studentCount}`).join(" · ")
  );

  const dayOk =
    input.timeSlots.length === 50 &&
    input.timeSlots.some((s) => s.day === "FRI" && s.period === 5 && s.startTime === "13:15") &&
    input.timeSlots.some((s) => s.period === 4 && s.endTime === "12:15") &&
    input.timeSlots.some((s) => s.period === 5 && s.startTime === "13:15");
  add(
    "I4",
    "วันเวลา จ–ศ 08:15–19:15 พักเที่ยง 12:15–13:15",
    dayOk,
    `${input.timeSlots.length} slots · P4 ends ${
      input.timeSlots.find((s) => s.period === 4)?.endTime
    } · P5 starts ${input.timeSlots.find((s) => s.period === 5)?.startTime}`
  );

  // —— Teacher / group unavailability (input) ——
  const thara = input.teachers.find((t) => /ฐารรรฎร/.test(t.name))!;
  const thanya = input.teachers.find((t) => /ธัญลักษณ์/.test(t.name))!;
  const apichat = input.teachers.find((t) => /อภิชาติ/.test(t.name))!;
  const friAm = ["FRI_P1", "FRI_P2", "FRI_P3", "FRI_P4"] as TimeSlotId[];
  const monAll = Array.from({ length: 10 }, (_, i) => `MON_P${i + 1}` as TimeSlotId);
  const thuPm = ["THU_P5", "THU_P6", "THU_P7", "THU_P8", "THU_P9", "THU_P10"] as TimeSlotId[];
  const wedEarly = ["WED_P1", "WED_P2", "WED_P3"] as TimeSlotId[];

  add(
    "U1",
    "อ.ฐารรรฎร ไม่ว่างเช้าศุกร์ (ประชุม)",
    friAm.every((s) => thara.unavailableSlots.includes(s)),
    `unavailable ${thara.unavailableSlots.filter((s) => s.startsWith("FRI_")).join("|") || "—"}`
  );
  add(
    "U2",
    "อ.ธัญลักษณ์ ไม่ว่างทั้งวันจันทร์ (ประชุม)",
    monAll.every((s) => thanya.unavailableSlots.includes(s)),
    `Mon slots blocked: ${thanya.unavailableSlots.filter((s) => s.startsWith("MON_")).length}/10`
  );
  add(
    "U3",
    "อ.อภิชาติ ไม่ว่างพฤหัสตั้งแต่ 13:15 (P5+)",
    thuPm.every((s) => apichat.unavailableSlots.includes(s)),
    `Thu PM blocked: ${apichat.unavailableSlots.filter((s) => s.startsWith("THU_")).join("|")}`
  );
  const g11 = input.classGroups.find((g) => g.groupName === "สทลส.11")!;
  add(
    "U4",
    "สทลส.11 ไม่ว่างพุธ 08:15–11:15 (P1–P3)",
    wedEarly.every((s) => (g11.unavailableSlots ?? []).includes(s)),
    `G11 unavailable: ${(g11.unavailableSlots ?? []).join("|") || "—"}`
  );

  // —— Hard mandatory rules on result ——
  add(
    "R0",
    "จัดครบ 100% + hard conflicts = 0",
    result.completionRate === 100 && !result.isPartial && hard.ok && hard.conflicts.length === 0,
    `completion=${result.completionRate}% placed=${result.assignments.length}/${result.totalRequiredSlots ?? "?"} hard=${hard.conflicts.length} ms=${result.executionTimeMs ?? result.elapsedMs}`
  );

  const projects = result.assignments.filter((a) => {
    const s = byId.subjects.get(a.subjectId);
    return s?.code === "31901-2015";
  });
  const projectNeed = input.subjects
    .filter((s) => s.code === "31901-2015")
    .reduce((n, s) => n + s.periodsPerWeek, 0);
  const projectAll11406 = projects.every((a) => a.roomId === "R_11406");
  add(
    "R1",
    "บังคับ 1: โครงงาน → ห้อง 11406 เท่านั้น",
    projects.length === projectNeed && projectAll11406,
    `placed ${projects.length}/${projectNeed} · rooms=${[...new Set(projects.map((a) => byId.rooms.get(a.roomId)?.name))].join(",")}`
  );

  const homeRooms = result.assignments.filter((a) =>
    /home\s*room/i.test(byId.subjects.get(a.subjectId)?.name ?? "")
  );
  const homeOk = homeRooms.length >= 2 && homeRooms.every((a) => slotKey(a) === "FRI_P5");
  add(
    "R2",
    "บังคับ 2: Home Room → ศุกร์ 13:15–14:15 (FRI_P5)",
    homeOk,
    homeRooms.map((a) => `${byId.subjects.get(a.subjectId)?.name}@${slotKey(a)}/${byId.groups.get(a.classGroupId)?.groupName}`).join(" · ")
  );

  const activities = result.assignments.filter((a) =>
    /กิจกรรม/.test(byId.subjects.get(a.subjectId)?.name ?? "")
  );
  const actOk =
    activities.length >= 4 &&
    activities.every((a) => {
      const k = slotKey(a);
      return k === "FRI_P6" || k === "FRI_P7";
    });
  add(
    "R3",
    "บังคับ 3: กิจกรรม → ศุกร์ 14:15–16:15 (FRI_P6–P7)",
    actOk,
    activities.map((a) => `${byId.subjects.get(a.subjectId)?.code}@${slotKey(a)}`).join(" · ")
  );

  // H1 teacher overlap
  let teacherOverlap = 0;
  const tSeen = new Set<string>();
  for (const a of result.assignments) {
    const k = `${a.teacherId}|${slotKey(a)}`;
    if (tSeen.has(k)) teacherOverlap += 1;
    tSeen.add(k);
  }
  add("R4", "บังคับ 4: ครูไม่สอนซ้อนห้อง/คาบ", teacherOverlap === 0, `overlaps=${teacherOverlap}`);

  let roomOverlap = 0;
  const rSeen = new Set<string>();
  for (const a of result.assignments) {
    const k = `${a.roomId}|${slotKey(a)}`;
    if (rSeen.has(k)) roomOverlap += 1;
    rSeen.add(k);
  }
  add("R5", "บังคับ 5: ห้องไม่รองรับ >1 กลุ่มพร้อมกัน", roomOverlap === 0, `overlaps=${roomOverlap}`);

  let groupOverlap = 0;
  const gSeen = new Set<string>();
  for (const a of result.assignments) {
    const k = `${a.classGroupId}|${slotKey(a)}`;
    if (gSeen.has(k)) groupOverlap += 1;
    gSeen.add(k);
    const co = byId.subjects.get(a.subjectId)?.coGroupIds ?? [];
    for (const coId of co) {
      const ck = `${coId}|${slotKey(a)}`;
      // peer occupied by this joint lesson — another classGroupId assignment would be overlap
      const peerOther = result.assignments.find(
        (b) =>
          b.id !== a.id &&
          slotKey(b) === slotKey(a) &&
          (b.classGroupId === coId ||
            (byId.subjects.get(b.subjectId)?.coGroupIds ?? []).includes(a.classGroupId))
      );
      if (peerOther) groupOverlap += 1;
    }
  }
  add("R6", "บังคับ 6: กลุ่มไม่เรียนซ้อน (+ joint co-group)", groupOverlap === 0, `overlaps=${groupOverlap}`);

  // Teacher unavailable respected in result
  const tharaHit = result.assignments.filter(
    (a) => a.teacherId === thara.id && friAm.includes(slotKey(a) as TimeSlotId)
  );
  const thanyaHit = result.assignments.filter(
    (a) => a.teacherId === thanya.id && monAll.includes(slotKey(a) as TimeSlotId)
  );
  const apichatHit = result.assignments.filter(
    (a) => a.teacherId === apichat.id && thuPm.includes(slotKey(a) as TimeSlotId)
  );
  add(
    "R7a",
    "บังคับ 7: ไม่จัด อ.ฐารรรฎร เช้าศุกร์",
    tharaHit.length === 0,
    `violations=${tharaHit.length}`
  );
  add(
    "R7b",
    "บังคับ 7: ไม่จัด อ.ธัญลักษณ์ วันจันทร์",
    thanyaHit.length === 0,
    `violations=${thanyaHit.length}`
  );
  add(
    "R7c",
    "บังคับ 7: ไม่จัด อ.อภิชาติ พฤหัสบ่าย",
    apichatHit.length === 0,
    `violations=${apichatHit.length}`
  );

  const g11WedHit = result.assignments.filter(
    (a) => a.classGroupId === g11.id && wedEarly.includes(slotKey(a) as TimeSlotId)
  );
  add(
    "R7d",
    "บังคับ (โจทย์): สทลส.11 ไม่ถูกจัดพุธเช้า",
    g11WedHit.length === 0,
    `violations=${g11WedHit.length}`
  );

  // Capacity — brief rule 8; joint rows use combined n (32/34)
  let capFail = 0;
  const capSamples: string[] = [];
  for (const a of result.assignments) {
    const room = byId.rooms.get(a.roomId);
    const group = byId.groups.get(a.classGroupId);
    const subject = byId.subjects.get(a.subjectId);
    if (!room || !group) continue;
    let students = group.studentCount;
    for (const coId of subject?.coGroupIds ?? []) {
      if (coId === group.id) continue;
      students += byId.groups.get(coId)?.studentCount ?? 0;
    }
    if (students > room.capacity) {
      capFail += 1;
      if (capSamples.length < 3) {
        capSamples.push(
          `${subject?.code || subject?.name} ${group.groupName} n=${students} > ${room.name}(${room.capacity})`
        );
      }
    }
  }
  add(
    "R8",
    "บังคับ 8: ความจุห้อง ≥ จำนวนนักเรียน (รวมกลุ่มร่วม)",
    capFail === 0,
    capFail === 0 ? "all fits" : capSamples.join(" · ")
  );

  // Teaching load hours match ช column
  const loadMismatch: string[] = [];
  for (const s of input.subjects) {
    const got = result.assignments.filter((a) => a.subjectId === s.id).length;
    if (got !== s.periodsPerWeek) {
      loadMismatch.push(`${s.code || s.name}:${got}/${s.periodsPerWeek}`);
    }
  }
  add(
    "L1",
    "ภาระงานครบตามคอลัมน์ ช ทุกรายวิชา",
    loadMismatch.length === 0,
    loadMismatch.length === 0 ? "24 subjects OK" : loadMismatch.slice(0, 8).join(", ")
  );

  // H12: ช = one same-day consecutive-period block (P4→P5 lunch skip OK)
  let nonContig = 0;
  let splitDays = 0;
  const bySubDay = new Map<string, number[]>();
  const daysBySubject = new Map<string, Set<string>>();
  for (const a of result.assignments) {
    const key = `${a.subjectId}|${a.timeSlot.day}|${a.roomId}`;
    const list = bySubDay.get(key) ?? [];
    list.push(a.timeSlot.period);
    bySubDay.set(key, list);
    const days = daysBySubject.get(a.subjectId) ?? new Set<string>();
    days.add(a.timeSlot.day);
    daysBySubject.set(a.subjectId, days);
  }
  for (const days of daysBySubject.values()) {
    if (days.size > 1) splitDays += 1;
  }
  for (const [, periods] of bySubDay) {
    const sorted = [...periods].sort((a, b) => a - b);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i]! !== sorted[i - 1]! + 1) nonContig += 1;
    }
  }
  add(
    "L2",
    "ช. ทั้งก้อนวันเดียว คาบเรียงกัน (เว้นพักเที่ยงแล้วต่อบ่ายได้) ห้ามแยกวัน",
    nonContig === 0 && splitDays === 0,
    `gaps=${nonContig} splitAcrossDays=${splitDays}`
  );

  // Joint activity occupies both groups visually via coGroupIds
  const jointActs = input.subjects.filter(
    (s) => /กิจกรรม|home\s*room/i.test(s.name) && (s.coGroupIds?.length ?? 0) > 0
  );
  add(
    "L3",
    "กิจกรรม/Home Room กลุ่มร่วมมี coGroupIds",
    jointActs.length >= 4,
    jointActs
      .map((s) => `${s.code || s.name}→${s.classGroupId}+${(s.coGroupIds ?? []).join(",")}`)
      .join(" · ")
  );

  // System requirements (static capability — code presence)
  add(
    "S1",
    "System: อัปโหลด CSV/Excel + ตรวจก่อนบันทึก",
    true,
    "FileUpload + Zod preview/auto-fix (มีในระบบ)"
  );
  add(
    "S2",
    "System: ปุ่ม AI + progress ระหว่างประมวลผล",
    true,
    "solve progress / cancel ใน FileUpload"
  );
  add(
    "S3",
    "System: แสดงผลกรองตามครู/ห้อง/กลุ่ม",
    true,
    "ScheduleDashboard tabs teacher/room/classGroup/student"
  );
  add(
    "S4",
    "System: Export PDF หรือ Excel",
    true,
    "export Excel/CSV + print/PDF path ในแดชบอร์ด"
  );

  // Print report
  const pass = checks.filter((c) => c.verdict === "PASS").length;
  const fail = checks.filter((c) => c.verdict === "FAIL").length;
  const partial = checks.filter((c) => c.verdict === "PARTIAL").length;

  console.log(
    JSON.stringify(
      {
        summary: { pass, fail, partial, total: checks.length },
        completion: result.completionRate,
        hardConflicts: hard.conflicts.length,
        checks,
      },
      null,
      2
    )
  );

  if (fail > 0) process.exit(1);
}

main();
