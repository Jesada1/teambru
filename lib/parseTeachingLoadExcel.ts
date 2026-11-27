/**
 * Parse Thai teaching-load Excel workbooks shaped like รายวิชา.xlsx:
 * - One sheet per teacher (e.g. อ.ฐารรรฎร / อ.ธัญลักษณ์ / อ.อภิชาติ)
 * - Header row: ลำดับ | รหัส | ชื่อวิชา | ท | ป | น | ช | กลุ่ม | จำนวนคน
 * - Optional Home Room row without subject code
 * - Joint groups (สทลส.21-22) → coGroupIds on that subject only (not permanent parallel)
 */

import type { TimeSlotId } from "../types/schedule";

type XlsxModule = typeof import("xlsx");

export type TeachingLoadExcelMeta = {
  teacherNames: string[];
  subjectCount: number;
  sheetCount: number;
};

type SheetSubject = {
  code: string;
  name: string;
  hours: number;
  groupRaw: string;
  studentCount: number;
};

type ParsedTeacherSheet = {
  teacherName: string;
  subjects: SheetSubject[];
};

const FRI_HOMEROOM: TimeSlotId[] = ["FRI_P5"];
const FRI_ACTIVITY: TimeSlotId[] = ["FRI_P6", "FRI_P7"];

function slugId(prefix: string, value: string): string {
  const base = value
    .normalize("NFKD")
    .replace(/[^\w\u0E00-\u0E7F-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  return `${prefix}_${base || "X"}`;
}

function normalizeGroupName(raw: string): string {
  const cleaned = raw.replace(/\s+/g, "");
  return cleaned.replace(/สทลส(?!\.)/i, "สทลส.");
}

function parseGroupRef(groupRaw: string): {
  id: string;
  groupName: string;
  coGroupIds: string[];
} {
  const cleaned = normalizeGroupName(groupRaw);
  const multi = cleaned.match(/^(สทลส\.?)(\d+)[-–](\d+)$/i);
  if (multi) {
    const prefix = multi[1]!.endsWith(".") ? multi[1]! : `${multi[1]}.`;
    const a = `${prefix}${multi[2]}`;
    const b = `${prefix}${multi[3]}`;
    return {
      id: slugId("G", a),
      groupName: a,
      coGroupIds: [slugId("G", b)],
    };
  }
  const single = cleaned.match(/^(สทลส\.?)(\d+)$/i);
  if (single) {
    const prefix = single[1]!.endsWith(".") ? single[1]! : `${single[1]}.`;
    const name = `${prefix}${single[2]}`;
    return { id: slugId("G", name), groupName: name, coGroupIds: [] };
  }
  return {
    id: slugId("G", cleaned || "รอระบุกลุ่ม"),
    groupName: cleaned || "รอระบุกลุ่ม",
    coGroupIds: [],
  };
}

function isActivitySubject(code: string, name: string): boolean {
  return (
    code.startsWith("30000") ||
    /กิจกรรม/.test(name) ||
    /activity/i.test(name)
  );
}

function isHomeRoom(name: string): boolean {
  return /home\s*room|homeroom|โฮมรูม/i.test(name);
}

function isProjectSubject(code: string, name: string): boolean {
  return code === "31901-2015" || /โครงงาน/.test(name);
}

function cellStr(row: unknown[], index: number): string {
  const v = row[index];
  if (v == null) return "";
  return String(v).trim();
}

function cellNum(row: unknown[], index: number): number {
  const raw = cellStr(row, index).replace(/,/g, "");
  const n = Number(raw);
  return Number.isFinite(n) ? n : NaN;
}

function findHeaderIndex(rows: unknown[][]): number {
  for (let i = 0; i < Math.min(rows.length, 12); i++) {
    const row = rows[i] ?? [];
    const joined = row.map((c) => String(c ?? "")).join("|");
    if (
      /รหัส/.test(joined) &&
      /ชื่อ/.test(joined) &&
      /กลุ่ม/.test(joined) &&
      /(^|\|)ช(\||$)/.test(joined)
    ) {
      return i;
    }
  }
  return -1;
}

function extractTeacherName(
  rows: unknown[][],
  headerIndex: number,
  sheetName: string
): string {
  for (let i = 0; i < headerIndex; i++) {
    const text = cellStr(rows[i] ?? [], 0);
    if (!text) continue;
    if (/ภาคเรียน/.test(text)) continue;
    if (/(นาย|นางสาว|นาง)\s*\S+/.test(text)) return text.replace(/\s+/g, " ");
  }
  const fromSheet = sheetName.replace(/^อ\.\s*/, "").trim();
  return fromSheet ? `อาจารย์${fromSheet}` : "อาจารย์จากไฟล์ Excel";
}

function parseSheetRows(
  rows: unknown[][],
  sheetName: string
): ParsedTeacherSheet | null {
  const headerIndex = findHeaderIndex(rows);
  if (headerIndex < 0) return null;

  const teacherName = extractTeacherName(rows, headerIndex, sheetName);
  const subjects: SheetSubject[] = [];

  for (let i = headerIndex + 1; i < rows.length; i++) {
    const row = rows[i] ?? [];
    const first = cellStr(row, 0);
    if (/^รวม/.test(first)) break;

    const code = cellStr(row, 1);
    const name = cellStr(row, 2);
    const hours = cellNum(row, 6);
    const groupRaw = cellStr(row, 7);
    const studentCount = cellNum(row, 8);

    if (!name && !code) continue;
    if (/^รวม/.test(name)) break;
    if (!Number.isFinite(hours) || hours <= 0) continue;

    subjects.push({
      code,
      name: name || (isHomeRoom(name) ? "Home Room" : code),
      hours,
      groupRaw: groupRaw || "รอระบุกลุ่ม",
      studentCount:
        Number.isFinite(studentCount) && studentCount > 0 ? studentCount : 35,
    });
  }

  if (!subjects.length) return null;
  return { teacherName, subjects };
}

/** True when workbook looks like teaching-load sheets (รายวิชา.xlsx). */
export function isTeachingLoadExcelWorkbook(
  sheetMatrices: Array<{ sheetName: string; rows: unknown[][] }>
): boolean {
  let hits = 0;
  for (const sheet of sheetMatrices) {
    if (findHeaderIndex(sheet.rows) >= 0) hits += 1;
  }
  return hits >= 1;
}

function buildContestDefaultRooms(): Record<string, unknown>[] {
  // Contest-brief capacities (11402 = 40)
  return [
    {
      entity: "room",
      id: "R_11402",
      name: "11402",
      type: "THEORY",
      capacity: 40,
      unavailableSlots: "",
    },
    {
      entity: "room",
      id: "R_11403",
      name: "11403",
      type: "THEORY",
      capacity: 30,
      unavailableSlots: "",
    },
    {
      entity: "room",
      id: "R_11405",
      name: "11405",
      type: "THEORY",
      capacity: 20,
      unavailableSlots: "",
    },
    {
      entity: "room",
      id: "R_11406",
      name: "11406",
      type: "SPECIFIC",
      capacity: 40,
      unavailableSlots: "",
    },
  ];
}

export function teachingLoadSheetsToEntityRows(
  sheets: ParsedTeacherSheet[]
): { rows: Record<string, unknown>[]; meta: TeachingLoadExcelMeta } {
  const rows: Record<string, unknown>[] = [];
  const groupMap = new Map<
    string,
    { id: string; groupName: string; studentCount: number }
  >();

  let subjectCount = 0;

  for (const sheet of sheets) {
    const teacherId = slugId("T", sheet.teacherName);
    rows.push({
      entity: "teacher",
      id: teacherId,
      name: sheet.teacherName,
      maxHoursPerDay: 10,
      maxHoursPerWeek: Math.max(
        40,
        sheet.subjects.reduce((n, s) => n + s.hours, 0)
      ),
      unavailableSlots: "",
    });

    for (const s of sheet.subjects) {
      const g = parseGroupRef(s.groupRaw);
      const isJoint = g.coGroupIds.length > 0;
      const countForGroup = isJoint
        ? Math.max(1, Math.ceil(s.studentCount / 2))
        : s.studentCount;

      const existing = groupMap.get(g.id);
      if (!existing) {
        groupMap.set(g.id, {
          id: g.id,
          groupName: g.groupName,
          studentCount: countForGroup,
        });
      } else if (!isJoint) {
        existing.studentCount = Math.max(existing.studentCount, s.studentCount);
      }

      for (const peerId of g.coGroupIds) {
        const cleaned = normalizeGroupName(s.groupRaw);
        const multi = cleaned.match(/^(สทลส\.?)(\d+)[-–](\d+)$/i);
        const prefix =
          multi && multi[1]!.endsWith(".")
            ? multi[1]!
            : multi
              ? `${multi[1]}.`
              : "สทลส.";
        const peerName = multi ? `${prefix}${multi[3]}` : peerId;
        if (!groupMap.has(peerId)) {
          groupMap.set(peerId, {
            id: peerId,
            groupName: peerName,
            studentCount: countForGroup,
          });
        }
      }
    }

    for (const s of sheet.subjects) {
      const g = parseGroupRef(s.groupRaw);
      const code = s.code.trim();
      const activity = isActivitySubject(code, s.name);
      const home = isHomeRoom(s.name);
      const project = isProjectSubject(code, s.name);

      let lockedSlots = "";
      if (home) lockedSlots = FRI_HOMEROOM.join("|");
      else if (activity) lockedSlots = FRI_ACTIVITY.join("|");

      rows.push({
        entity: "subject",
        id: slugId(
          "S",
          `${sheet.teacherName}_${code || s.name}_${g.groupName}`
        ),
        code,
        name: s.name || (home ? "Home Room" : code),
        periodsPerWeek: s.hours,
        requiredRoomType: project ? "SPECIFIC" : "THEORY",
        assignedTeacherId: teacherId,
        classGroupId: g.id,
        coGroupIds: g.coGroupIds.join("|"),
        lockedSlots,
      });
      subjectCount += 1;
    }
  }

  rows.push(...buildContestDefaultRooms());

  for (const g of groupMap.values()) {
    rows.push({
      entity: "classGroup",
      id: g.id,
      groupName: g.groupName,
      studentCount: g.studentCount,
      department: "IT",
      parallelGroupIds: "",
      unavailableSlots: "",
    });
  }

  return {
    rows,
    meta: {
      teacherNames: sheets.map((s) => s.teacherName),
      subjectCount,
      sheetCount: sheets.length,
    },
  };
}

export async function parseTeachingLoadExcel(
  buffer: ArrayBuffer
): Promise<{ rows: Record<string, unknown>[]; meta: TeachingLoadExcelMeta }> {
  const XLSX: XlsxModule = await import("xlsx");
  const workbook = XLSX.read(buffer, { type: "array" });
  if (!workbook.SheetNames.length) {
    throw new Error("Excel workbook has no sheets.");
  }

  const matrices = workbook.SheetNames.map((sheetName) => {
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: "",
      raw: false,
    }) as unknown[][];
    return { sheetName, rows };
  });

  if (!isTeachingLoadExcelWorkbook(matrices)) {
    throw new Error("NOT_TEACHING_LOAD_EXCEL");
  }

  const parsed: ParsedTeacherSheet[] = [];
  for (const matrix of matrices) {
    const sheet = parseSheetRows(matrix.rows, matrix.sheetName);
    if (sheet) parsed.push(sheet);
  }

  if (!parsed.length) {
    throw new Error(
      "ไม่พบรายวิชาในไฟล์ Excel — ต้องการคอลัมน์ รหัส ชื่อวิชา ท ป น ช กลุ่ม จำนวนคน"
    );
  }

  return teachingLoadSheetsToEntityRows(parsed);
}
