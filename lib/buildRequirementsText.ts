/** Structured form → Thai NL lines that `applyUserRequirements` already understands. */

export type DayCode = "MON" | "TUE" | "WED" | "THU" | "FRI";
export type TimePreset = "morning" | "afternoon" | "all" | "custom";

export type TimedConstraintRow = {
  id: string;
  target: string;
  day: DayCode | "";
  time: TimePreset;
  startTime: string;
  endTime: string;
  /** Optional room for subject locks (room name as shown in upload data) */
  room?: string;
};

export type RequirementsFormState = {
  teacherOff: TimedConstraintRow[];
  roomOff: TimedConstraintRow[];
  groupOff: TimedConstraintRow[];
  activityOnlyRooms: string[];
  subjectLocks: TimedConstraintRow[];
  defaultRoom: string;
  extraNotes: string;
};

export const DAY_TH: Record<DayCode, string> = {
  MON: "จันทร์",
  TUE: "อังคาร",
  WED: "พุธ",
  THU: "พฤหัสบดี",
  FRI: "ศุกร์",
};

export function emptyTimedRow(): TimedConstraintRow {
  return {
    id: `r_${Math.random().toString(36).slice(2, 9)}`,
    target: "",
    day: "",
    time: "morning",
    startTime: "08:15",
    endTime: "12:15",
    room: "",
  };
}

export function emptyRequirementsForm(): RequirementsFormState {
  return {
    teacherOff: [],
    roomOff: [],
    groupOff: [],
    activityOnlyRooms: [],
    subjectLocks: [],
    defaultRoom: "",
    extraNotes: "",
  };
}

function timePhrase(row: TimedConstraintRow): string {
  if (row.time === "morning") return "เช้า";
  if (row.time === "afternoon") return "บ่าย";
  if (row.time === "all") return "ทั้งวัน";
  const start = row.startTime.trim() || "08:15";
  const end = row.endTime.trim() || "12:15";
  return `เวลา ${start}-${end}`;
}

function dayPhrase(day: DayCode | ""): string {
  if (!day) return "";
  return `วัน${DAY_TH[day]}`;
}

/** Build newline-separated requirement text for the existing NL parser. */
export function buildRequirementsText(form: RequirementsFormState): string {
  const lines: string[] = [];

  for (const row of form.teacherOff) {
    const name = row.target.trim();
    if (!name || !row.day) continue;
    lines.push(`ครู${name} ไม่ว่าง${dayPhrase(row.day)} ${timePhrase(row)}`);
  }

  for (const row of form.roomOff) {
    const room = row.target.trim();
    if (!room || !row.day) continue;
    lines.push(`ห้อง ${room} ไม่ว่าง${dayPhrase(row.day)} ${timePhrase(row)}`);
  }

  for (const row of form.groupOff) {
    const group = row.target.trim();
    if (!group || !row.day) continue;
    // Keep the weekday glued to "ไม่ว่าง" — splitClauses breaks before a
    // free-standing "วัน…" and would hand this window to the previous clause.
    lines.push(`กลุ่ม ${group} ไม่ว่าง${dayPhrase(row.day)} ${timePhrase(row)}`);
  }

  for (const room of form.activityOnlyRooms) {
    const name = room.trim();
    if (!name) continue;
    lines.push(`ห้อง ${name} ใช้เฉพาะกิจกรรม`);
  }

  for (const row of form.subjectLocks) {
    const subject = row.target.trim();
    if (!subject || !row.day) continue;
    const room = (row.room ?? "").trim();
    if (room) {
      lines.push(
        `${subject} ล็อกห้อง ${room} เรียนช่วง${dayPhrase(row.day)} ${timePhrase(row)}`
      );
    } else {
      lines.push(
        `${subject} เรียนช่วง${dayPhrase(row.day)} ${timePhrase(row)}`
      );
    }
  }

  if (form.defaultRoom.trim()) {
    lines.push(
      `วิชาอื่นๆทั้งหมดที่ไม่ได้กำหนดห้องเรียนต้องเรียนที่ห้อง ${form.defaultRoom.trim()}`
    );
  }

  if (form.extraNotes.trim()) {
    lines.push(form.extraNotes.trim());
  }

  return lines.join("\n");
}

export function countFormConstraints(form: RequirementsFormState): number {
  return (
    form.teacherOff.filter((r) => r.target.trim() && r.day).length +
    form.roomOff.filter((r) => r.target.trim() && r.day).length +
    form.groupOff.filter((r) => r.target.trim() && r.day).length +
    form.activityOnlyRooms.filter((r) => r.trim()).length +
    form.subjectLocks.filter((r) => r.target.trim() && r.day).length +
    (form.defaultRoom.trim() ? 1 : 0) +
    (form.extraNotes.trim() ? 1 : 0)
  );
}

/** Minutes from midnight for a "HH:MM" clock string. */
function clockToMinutes(raw: string, fallback: number): number {
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallback;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Inclusive start / exclusive-ish end window for overlap checks. */
function rowTimeWindow(row: TimedConstraintRow): { start: number; end: number } {
  if (row.time === "morning") return { start: 8 * 60 + 15, end: 12 * 60 + 15 };
  if (row.time === "afternoon") return { start: 13 * 60 + 15, end: 17 * 60 + 15 };
  if (row.time === "all") return { start: 8 * 60 + 15, end: 19 * 60 + 15 };
  const start = clockToMinutes(row.startTime, 8 * 60 + 15);
  const end = clockToMinutes(row.endTime, 12 * 60 + 15);
  return start <= end
    ? { start, end }
    : { start: end, end: start };
}

function windowsOverlap(
  a: { start: number; end: number },
  b: { start: number; end: number }
): boolean {
  return a.start < b.end && b.start < a.end;
}

export type SubjectRoomLockConflict = {
  room: string;
  day: DayCode;
  subjectA: string;
  subjectB: string;
};

/**
 * Detect subject locks that force the same room into the same day/time window.
 * Those cannot both be scheduled (H2 room overlap).
 */
export function findSubjectRoomLockConflicts(
  form: RequirementsFormState
): SubjectRoomLockConflict[] {
  const rows = form.subjectLocks.filter(
    (r) => r.target.trim() && r.day && (r.room ?? "").trim()
  );
  const conflicts: SubjectRoomLockConflict[] = [];
  for (let i = 0; i < rows.length; i++) {
    for (let j = i + 1; j < rows.length; j++) {
      const a = rows[i]!;
      const b = rows[j]!;
      if (a.day !== b.day) continue;
      const roomA = (a.room ?? "").trim();
      const roomB = (b.room ?? "").trim();
      if (!roomA || roomA !== roomB) continue;
      if (!windowsOverlap(rowTimeWindow(a), rowTimeWindow(b))) continue;
      conflicts.push({
        room: roomA,
        day: a.day as DayCode,
        subjectA: a.target.trim(),
        subjectB: b.target.trim(),
      });
    }
  }
  return conflicts;
}
