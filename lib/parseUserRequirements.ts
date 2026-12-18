import type {
  ClassGroup,
  DayOfWeek,
  Room,
  ScheduleInput,
  Subject,
  TimeSlot,
  TimeSlotId,
} from "../types/schedule";
import {
  TIME_PROFILES,
  morningAfternoonPeriods,
  periodBoundsFromSlots,
} from "./timeProfiles";

const DAYS: DayOfWeek[] = ["MON", "TUE", "WED", "THU", "FRI"];

const DAY_ALIASES: Array<{ day: DayOfWeek; patterns: RegExp[] }> = [
  { day: "MON", patterns: [/\bmon(?:day)?\b/i, /จันทร์/] },
  { day: "TUE", patterns: [/\btue(?:s(?:day)?)?\b/i, /อังคาร/] },
  { day: "WED", patterns: [/\bwed(?:nesday)?\b/i, /พุธ/] },
  { day: "THU", patterns: [/\bthu(?:r(?:s(?:day)?)?)?\b/i, /พฤหัส/] },
  { day: "FRI", patterns: [/\bfri(?:day)?\b/i, /ศุกร์/] },
];

/**
 * Period clock for the active time profile. Derived from the input's timeSlots
 * so that "เช้า / บ่าย / ทั้งวัน / 08:00-12:00" map to the right periods for
 * both the 10-period school day and the 8-period provincial brief.
 */
type PeriodContext = {
  bounds: Array<{ period: number; start: number; end: number }>;
  morning: number[];
  afternoon: number[];
  all: number[];
};

function periodContextFrom(
  slots: Array<Pick<TimeSlot, "period" | "startTime" | "endTime">>
): PeriodContext {
  const source = slots.length ? slots : TIME_PROFILES.school10;
  const bounds = periodBoundsFromSlots(source);
  const { morning, afternoon } = morningAfternoonPeriods(source);
  return {
    bounds,
    morning,
    afternoon,
    all: bounds.map((b) => b.period),
  };
}

export type RequirementsApplyResult = {
  input: ScheduleInput;
  summary: string[];
};

function toMinutes(h: number, m: number): number {
  return h * 60 + m;
}

function periodsOverlapping(
  startMin: number,
  endMin: number,
  ctx: PeriodContext
): number[] {
  const lo = Math.min(startMin, endMin);
  const hi = Math.max(startMin, endMin);
  return ctx.bounds.filter((p) => p.start < hi && p.end > lo).map(
    (p) => p.period
  );
}

const DAY_TOKEN =
  "(จันทร์|อังคาร|พุธ|พฤหัสบดี|พฤหัส|ศุกร์|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?)";

function dayFromToken(token: string): DayOfWeek | null {
  const entry = DAY_ALIASES.find((e) => e.patterns.some((re) => re.test(token)));
  return entry?.day ?? null;
}

export function detectDays(text: string): DayOfWeek[] {
  if (/ทุกวัน|ทั้งสัปดาห์|every\s*day|all\s*week/i.test(text)) return [...DAYS];

  const found = new Set<DayOfWeek>();
  for (const entry of DAY_ALIASES) {
    if (entry.patterns.some((re) => re.test(text))) found.add(entry.day);
  }

  // Ranges: "จันทร์-ศุกร์", "จันทร์ถึงพุธ", "Mon to Wed"
  const rangeRe = new RegExp(
    `${DAY_TOKEN}\\s*(?:[-–—]|ถึง|ถึงวัน|ไปจนถึง|to|until)\\s*(?:วัน)?\\s*${DAY_TOKEN}`,
    "gi"
  );
  for (const m of text.matchAll(rangeRe)) {
    const a = dayFromToken(m[1]!);
    const b = dayFromToken(m[2]!);
    if (!a || !b) continue;
    const i = DAYS.indexOf(a);
    const j = DAYS.indexOf(b);
    for (let k = Math.min(i, j); k <= Math.max(i, j); k += 1) found.add(DAYS[k]!);
  }

  return DAYS.filter((d) => found.has(d));
}

function detectPeriods(
  text: string,
  fallbackAllDay: boolean,
  ctx: PeriodContext
): number[] {
  const range = text.match(
    /(\d{1,2})[:.](\d{2})\s*(?:[-–—]|ถึง)\s*(\d{1,2})[:.](\d{2})/
  );
  if (range) {
    const start = toMinutes(Number(range[1]), Number(range[2]));
    const end = toMinutes(Number(range[3]), Number(range[4]));
    const periods = periodsOverlapping(start, end, ctx);
    if (periods.length) return periods;
  }

  // Open-ended: "ตั้งแต่ 13:15", "หลัง 13:15", "after 13:15" / "ก่อน 12:15"
  const from = text.match(
    /(?:ตั้งแต่|หลัง|after|from)\s*(\d{1,2})[:.](\d{2})/i
  );
  if (from) {
    const periods = periodsOverlapping(
      toMinutes(Number(from[1]), Number(from[2])),
      24 * 60,
      ctx
    );
    if (periods.length) return periods;
  }
  const before = text.match(/(?:ก่อน|before|until)\s*(\d{1,2})[:.](\d{2})/i);
  if (before) {
    const periods = periodsOverlapping(
      0,
      toMinutes(Number(before[1]), Number(before[2])),
      ctx
    );
    if (periods.length) return periods;
  }

  // Period numbers: "คาบ 1-4", "คาบที่ 3", "P1-P4", "P2"
  const periodSet = new Set<number>();
  for (const m of text.matchAll(
    /คาบ(?:ที่)?\s*(\d{1,2})(?:\s*(?:[-–—]|ถึง)\s*(?:คาบ)?\s*(\d{1,2}))?/gi
  )) {
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    for (let n = Math.min(a, b); n <= Math.max(a, b); n += 1) periodSet.add(n);
  }
  for (const m of text.matchAll(
    /\bP\s*(\d{1,2})(?:\s*(?:[-–—]|to)\s*P?\s*(\d{1,2}))?\b/gi
  )) {
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    for (let n = Math.min(a, b); n <= Math.max(a, b); n += 1) periodSet.add(n);
  }
  const numbered = [...periodSet].filter((n) => ctx.all.includes(n));
  if (numbered.length) return numbered.sort((a, b) => a - b);

  if (/ทั้งวัน|all\s*day|whole\s*day/i.test(text)) return [...ctx.all];
  const out = new Set<number>();
  if (/เช้า|morning/i.test(text)) ctx.morning.forEach((p) => out.add(p));
  if (/บ่าย|afternoon|evening|เย็น/i.test(text)) {
    ctx.afternoon.forEach((p) => out.add(p));
  }
  if (out.size) return [...out].sort((a, b) => a - b);
  if (fallbackAllDay) return [...ctx.all];
  return [];
}

function slotIds(days: DayOfWeek[], periods: number[]): TimeSlotId[] {
  const out: TimeSlotId[] = [];
  for (const day of days) {
    for (const p of periods) {
      out.push(`${day}_P${p}` as TimeSlotId);
    }
  }
  return out;
}

function allWeekSlots(ctx: PeriodContext): TimeSlotId[] {
  return slotIds(DAYS, ctx.all);
}

function mergeSlots(
  existing: TimeSlotId[] | undefined,
  extra: TimeSlotId[]
): TimeSlotId[] {
  return [...new Set([...(existing ?? []), ...extra])];
}

/**
 * Split a long Thai paragraph into per-constraint clauses.
 * Breaks before weekdays (unless glued like "สอนวัน…" / "ช่วงวัน…") and
 * common intent openers.
 */
export function splitClauses(text: string): string[] {
  const marked = text
    .replace(/\r/g, "")
    // typo tolerance
    .replace(/hoom\s*room/gi, "homeroom")
    // Break before weekday labels only when they start a NEW clause —
    // never split "ไม่ว่างวันพุธ…" / "ติดวัน…" mid-intent.
    // Whitespace between the intent word and the weekday is allowed
    // ("ไม่ว่าง วันพุธ" must stay one clause).
    .replace(
      /(?<!ช่วง\s*)(?<!ที่\s*)(?<!ใน\s*)(?<!สอน\s*)(?<!ไม่ว่าง\s*)(?<!ไม่สะดวก\s*)(?<!ไม่สอน\s*)(?<!ติด\s*)(?<!ว่าง\s*)(?<!เรียน\s*)(?<!งด\s*)(?<!ห้าม\s*)(?<!ลา\s*)(?<!ประชุม\s*)(?<!ล็อก\s*)(?<!ล็อค\s*)(?<!ตั้งแต่\s*)(?<!ถึง\s*)(?<![-–—]\s*)(?<!และ\s*)(?<!หรือ\s*)(?<!,\s*)(?=วัน(?:จันทร์|อังคาร|พุธ|พฤหัสบดี?|ศุกร์))/g,
      "\n"
    )
    .replace(
      /(?=(?:ครู|อาจารย์|นอกนั้น|นักเรียนมี|homeroom|home\s*room|กิจกรรมองค์การ|ใช้กลุ่ม|กำหนดกลุ่ม))/gi,
      "\n"
    );

  const raw = marked
    .split(/[\n;·•|]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 1);

  // A clause that only carries a day/time ("วันศุกร์ บ่าย") inherits the
  // subject + intent prefix of the previous clause ("ครูA ไม่ว่าง").
  const dayStart = new RegExp(
    `วัน(?:จันทร์|อังคาร|พุธ|พฤหัสบดี?|ศุกร์)|${DAY_TOKEN}`,
    "i"
  );
  const out: string[] = [];
  let prefix = "";
  for (const clause of raw) {
    const idx = clause.search(dayStart);
    const hasOwnIntent =
      isUnavailableIntent(clause) ||
      isSubjectLockIntent(clause) ||
      /ครู|อาจารย์|กลุ่ม|สทลส|ห้อง|homeroom|home\s*room|กิจกรรม/i.test(clause);
    if (idx === 0 && !hasOwnIntent && prefix) {
      out.push(`${prefix} ${clause}`);
      continue;
    }
    out.push(clause);
    if (idx > 0) prefix = clause.slice(0, idx).trim();
  }
  return out;
}

export function isUnavailableIntent(text: string): boolean {
  return /ไม่ว่าง|ไม่สะดวก|ไม่สอน|ไม่มา|ไม่อยู่|ห้ามสอน|ห้ามจัด|ห้ามใช้|งดสอน|งดใช้|ปิด|ติดเรียน|ติดประชุม|ติดภารกิจ|ติดธุระ|ติดราชการ|ไปราชการ|ประชุม|ลา(?:ป่วย|กิจ|พักร้อน)?วัน|วิชานอกแผนก|ไม่ลง|ไม่เข้า|unavailable|not\s*available|off\b|busy|blocked?/i.test(
    text
  );
}

export function isActivityOnlyIntent(text: string): boolean {
  return /กิจกรรมเท่านั้น|เฉพาะกิจกรรม|activity\s*-?\s*only|เฉพาะวิชากิจกรรม/i.test(
    text
  );
}

export function isGroupAssignIntent(text: string): boolean {
  return (
    /ใช้กลุ่ม|กำหนดกลุ่ม|กลุ่มเรียน|assign\s*group|class\s*group/i.test(text) ||
    /นักเรียนมี|มีทั้งหมด\s*\d+\s*ห้อง|คือ\s*ห้อง/i.test(text)
  );
}

export function isSubjectLockIntent(text: string): boolean {
  return /เรียนช่วง|เรียนวัน|เรียนเวลา|ให้เรียน|จัดให้เรียน|จัดไว้|จัดวัน|กำหนดวัน|ตรึง|ล็อ[คก]|lock|fixed|ต้องเรียน(?:วัน|ที่)?|ต้องสอน|สอนช่วง|สอนวัน/i.test(
    text
  );
}

export function isDefaultRoomIntent(text: string): boolean {
  return /วิชาอื่นๆ|ที่ไม่ได้กำหนดห้อง|ต้องเรียนที่ห้อง|เรียนที่ห้อง|ใช้ห้องเรียน/i.test(
    text
  );
}

export function extractGroupNames(text: string): string[] {
  const names: string[] = [];
  const re = /สทลส\.?\s*[\d]+(?:\s*[-–]\s*[\d]+)?/gi;
  for (const m of text.matchAll(re)) {
    names.push(m[0]!.replace(/\s+/g, "").replace(/สทลส(?!\.)/, "สทลส."));
  }
  return [...new Set(names)];
}

export function normalizeGroupPair(raw: string): {
  primary: string;
  parallel: string | null;
} {
  const cleaned = raw.replace(/\s+/g, "");
  const multi = cleaned.match(/^(สทลส\.?)(\d+)[-–](\d+)$/i);
  if (multi) {
    const prefix = multi[1]!.endsWith(".") ? multi[1]! : `${multi[1]}.`;
    return {
      primary: `${prefix}${multi[2]}`,
      parallel: `${prefix}${multi[3]}`,
    };
  }
  const single = cleaned.match(/^(สทลส\.?)(\d+)$/i);
  if (single) {
    const prefix = single[1]!.endsWith(".") ? single[1]! : `${single[1]}.`;
    return { primary: `${prefix}${single[2]}`, parallel: null };
  }
  return { primary: cleaned, parallel: null };
}

function ensureGroup(
  input: ScheduleInput,
  groupName: string,
  parallelName: string | null
): ClassGroup {
  let group = input.classGroups.find(
    (g) => g.groupName === groupName || g.id === groupName
  );
  if (!group) {
    group = {
      id: `G_${groupName.replace(/\./g, "_")}`,
      groupName,
      studentCount: 35,
      department: "IT",
      parallelGroupIds: [],
      unavailableSlots: [],
    };
    input.classGroups = [...input.classGroups, group];
  }

  if (parallelName) {
    let peer = input.classGroups.find((g) => g.groupName === parallelName);
    if (!peer) {
      peer = {
        id: `G_${parallelName.replace(/\./g, "_")}`,
        groupName: parallelName,
        studentCount: 35,
        department: "IT",
        parallelGroupIds: [group.id],
        unavailableSlots: [],
      };
      input.classGroups = [...input.classGroups, peer];
    }
    group.parallelGroupIds = [
      ...new Set([...(group.parallelGroupIds ?? []), peer.id]),
    ];
    peer.parallelGroupIds = [
      ...new Set([...(peer.parallelGroupIds ?? []), group.id]),
    ];
  }

  return group;
}

function ensureRoom(
  input: ScheduleInput,
  name: string,
  type: Room["type"] = "THEORY"
): Room {
  let room = input.rooms.find((r) => r.name === name || r.id === `R_${name}`);
  if (!room) {
    room = {
      id: `R_${name}`,
      name,
      type,
      capacity: 40,
      unavailableSlots: [],
    };
    input.rooms = [...input.rooms, room];
  }
  return room;
}

/** 5-digit room codes (11405), skipping subject codes such as 30000-2003. */
export function roomCodesIn(text: string): string[] {
  return [...text.matchAll(/(?<![\d-])(\d{5})(?![\d]|\s*[-–]\s*\d)/g)].map((m) => m[1]!);
}

function findRooms(input: ScheduleInput, text: string) {
  const byName = input.rooms.filter((r) => {
    if (!r.name) return false;
    return text.includes(r.name) || text.includes(r.id);
  });
  if (byName.length) return byName;
  const codes = roomCodesIn(text);
  return input.rooms.filter(
    (r) => codes.includes(r.name) || codes.includes(r.id.replace(/^R_/, ""))
  );
}

/** Full name, name without title, first name, surname — so "ครูฐารรรฎร" finds "นายฐารรรฎร เกรัมย์". */
function teacherAliases(name: string): string[] {
  const bare = name.replace(/^(นางสาว|นาง|นาย|ครู|อาจารย์|อ\.)\s*/, "").trim();
  const [first = "", ...rest] = bare.split(/\s+/);
  return [name, bare, first, rest.join("")]
    .map((a) => a.toLowerCase())
    .filter((a) => a.length >= 3);
}

function findTeachers(input: ScheduleInput, text: string) {
  const lower = text.toLowerCase();
  const named = input.teachers.filter((t) => {
    if (!t.name) return false;
    return teacherAliases(t.name).some((alias) => lower.includes(alias));
  });
  if (named.length) return named;
  if (/ครู|อาจารย์|ผู้สอน|teacher/i.test(text)) return [...input.teachers];
  return [];
}

function findGroups(input: ScheduleInput, text: string) {
  const out: ClassGroup[] = [];
  for (const raw of extractGroupNames(text)) {
    const { primary } = normalizeGroupPair(raw);
    const existing = input.classGroups.find(
      (g) => g.groupName === primary || g.groupName.includes(primary)
    );
    if (existing) out.push(existing);
  }
  if (out.length) return out;

  // Uploaded group names in other formats (e.g. "ปวช.1/1", "IT-2A")
  const blob = text.replace(/\s+/g, "");
  return input.classGroups.filter((g) => {
    const key = g.groupName.replace(/\s+/g, "");
    return key.length >= 3 && !isPlaceholderGroup(g.groupName) && blob.includes(key);
  });
}

function normalizeSubjectKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/[()]/g, "")
    .replace(/homeroom/g, "homeroom")
    .replace(/home\s*room/g, "homeroom");
}

function findSubjects(input: ScheduleInput, text: string): Subject[] {
  const blob = normalizeSubjectKey(text);
  const scored = input.subjects
    .map((s) => {
      const key = normalizeSubjectKey(s.name);
      const codeKey = normalizeSubjectKey(s.code);
      let score = 0;
      if (key.length >= 4 && blob.includes(key)) score = key.length;
      else if (codeKey.length >= 4 && blob.includes(codeKey)) {
        score = codeKey.length;
      } else {
        // partial: activity / devops / etc.
        const tokens = key
          .split(/[^a-z0-9ก-๙]+/)
          .filter((t) => t.length >= 4);
        for (const tok of tokens) {
          if (blob.includes(tok)) score = Math.max(score, tok.length);
        }
      }
      if (
        /homeroom|home\s*room|โฮมรูม/i.test(text) &&
        /homeroom|โฮมรูม|home\s*room/i.test(s.name)
      ) {
        score = Math.max(score, 20);
      }
      if (
        /กิจกรรมองค์การวิชาชีพ/i.test(text) &&
        /กิจกรรมองค์การวิชาชีพ/i.test(s.name)
      ) {
        score = Math.max(score, 30);
      }
      return { s, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  if (!scored.length) return [];
  const best = scored[0]!.score;
  return scored.filter((x) => x.score >= best).map((x) => x.s);
}

function isPlaceholderGroup(name: string): boolean {
  return /รอระบุ/.test(name);
}

function linkParallelGroups(groups: ClassGroup[]) {
  for (const group of groups) {
    group.parallelGroupIds = [
      ...new Set([
        ...(group.parallelGroupIds ?? []),
        ...groups.filter((g) => g.id !== group.id).map((g) => g.id),
      ]),
    ];
  }
}

/** Activity / Home Room = one joint session for all listed rooms */
function isJointSessionSubject(subject: Subject): boolean {
  return (
    subject.code.startsWith("30000") ||
    /กิจกรรม/.test(subject.name) ||
    /home\s*room|homeroom|โฮมรูม/i.test(subject.name)
  );
}

function raiseTeacherCapacity(input: ScheduleInput) {
  const periodsByTeacher = new Map<string, number>();
  for (const s of input.subjects) {
    periodsByTeacher.set(
      s.assignedTeacherId,
      (periodsByTeacher.get(s.assignedTeacherId) ?? 0) + s.periodsPerWeek
    );
  }
  for (const teacher of input.teachers) {
    const need = periodsByTeacher.get(teacher.id) ?? 0;
    teacher.maxHoursPerWeek = Math.max(teacher.maxHoursPerWeek, need);
    teacher.maxHoursPerDay = Math.max(teacher.maxHoursPerDay, 10);
  }
}

/**
 * Listing 2+ rooms (สทลส.11 และ สทลส.12):
 * - Normal subjects → copy per room (taught separately)
 * - Groups are NOT fully parallel, so when one room is off
 *   (e.g. สทลส.11 ติดวิชานอกแผนก) the peer room can take that slot
 * - Activity / Home Room → one joint session (parallel-linked)
 */
function assignGroupsToSubjects(
  input: ScheduleInput,
  names: string[],
  summary: string[]
) {
  if (!names.length) return;

  // Single token may still be hyphen form สทลส.21-22 → shared blocks
  if (names.length === 1) {
    const first = normalizeGroupPair(names[0]!);
    const group = ensureGroup(input, first.primary, first.parallel);
    let reassigned = 0;
    input.subjects = input.subjects.map((s) => {
      const current = input.classGroups.find((g) => g.id === s.classGroupId);
      if (!current || isPlaceholderGroup(current.groupName)) {
        reassigned += 1;
        return { ...s, classGroupId: group.id };
      }
      return s;
    });
    if (reassigned > 0) {
      summary.push(
        `กำหนดกลุ่ม ${group.groupName}${
          first.parallel ? `-${first.parallel.replace(/^สทลส\.?/, "")}` : ""
        } ให้ ${reassigned} รายวิชา`
      );
    }
    return;
  }

  const groupNames = names.map((n) => normalizeGroupPair(n).primary);
  const groups = groupNames.map((name) => ensureGroup(input, name, null));
  // Parallel = rooms never overlap (one teacher). When room A is unavailable,
  // room B can still take that slot because A has no assignment then.
  linkParallelGroups(groups);
  const primary = groups[0]!;

  const kept: Subject[] = [];
  const templates: Subject[] = [];
  for (const s of input.subjects) {
    const current = input.classGroups.find((g) => g.id === s.classGroupId);
    if (!current || isPlaceholderGroup(current.groupName)) templates.push(s);
    else kept.push(s);
  }

  const expanded: Subject[] = [];
  let duplicated = 0;
  let joint = 0;
  for (const s of templates) {
    if (isJointSessionSubject(s)) {
      expanded.push({
        ...s,
        classGroupId: primary.id,
        lockedSlots: [...(s.lockedSlots ?? [])],
      });
      joint += 1;
    } else {
      // Separate copy per room — peer learns while the other is off-dept
      for (const group of groups) {
        expanded.push({
          ...s,
          id: `${s.id}__${group.id}`,
          classGroupId: group.id,
          lockedSlots: [...(s.lockedSlots ?? [])],
        });
        duplicated += 1;
      }
    }
  }

  input.subjects = [...kept, ...expanded];
  raiseTeacherCapacity(input);

  const label = groupNames.every((n) => n.startsWith("สทลส."))
    ? `สทลส.${groupNames.map((n) => n.replace(/^สทลส\.?/, "")).join(" · ")}`
    : groupNames.join(" · ");
  summary.push(
    `สอนแยก ${label} — คัดลอกวิชา ${duplicated} รายการ` +
      (joint ? ` · กิจกรรม/Home Room เรียนร่วม ${joint}` : "") +
      " · ห้องหนึ่งติดวิชานอก อีกห้องเรียนช่วงนั้นได้"
  );
}

function forceDefaultTheoryRoom(
  input: ScheduleInput,
  roomName: string,
  summary: string[],
  ctx: PeriodContext
) {
  const room = ensureRoom(input, roomName, "THEORY");
  room.type = "THEORY";
  for (const other of input.rooms) {
    if (other.id === room.id) continue;
    if (other.type === "THEORY") {
      // Keep SPECIFIC rooms for activity; block other theory rooms.
      other.unavailableSlots = mergeSlots(
        other.unavailableSlots,
        allWeekSlots(ctx)
      );
      summary.push(
        `ห้อง ${other.name} ไม่ใช้เป็นห้องเรียนหลัก (บังคับใช้ ${roomName})`
      );
    }
  }
  summary.push(`วิชาทั่วไปที่ไม่ได้ล็อกห้อง → ใช้ห้อง ${roomName}`);
}

/**
 * Apply free-text Thai/EN scheduling requirements onto a ScheduleInput.
 * Empty text is a no-op. Unknown phrases are ignored (still allow confirm).
 */
export function applyUserRequirements(
  base: ScheduleInput,
  requirementsText: string
): RequirementsApplyResult {
  const text = requirementsText.trim();
  if (!text) {
    return { input: base, summary: [] };
  }

  const input: ScheduleInput = {
    teachers: base.teachers.map((t) => ({
      ...t,
      unavailableSlots: [...(t.unavailableSlots ?? [])],
    })),
    subjects: base.subjects.map((s) => ({
      ...s,
      lockedSlots: [...(s.lockedSlots ?? [])],
    })),
    rooms: base.rooms.map((r) => ({
      ...r,
      unavailableSlots: [...(r.unavailableSlots ?? [])],
    })),
    classGroups: base.classGroups.map((g) => ({
      ...g,
      parallelGroupIds: [...(g.parallelGroupIds ?? [])],
      unavailableSlots: [...(g.unavailableSlots ?? [])],
    })),
    timeSlots: [...base.timeSlots],
    students: base.students ? [...base.students] : undefined,
    strictContiguousBlocks: base.strictContiguousBlocks,
  };

  const summary: string[] = [];
  const clauses = splitClauses(text);
  const ctx = periodContextFrom(input.timeSlots);

  // Prompt text is authoritative: the first time a teacher / group / subject
  // is mentioned we REPLACE its built-in (scenario / Excel) slots; further
  // clauses about the same entity accumulate. Say "เพิ่ม" / "also" in a
  // clause to keep the existing slots instead.
  const touchedUnavailable = new Set<string>();
  const touchedLocks = new Set<string>();
  const wantsAppend = (clause: string) =>
    /เพิ่ม(?:เติม)?|นอกจากนี้|\balso\b|\badd\b/i.test(clause);
  const setUnavailable = (
    entity: { id: string; unavailableSlots?: TimeSlotId[] },
    slots: TimeSlotId[],
    kind: string,
    append: boolean
  ) => {
    const key = `${kind}:${entity.id}`;
    const base =
      append || touchedUnavailable.has(key) ? entity.unavailableSlots : [];
    touchedUnavailable.add(key);
    entity.unavailableSlots = mergeSlots(base, slots);
  };

  for (const clause of clauses) {
    const append = wantsAppend(clause);
    // Ensure mentioned rooms exist (e.g. 11405)
    for (const code of roomCodesIn(clause)) {
      ensureRoom(input, code, "THEORY");
    }

    if (isActivityOnlyIntent(clause)) {
      const rooms = findRooms(input, clause);
      for (const room of rooms) {
        room.type = "SPECIFIC";
        summary.push(`ห้อง ${room.name} → ใช้เฉพาะกิจกรรม (SPECIFIC)`);
      }
    }

    // "วิชาโครงงาน ใช้ห้อง 11406" — pin one subject to a room (no day/time)
    if (
      !isUnavailableIntent(clause) &&
      !isActivityOnlyIntent(clause) &&
      !isGroupAssignIntent(clause) &&
      !detectDays(clause).length &&
      /วิชา|โครงงาน|โปรเจ[คก]|project|homeroom|home\s*room|โฮมรูม|กิจกรรม/i.test(
        clause
      ) &&
      !/อื่น|ที่ไม่ได้กำหนด/.test(clause)
    ) {
      const roomCode = clause.match(/ห้อง(?:เรียน)?\s*(\d{5})/)?.[1];
      const pinned = roomCode ? findSubjects(input, clause) : [];
      if (roomCode && pinned.length) {
        const room = ensureRoom(input, roomCode, "THEORY");
        for (const subject of pinned) {
          const target = input.subjects.find((s) => s.id === subject.id);
          if (!target) continue;
          target.preferredRoomId = room.id;
          summary.push(`วิชา ${target.name} → ใช้ห้อง ${room.name}`);
        }
        continue;
      }
    }

    if (isDefaultRoomIntent(clause)) {
      const codeMatch = clause.match(/ห้อง(?:เรียน)?\s*(\d{5})/);
      if (codeMatch) {
        forceDefaultTheoryRoom(input, codeMatch[1]!, summary, ctx);
      }
    }

    if (isGroupAssignIntent(clause)) {
      const names = extractGroupNames(clause);
      if (names.length) assignGroupsToSubjects(input, names, summary);
    }

    // Subject locked to a day/time window (+ optional room)
    if (isSubjectLockIntent(clause) && !isUnavailableIntent(clause)) {
      const days = detectDays(clause);
      const periods = detectPeriods(clause, false, ctx);
      const subjects = findSubjects(input, clause);
      if (days.length && periods.length && subjects.length) {
        const slots = slotIds(days, periods);
        const lockedRoom =
          findRooms(input, clause)[0] ??
          (() => {
            const m = clause.match(
              /(?:ล็อกห้อง|ใช้ห้อง|ที่ห้อง)\s*([^\s,]+)/i
            );
            return m ? ensureRoom(input, m[1]!, "THEORY") : undefined;
          })();
        for (const subject of subjects) {
          const target = input.subjects.find((s) => s.id === subject.id);
          if (!target) continue;
          target.lockedSlots = mergeSlots(
            append || touchedLocks.has(target.id) ? target.lockedSlots : [],
            slots
          );
          touchedLocks.add(target.id);
          if (lockedRoom) {
            target.preferredRoomId = lockedRoom.id;
          }
          // Locked hours should match window when periodsPerWeek fits
          if (
            slots.length > 0 &&
            target.periodsPerWeek !== slots.length &&
            slots.length <= 4
          ) {
            target.periodsPerWeek = slots.length;
          }
          const roomBit = lockedRoom ? ` ห้อง ${lockedRoom.name}` : "";
          summary.push(
            `ล็อก ${target.name} → ${days.join("/")} ${periods
              .map((p) => `P${p}`)
              .join(",")}${roomBit}`
          );
        }
      } else if (
        /homeroom|home\s*room|โฮมรูม/i.test(clause) &&
        !findSubjects(input, clause).length
      ) {
        summary.push("ข้าม Homeroom — ไม่พบในรายวิชาที่อัปโหลด");
      }
      continue;
    }

    if (!isUnavailableIntent(clause)) continue;

    const days = detectDays(clause);
    // "ครูไม่ว่างวันจันทร์" with no clock → whole day
    const periods = detectPeriods(clause, /* fallbackAllDay */ true, ctx);
    if (!days.length || !periods.length) continue;
    const slots = slotIds(days, periods);
    if (!slots.length) continue;

    const rooms = findRooms(input, clause);
    const teachers = findTeachers(input, clause);
    let groups = findGroups(input, clause);
    const namedGroups = extractGroupNames(clause);
    if (!groups.length && namedGroups.length) {
      groups = namedGroups.map((raw) => {
        const pair = normalizeGroupPair(raw);
        return ensureGroup(input, pair.primary, pair.parallel);
      });
    }

    // "ติดเรียนวิชานอกแผนก" without explicit group keyword still uses named groups
    const dayLabel = days.join("/");
    const periodLabel = periods.map((p) => `P${p}`).join(",");

    // Prefer the most specific entity mentioned in the clause
    const hasRoomWord = /ห้องเรียน|ห้อง\s*\d{5}/i.test(clause);
    const hasTeacherWord = /ครู|อาจารย์|ผู้สอน|teacher/i.test(clause);
    const hasGroupWord =
      /นักเรียน|กลุ่ม|สทลส|ติดเรียน|วิชานอกแผนก/i.test(clause);

    let applied = false;

    if (hasRoomWord && rooms.length) {
      for (const room of rooms) {
        room.unavailableSlots = mergeSlots(room.unavailableSlots, slots);
        summary.push(`ห้อง ${room.name} ไม่ว่าง ${dayLabel} ${periodLabel}`);
      }
      applied = true;
    }
    if (hasTeacherWord && teachers.length) {
      for (const teacher of teachers) {
        setUnavailable(teacher, slots, "T", append);
        summary.push(
          `ครู ${teacher.name} ไม่ว่าง ${dayLabel} ${periodLabel}`
        );
      }
      applied = true;
    }
    if (hasGroupWord && groups.length) {
      for (const group of groups) {
        setUnavailable(group, slots, "G", append);
        summary.push(
          `กลุ่ม ${group.groupName} ไม่ว่าง ${dayLabel} ${periodLabel}`
        );
      }
      applied = true;
    }

    // Fallback if no entity keyword matched but entities were found
    if (!applied) {
      if (rooms.length) {
        for (const room of rooms) {
          room.unavailableSlots = mergeSlots(room.unavailableSlots, slots);
          summary.push(`ห้อง ${room.name} ไม่ว่าง ${dayLabel} ${periodLabel}`);
        }
      } else if (groups.length) {
        for (const group of groups) {
          setUnavailable(group, slots, "G", append);
          summary.push(
            `กลุ่ม ${group.groupName} ไม่ว่าง ${dayLabel} ${periodLabel}`
          );
        }
      } else if (teachers.length) {
        for (const teacher of teachers) {
          setUnavailable(teacher, slots, "T", append);
          summary.push(
            `ครู ${teacher.name} ไม่ว่าง ${dayLabel} ${periodLabel}`
          );
        }
      } else {
        for (const teacher of input.teachers) {
          teacher.unavailableSlots = mergeSlots(
            teacher.unavailableSlots,
            slots
          );
        }
        summary.push(`ครูทุกคน ไม่ว่าง ${dayLabel} ${periodLabel}`);
      }
    }
  }

  // Preferred rooms for locked subjects must stay usable even if a
  // default-theory-room rule blocked other THEORY rooms earlier.
  const preferredRoomIds = new Set(
    input.subjects
      .map((s) => s.preferredRoomId)
      .filter((id): id is string => Boolean(id))
  );
  if (preferredRoomIds.size) {
    input.rooms = input.rooms.map((room) => {
      if (!preferredRoomIds.has(room.id)) return room;
      return { ...room, unavailableSlots: [] };
    });
  }

  // Drop placeholder-only groups that are no longer referenced
  const usedGroupIds = new Set(input.subjects.map((s) => s.classGroupId));
  for (const g of input.classGroups) {
    for (const pid of g.parallelGroupIds ?? []) usedGroupIds.add(pid);
  }
  input.classGroups = input.classGroups.filter(
    (g) => usedGroupIds.has(g.id) || !isPlaceholderGroup(g.groupName)
  );

  return { input, summary: [...new Set(summary)] };
}
