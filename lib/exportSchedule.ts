import type {
  DayOfWeek,
  ScheduleInput,
  ScheduleResult,
  TimeSlot,
} from "../types/schedule";
import { lunchRangeLabel } from "./timeProfiles";
import { teacherLoadRows } from "./teacherLoad";

/** "จัดได้ 16 / 31 คาบ" (placed / required) — avoids reading placed count as the load */
function teacherLoadLabel(
  result: ScheduleResult,
  input: ScheduleInput,
  teacherId: string
): string {
  const row = teacherLoadRows(input, result).find(
    (r) => r.teacherId === teacherId
  );
  if (!row) return "-";
  const min = row.minHours != null ? ` (ขั้นต่ำ ${row.minHours})` : "";
  return `จัดได้ ${row.placed} / ${row.required} คาบ${min}`;
}

/** Lazy-loaded xlsx module (browser-only — avoids SSR/chunk crashes) */
type XlsxModule = typeof import("xlsx");

const DAYS: DayOfWeek[] = ["MON", "TUE", "WED", "THU", "FRI"];

export type ExportMeta = {
  institutionName?: string;
  semesterLabel?: string;
};

function assertBrowser(): void {
  if (typeof window === "undefined") {
    throw new Error("Export is only available in the browser");
  }
}

async function loadXlsx(): Promise<XlsxModule> {
  // xlsx-js-style writes cell borders; the community "xlsx" build cannot.
  const mod = (await import("xlsx-js-style")) as XlsxModule & {
    default?: XlsxModule;
  };
  return mod.utils ? mod : (mod.default as XlsxModule);
}

type CellLabelMode = "full" | "teacher" | "room" | "classGroup";

function slotKey(day: DayOfWeek, period: number): string {
  return `${day}_P${period}`;
}

function uniquePeriods(timeSlots: TimeSlot[]): number[] {
  return [...new Set(timeSlots.map((s) => s.period))].sort((a, b) => a - b);
}

/** Formal institution / semester header block for every worksheet */
function metaHeaderRows(meta?: ExportMeta): unknown[][] {
  return [
    [
      "Institution / สถานศึกษา",
      meta?.institutionName?.trim() || "—",
    ],
    [
      "Semester / ภาคเรียน-ปีการศึกษา",
      meta?.semesterLabel?.trim() || "—",
    ],
    [],
  ];
}

function cellTextLength(value: unknown): number {
  if (value == null) return 0;
  return String(value)
    .split("\n")
    .reduce((max, line) => Math.max(max, line.length), 0);
}

/** Programmatic column widths so Excel never clips to ### */
function autoFitColumns(aoa: unknown[][]): Array<{ wch: number }> {
  const widths: number[] = [];
  for (const row of aoa) {
    (row as unknown[]).forEach((cell, i) => {
      const len = cellTextLength(cell);
      widths[i] = Math.max(widths[i] ?? 10, len + 2);
    });
  }
  return widths.map((wch) => ({
    wch: Math.min(56, Math.max(10, wch)),
  }));
}

type SheetMerge = { s: { r: number; c: number }; e: { r: number; c: number } };

type CellStyleKind =
  | "infoTitle"
  | "infoLabel"
  | "infoValue"
  | "subjectTitle"
  | "subjectHead"
  | "subjectText"
  | "subjectCode"
  | "subjectNum"
  | "totalLabel"
  | "gridHead"
  | "gridDay"
  | "gridFlag"
  | "gridCell"
  | "footer";

type StyleBand = {
  r0: number;
  r1: number;
  c0: number;
  c1: number;
  kind: CellStyleKind;
};

type SheetLayout = {
  cols: Array<{ wch: number }>;
  rows: Array<{ hpt?: number }>;
  bands: StyleBand[];
  /** Landscape A4, fit to one page — same sheet as the PDF export */
  pageSetup?: boolean;
};

const THIN_SIDE = { style: "thin", color: { rgb: "000000" } };
const BOX_BORDER = {
  top: THIN_SIDE,
  bottom: THIN_SIDE,
  left: THIN_SIDE,
  right: THIN_SIDE,
};

/** Official Thai document font for all timetable exports (Excel / PDF / print). */
const EXPORT_FONT_NAME = "TH SarabunPSK";
const EXPORT_FONT_STACK = `"TH SarabunPSK", "TH Sarabun New", Sarabun, sans-serif`;

function exportFontFaceCss(): string {
  const base =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "";
  return `
@font-face {
  font-family: "TH SarabunPSK";
  src: url("${base}/fonts/THSarabunPSK.woff2") format("woff2");
  font-weight: 400;
  font-style: normal;
  font-display: block;
}
@font-face {
  font-family: "TH SarabunPSK";
  src: url("${base}/fonts/THSarabunPSK-Bold.woff2") format("woff2");
  font-weight: 600;
  font-style: normal;
  font-display: block;
}
@font-face {
  font-family: "TH SarabunPSK";
  src: url("${base}/fonts/THSarabunPSK-Bold.woff2") format("woff2");
  font-weight: 700;
  font-style: normal;
  font-display: block;
}
`;
}

async function ensureExportFontsLoaded(): Promise<void> {
  if (typeof document === "undefined" || !document.fonts?.load) return;
  try {
    await Promise.all([
      document.fonts.load(`400 16px "${EXPORT_FONT_NAME}"`),
      document.fonts.load(`700 16px "${EXPORT_FONT_NAME}"`),
    ]);
    await Promise.race([
      document.fonts.ready,
      new Promise((r) => setTimeout(r, 800)),
    ]);
  } catch {
    /* continue with fallback stack */
  }
}

function boxedStyle(
  size: number,
  bold: boolean,
  horizontal: "center" | "left"
): Record<string, unknown> {
  return {
    font: { name: EXPORT_FONT_NAME, sz: size, bold, color: { rgb: "000000" } },
    alignment: { horizontal, vertical: "center", wrapText: true },
    border: BOX_BORDER,
  };
}

const CELL_STYLE: Record<CellStyleKind, Record<string, unknown>> = {
  infoTitle: boxedStyle(18, true, "center"),
  infoLabel: boxedStyle(16, true, "left"),
  infoValue: boxedStyle(17, true, "left"),
  subjectTitle: boxedStyle(17, true, "center"),
  subjectHead: boxedStyle(15, true, "center"),
  subjectText: boxedStyle(16, true, "left"),
  subjectCode: boxedStyle(16, true, "left"),
  subjectNum: boxedStyle(16, true, "center"),
  totalLabel: boxedStyle(16, true, "left"),
  gridHead: boxedStyle(15, true, "center"),
  gridDay: boxedStyle(17, true, "center"),
  gridFlag: boxedStyle(14, true, "center"),
  gridCell: boxedStyle(15, true, "center"),
  footer: {
    font: {
      name: EXPORT_FONT_NAME,
      sz: 14,
      bold: true,
      color: { rgb: "000000" },
    },
    alignment: { horizontal: "left", vertical: "center", wrapText: false },
  },
};

function colLetters(c: number): string {
  let n = c + 1;
  let s = "";
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function decodeRef(ref: string): { r: number; c: number } {
  const match = /^([A-Z]+)(\d+)$/.exec(ref);
  if (!match) return { r: 0, c: 0 };
  let c = 0;
  for (const ch of match[1]!) c = c * 26 + (ch.charCodeAt(0) - 64);
  return { r: Number(match[2]) - 1, c: c - 1 };
}

/** Paint borders / alignment. Empty cells are created so the grid lines stay closed. */
function applyBands(sheet: Record<string, unknown>, bands: StyleBand[]): void {
  let maxR = 0;
  let maxC = 0;
  for (const band of bands) {
    const style = CELL_STYLE[band.kind];
    for (let r = band.r0; r <= band.r1; r += 1) {
      for (let c = band.c0; c <= band.c1; c += 1) {
        const ref = `${colLetters(c)}${r + 1}`;
        const existing = sheet[ref] as { s?: unknown } | undefined;
        if (existing) existing.s = style;
        else sheet[ref] = { t: "s", v: "", s: style };
        if (r > maxR) maxR = r;
        if (c > maxC) maxC = c;
      }
    }
  }
  const current = String(sheet["!ref"] ?? "A1");
  const [start, end] = current.split(":");
  const a = decodeRef(start || "A1");
  const b = decodeRef(end || start || "A1");
  const r0 = Math.min(a.r, b.r);
  const c0 = Math.min(a.c, b.c);
  const r1 = Math.max(a.r, b.r, maxR);
  const c1 = Math.max(a.c, b.c, maxC);
  sheet["!ref"] = `${colLetters(c0)}${r0 + 1}:${colLetters(c1)}${r1 + 1}`;
}

/** SarabunPSK needs taller lines than Latin at the same point size */
const FIT_LINE_PT = 18;
const FIT_PAD_PT = 10;
/**
 * Thai glyphs (plus stacked vowels/tone marks) take more width than Latin, and Excel
 * may break Thai text between any two characters. Assume fewer chars per width unit.
 */
const FIT_CHARS_PER_WCH = 0.8;
/** Extra room so a single line never wraps mid-word. */
const FIT_WIDTH_FACTOR = 1.2;

function linesNeeded(text: string, wch: number): number {
  const cpl = Math.max(1, Math.floor(wch * FIT_CHARS_PER_WCH));
  return text
    .split("\n")
    .reduce((n, para) => n + Math.max(1, Math.ceil(para.length / cpl)), 0);
}

/**
 * Size columns and rows from the actual text so nothing is cut off:
 * - column width = longest single-cell line (merged cells are excluded, they are measured by span)
 * - grid columns from `uniformFrom` share one width so hour columns line up
 * - row height = enough lines for the wrapped text (merged cells use their full span width)
 */
function fitSheetToContent(
  aoa: unknown[][],
  merges: SheetMerge[],
  baseHpt: number[],
  opts: { uniformFrom: number; minWch: number; maxWch: number }
): { cols: Array<{ wch: number }>; rows: Array<{ hpt: number }> } {
  const colCount = Math.max(0, ...aoa.map((row) => row.length));
  const key = (r: number, c: number) => `${r}:${c}`;
  const mergeAt = new Map<string, SheetMerge>();
  const covered = new Set<string>();
  for (const m of merges) {
    mergeAt.set(key(m.s.r, m.s.c), m);
    for (let r = m.s.r; r <= m.e.r; r += 1) {
      for (let c = m.s.c; c <= m.e.c; c += 1) {
        if (r !== m.s.r || c !== m.s.c) covered.add(key(r, c));
      }
    }
  }
  const textOf = (cell: unknown) => String(cell ?? "");

  const need = new Array<number>(colCount).fill(0);
  aoa.forEach((row, r) =>
    row.forEach((cell, c) => {
      if (mergeAt.has(key(r, c)) || covered.has(key(r, c))) return;
      const text = textOf(cell);
      if (!text) return;
      const longest = Math.max(...text.split("\n").map((p) => p.length));
      need[c] = Math.max(need[c] ?? 0, longest * FIT_WIDTH_FACTOR + 2);
    })
  );

  const cols = need.map((w) => ({
    wch: Math.min(opts.maxWch, Math.max(opts.minWch, w)),
  }));
  if (cols.length > opts.uniformFrom) {
    const shared = Math.max(...cols.slice(opts.uniformFrom).map((c) => c.wch));
    for (let i = opts.uniformFrom; i < cols.length; i += 1) {
      cols[i] = { wch: shared };
    }
  }

  const spanWch = (c0: number, c1: number) => {
    let total = 0;
    for (let i = c0; i <= c1; i += 1) total += cols[i]?.wch ?? opts.minWch;
    return total;
  };

  const rows = aoa.map((row, r) => {
    let hpt = baseHpt[r] ?? 15;
    row.forEach((cell, c) => {
      if (covered.has(key(r, c))) return;
      const text = textOf(cell);
      if (!text) return;
      const m = mergeAt.get(key(r, c));
      let wch: number;
      if (m) {
        if (m.e.r !== m.s.r) return; // multi-row merge: height is shared, skip
        wch = spanWch(m.s.c, m.e.c);
      } else {
        wch = cols[c]?.wch ?? opts.minWch;
      }
      const needPt = linesNeeded(text, wch) * FIT_LINE_PT + FIT_PAD_PT;
      if (needPt > hpt) hpt = needPt;
    });
    return { hpt };
  });

  return { cols, rows };
}

function sheetFromAoA(
  XLSX: XlsxModule,
  aoa: unknown[][],
  merges?: SheetMerge[],
  layout?: SheetLayout
) {
  const sheet = XLSX.utils.aoa_to_sheet(aoa);
  sheet["!cols"] = layout?.cols ?? autoFitColumns(aoa);
  if (merges?.length) {
    const existing = Array.isArray(sheet["!merges"])
      ? (sheet["!merges"] as SheetMerge[])
      : [];
    sheet["!merges"] = [...existing, ...merges];
  }
  sheet["!rows"] =
    layout?.rows ??
    aoa.map((row) => {
      let maxParts = 1;
      let maxLines = 1;
      for (const cell of row as unknown[]) {
        const text = String(cell ?? "");
        const parts = text.split("||").length;
        const lines = text.split("\n").length;
        maxParts = Math.max(maxParts, parts);
        maxLines = Math.max(maxLines, lines);
      }
      const units = Math.max(maxParts, maxLines);
      return units > 1 ? { hpt: Math.min(96, 14 * units) } : {};
    });
  if (layout?.bands.length) {
    applyBands(sheet as Record<string, unknown>, layout.bands);
    // PDF page is black rules on white, with no extra spreadsheet grid behind them
    sheet["!views"] = [{ state: "normal", showGridLines: false }];
  }
  if (layout?.pageSetup) {
    sheet["!pageSetup"] = {
      orientation: "landscape",
      paperSize: 9,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 1,
      horizontalCentered: true,
    };
    sheet["!margins"] = {
      left: 0.35,
      right: 0.35,
      top: 0.4,
      bottom: 0.35,
      header: 0.15,
      footer: 0.15,
    };
  }
  return sheet;
}

function sanitizeSheetName(name: string, fallback: string): string {
  const cleaned = name
    .split("")
    .map((ch) => ('\\/?*:[]'.includes(ch) ? " " : ch))
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  return (cleaned || fallback).slice(0, 31) || fallback.slice(0, 31);
}

function cellLabel(
  input: ScheduleInput,
  assignmentIds: string[],
  result: ScheduleResult,
  mode: CellLabelMode = "full"
): string {
  if (!assignmentIds.length) return "";
  const subjectsById = new Map(input.subjects.map((s) => [s.id, s]));
  const teachersById = new Map(input.teachers.map((t) => [t.id, t]));
  const roomsById = new Map(input.rooms.map((r) => [r.id, r]));
  const groupsById = new Map(input.classGroups.map((g) => [g.id, g]));

  return assignmentIds
    .map((id) => result.assignments.find((a) => a.id === id))
    .filter(Boolean)
    .map((a) => {
      const subject = subjectsById.get(a!.subjectId);
      const teacher = teachersById.get(a!.teacherId);
      const room = roomsById.get(a!.roomId);
      const group = groupsById.get(a!.classGroupId);
      const parts: string[] = [
        subject?.code ?? a!.subjectId,
        subject?.name ? String(subject.name) : "",
      ].filter(Boolean);
      if (mode !== "teacher") {
        parts.push(teacher?.name ?? a!.teacherId);
      }
      if (mode !== "room") {
        parts.push(room?.name ?? a!.roomId);
      }
      if (mode !== "classGroup") {
        parts.push(
          formatTeachingGroupsLabel(a!.classGroupId, subject, groupsById) ||
            group?.groupName ||
            a!.classGroupId
        );
      }
      return parts.join(" · ");
    })
    // Single-line cells open correctly in Excel without Wrap Text
    .join("  ||  ");
}

function labelModeForEntity(titleEntity: string): CellLabelMode {
  if (titleEntity === "Teacher") return "teacher";
  if (titleEntity === "Room") return "room";
  if (titleEntity === "Class Group") return "classGroup";
  return "full";
}

function buildMatrixAoA(
  titleEntity: string,
  entityLabel: string,
  match: (a: ScheduleResult["assignments"][number]) => boolean,
  input: ScheduleInput,
  result: ScheduleResult,
  meta?: ExportMeta
): unknown[][] {
  const periods = uniquePeriods(input.timeSlots);
  const mode = labelModeForEntity(titleEntity);
  const dayHeaders = DAYS.map((d) => DAY_TH[d] ?? d);
  const rows: unknown[][] = [
    ...metaHeaderRows(meta),
    [`${titleEntity}: ${entityLabel}`],
    ["คาบ / เวลา", ...dayHeaders],
  ];

  for (const period of periods) {
    const slot = input.timeSlots.find((s) => s.period === period);
    const label = slot
      ? `P${period} (${slot.startTime}-${slot.endTime})`
      : `P${period}`;
    const row: unknown[] = [label];

    for (const day of DAYS) {
      const ids = result.assignments
        .filter(
          (a) =>
            match(a) &&
            a.timeSlot.day === day &&
            a.timeSlot.period === period
        )
        .map((a) => a.id);
      row.push(cellLabel(input, ids, result, mode));
    }
    rows.push(row);
  }

  return rows;
}

function appendEntitySections(
  titleEntity: string,
  entities: Array<{ id: string; label: string }>,
  matchFn: (
    entityId: string
  ) => (a: ScheduleResult["assignments"][number]) => boolean,
  input: ScheduleInput,
  result: ScheduleResult,
  meta?: ExportMeta
): unknown[][] {
  const aoa: unknown[][] = [...metaHeaderRows(meta), [`${titleEntity} Schedule`]];

  for (const entity of entities) {
    aoa.push([]);
    const section = buildMatrixAoA(
      titleEntity,
      entity.label,
      matchFn(entity.id),
      input,
      result,
      undefined
    );
    // Drop nested meta when embedding sections — parent sheet already has formal headers
    const withoutMeta = section.slice(3);
    aoa.push(...withoutMeta);
  }

  return aoa;
}

/**
 * Builds Excel workbook in college teacher-form layout
 * (ตารางอาจารย์รูปแบบวิทยาลัย) — one sheet per teacher.
 */
export async function buildScheduleWorkbook(
  result: ScheduleResult,
  input: ScheduleInput,
  meta?: ExportMeta & {
    viewMode?: "teacher" | "room" | "classGroup" | "student" | "subject";
    entityId?: string;
  }
) {
  return buildCollegeTeacherWorkbook(result, input, meta);
}

export async function handleExportExcel(
  result: ScheduleResult,
  input: ScheduleInput,
  meta?: ExportMeta & {
    viewMode?: "teacher" | "room" | "classGroup" | "student" | "subject";
    entityId?: string;
    filename?: string;
  },
  filename = `Teacher_Timetable_${new Date().getFullYear()}.xlsx`
): Promise<void> {
  if (typeof window === "undefined") return;
  const { workbook, XLSX } = await buildScheduleWorkbook(result, input, meta);
  const outName =
    meta?.filename?.trim() ||
    (meta?.viewMode === "teacher" && meta.entityId
      ? `Teacher_Timetable_${sanitizeSheetName(
          input.teachers.find((t) => t.id === meta.entityId)?.name ?? "Teacher",
          "Teacher"
        )}_${new Date().getFullYear()}.xlsx`
      : filename);
  XLSX.writeFile(workbook, outName);
}

function csvEscape(value: string | number): string {
  const text = String(value ?? "");
  if (/[",\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

/** Flat CSV of all placed lessons (UTF-8 BOM for Excel-friendly Thai). */
export function buildScheduleCsv(
  result: ScheduleResult,
  input: ScheduleInput,
  meta?: ExportMeta
): string {
  const teachers = new Map(input.teachers.map((t) => [t.id, t]));
  const subjects = new Map(input.subjects.map((s) => [s.id, s]));
  const rooms = new Map(input.rooms.map((r) => [r.id, r]));
  const groups = new Map(input.classGroups.map((g) => [g.id, g]));

  const header = [
    "day",
    "period",
    "startTime",
    "endTime",
    "subjectCode",
    "subjectName",
    "teacherId",
    "teacherName",
    "roomId",
    "roomName",
    "classGroupId",
    "classGroupName",
    "assignmentId",
  ];

  const sorted = [...result.assignments].sort((a, b) => {
    const di = DAYS.indexOf(a.timeSlot.day) - DAYS.indexOf(b.timeSlot.day);
    if (di !== 0) return di;
    return a.timeSlot.period - b.timeSlot.period;
  });

  const rows = sorted.map((a) => {
    const subject = subjects.get(a.subjectId);
    const teacher = teachers.get(a.teacherId);
    const room = rooms.get(a.roomId);
    const group = groups.get(a.classGroupId);
    return [
      a.timeSlot.day,
      a.timeSlot.period,
      a.timeSlot.startTime,
      a.timeSlot.endTime,
      subject?.code ?? "",
      subject?.name ?? "",
      a.teacherId,
      teacher?.name ?? "",
      a.roomId,
      room?.name ?? "",
      a.classGroupId,
      group?.groupName ?? "",
      a.id,
    ]
      .map(csvEscape)
      .join(",");
  });

  const metaLines: string[] = [];
  if (meta?.institutionName?.trim()) {
    metaLines.push(`# institution,${csvEscape(meta.institutionName.trim())}`);
  }
  if (meta?.semesterLabel?.trim()) {
    metaLines.push(`# semester,${csvEscape(meta.semesterLabel.trim())}`);
  }
  metaLines.push(`# seed,${result.seed}`);
  metaLines.push(`# hardConflicts,${result.hardConflictCount}`);
  metaLines.push(`# completionRate,${result.completionRate}`);

  return [...metaLines, header.join(","), ...rows].join("\r\n");
}

export async function handleExportCsv(
  result: ScheduleResult,
  input: ScheduleInput,
  meta?: ExportMeta,
  filename = `timetable-seed-${result.seed}.csv`
): Promise<void> {
  assertBrowser();
  const csv = buildScheduleCsv(result, input, meta);
  const blob = new Blob(["\uFEFF" + csv], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Contest Regional export — one row per job:
 * job,group_id,subject,teacher,day,first,last,room
 * (day / first / last are period numbers, not clock times)
 */
export function buildRegionalJobsCsv(
  result: ScheduleResult,
  input: ScheduleInput
): string {
  const subjects = new Map(input.subjects.map((s) => [s.id, s]));
  const byJob = new Map<
    string,
    Array<{ day: string; period: number; roomId: string }>
  >();

  for (const a of result.assignments) {
    const list = byJob.get(a.subjectId) ?? [];
    list.push({
      day: a.timeSlot.day,
      period: a.timeSlot.period,
      roomId: a.roomId,
    });
    byJob.set(a.subjectId, list);
  }

  const dayNum: Record<string, number> = {
    MON: 1,
    TUE: 2,
    WED: 3,
    THU: 4,
    FRI: 5,
  };

  const header = "job,group_id,subject,teacher,day,first,last,room";
  const rows: string[] = [];

  // One row per job (including unplaced) so incomplete runs stay contest-shaped.
  const jobIds = [...subjects.keys()].sort((a, b) =>
    a.localeCompare(b, undefined, { numeric: true })
  );

  for (const jobId of jobIds) {
    const subject = subjects.get(jobId);
    if (!subject) continue;
    const slots = byJob.get(jobId) ?? [];

    if (slots.length === 0) {
      rows.push(
        [
          jobId,
          subject.classGroupId,
          subject.code,
          subject.assignedTeacherId,
          "",
          "",
          "",
          "",
        ]
          .map((v) => csvEscape(String(v)))
          .join(",")
      );
      continue;
    }

    const days = [...new Set(slots.map((s) => s.day))];
    const rooms = [...new Set(slots.map((s) => s.roomId))];
    const day = days[0]!;
    const periods = slots
      .filter((s) => s.day === day)
      .map((s) => s.period)
      .sort((a, b) => a - b);
    const first = periods[0]!;
    const last = periods[periods.length - 1]!;
    const room = rooms[0]!;

    rows.push(
      [
        jobId,
        subject.classGroupId,
        subject.code,
        subject.assignedTeacherId,
        dayNum[day] ?? day,
        first,
        last,
        room,
      ]
        .map((v) => csvEscape(String(v)))
        .join(",")
    );
  }

  return [header, ...rows].join("\r\n");
}

export async function handleExportRegionalCsv(
  result: ScheduleResult,
  input: ScheduleInput,
  filename = `regional-jobs-seed-${result.seed}.csv`
): Promise<void> {
  assertBrowser();
  const csv = buildRegionalJobsCsv(result, input);
  const blob = new Blob(["\uFEFF" + csv], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export type PdfExportOptions = ExportMeta & {
  viewLabel?: string;
  entityLabel?: string;
  filename?: string;
  viewMode?: "teacher" | "room" | "classGroup" | "student" | "subject";
  entityId?: string;
};

const DAY_TH: Record<DayOfWeek, string> = {
  MON: "วันจันทร์",
  TUE: "วันอังคาร",
  WED: "วันพุธ",
  THU: "วันพฤหัสบดี",
  FRI: "วันศุกร์",
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function subjectHourSplit(subject: {
  periodsPerWeek: number;
  requiredRoomType: string;
}): { theory: number; practice: number; credit: number; total: number } {
  const total = subject.periodsPerWeek;
  if (subject.requiredRoomType === "THEORY") {
    return { theory: total, practice: 0, credit: Math.max(1, Math.round(total / 2)), total };
  }
  if (subject.requiredRoomType === "SPECIFIC") {
    return {
      theory: 0,
      practice: total,
      credit: Math.max(1, Math.round(total / 3)),
      total,
    };
  }
  const theory = Math.min(1, total);
  const practice = Math.max(0, total - theory);
  return {
    theory,
    practice,
    credit: Math.max(1, Math.round(total / 2)),
    total,
  };
}

type GridBlock = {
  startPeriod: number;
  endPeriod: number;
  span: number;
  subjectId: string;
  subjectCode: string;
  roomName: string;
  groupName: string;
  /** Clock range covering the merged block, e.g. "08:15-13:15" */
  timeRange: string;
};

function periodClockRange(
  timeSlots: TimeSlot[],
  startPeriod: number,
  endPeriod: number
): string {
  const start = timeSlots.find((s) => s.period === startPeriod);
  const end = timeSlots.find((s) => s.period === endPeriod);
  if (start && end) return `${start.startTime}-${end.endTime}`;
  if (start) return `${start.startTime}-${start.endTime}`;
  return `P${startPeriod}-P${endPeriod}`;
}

/** True only when period numbers and wall-clock times are contiguous (no lunch gap). */
function isClockContiguous(
  timeSlots: TimeSlot[],
  prevPeriod: number,
  nextPeriod: number
): boolean {
  if (nextPeriod !== prevPeriod + 1) return false;
  const prev = timeSlots.find((s) => s.period === prevPeriod);
  const next = timeSlots.find((s) => s.period === nextPeriod);
  if (!prev || !next) return true;
  return prev.endTime === next.startTime;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return -1;
  return h! * 60 + m!;
}

/**
 * Index in `periods` where afternoon begins (after lunch gap 12:15–13:15).
 * Returns periods.length when there is no lunch split.
 */
function afternoonStartIndex(
  timeSlots: TimeSlot[],
  periods: number[]
): number {
  for (let i = 0; i < periods.length - 1; i++) {
    const prev = timeSlots.find((s) => s.period === periods[i]);
    const next = timeSlots.find((s) => s.period === periods[i + 1]);
    if (!prev || !next) continue;
    const prevEnd = toMinutes(prev.endTime);
    const nextStart = toMinutes(next.startTime);
    if (
      prevEnd >= 0 &&
      nextStart >= 0 &&
      prevEnd <= 12 * 60 + 30 &&
      nextStart >= 13 * 60
    ) {
      return i + 1;
    }
  }
  return periods.length;
}

/** e.g. สทลส.11 + parallel สทลส.12 → "สทลส.11-12" */
export function formatClassGroupLabel(
  groupId: string,
  groupsById: Map<string, ScheduleInput["classGroups"][number]>
): string {
  const group = groupsById.get(groupId);
  if (!group) return groupId;
  const peerNames = (group.parallelGroupIds ?? [])
    .map((id) => groupsById.get(id)?.groupName)
    .filter((n): n is string => Boolean(n));
  if (!peerNames.length) return group.groupName;

  const all = [group.groupName, ...peerNames];
  const prefix = "สทลส.";
  if (all.every((n) => n.startsWith(prefix))) {
    const nums = all.map((n) => n.slice(prefix.length));
    return `${prefix}${nums.join("-")}`;
  }
  return all.join(", ");
}

function isJointTeachingSubject(subject?: {
  code: string;
  name: string;
}): boolean {
  if (!subject) return false;
  return (
    subject.code.startsWith("30000") ||
    /กิจกรรม/.test(subject.name) ||
    /home\s*room|homeroom|โฮมรูม/i.test(subject.name)
  );
}

/**
 * Label for schedule cells: show joint groups for activity / Home Room
 * (via subject.coGroupIds or legacy parallel peers); otherwise one group.
 */
export function formatTeachingGroupsLabel(
  groupId: string,
  subject:
    | { code: string; name: string; coGroupIds?: string[] }
    | undefined,
  groupsById: Map<string, ScheduleInput["classGroups"][number]>
): string {
  const group = groupsById.get(groupId);
  if (!group) return groupId;
  const coIds = (subject?.coGroupIds ?? []).filter((id) => id && id !== groupId);
  if (coIds.length > 0) {
    const names = [
      group.groupName,
      ...coIds.map(
        (id) => groupsById.get(id)?.groupName ?? id.replace(/^G_/, "")
      ),
    ];
    return names.join("-");
  }
  if (
    isJointTeachingSubject(subject) &&
    (group.parallelGroupIds?.length ?? 0) > 0
  ) {
    return formatClassGroupLabel(groupId, groupsById);
  }
  return group.groupName;
}

/** Merge contiguous same-lesson periods on one day into colspan blocks */
function buildDayBlocks(
  day: DayOfWeek,
  periods: number[],
  assignments: ScheduleResult["assignments"],
  subjectsById: Map<string, ScheduleInput["subjects"][number]>,
  roomsById: Map<string, ScheduleInput["rooms"][number]>,
  groupsById: Map<string, ScheduleInput["classGroups"][number]>,
  timeSlots: TimeSlot[]
): Array<GridBlock | { startPeriod: number; span: number; empty: true }> {
  const byPeriod = new Map<number, ScheduleResult["assignments"][number]>();
  for (const a of assignments) {
    if (a.timeSlot.day !== day) continue;
    byPeriod.set(a.timeSlot.period, a);
  }

  const out: Array<GridBlock | { startPeriod: number; span: number; empty: true }> = [];
  let i = 0;
  while (i < periods.length) {
    const period = periods[i]!;
    const head = byPeriod.get(period);
    if (!head) {
      out.push({ startPeriod: period, span: 1, empty: true });
      i += 1;
      continue;
    }
    let span = 1;
    while (i + span < periods.length) {
      const nextPeriod = periods[i + span]!;
      const prevPeriod = period + span - 1;
      if (!isClockContiguous(timeSlots, prevPeriod, nextPeriod)) break;
      const next = byPeriod.get(nextPeriod);
      if (
        !next ||
        next.subjectId !== head.subjectId ||
        next.roomId !== head.roomId ||
        next.classGroupId !== head.classGroupId
      ) {
        break;
      }
      span += 1;
    }
    const endPeriod = period + span - 1;
    const subject = subjectsById.get(head.subjectId);
    const room = roomsById.get(head.roomId);
    out.push({
      startPeriod: period,
      endPeriod,
      span,
      subjectId: head.subjectId,
      subjectCode: subject?.code ?? head.subjectId,
      roomName: room?.name ?? head.roomId,
      groupName: formatTeachingGroupsLabel(
        head.classGroupId,
        subject,
        groupsById
      ),
      timeRange: periodClockRange(timeSlots, period, endPeriod),
    });
    i += span;
  }
  return out;
}

/**
 * College official teacher form as Excel, arranged like the PDF export:
 * info card and subject table side by side, weekly grid with a line on every cell below.
 */
export function buildTeacherOfficialExcelAoA(
  result: ScheduleResult,
  input: ScheduleInput,
  teacherId: string,
  meta?: ExportMeta
): { aoa: unknown[][]; merges: SheetMerge[]; layout: SheetLayout } {
  const teacher = input.teachers.find((t) => t.id === teacherId);
  const teacherName = teacher?.name ?? teacherId;
  const institution =
    meta?.institutionName?.trim() || "วิทยาลัยเทคนิคบุรีรัมย์";
  const semester = meta?.semesterLabel?.trim() || "2/2569";

  const subjectsById = new Map(input.subjects.map((s) => [s.id, s]));
  const roomsById = new Map(input.rooms.map((r) => [r.id, r]));
  const groupsById = new Map(input.classGroups.map((g) => [g.id, g]));
  const periods = uniquePeriods(input.timeSlots);

  const teacherAssignments = result.assignments.filter(
    (a) => a.teacherId === teacherId
  );
  const assignedSubjectIds = new Set(
    teacherAssignments.map((a) => a.subjectId)
  );
  const teacherSubjects = input.subjects.filter(
    (s) =>
      s.assignedTeacherId === teacherId || assignedSubjectIds.has(s.id)
  );

  const sortedSubjects = [...teacherSubjects]
    .map((s) => ({
      subject: s,
      groupName: formatTeachingGroupsLabel(s.classGroupId, s, groupsById),
    }))
    .sort(
      (a, b) =>
        a.groupName.localeCompare(b.groupName, "th") ||
        a.subject.code.localeCompare(b.subject.code) ||
        a.subject.name.localeCompare(b.subject.name, "th")
    );

  let sumT = 0;
  let sumP = 0;
  let sumN = 0;
  let sumH = 0;

  const lunchAt = afternoonStartIndex(input.timeSlots, periods);
  const morningPeriods = periods.slice(0, lunchAt);
  const afternoonPeriods = periods.slice(lunchAt);
  const hasLunchColumn =
    afternoonPeriods.length > 0 && morningPeriods.length > 0;

  const gridHeader: string[] = ["วัน / เวลา", "07:30-08:15"];
  const periodHeader = (p: number) => {
    const slot = input.timeSlots.find((s) => s.period === p);
    return slot ? `${slot.startTime}-${slot.endTime}\n${p}` : `P${p}`;
  };
  for (const p of morningPeriods) gridHeader.push(periodHeader(p));
  if (hasLunchColumn)
    gridHeader.push(`พักเที่ยง\n${lunchRangeLabel(input.timeSlots)}`);
  for (const p of afternoonPeriods) gridHeader.push(periodHeader(p));

  // Subject table sits to the right of the 3-column info card, same columns the PDF uses.
  const COL_NUM = 3;
  const COL_CODE = 4;
  const COL_NAME = 5;
  const NAME_SPAN = 3;
  const COL_GROUP = 8;
  const COL_T = 9;
  const COL_P = 10;
  const COL_N = 11;
  const COL_H = 12;
  const SUBJECT_LAST = COL_H;

  const sheetCols = Math.max(gridHeader.length, SUBJECT_LAST + 1);
  const lastCol = sheetCols - 1;
  const blank = (): unknown[] => new Array(sheetCols).fill("");

  const morningStartCol = 2;
  const lunchCol = hasLunchColumn
    ? morningStartCol + morningPeriods.length
    : -1;
  const afternoonStartCol = hasLunchColumn
    ? lunchCol + 1
    : morningStartCol + morningPeriods.length;
  const periodCol = (period: number): number => {
    const mi = morningPeriods.indexOf(period);
    if (mi >= 0) return morningStartCol + mi;
    const ai = afternoonPeriods.indexOf(period);
    if (ai >= 0) return afternoonStartCol + ai;
    return morningStartCol;
  };

  const infoFields: Array<[string, string]> = [
    ["สถานศึกษา", institution],
    ["ภาคเรียน", semester],
    ["ชื่อ-สกุล", teacherName],
    ["แผนกวิชา", "เทคโนโลยีสารสนเทศ"],
    ["เอกสาร", "ตารางสอนรายสัปดาห์"],
    ["ภาระสอน", `${teacherLoadLabel(result, input, teacherId)} / สัปดาห์`],
  ];
  const infoLast = infoFields.length;
  const totalRow = 2 + sortedSubjects.length;
  const panelLast = Math.max(infoLast, totalRow);

  const panel: unknown[][] = [];
  for (let i = 0; i <= panelLast; i += 1) panel.push(blank());

  panel[0]![0] = "ข้อมูลอาจารย์ / เอกสาร";
  panel[0]![COL_NUM] =
    `รายวิชาที่สอน (${sortedSubjects.length} รายการ) · เรียงตามกลุ่มเรียน`;
  infoFields.forEach(([label, value], i) => {
    panel[i + 1]![0] = label;
    panel[i + 1]![1] = value;
  });

  const head = panel[1]!;
  head[COL_NUM] = "#";
  head[COL_CODE] = "รหัสวิชา";
  head[COL_NAME] = "ชื่อรายวิชา";
  head[COL_GROUP] = "กลุ่ม";
  head[COL_T] = "ท.";
  head[COL_P] = "ป.";
  head[COL_N] = "น.";
  head[COL_H] = "ช.";

  sortedSubjects.forEach(({ subject: s, groupName }, index) => {
    const hours = subjectHourSplit(s);
    sumT += hours.theory;
    sumP += hours.practice;
    sumN += hours.credit;
    sumH += hours.total;
    const row = panel[2 + index]!;
    row[COL_NUM] = index + 1;
    row[COL_CODE] = s.code;
    row[COL_NAME] = s.name;
    row[COL_GROUP] = groupName || "—";
    row[COL_T] = hours.theory;
    row[COL_P] = hours.practice;
    row[COL_N] = hours.credit;
    row[COL_H] = hours.total;
  });

  const total = panel[totalRow]!;
  total[COL_NUM] = "รวมทั้งหมด";
  total[COL_T] = sumT;
  total[COL_P] = sumP;
  total[COL_N] = sumN;
  total[COL_H] = sumH;

  const aoa: unknown[][] = [];
  const merges: SheetMerge[] = [];
  const bands: StyleBand[] = [];
  const rowHeights: Array<{ hpt?: number }> = [];
  const push = (row: unknown[], hpt: number) => {
    aoa.push(row);
    rowHeights.push({ hpt });
    return aoa.length - 1;
  };

  for (let i = 0; i <= panelLast; i += 1) {
    const isData = i >= 2 && i < totalRow;
    push(panel[i]!, i === 0 ? 34 : isData ? 38 : 28);
  }

  merges.push({ s: { r: 0, c: 0 }, e: { r: 0, c: 2 } });
  merges.push({ s: { r: 0, c: COL_NUM }, e: { r: 0, c: SUBJECT_LAST } });
  bands.push({ r0: 0, r1: 0, c0: 0, c1: 2, kind: "infoTitle" });
  bands.push({
    r0: 0,
    r1: 0,
    c0: COL_NUM,
    c1: SUBJECT_LAST,
    kind: "subjectTitle",
  });

  for (let r = 1; r <= infoLast; r += 1) {
    merges.push({ s: { r, c: 1 }, e: { r, c: 2 } });
    bands.push({ r0: r, r1: r, c0: 0, c1: 0, kind: "infoLabel" });
    bands.push({ r0: r, r1: r, c0: 1, c1: 2, kind: "infoValue" });
  }
  if (infoLast < panelLast) {
    merges.push({ s: { r: infoLast + 1, c: 0 }, e: { r: panelLast, c: 2 } });
    bands.push({
      r0: infoLast + 1,
      r1: panelLast,
      c0: 0,
      c1: 2,
      kind: "infoValue",
    });
  }

  const nameMerge = (r: number) => {
    merges.push({
      s: { r, c: COL_NAME },
      e: { r, c: COL_NAME + NAME_SPAN - 1 },
    });
  };
  nameMerge(1);
  bands.push({
    r0: 1,
    r1: 1,
    c0: COL_NUM,
    c1: SUBJECT_LAST,
    kind: "subjectHead",
  });
  if (sortedSubjects.length > 0) {
    for (let r = 2; r < totalRow; r += 1) nameMerge(r);
    bands.push({
      r0: 2,
      r1: totalRow - 1,
      c0: COL_NUM,
      c1: COL_NUM,
      kind: "subjectNum",
    });
    bands.push({
      r0: 2,
      r1: totalRow - 1,
      c0: COL_CODE,
      c1: COL_CODE,
      kind: "subjectCode",
    });
    bands.push({
      r0: 2,
      r1: totalRow - 1,
      c0: COL_NAME,
      c1: COL_GROUP,
      kind: "subjectText",
    });
    bands.push({
      r0: 2,
      r1: totalRow - 1,
      c0: COL_T,
      c1: COL_H,
      kind: "subjectNum",
    });
  }
  merges.push({ s: { r: totalRow, c: COL_NUM }, e: { r: totalRow, c: COL_GROUP } });
  bands.push({
    r0: totalRow,
    r1: totalRow,
    c0: COL_NUM,
    c1: COL_GROUP,
    kind: "totalLabel",
  });
  bands.push({
    r0: totalRow,
    r1: totalRow,
    c0: COL_T,
    c1: COL_H,
    kind: "subjectNum",
  });
  if (totalRow < panelLast) {
    merges.push({
      s: { r: totalRow + 1, c: COL_NUM },
      e: { r: panelLast, c: SUBJECT_LAST },
    });
    bands.push({
      r0: totalRow + 1,
      r1: panelLast,
      c0: COL_NUM,
      c1: SUBJECT_LAST,
      kind: "subjectText",
    });
  }

  push(blank(), 14);

  const header = blank();
  gridHeader.forEach((text, i) => {
    header[i] = text;
  });
  const headerRow = push(header, 44);
  const gridLast = gridHeader.length - 1;
  bands.push({
    r0: headerRow,
    r1: headerRow,
    c0: 0,
    c1: gridLast,
    kind: "gridHead",
  });

  for (const day of DAYS) {
    const row = blank();
    row[0] = DAY_TH[day];
    row[1] = "กิจกรรม\nหน้าเสาธง";
    const rowIndex = aoa.length;

    const fillBlocks = (blockPeriods: number[]) => {
      const blocks = buildDayBlocks(
        day,
        blockPeriods,
        teacherAssignments,
        subjectsById,
        roomsById,
        groupsById,
        input.timeSlots
      );
      let cursor = 0;
      for (const b of blocks) {
        const startPeriod = blockPeriods[cursor];
        if (startPeriod == null) break;
        const startCol = periodCol(startPeriod);
        if ("empty" in b) {
          row[startCol] = "";
          cursor += 1;
          continue;
        }
        // One short item per line so nothing has to wrap mid-phrase
        row[startCol] = [
          b.timeRange,
          `${b.span} ชม.`,
          b.subjectCode,
          b.roomName,
          b.groupName,
        ].join("\n");
        if (b.span > 1) {
          merges.push({
            s: { r: rowIndex, c: startCol },
            e: { r: rowIndex, c: startCol + b.span - 1 },
          });
        }
        cursor += b.span;
      }
    };

    fillBlocks(morningPeriods);
    fillBlocks(afternoonPeriods);
    push(row, 72);
    bands.push({ r0: rowIndex, r1: rowIndex, c0: 0, c1: 0, kind: "gridDay" });
    bands.push({ r0: rowIndex, r1: rowIndex, c0: 1, c1: 1, kind: "gridFlag" });
    bands.push({
      r0: rowIndex,
      r1: rowIndex,
      c0: 2,
      c1: gridLast,
      kind: "gridCell",
    });
  }

  const foot = blank();
  foot[0] = "เอกสารตารางสอนอาจารย์ · สร้างจากระบบ Hybrid AI & CSP";
  foot[COL_GROUP] = `คาบที่สอน ${teacherAssignments.length} คาบ / สัปดาห์`;
  const footRow = push(foot, 24);
  merges.push({ s: { r: footRow, c: 0 }, e: { r: footRow, c: COL_GROUP - 1 } });
  merges.push({ s: { r: footRow, c: COL_GROUP }, e: { r: footRow, c: lastCol } });
  bands.push({ r0: footRow, r1: footRow, c0: 0, c1: lastCol, kind: "footer" });

  const fitted = fitSheetToContent(
    aoa,
    merges,
    rowHeights.map((r) => r.hpt ?? 15),
    { uniformFrom: 2, minWch: 12, maxWch: 26 }
  );

  return {
    aoa,
    merges,
    layout: { cols: fitted.cols, rows: fitted.rows, bands, pageSetup: true },
  };
}

async function buildCollegeTeacherWorkbook(
  result: ScheduleResult,
  input: ScheduleInput,
  meta?: ExportMeta & {
    viewMode?: "teacher" | "room" | "classGroup" | "student" | "subject";
    entityId?: string;
  }
) {
  const XLSX = await loadXlsx();
  const workbook = XLSX.utils.book_new();

  let teachers = [...input.teachers];
  if (meta?.viewMode === "teacher" && meta.entityId) {
    const selected = teachers.find((t) => t.id === meta.entityId);
    if (selected) {
      teachers = [selected, ...teachers.filter((t) => t.id !== selected.id)];
    }
  }

  const usedNames = new Set<string>();
  for (const teacher of teachers) {
    const { aoa, merges, layout } = buildTeacherOfficialExcelAoA(
    result,
      input,
      teacher.id,
    meta
  );
    let sheetName = sanitizeSheetName(teacher.name, teacher.id);
    if (usedNames.has(sheetName)) {
      sheetName = sanitizeSheetName(`${teacher.name}-${teacher.id}`, teacher.id);
    }
    usedNames.add(sheetName);
  XLSX.utils.book_append_sheet(
    workbook,
      sheetFromAoA(XLSX, aoa, merges, layout),
      sheetName
    );
  }

  if (teachers.length === 0) {
    XLSX.utils.book_append_sheet(
      workbook,
      sheetFromAoA(XLSX, [["ไม่มีข้อมูลอาจารย์"]]),
      "Empty"
    );
  }

  return { workbook, XLSX };
}

/** Build official teacher timetable HTML (also used for PDF canvas export). */
export function buildTeacherOfficialHtml(
  result: ScheduleResult,
  input: ScheduleInput,
  teacherId: string,
  options?: PdfExportOptions
): { styles: string; body: string } {
  const teacher = input.teachers.find((t) => t.id === teacherId);
  const teacherName = teacher?.name ?? options?.entityLabel ?? teacherId;
  const institution =
    options?.institutionName?.trim() || "วิทยาลัยเทคนิคบุรีรัมย์";
  const semester = options?.semesterLabel?.trim() || "2/2569";

  const subjectsById = new Map(input.subjects.map((s) => [s.id, s]));
  const roomsById = new Map(input.rooms.map((r) => [r.id, r]));
  const groupsById = new Map(input.classGroups.map((g) => [g.id, g]));
  const periods = uniquePeriods(input.timeSlots);

  const teacherAssignments = result.assignments.filter(
    (a) => a.teacherId === teacherId
  );
  const assignedSubjectIds = new Set(
    teacherAssignments.map((a) => a.subjectId)
  );
  const teacherSubjects = input.subjects.filter(
    (s) =>
      s.assignedTeacherId === teacherId || assignedSubjectIds.has(s.id)
  );

  let sumT = 0;
  let sumP = 0;
  let sumN = 0;
  let sumH = 0;

  const sortedSubjects = [...teacherSubjects]
    .map((s) => {
      const groupName = formatTeachingGroupsLabel(
        s.classGroupId,
        s,
        groupsById
      );
      return { subject: s, groupName };
    })
    .sort(
      (a, b) =>
        a.groupName.localeCompare(b.groupName, "th") ||
        a.subject.code.localeCompare(b.subject.code) ||
        a.subject.name.localeCompare(b.subject.name, "th")
    );

  const subjectRows = sortedSubjects
    .map(({ subject: s, groupName }, index) => {
      const hours = subjectHourSplit(s);
      sumT += hours.theory;
      sumP += hours.practice;
      sumN += hours.credit;
      sumH += hours.total;
      return `<tr>
        <td class="num"><span class="cell cell-left">${index + 1}</span></td>
        <td class="code-cell"><span class="cell cell-left">${escapeHtml(s.code)}</span></td>
        <td class="name-cell"><span class="cell cell-left">${escapeHtml(s.name)}</span></td>
        <td class="group-cell"><span class="cell cell-left">${groupName ? escapeHtml(groupName) : "—"}</span></td>
        <td class="hours-cell"><span class="cell cell-center">${hours.theory}</span></td>
        <td class="hours-cell"><span class="cell cell-center">${hours.practice}</span></td>
        <td class="hours-cell"><span class="cell cell-center">${hours.credit}</span></td>
        <td class="hours-cell"><span class="cell cell-center">${hours.total}</span></td>
      </tr>`;
    })
    .join("");

  const lunchAt = afternoonStartIndex(input.timeSlots, periods);
  const morningPeriods = periods.slice(0, lunchAt);
  const afternoonPeriods = periods.slice(lunchAt);
  const hasLunchColumn = afternoonPeriods.length > 0 && morningPeriods.length > 0;
  const periodCount = Math.max(periods.length, 1);
  const columnCount = periodCount + (hasLunchColumn ? 1 : 0);
  /**
   * Target printable A4 landscape (297×210mm) with ~5mm print margins.
   * Aspect of usable area ≈ 287/200 so the fitted image fills the sheet
   * when teachers print one page.
   */
  const gridGapPx = 1;
  const gridCols = 2 + columnCount;
  const colDayPx = 100;
  const colFlagPx = 72;
  const colLunchPx = hasLunchColumn ? 76 : 0;
  const PRINT_ASPECT = (297 - 10) / (210 - 10); // usable W/H with 5mm margins
  const estHeightPx = 200 /*top*/ + 48 /*head*/ + 68 * 5 /*days*/ + 20 /*foot*/ + 12;
  const targetGridWidth = Math.round(estHeightPx * PRINT_ASPECT);
  const fixedTrackPx =
    colDayPx +
    colFlagPx +
    colLunchPx +
    gridGapPx * (gridCols - 1);
  const colPeriodPx = Math.max(
    96,
    Math.min(140, Math.floor((targetGridWidth - fixedTrackPx) / periodCount))
  );
  const gridWidthPx =
    colDayPx +
    colFlagPx +
    colPeriodPx * periodCount +
    colLunchPx +
    gridGapPx * (gridCols - 1);
  const rootWidthPx = gridWidthPx + 20;
  const trackTemplate = hasLunchColumn
    ? `${colDayPx}px ${colFlagPx}px repeat(${morningPeriods.length}, ${colPeriodPx}px) ${colLunchPx}px repeat(${afternoonPeriods.length}, ${colPeriodPx}px)`
    : `${colDayPx}px ${colFlagPx}px repeat(${periodCount}, ${colPeriodPx}px)`;
  const renderPeriodHeader = (p: number) => {
    const slot = input.timeSlots.find((s) => s.period === p);
    const range = slot ? `${slot.startTime}-${slot.endTime}` : `P${p}`;
    return `<div class="g-cell g-head">
        <div class="ptime">${escapeHtml(range)}</div>
        <div class="pnum">${p}</div>
      </div>`;
  };

  const lunchHeader = hasLunchColumn
    ? `<div class="g-cell g-head g-lunch">
        <div class="pnum">พักเที่ยง</div>
        <div class="ptime">${escapeHtml(lunchRangeLabel(input.timeSlots))}</div>
      </div>`
    : "";

  const periodHeaders =
    morningPeriods.map(renderPeriodHeader).join("") +
    lunchHeader +
    afternoonPeriods.map(renderPeriodHeader).join("");

  const renderBlocks = (
    blocks: ReturnType<typeof buildDayBlocks>
  ): string =>
    blocks
      .map((b) => {
        if ("empty" in b) {
          return `<div class="g-cell g-empty" style="grid-column: span 1"></div>`;
        }
        const spanClass =
          b.span >= 3 ? "span-wide" : b.span === 2 ? "span-mid" : "span-one";
        // Match sample hierarchy: when → bold code → room · group (full names OK).
        return `<div class="g-cell g-filled ${spanClass}" style="grid-column: span ${b.span}; background:#fff;">
          <div class="g-filled-inner">
            <div class="when">${escapeHtml(b.timeRange)} · ${b.span} ชม.</div>
            <div class="code">${escapeHtml(b.subjectCode)}</div>
            <div class="meta">${escapeHtml(b.roomName)} · ${escapeHtml(b.groupName)}</div>
          </div>
        </div>`;
      })
      .join("");

  const dayRows = DAYS.map((day) => {
    const morningBlocks = buildDayBlocks(
      day,
      morningPeriods,
      teacherAssignments,
      subjectsById,
      roomsById,
      groupsById,
      input.timeSlots
    );
    const afternoonBlocks = buildDayBlocks(
      day,
      afternoonPeriods,
      teacherAssignments,
      subjectsById,
      roomsById,
      groupsById,
      input.timeSlots
    );

    const lunchCell = hasLunchColumn
      ? `<div class="g-cell g-lunch-slot" aria-label="พักเที่ยง"></div>`
      : "";

    return `<div class="g-day">${DAY_TH[day]}</div>
      <div class="g-cell g-flag"><span class="flag-a">กิจกรรม</span><span class="flag-b">หน้าเสาธง</span></div>
      ${renderBlocks(morningBlocks)}${lunchCell}${renderBlocks(afternoonBlocks)}`;
  }).join("");

  const styles = `
  ${exportFontFaceCss()}
  * { box-sizing: border-box; }
  /* Do NOT set -webkit-text-fill-color here — html2canvas double-paints Thai glyphs. */
  .tt-root {
    color: #000;
    -webkit-font-smoothing: antialiased;
  }
  .tt-root * {
    color: #000;
    opacity: 1;
  }
  .tt-root {
    margin: 0;
    padding: 4px 6px 3px;
    font-family: ${EXPORT_FONT_STACK};
    background: #fff;
    width: ${rootWidthPx}px;
  }
  .top {
    display: grid;
    grid-template-columns: 280px 1fr;
    gap: 5px;
    margin-bottom: 5px;
    align-items: stretch;
    width: ${gridWidthPx}px;
  }
  .info {
    border: 1px solid #000;
    padding: 0;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    height: 100%;
    align-self: stretch;
    background: #fff;
  }
  .info-title {
    background: #fff;
    border-bottom: 1px solid #000;
    font-size: 15px;
    font-weight: 700;
    padding: 3px 7px;
    letter-spacing: 0.02em;
  }
  .info-body {
    padding: 4px 7px 5px;
    display: flex;
    flex-direction: column;
    gap: 1px;
    flex: 1 1 auto;
    justify-content: center;
    background: #fff;
  }
  .info .college {
    font-size: 18px;
    font-weight: 700;
    line-height: 1.25;
    margin-bottom: 1px;
  }
  .info-row {
    display: grid;
    grid-template-columns: 82px 1fr;
    gap: 4px;
    align-items: baseline;
    font-size: 14px;
    line-height: 1.25;
  }
  .info-row .label {
    font-size: 13px;
    font-weight: 700;
  }
  .info-row .value {
    font-weight: 700;
    font-size: 14px;
  }
  .subjects-panel {
    border: 1px solid #000;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    min-width: 0;
    background: #fff;
  }
  .subjects-title {
    background: #fff;
    border-bottom: 1px solid #000;
    padding: 3px 7px;
    font-size: 14px;
    font-weight: 700;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  .subjects-title .hint {
    font-size: 12px;
    font-weight: 700;
  }
  .subjects {
    border-collapse: collapse;
    border-spacing: 0;
    font-size: 13px;
    background: #fff;
    /* Overlap panel edge so outer line stays single */
    margin: -1px;
    width: calc(100% + 2px);
  }
  .subjects th, .subjects td {
    border: 1px solid #000;
    padding: 0;
    background: #fff;
    /* Do not use flex in cells — html2canvas clips Thai vowels/tone marks. */
    vertical-align: middle;
  }
  .subjects .cell {
    display: block;
    min-height: 28px;
    padding: 7px 6px 8px;
    line-height: 1.65;
    width: 100%;
    box-sizing: border-box;
  }
  .subjects .cell-left {
    text-align: left;
  }
  .subjects .cell-center {
    text-align: center;
  }
  .subjects thead th {
    background: #f3f3f3;
    font-weight: 700;
    font-size: 12px;
  }
  .subjects tbody tr:nth-child(even) td {
    background: #f7f7f7;
  }
  .subjects .num { width: 30px; font-weight: 700; }
  .subjects .code-cell {
    font-weight: 700;
    font-family: ${EXPORT_FONT_STACK};
    white-space: nowrap;
    width: 108px;
  }
  .subjects .name-cell {
    font-weight: 700;
  }
  .subjects .group-cell {
    white-space: nowrap;
    font-weight: 700;
    width: 78px;
  }
  .subjects .hours-cell {
    font-weight: 700;
  }
  .subjects tfoot td {
    font-weight: 700;
    background: #f3f3f3;
  }
  .sched-wrap {
    border: 1px solid #000;
    width: ${gridWidthPx}px;
    overflow: hidden;
    background: #000;
  }
  .sched {
    display: grid;
    grid-template-columns: ${trackTemplate};
    width: 100%;
    max-width: ${gridWidthPx}px;
    font-size: 16px;
    justify-items: stretch;
    align-items: stretch;
    background: #000;
    gap: ${gridGapPx}px;
  }
  .g-cell, .g-day, .g-corner, .g-flag-h {
    border: none;
    min-height: 68px;
    width: 100%;
    min-width: 0;
    background: #fff;
  }
  .g-corner, .g-flag-h, .g-head, .g-day, .g-flag {
    background: #fff;
    font-weight: 700;
    display: block;
    text-align: center;
    padding: 6px 4px;
    min-height: 46px;
  }
  .g-day {
    background: #fff;
    font-size: 16px;
    line-height: 1.4;
    min-height: 68px;
    padding-top: 18px;
  }
  .g-flag {
    background: #fff;
    font-size: 12px;
    font-weight: 700;
    line-height: 1.4;
    min-height: 68px;
    padding-top: 12px;
  }
  .g-flag .flag-a,
  .g-flag .flag-b {
    display: block;
    line-height: 1.55;
  }
  .g-corner { font-size: 12px; line-height: 1.5; }
  .g-flag-h { font-size: 11px; line-height: 1.45; }
  .g-head .ptime {
    font-size: 13px;
    font-weight: 700;
    white-space: nowrap;
    line-height: 1.4;
  }
  .g-head .pnum {
    margin-top: 0;
    font-size: 17px;
    font-weight: 700;
    line-height: 1.4;
  }
  .g-empty { background: #fff; }
  /* Header only: label พักเที่ยง clearly in one column */
  .g-lunch {
    background: #fff !important;
    font-weight: 700;
    display: block;
    text-align: center;
    padding: 10px 3px;
    min-height: 54px;
  }
  .g-lunch .pnum {
    margin-top: 0;
    font-size: 15px;
    font-weight: 700;
    line-height: 1.4;
  }
  .g-lunch .ptime {
    margin-top: 0;
    font-size: 12px;
    font-weight: 700;
    white-space: nowrap;
    line-height: 1.4;
  }
  /* Day cells under lunch: blank white slot */
  .g-lunch-slot {
    background: #fff !important;
    min-height: 68px;
  }
  /* Sample layout: when / bold code / room·group — block only (no flex for html2canvas). */
  .g-filled {
    display: block;
    text-align: center;
    min-height: 68px;
    min-width: 0;
    background: #fff;
    padding: 0;
  }
  .g-filled-inner {
    display: block;
    padding: 6px 5px 8px;
    text-align: center;
  }
  .g-filled .when {
    font-size: 13px;
    font-weight: 700;
    line-height: 1.4;
    margin: 0 0 1px;
    max-width: 100%;
  }
  .g-filled.span-wide .when { font-size: 14px; }
  .g-filled.span-one .when { font-size: 12px; }
  .g-filled .code {
    font-weight: 700;
    font-size: 22px;
    line-height: 1.4;
    max-width: 100%;
    white-space: nowrap;
    margin: 0 0 2px;
  }
  .g-filled.span-wide .code { font-size: 24px; }
  .g-filled.span-one .code { font-size: 18px; }
  .g-filled .meta {
    font-size: 13px;
    font-weight: 700;
    line-height: 1.4;
    max-width: 100%;
    margin: 0;
    white-space: normal;
    word-break: break-word;
  }
  .g-filled.span-wide .meta { font-size: 14px; }
  .g-filled.span-one .meta { font-size: 12px; }
  .footer {
    margin-top: 5px;
    width: ${gridWidthPx}px;
    font-size: 15px;
    font-weight: 700;
    display: flex;
    justify-content: space-between;
    gap: 10px;
  }`;

  const body = `
  <div class="tt-root">
    <div class="top">
      <div class="info">
        <div class="info-title">ข้อมูลอาจารย์ / เอกสาร</div>
        <div class="info-body">
          <div class="college">${escapeHtml(institution)}</div>
          <div class="info-row"><span class="label">ภาคเรียน</span><span class="value">${escapeHtml(semester)}</span></div>
          <div class="info-row"><span class="label">ชื่อ-สกุล</span><span class="value">${escapeHtml(teacherName)}</span></div>
          <div class="info-row"><span class="label">แผนกวิชา</span><span class="value">เทคโนโลยีสารสนเทศ</span></div>
          <div class="info-row"><span class="label">เอกสาร</span><span class="value">ตารางสอนรายสัปดาห์</span></div>
          <div class="info-row"><span class="label">ภาระสอน</span><span class="value">${escapeHtml(teacherLoadLabel(result, input, teacherId))} / สัปดาห์</span></div>
        </div>
      </div>
      <div class="subjects-panel">
        <div class="subjects-title">
          <span>รายวิชาที่สอน (${sortedSubjects.length} รายการ)</span>
          <span class="hint">เรียงตามกลุ่มเรียน</span>
        </div>
        <table class="subjects">
          <thead>
            <tr>
              <th><span class="cell cell-center">#</span></th>
              <th><span class="cell cell-center">รหัสวิชา</span></th>
              <th><span class="cell cell-center">ชื่อรายวิชา</span></th>
              <th><span class="cell cell-center">กลุ่ม</span></th>
              <th><span class="cell cell-center">ท.</span></th>
              <th><span class="cell cell-center">ป.</span></th>
              <th><span class="cell cell-center">น.</span></th>
              <th><span class="cell cell-center">ช.</span></th>
            </tr>
          </thead>
          <tbody>
            ${subjectRows || `<tr><td colspan="8"><span class="cell cell-center">ไม่มีรายวิชา</span></td></tr>`}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="4"><span class="cell cell-left">รวมทั้งหมด</span></td>
              <td class="hours-cell"><span class="cell cell-center">${sumT}</span></td>
              <td class="hours-cell"><span class="cell cell-center">${sumP}</span></td>
              <td class="hours-cell"><span class="cell cell-center">${sumN}</span></td>
              <td class="hours-cell"><span class="cell cell-center">${sumH}</span></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>

    <div class="sched-wrap">
      <div class="sched">
        <div class="g-corner">วัน / เวลา</div>
        <div class="g-flag-h">07:30-08:15</div>
        ${periodHeaders}
        ${dayRows}
      </div>
    </div>

    <div class="footer">
      <div>เอกสารตารางสอนอาจารย์ · สร้างจากระบบ Hybrid AI &amp; CSP</div>
      <div>คาบที่สอน ${teacherAssignments.length} คาบ / สัปดาห์</div>
    </div>
  </div>`;

  return { styles, body };
}

function openPrintWindow(styles: string, body: string): void {
  const win = window.open("", "_blank", "noopener,noreferrer,width=1280,height=900");
  if (!win) {
    throw new Error("Popup blocked — allow popups to export teacher timetable");
  }
  win.document.open();
  win.document.write(`<!DOCTYPE html><html lang="th"><head><meta charset="utf-8" />
<title>ตารางสอนอาจารย์</title>
<style>${styles}
@media print {
  @page { size: A4 landscape; margin: 5mm; }
  body { margin: 0; }
  .tt-root { width: 100% !important; }
}
</style></head><body>${body}
<script>
  (async function () {
    try {
      if (document.fonts && document.fonts.load) {
        await Promise.all([
          document.fonts.load('400 16px "TH SarabunPSK"'),
          document.fonts.load('700 16px "TH SarabunPSK"'),
        ]);
        await document.fonts.ready;
      }
    } catch (e) {}
    setTimeout(function () { window.focus(); window.print(); }, 200);
  })();
</script>
</body></html>`);
  win.document.close();
}

async function renderHtmlToPdf(
  styles: string,
  body: string,
  filename: string
): Promise<void> {
  const host = document.createElement("div");
  host.setAttribute("data-teacher-pdf-root", "1");
  // Keep opacity at 1 — faded capture often comes from capturing translucent hosts.
  host.style.cssText =
    "position:fixed;left:0;top:0;transform:translateX(-120vw);background:#fff;z-index:0;pointer-events:none;overflow:visible;";
  host.innerHTML = `<style>${styles}</style>${body}`;
  document.body.appendChild(host);

  const target = host.querySelector(".tt-root") as HTMLElement | null;
  if (!target) {
    host.remove();
    throw new Error("Timetable DOM missing");
  }
  const captureWidth = Math.ceil(
    Math.max(target.scrollWidth, target.offsetWidth, 1000)
  );
  host.style.width = `${captureWidth}px`;

  // Wait for TH SarabunPSK (Thai glyphs need a beat after DOM insert)
  await ensureExportFontsLoaded();
  await new Promise((r) => setTimeout(r, 160));

  try {
    const html2canvasMod = await import("html2canvas");
    const html2canvas = (html2canvasMod as { default?: typeof import("html2canvas").default })
      .default;
    if (!html2canvas) throw new Error("html2canvas failed to load");
    const { jsPDF } = await import("jspdf");

    const canvas = await Promise.race([
      html2canvas(target, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        backgroundColor: "#ffffff",
        logging: false,
        windowWidth: captureWidth,
        width: captureWidth,
        scrollX: 0,
        scrollY: 0,
        onclone: (doc) => {
          const root = doc.querySelector(
            "[data-teacher-pdf-root]"
          ) as HTMLElement | null;
          if (root) {
            root.style.transform = "none";
            root.style.left = "0";
            root.style.top = "0";
            root.style.opacity = "1";
            root.style.visibility = "visible";
          }
          const cloned = doc.querySelector(
            "[data-teacher-pdf-root] .tt-root"
          ) as HTMLElement | null;
          if (cloned) {
            cloned.style.fontFamily = EXPORT_FONT_STACK;
            cloned.style.color = "#000000";
            cloned.style.opacity = "1";
            // Avoid -webkit-text-fill-color — causes ghosted/doubled Thai strokes.
            cloned.querySelectorAll<HTMLElement>("*").forEach((el) => {
              if (el.classList.contains("g-lunch-slot")) return;
              el.style.color = "#000000";
              el.style.opacity = "1";
              el.style.removeProperty("-webkit-text-fill-color");
            });
          }
        },
      }),
      new Promise<never>((_, reject) =>
        setTimeout(
          () => reject(new Error("PDF canvas render timed out")),
          20000
        )
      ),
    ]);

    if (!canvas.width || !canvas.height) {
      throw new Error("Canvas render produced empty image");
    }

    // Exact ISO A4 landscape for classroom printers (297mm × 210mm).
    const doc = new jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4",
      compress: true,
    });
    const pageW = doc.internal.pageSize.getWidth(); // 297
    const pageH = doc.internal.pageSize.getHeight(); // 210
    // ~5mm keeps content inside typical printer non-printable edges.
    const margin = 5;
    const usableW = pageW - margin * 2;
    const usableH = pageH - margin * 2;

    // One page only: scale to fit inside printable area (contain).
    const scale = Math.min(usableW / canvas.width, usableH / canvas.height);
    const drawW = canvas.width * scale;
    const drawH = canvas.height * scale;
    const offsetX = margin + (usableW - drawW) / 2;
    const offsetY = margin + (usableH - drawH) / 2;

    // PNG keeps Thai strokes crisp (JPEG often washes gray/thin text).
    const img = canvas.toDataURL("image/png");
    doc.addImage(img, "PNG", offsetX, offsetY, drawW, drawH, undefined, "FAST");
    // Guard: never spill to a second sheet when printing.
    while (doc.getNumberOfPages() > 1) {
      doc.deletePage(doc.getNumberOfPages());
    }
    doc.save(filename);
  } finally {
    host.remove();
  }
}

/**
 * Generic weekly matrix HTML (room / class / student / overview).
 * Uses system Thai fonts so html2canvas keeps glyphs readable.
 */
export function buildGenericMatrixHtml(
  result: ScheduleResult,
  input: ScheduleInput,
  options?: PdfExportOptions
): { styles: string; body: string } {
  const institution =
    options?.institutionName?.trim() || "วิทยาลัยเทคนิคบุรีรัมย์";
  const semester = options?.semesterLabel?.trim() || "2/2569";
  const viewLabel = options?.viewLabel?.trim() || "ตารางสอนรายสัปดาห์";
  const entityLabel = options?.entityLabel?.trim() || "ทั้งหมด";
  const viewMode = options?.viewMode;
  const entityId = options?.entityId;

  const periods = uniquePeriods(input.timeSlots);

  const match = (a: ScheduleResult["assignments"][number]) => {
    if (!entityId || !viewMode) return true;
    if (viewMode === "room") return a.roomId === entityId;
    if (viewMode === "classGroup" || viewMode === "student") {
      return a.classGroupId === entityId;
    }
    if (viewMode === "teacher") return a.teacherId === entityId;
    if (viewMode === "subject") return a.subjectId === entityId;
    return true;
  };

  const mode: CellLabelMode =
    viewMode === "room"
      ? "room"
      : viewMode === "classGroup" || viewMode === "student"
        ? "classGroup"
        : viewMode === "teacher"
          ? "teacher"
          : viewMode === "subject"
            ? "full"
            : "full";

  const headerCells = periods
    .map((p) => {
      const slot = input.timeSlots.find((s) => s.period === p);
      const range = slot ? `${slot.startTime}-${slot.endTime}` : `P${p}`;
      return `<th><div class="ptime">${escapeHtml(range)}</div><div class="pnum">${p}</div></th>`;
    })
    .join("");

  const bodyRows = DAYS.map((day) => {
    const cells = periods
      .map((period) => {
        const ids = result.assignments
          .filter(
            (a) =>
              match(a) &&
              a.timeSlot.day === day &&
              a.timeSlot.period === period
          )
          .map((a) => a.id);
        const text = cellLabel(input, ids, result, mode);
        if (!text) return `<td class="empty"></td>`;
        const lines = text.split("  ||  ").map((line) => {
          const bits = line.split(" · ");
          const code = bits[0] ?? "";
          const rest = bits.slice(1).join(" · ");
          return `<div class="lesson"><div class="code">${escapeHtml(code)}</div>${
            rest
              ? `<div class="meta">${escapeHtml(rest)}</div>`
              : ""
          }</div>`;
        });
        return `<td class="filled">${lines.join("")}</td>`;
      })
      .join("");
    return `<tr><th class="day">${DAY_TH[day]}</th>${cells}</tr>`;
  }).join("");

  const assignmentCount = result.assignments.filter(match).length;

  const styles = `
  ${exportFontFaceCss()}
  * { box-sizing: border-box; }
  .tt-root {
    margin: 0;
    padding: 10px 12px;
    font-family: ${EXPORT_FONT_STACK};
    color: #000;
    background: #fff;
    width: 1400px;
    -webkit-font-smoothing: antialiased;
  }
  .tt-root * {
    color: #000;
    opacity: 1;
  }
  .hdr {
    border: 1px solid #000;
    padding: 8px 10px;
    margin-bottom: 8px;
  }
  .hdr .college { font-size: 20px; font-weight: 700; margin-bottom: 4px; }
  .hdr .row { font-size: 15px; font-weight: 700; margin-top: 2px; }
  .hdr .row b { font-weight: 700; }
  table.matrix {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    font-size: 14px;
  }
  table.matrix th, table.matrix td {
    border: 1px solid #000;
    padding: 5px 4px;
    vertical-align: top;
    background: #fff;
  }
  table.matrix thead th {
    text-align: center;
    font-weight: 700;
    background: #fff;
  }
  table.matrix .ptime { font-size: 12px; font-weight: 700; }
  table.matrix .pnum { font-size: 15px; font-weight: 700; margin-top: 1px; }
  table.matrix .day {
    width: 92px;
    text-align: center;
    vertical-align: middle;
    font-size: 15px;
    font-weight: 700;
  }
  table.matrix td.filled { min-height: 56px; }
  table.matrix td.empty { background: #fff; }
  .lesson { margin-bottom: 3px; }
  .lesson .code { font-weight: 700; font-size: 14px; }
  .lesson .meta { font-size: 12px; font-weight: 700; line-height: 1.2; margin-top: 1px; }
  .footer {
    margin-top: 6px;
    font-size: 12px;
    font-weight: 700;
    display: flex;
    justify-content: space-between;
  }`;

  const body = `
  <div class="tt-root">
    <div class="hdr">
      <div class="college">${escapeHtml(institution)}</div>
      <div class="row"><b>ภาคเรียน</b> · ${escapeHtml(semester)}</div>
      <div class="row"><b>มุมมอง</b> · ${escapeHtml(viewLabel)} · ${escapeHtml(entityLabel)}</div>
      <div class="row"><b>จำนวนคาบในมุมมองนี้</b> · ${assignmentCount} คาบ</div>
    </div>
    <table class="matrix">
      <thead>
        <tr>
          <th class="day">วัน / เวลา</th>
          ${headerCells}
        </tr>
      </thead>
      <tbody>
        ${bodyRows}
      </tbody>
    </table>
    <div class="footer">
      <div>เอกสารตารางสอน · Hybrid AI &amp; CSP</div>
      <div>seed ${escapeHtml(String(result.seed))}</div>
    </div>
  </div>`;

  return { styles, body };
}

/**
 * Native client-side PDF generation.
 * Teacher view → official college timetable form (HTML → canvas → PDF).
 * Other views → Thai-capable HTML matrix → canvas → PDF (multi-page).
 */
export async function handleExportPdf(
  result?: ScheduleResult,
  input?: ScheduleInput,
  options?: PdfExportOptions
): Promise<void> {
  assertBrowser();

  if (!result || !input) {
    if (typeof window.print === "function") window.print();
    return;
  }

  try {
    const filename =
      options?.filename?.trim() ||
      `Timetable_Schedule_${new Date().getFullYear()}.pdf`;

    const teacherId =
      options?.viewMode === "teacher"
        ? options.entityId || input.teachers[0]?.id
        : undefined;

    if (options?.viewMode === "teacher" && teacherId) {
      const { styles, body } = buildTeacherOfficialHtml(
        result,
        input,
        teacherId,
        options
      );
      try {
        await renderHtmlToPdf(styles, body, filename);
      } catch (err) {
        console.warn("Teacher PDF canvas export failed, opening print form", err);
        openPrintWindow(styles, body);
      }
      return;
    }

    const { styles, body } = buildGenericMatrixHtml(result, input, options);
    try {
      await renderHtmlToPdf(styles, body, filename);
    } catch (err) {
      console.warn("Matrix PDF canvas export failed, opening print form", err);
      openPrintWindow(styles, body);
    }
  } catch (err) {
    console.error("PDF export failed", err);
    throw err;
  }
}

/** Legacy print fallback kept for callers that only need browser print dialog */
export function handlePrintFallback(): void {
  if (typeof window === "undefined" || typeof window.print !== "function") {
    return;
  }
  window.print();
}
