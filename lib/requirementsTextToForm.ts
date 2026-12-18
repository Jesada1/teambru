import {
  emptyRequirementsForm,
  emptyTimedRow,
  type DayCode,
  type RequirementsFormState,
  type TimedConstraintRow,
} from "./buildRequirementsText";
import type { ParsedUploadState } from "./parseUploadFile";
import {
  detectDays,
  extractGroupNames,
  isActivityOnlyIntent,
  isDefaultRoomIntent,
  isGroupAssignIntent,
  isSubjectLockIntent,
  isUnavailableIntent,
  normalizeGroupPair,
  roomCodesIn,
  splitClauses,
} from "./parseUserRequirements";
import {
  TIME_PROFILES,
  minutesToHhmm,
  morningAfternoonPeriods,
  periodBoundsFromSlots,
  type PeriodClock,
} from "./timeProfiles";

/**
 * Free-text prompt → advanced-settings form, grouped by category.
 *
 * Every clause lands either fully in a form category or verbatim in
 * `extraNotes`, so `buildRequirementsText(form)` feeds the solver the same
 * constraints as the original prompt.
 */

export type RequirementsCategory =
  | "teacher"
  | "room"
  | "group"
  | "activity"
  | "subject"
  | "defaultRoom"
  | "notes";

export const REQUIREMENTS_CATEGORIES: RequirementsCategory[] = [
  "teacher",
  "room",
  "group",
  "activity",
  "subject",
  "defaultRoom",
  "notes",
];

export type RequirementsFormOptions = {
  teachers: string[];
  rooms: string[];
  groups: string[];
  /** "CODE name" labels, as shown in the subject picker */
  subjects: string[];
  periods: PeriodClock[];
};

export type TextToFormResult = {
  form: RequirementsFormState;
  /** Clauses placed into a structured category */
  mappedClauses: number;
  /** Clauses kept verbatim in `extraNotes` */
  unmappedClauses: string[];
};

function optionLabel(row: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const v = row[key];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return String(row.id ?? "");
}

function periodsFromState(rows: Record<string, unknown>[]): PeriodClock[] {
  const out: PeriodClock[] = [];
  for (const r of rows) {
    const period = Number(r.period);
    const startTime = typeof r.startTime === "string" ? r.startTime.trim() : "";
    const endTime = typeof r.endTime === "string" ? r.endTime.trim() : "";
    if (!Number.isFinite(period) || !startTime || !endTime) continue;
    out.push({ period, startTime, endTime });
  }
  return out.length ? out : TIME_PROFILES.school10;
}

const uniqueLabels = (labels: string[]) => [...new Set(labels.filter(Boolean))];

/**
 * Same labels the advanced-settings pickers show. Subjects copied per class
 * group share one label, so lists are de-duplicated.
 */
export function formOptionsFromUploadState(
  state: ParsedUploadState
): RequirementsFormOptions {
  return {
    teachers: uniqueLabels(state.teachers.map((r) => optionLabel(r, ["name", "id"]))),
    rooms: uniqueLabels(state.rooms.map((r) => optionLabel(r, ["name", "id"]))),
    groups: uniqueLabels(
      state.classGroups.map((r) => optionLabel(r, ["groupName", "name", "id"]))
    ),
    subjects: uniqueLabels(
      state.subjects.map((r) => {
        const code = typeof r.code === "string" ? r.code.trim() : "";
        const name = typeof r.name === "string" ? r.name.trim() : "";
        if (code && name) return `${code} ${name}`;
        return code || name;
      })
    ),
    periods: periodsFromState(state.timeSlots),
  };
}

export function countByCategory(
  form: RequirementsFormState
): Record<RequirementsCategory, number> {
  return {
    teacher: form.teacherOff.filter((r) => r.target.trim() && r.day).length,
    room: form.roomOff.filter((r) => r.target.trim() && r.day).length,
    group: form.groupOff.filter((r) => r.target.trim() && r.day).length,
    activity: form.activityOnlyRooms.filter((r) => r.trim()).length,
    subject: form.subjectLocks.filter((r) => r.target.trim() && r.day).length,
    defaultRoom: form.defaultRoom.trim() ? 1 : 0,
    notes: form.extraNotes
      .split("\n")
      .filter((line) => line.trim()).length,
  };
}

export function firstFilledCategory(
  form: RequirementsFormState
): RequirementsCategory | null {
  const counts = countByCategory(form);
  return REQUIREMENTS_CATEGORIES.find((c) => counts[c] > 0) ?? null;
}

// ---------------------------------------------------------------------------
// Matching helpers (mirror parseUserRequirements so the solver agrees)

const compact = (s: string) => s.toLowerCase().replace(/\s+/g, "");

function teacherAliases(name: string): string[] {
  const bare = name.replace(/^(นางสาว|นาง|นาย|ครู|อาจารย์|อ\.)\s*/, "").trim();
  const [first = "", ...rest] = bare.split(/\s+/);
  return [name, bare, first, rest.join("")]
    .map((a) => a.toLowerCase())
    .filter((a) => a.length >= 3);
}

function matchTeachers(clause: string, options: string[]): string[] {
  const lower = clause.toLowerCase();
  return options.filter((name) =>
    teacherAliases(name).some((alias) => lower.includes(alias))
  );
}

function matchRooms(clause: string, options: string[]): string[] {
  const found = options.filter((r) => r.length >= 2 && clause.includes(r));
  if (found.length) return found;
  return [...new Set(roomCodesIn(clause))];
}

function matchGroups(clause: string, options: string[]): string[] {
  const blob = compact(clause);
  const out = new Set<string>();
  for (const raw of extractGroupNames(clause)) {
    const { primary, parallel } = normalizeGroupPair(raw);
    for (const name of [primary, parallel]) {
      if (!name) continue;
      out.add(
        options.find((o) => compact(o) === compact(name)) ??
          options.find((o) => compact(o).includes(compact(name))) ??
          name
      );
    }
  }
  for (const o of options) {
    if (compact(o).length >= 3 && blob.includes(compact(o))) out.add(o);
  }
  return [...out];
}

function subjectKey(s: string): string {
  return compact(s).replace(/[()]/g, "").replace(/home\s*room/g, "homeroom");
}

function matchSubjects(clause: string, options: string[]): string[] {
  const blob = subjectKey(clause);
  const scored = options
    .map((label) => {
      const [code = "", ...nameParts] = label.split(/\s+/);
      const name = nameParts.join(" ") || label;
      const nameKey = subjectKey(name);
      const codeKey = subjectKey(code);
      let score = 0;
      if (nameKey.length >= 4 && blob.includes(nameKey)) score = nameKey.length;
      else if (codeKey.length >= 4 && blob.includes(codeKey)) score = codeKey.length;
      else {
        for (const tok of name
          .toLowerCase()
          .split(/[^a-z0-9ก-๙]+/)
          .filter((t) => t.length >= 4)) {
          if (blob.includes(tok)) score = Math.max(score, tok.length);
        }
      }
      if (/homeroom|home\s*room|โฮมรูม/i.test(clause) && /homeroom|โฮมรูม|home\s*room/i.test(name)) {
        score = Math.max(score, 20);
      }
      if (/กิจกรรมองค์การวิชาชีพ/.test(clause) && /กิจกรรมองค์การวิชาชีพ/.test(name)) {
        score = Math.max(score, 30);
      }
      return { label, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  if (!scored.length) return [];
  const best = scored[0]!.score;
  return scored.filter((x) => x.score >= best).map((x) => x.label);
}

type TimeWindow = Pick<TimedConstraintRow, "time" | "startTime" | "endTime">;

function custom(start: string, end: string): TimeWindow {
  return { time: "custom", startTime: start, endTime: end };
}

function hhmm(h: string, m: string): string {
  return `${h.padStart(2, "0")}:${m}`;
}

/** Day-time window as a form preset; null when the clause names no time. */
function detectTimeWindow(clause: string, periods: PeriodClock[]): TimeWindow | null {
  const bounds = periodBoundsFromSlots(periods);
  const dayStart = bounds.length ? minutesToHhmm(bounds[0]!.start) : "08:15";
  const dayEnd = bounds.length ? minutesToHhmm(bounds[bounds.length - 1]!.end) : "17:15";

  const range = clause.match(/(\d{1,2})[:.](\d{2})\s*(?:[-–—]|ถึง)\s*(\d{1,2})[:.](\d{2})/);
  if (range) return custom(hhmm(range[1]!, range[2]!), hhmm(range[3]!, range[4]!));

  const from = clause.match(/(?:ตั้งแต่|หลัง|after|from)\s*(\d{1,2})[:.](\d{2})/i);
  if (from) return custom(hhmm(from[1]!, from[2]!), dayEnd);
  const before = clause.match(/(?:ก่อน|before|until)\s*(\d{1,2})[:.](\d{2})/i);
  if (before) return custom(dayStart, hhmm(before[1]!, before[2]!));

  const nums = new Set<number>();
  for (const m of clause.matchAll(
    /คาบ(?:ที่)?\s*(\d{1,2})(?:\s*(?:[-–—]|ถึง)\s*(?:คาบ)?\s*(\d{1,2}))?/gi
  )) {
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    for (let n = Math.min(a, b); n <= Math.max(a, b); n += 1) nums.add(n);
  }
  for (const m of clause.matchAll(/\bP\s*(\d{1,2})(?:\s*(?:[-–—]|to)\s*P?\s*(\d{1,2}))?\b/gi)) {
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    for (let n = Math.min(a, b); n <= Math.max(a, b); n += 1) nums.add(n);
  }
  const picked = bounds.filter((b) => nums.has(b.period));
  if (picked.length) {
    // Non-contiguous period lists cannot be one window — caller keeps text.
    const ordered = picked.map((b) => b.period).sort((a, b) => a - b);
    const contiguous = ordered.every((p, i) => i === 0 || p === ordered[i - 1]! + 1);
    if (!contiguous) return null;
    return custom(
      minutesToHhmm(picked[0]!.start),
      minutesToHhmm(picked[picked.length - 1]!.end)
    );
  }

  const morning = /เช้า|morning/i.test(clause);
  const afternoon = /บ่าย|afternoon|evening|เย็น/i.test(clause);
  if (/ทั้งวัน|all\s*day|whole\s*day/i.test(clause) || (morning && afternoon)) {
    return { time: "all", startTime: "08:15", endTime: "12:15" };
  }
  if (morning) return { time: "morning", startTime: "08:15", endTime: "12:15" };
  if (afternoon) return { time: "afternoon", startTime: "13:15", endTime: "17:15" };
  return null;
}

function rowsFor(
  targets: string[],
  days: DayCode[],
  window: TimeWindow,
  room?: string
): TimedConstraintRow[] {
  const rows: TimedConstraintRow[] = [];
  for (const target of new Set(targets)) {
    for (const day of days) {
      rows.push({ ...emptyTimedRow(), target, day, ...window, room: room ?? "" });
    }
  }
  return rows;
}

function wantsAppend(clause: string): boolean {
  return /เพิ่ม(?:เติม)?|นอกจากนี้|\balso\b|\badd\b/i.test(clause);
}

// ---------------------------------------------------------------------------

type ClauseMapping = Partial<
  Pick<
    RequirementsFormState,
    "teacherOff" | "roomOff" | "groupOff" | "activityOnlyRooms" | "subjectLocks"
  >
> & { defaultRoom?: string };

function mapClause(clause: string, opts: RequirementsFormOptions): ClauseMapping | null {
  // Appending to built-in slots, group assignment and per-subject room pins
  // have no form field — keep those clauses as text.
  if (wantsAppend(clause) || isGroupAssignIntent(clause)) return null;

  const unavailable = isUnavailableIntent(clause);
  const lock = isSubjectLockIntent(clause);
  const days = detectDays(clause) as DayCode[];

  if (isActivityOnlyIntent(clause)) {
    if (unavailable || days.length) return null;
    const rooms = matchRooms(clause, opts.rooms);
    return rooms.length ? { activityOnlyRooms: rooms } : null;
  }

  if (isDefaultRoomIntent(clause) && !unavailable && !days.length) {
    const code = clause.match(/ห้อง(?:เรียน)?\s*(\d{5})/)?.[1];
    return code ? { defaultRoom: opts.rooms.find((r) => r === code) ?? code } : null;
  }

  if (lock && !unavailable) {
    const window = detectTimeWindow(clause, opts.periods);
    const subjects = matchSubjects(clause, opts.subjects);
    if (!days.length || !window || !subjects.length) return null;
    const roomByName = matchRooms(clause, opts.rooms)[0];
    const roomByWord = clause.match(/(?:ล็อกห้อง|ใช้ห้อง|ที่ห้อง)\s*([^\s,]+)/i)?.[1];
    return { subjectLocks: rowsFor(subjects, days, window, roomByName ?? roomByWord) };
  }

  if (!unavailable || !days.length) return null;

  // Unspecified time on an "unavailable" clause means the whole day.
  const window = detectTimeWindow(clause, opts.periods) ?? {
    time: "all",
    startTime: "08:15",
    endTime: "12:15",
  };
  if (/คาบ|\bP\s*\d/i.test(clause) && window.time === "all") return null;

  const rooms = matchRooms(clause, opts.rooms);
  const teachers = matchTeachers(clause, opts.teachers);
  const groups = matchGroups(clause, opts.groups);
  const hasRoomWord = /ห้องเรียน|ห้อง\s*\d{5}/i.test(clause);
  const hasTeacherWord = /ครู|อาจารย์|ผู้สอน|teacher/i.test(clause);
  const hasGroupWord = /นักเรียน|กลุ่ม|สทลส|ติดเรียน|วิชานอกแผนก/i.test(clause);

  const out: ClauseMapping = {};
  let applied = false;
  if (hasRoomWord && rooms.length) {
    out.roomOff = rowsFor(rooms, days, window);
    applied = true;
  }
  if (hasTeacherWord) {
    // "ครูทุกคน…" (no named teacher) applies to everyone — not a form row.
    if (!teachers.length) return null;
    out.teacherOff = rowsFor(teachers, days, window);
    applied = true;
  }
  if (hasGroupWord && groups.length) {
    out.groupOff = rowsFor(groups, days, window);
    applied = true;
  }
  if (!applied) {
    if (rooms.length) out.roomOff = rowsFor(rooms, days, window);
    else if (groups.length) out.groupOff = rowsFor(groups, days, window);
    else if (teachers.length) out.teacherOff = rowsFor(teachers, days, window);
    else return null;
  }
  return out;
}

export function requirementsTextToForm(
  text: string,
  opts: RequirementsFormOptions
): TextToFormResult {
  const form = emptyRequirementsForm();
  const unmapped: string[] = [];
  let mapped = 0;

  if (!text.trim()) return { form, mappedClauses: 0, unmappedClauses: [] };

  for (const clause of splitClauses(text)) {
    const m = mapClause(clause, opts);
    if (!m) {
      unmapped.push(clause);
      continue;
    }
    mapped += 1;
    if (m.teacherOff) form.teacherOff.push(...m.teacherOff);
    if (m.roomOff) form.roomOff.push(...m.roomOff);
    if (m.groupOff) form.groupOff.push(...m.groupOff);
    if (m.subjectLocks) form.subjectLocks.push(...m.subjectLocks);
    if (m.activityOnlyRooms) {
      form.activityOnlyRooms = [...new Set([...form.activityOnlyRooms, ...m.activityOnlyRooms])];
    }
    if (m.defaultRoom) form.defaultRoom = m.defaultRoom;
  }

  form.extraNotes = unmapped.join("\n");
  return { form, mappedClauses: mapped, unmappedClauses: unmapped };
}
