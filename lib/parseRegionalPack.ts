/**
 * Regional contest pack (รายการ 60) — 7 CSV files:
 * teachers, rooms, groups, subjects, jobs, slots, blocked
 */
import type {
  ClassGroup,
  DayOfWeek,
  Room,
  RoomType,
  ScheduleInput,
  Subject,
  Teacher,
  TimeSlot,
  TimeSlotId,
} from "../types/schedule";
import { synthesizeStudentsFromGroups } from "./students";

export const REGIONAL_FILE_KEYS = [
  "teachers",
  "rooms",
  "groups",
  "subjects",
  "jobs",
  "slots",
  "blocked",
] as const;

export type RegionalFileKey = (typeof REGIONAL_FILE_KEYS)[number];

const DAY_BY_NUM: Record<number, DayOfWeek> = {
  1: "MON",
  2: "TUE",
  3: "WED",
  4: "THU",
  5: "FRI",
};

function parseCsvText(text: string): Record<string, string>[] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = splitCsvLine(lines[0]!).map((h) => h.trim().toLowerCase());
  return lines.slice(1).map((line) => {
    const cells = splitCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = (cells[i] ?? "").trim();
    });
    return row;
  });
}

function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === "," && !inQuotes) {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out;
}

function detectKeyFromName(name: string): RegionalFileKey | null {
  const base = name
    .toLowerCase()
    .replace(/^.*[\\/]/, "")
    .replace(/\.csv$/i, "")
    .trim();
  for (const key of REGIONAL_FILE_KEYS) {
    if (base === key || base.endsWith(`_${key}`) || base.endsWith(`-${key}`)) {
      return key;
    }
  }
  return null;
}

function detectKeyFromHeaders(headers: string[]): RegionalFileKey | null {
  const set = new Set(headers.map((h) => h.toLowerCase()));
  if (set.has("daily_max") && set.has("weekly_max")) return "teachers";
  if (set.has("capacity") && set.has("type") && set.has("room")) return "rooms";
  if (set.has("group_id") && set.has("size") && !set.has("job")) return "groups";
  if (set.has("periods") && set.has("subject") && set.has("name")) return "subjects";
  if (set.has("job") && set.has("group_id") && set.has("teacher")) return "jobs";
  if (set.has("weekday") && set.has("period") && set.has("start")) return "slots";
  if (set.has("resource") && set.has("first") && set.has("last")) return "blocked";
  return null;
}

function mapRoomType(raw: string): RoomType {
  const t = raw.trim().toUpperCase();
  if (t === "LAB" || t === "LABORATORY") return "LAB";
  if (t === "SPECIFIC" || t === "SPECIAL") return "SPECIFIC";
  // Contest CLASS → engine THEORY
  return "THEORY";
}

function slotId(day: DayOfWeek, period: number): TimeSlotId {
  return `${day}_P${period}`;
}

function expandBlocked(
  resource: string,
  dayNum: number,
  first: number,
  last: number
): { kind: "teacher" | "room" | "all"; id: string; slots: TimeSlotId[] } | null {
  const day = DAY_BY_NUM[dayNum];
  if (!day || !(first >= 1) || last < first) return null;
  const slots: TimeSlotId[] = [];
  for (let p = first; p <= last; p++) slots.push(slotId(day, p));
  const id = resource.trim();
  if (!id) return null;
  if (id.toUpperCase() === "ALL") return { kind: "all", id: "ALL", slots };
  if (/^T\d+/i.test(id)) return { kind: "teacher", id, slots };
  return { kind: "room", id, slots };
}

export type RegionalPackParseResult = {
  input: ScheduleInput;
  warnings: string[];
  errors: string[];
  fileLabel: string;
  matched: Partial<Record<RegionalFileKey, string>>;
};

export function looksLikeRegionalPack(
  files: Array<{ name: string }>
): boolean {
  if (files.length < 2) return false;
  const keys = new Set<RegionalFileKey>();
  for (const f of files) {
    const byName = detectKeyFromName(f.name);
    if (byName) keys.add(byName);
  }
  return (
    keys.has("jobs") &&
    keys.has("teachers") &&
    keys.has("subjects") &&
    keys.has("groups")
  );
}

/** Classify files into regional pack roles (name first, then header). */
export async function classifyRegionalFiles(
  files: File[]
): Promise<Map<RegionalFileKey, { file: File; text: string }>> {
  const classified = new Map<RegionalFileKey, { file: File; text: string }>();
  const pending: Array<{ file: File; text: string }> = [];

  for (const file of files) {
    if (!file.name.toLowerCase().endsWith(".csv")) continue;
    const text = await file.text();
    const byName = detectKeyFromName(file.name);
    if (byName && !classified.has(byName)) {
      classified.set(byName, { file, text });
      continue;
    }
    pending.push({ file, text });
  }

  for (const item of pending) {
    const headerLine = item.text.split(/\r?\n/)[0] ?? "";
    const byHeader = detectKeyFromHeaders(splitCsvLine(headerLine));
    if (byHeader && !classified.has(byHeader)) {
      classified.set(byHeader, item);
    }
  }

  return classified;
}

export function buildScheduleInputFromRegionalTables(tables: {
  teachers: Record<string, string>[];
  rooms: Record<string, string>[];
  groups: Record<string, string>[];
  subjects: Record<string, string>[];
  jobs: Record<string, string>[];
  slots: Record<string, string>[];
  blocked: Record<string, string>[];
}): RegionalPackParseResult {
  const warnings: string[] = [];
  const errors: string[] = [];

  const subjectMeta = new Map<
    string,
    { name: string; periods: number; type: RoomType }
  >();
  for (const row of tables.subjects) {
    const id = row.subject || row.id;
    if (!id) continue;
    const periods = Number(row.periods);
    if (!(periods > 0)) {
      errors.push(`subjects: "${id}" periods must be > 0`);
      continue;
    }
    subjectMeta.set(id, {
      name: row.name || id,
      periods,
      type: mapRoomType(row.type || "CLASS"),
    });
  }

  const teacherUnavail = new Map<string, Set<TimeSlotId>>();
  const roomUnavail = new Map<string, Set<TimeSlotId>>();
  const allUnavail = new Set<TimeSlotId>();

  for (const row of tables.blocked) {
    const day = Number(row.day);
    const first = Number(row.first);
    const last = Number(row.last);
    const expanded = expandBlocked(row.resource || "", day, first, last);
    if (!expanded) {
      warnings.push(
        `blocked: skip invalid row resource=${row.resource} day=${row.day}`
      );
      continue;
    }
    if (expanded.kind === "all") {
      for (const s of expanded.slots) allUnavail.add(s);
      continue;
    }
    const map =
      expanded.kind === "teacher" ? teacherUnavail : roomUnavail;
    const set = map.get(expanded.id) ?? new Set<TimeSlotId>();
    for (const s of expanded.slots) set.add(s);
    map.set(expanded.id, set);
  }

  const teachers: Teacher[] = tables.teachers.map((row, i) => {
    const id = row.teacher || row.id || `T${i + 1}`;
    const slots = new Set<TimeSlotId>([
      ...(teacherUnavail.get(id) ?? []),
      ...allUnavail,
    ]);
    return {
      id,
      name: row.name || id,
      maxHoursPerDay: Number(row.daily_max) || 6,
      maxHoursPerWeek: Number(row.weekly_max) || 18,
      unavailableSlots: [...slots],
    };
  });

  const rooms: Room[] = tables.rooms.map((row, i) => {
    const id = row.room || row.id || `R${i + 1}`;
    const slots = new Set<TimeSlotId>([
      ...(roomUnavail.get(id) ?? []),
      ...allUnavail,
    ]);
    return {
      id,
      name: id,
      type: mapRoomType(row.type || "CLASS"),
      capacity: Number(row.capacity) || 0,
      unavailableSlots: [...slots],
    };
  });

  const classGroups: ClassGroup[] = tables.groups.map((row, i) => {
    const id = row.group_id || row.id || `G${i + 1}`;
    return {
      id,
      groupName: id,
      studentCount: Number(row.size) || 0,
      department: "IT",
      parallelGroupIds: [],
      unavailableSlots: [...allUnavail],
      /** Contest: กลุ่มเรียนได้ไม่เกิน 5 คาบต่อวัน */
      maxPeriodsPerDay: 5,
    };
  });

  const teacherIds = new Set(teachers.map((t) => t.id));
  const groupIds = new Set(classGroups.map((g) => g.id));
  const roomById = new Map(rooms.map((r) => [r.id, r]));

  const subjects: Subject[] = [];
  for (const row of tables.jobs) {
    const job = row.job || row.id;
    const groupId = row.group_id;
    const subjectCode = row.subject;
    const teacherId = row.teacher;
    if (!job || !groupId || !subjectCode || !teacherId) {
      errors.push(`jobs: incomplete row ${JSON.stringify(row)}`);
      continue;
    }
    const meta = subjectMeta.get(subjectCode);
    if (!meta) {
      errors.push(`jobs: ${job} references unknown subject ${subjectCode}`);
      continue;
    }
    if (!teacherIds.has(teacherId)) {
      errors.push(`jobs: ${job} references unknown teacher ${teacherId}`);
      continue;
    }
    if (!groupIds.has(groupId)) {
      errors.push(`jobs: ${job} references unknown group ${groupId}`);
      continue;
    }
    const group = classGroups.find((g) => g.id === groupId)!;
    const fitting = rooms.filter(
      (r) => r.type === meta.type && r.capacity >= group.studentCount
    );
    if (fitting.length === 0) {
      errors.push(
        `jobs: ${job} no ${meta.type} room fits group ${groupId} (size ${group.studentCount})`
      );
    }

    subjects.push({
      id: job,
      code: subjectCode,
      name: meta.name,
      periodsPerWeek: meta.periods,
      requiredRoomType: meta.type,
      assignedTeacherId: teacherId,
      classGroupId: groupId,
      splitPolicy: "SAME_DAY_BLOCK",
    });
  }

  const timeSlots: TimeSlot[] = [];
  for (const row of tables.slots) {
    const dayNum = Number(row.day);
    const day = DAY_BY_NUM[dayNum];
    const period = Number(row.period);
    if (!day || !(period >= 1)) continue;
    timeSlots.push({
      day,
      period,
      startTime: row.start || "08:00",
      endTime: row.end || "09:00",
    });
  }
  if (timeSlots.length === 0) {
    errors.push("slots: no valid time slots");
  }

  // Warn unknown blocked resources
  for (const [id] of teacherUnavail) {
    if (!teacherIds.has(id)) warnings.push(`blocked: unknown teacher ${id}`);
  }
  for (const [id] of roomUnavail) {
    if (!roomById.has(id)) warnings.push(`blocked: unknown room ${id}`);
  }

  const input: ScheduleInput = {
    teachers,
    subjects,
    rooms,
    classGroups,
    timeSlots,
    students: synthesizeStudentsFromGroups(classGroups),
    strictContiguousBlocks: true,
  };

  return {
    input,
    warnings,
    errors,
    fileLabel: `Regional pack (${subjects.length} jobs)`,
    matched: {},
  };
}

export async function parseRegionalPackFiles(
  files: File[]
): Promise<RegionalPackParseResult> {
  const classified = await classifyRegionalFiles(files);
  const matched: Partial<Record<RegionalFileKey, string>> = {};
  for (const key of REGIONAL_FILE_KEYS) {
    const hit = classified.get(key);
    if (hit) matched[key] = hit.file.name;
  }

  const missing = REGIONAL_FILE_KEYS.filter((k) => !classified.has(k));
  if (missing.length) {
    return {
      input: {
        teachers: [],
        subjects: [],
        rooms: [],
        classGroups: [],
        timeSlots: [],
      },
      warnings: [],
      errors: [
        `ขาดไฟล์ CSV: ${missing.join(", ")} (ต้องครบ ${REGIONAL_FILE_KEYS.join(", ")})`,
      ],
      fileLabel: "Regional pack (incomplete)",
      matched,
    };
  }

  const tables = {
    teachers: parseCsvText(classified.get("teachers")!.text),
    rooms: parseCsvText(classified.get("rooms")!.text),
    groups: parseCsvText(classified.get("groups")!.text),
    subjects: parseCsvText(classified.get("subjects")!.text),
    jobs: parseCsvText(classified.get("jobs")!.text),
    slots: parseCsvText(classified.get("slots")!.text),
    blocked: parseCsvText(classified.get("blocked")!.text),
  };

  const built = buildScheduleInputFromRegionalTables(tables);
  return { ...built, matched };
}

/** Flatten ScheduleInput into entity rows for the existing preview pipeline. */
export function scheduleInputToEntityRows(
  input: ScheduleInput
): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = [];

  for (const t of input.teachers) {
    rows.push({
      entity: "teacher",
      id: t.id,
      name: t.name,
      maxHoursPerDay: t.maxHoursPerDay,
      maxHoursPerWeek: t.maxHoursPerWeek,
      unavailableSlots: t.unavailableSlots.join("|"),
    });
  }
  for (const s of input.subjects) {
    rows.push({
      entity: "subject",
      id: s.id,
      code: s.code,
      name: s.name,
      periodsPerWeek: s.periodsPerWeek,
      requiredRoomType: s.requiredRoomType,
      assignedTeacherId: s.assignedTeacherId,
      classGroupId: s.classGroupId,
      lockedSlots: (s.lockedSlots ?? []).join("|"),
    });
  }
  for (const r of input.rooms) {
    rows.push({
      entity: "room",
      id: r.id,
      name: r.name,
      type: r.type,
      capacity: r.capacity,
      unavailableSlots: (r.unavailableSlots ?? []).join("|"),
    });
  }
  for (const g of input.classGroups) {
    rows.push({
      entity: "classGroup",
      id: g.id,
      groupName: g.groupName,
      studentCount: g.studentCount,
      department: g.department,
      parallelGroupIds: (g.parallelGroupIds ?? []).join("|"),
      unavailableSlots: (g.unavailableSlots ?? []).join("|"),
      maxPeriodsPerDay: g.maxPeriodsPerDay,
    });
  }
  for (const slot of input.timeSlots) {
    rows.push({
      entity: "timeSlot",
      day: slot.day,
      period: slot.period,
      startTime: slot.startTime,
      endTime: slot.endTime,
    });
  }
  return rows;
}

export function isRegionalScheduleInput(input: ScheduleInput): boolean {
  return (
    input.strictContiguousBlocks === true ||
    (input.subjects.length > 0 &&
      input.subjects.every((s) => /^J\d+/i.test(s.id)))
  );
}
