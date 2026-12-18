import { z } from "zod";

const dayOfWeekSchema = z.enum(["MON", "TUE", "WED", "THU", "FRI"]);
const roomTypeSchema = z.enum(["THEORY", "LAB", "SPECIFIC"]);

/** Accepts "MON_P1" style ids or "HH:MM-HH:MM" range strings */
const timeSlotTokenSchema = z
  .string()
  .trim()
  .min(1)
  .refine(
    (value) =>
      /^(MON|TUE|WED|THU|FRI)_P([1-9]|1[0-2])$/.test(value) ||
      /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/.test(value),
    { message: "Time slot must be like MON_P1 or HH:MM-HH:MM" }
  );

const csvListSchema = z
  .union([z.string(), z.array(z.string())])
  .transform((value) => {
    if (Array.isArray(value)) {
      return value.map((item) => item.trim()).filter(Boolean);
    }
    if (!value.trim()) return [] as string[];
    return value
      .split(/[|;,]/)
      .map((item) => item.trim())
      .filter(Boolean);
  });

const positiveIntSchema = z.coerce.number().int().positive();
const nonNegativeIntSchema = z.coerce.number().int().nonnegative();

export const teacherRowSchema = z.object({
  id: z.string().trim().min(1, "Teacher id is required"),
  name: z.string().trim().min(1, "Teacher name is required"),
  maxHoursPerDay: z.coerce.number().int().positive().default(6),
  maxHoursPerWeek: positiveIntSchema,
  unavailableSlots: csvListSchema.pipe(z.array(timeSlotTokenSchema)).default([]),
});

export const subjectRowSchema = z.object({
  id: z.string().trim().min(1, "Subject id is required"),
  // Blank allowed — some load-sheet rows (e.g. Home Room) have no subject code
  code: z.string().trim().default(""),
  name: z.string().trim().min(1, "Subject name is required"),
  periodsPerWeek: positiveIntSchema,
  requiredRoomType: roomTypeSchema,
  assignedTeacherId: z.string().trim().min(1, "assignedTeacherId is required"),
  classGroupId: z.string().trim().min(1, "classGroupId is required"),
  coGroupIds: csvListSchema.default([]),
  lockedSlots: csvListSchema.pipe(z.array(timeSlotTokenSchema)).default([]),
});

export const roomRowSchema = z.object({
  id: z.string().trim().min(1, "Room id is required"),
  name: z.string().trim().min(1, "Room name is required"),
  type: roomTypeSchema,
  capacity: positiveIntSchema,
  unavailableSlots: csvListSchema.pipe(z.array(timeSlotTokenSchema)).default([]),
});

export const classGroupRowSchema = z.object({
  id: z.string().trim().min(1, "Class group id is required"),
  groupName: z.string().trim().min(1, "groupName is required"),
  studentCount: nonNegativeIntSchema,
  department: z.string().trim().min(1, "department is required"),
  parallelGroupIds: csvListSchema.default([]),
  unavailableSlots: csvListSchema.pipe(z.array(timeSlotTokenSchema)).default([]),
  maxPeriodsPerDay: z.coerce.number().int().positive().optional(),
});

export const timeSlotRowSchema = z.object({
  day: dayOfWeekSchema,
  period: z.coerce.number().int().min(1).max(12),
  startTime: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "startTime must be HH:MM"),
  endTime: z
    .string()
    .trim()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "endTime must be HH:MM"),
});

export const uploadBundleSchema = z.object({
  teachers: z.array(teacherRowSchema).min(1),
  subjects: z.array(subjectRowSchema).min(1),
  rooms: z.array(roomRowSchema).min(1),
  classGroups: z.array(classGroupRowSchema).min(1),
  timeSlots: z.array(timeSlotRowSchema).optional(),
});

export type TeacherRowInput = z.input<typeof teacherRowSchema>;
export type TeacherRow = z.output<typeof teacherRowSchema>;
export type SubjectRowInput = z.input<typeof subjectRowSchema>;
export type SubjectRow = z.output<typeof subjectRowSchema>;
export type RoomRowInput = z.input<typeof roomRowSchema>;
export type RoomRow = z.output<typeof roomRowSchema>;
export type ClassGroupRowInput = z.input<typeof classGroupRowSchema>;
export type ClassGroupRow = z.output<typeof classGroupRowSchema>;
export type TimeSlotRowInput = z.input<typeof timeSlotRowSchema>;
export type TimeSlotRow = z.output<typeof timeSlotRowSchema>;
export type UploadBundle = z.output<typeof uploadBundleSchema>;

export type RowValidationIssue = {
  rowIndex: number;
  field?: string;
  message: string;
  code: "duplicate_id" | "missing_field" | "invalid_format" | "capacity" | "teacher_capacity";
  /** "warning" never blocks schedule generation (e.g. room capacity). Default "error". */
  severity?: "error" | "warning";
  /** Offending value (duplicate id, etc.) for localized UI messages */
  value?: string;
  /** Local row index (0-based, same entity) that this row duplicates */
  refRow?: number;
  /** Extra interpolation params for localized UI messages */
  params?: Record<string, string | number>;
};

export function isBlockingIssue(issue: RowValidationIssue): boolean {
  return issue.severity !== "warning";
}

function isBlankValue(value: unknown): boolean {
  if (value == null) return true;
  if (typeof value === "string") return value.trim() === "";
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/**
 * Missing = the cell is empty / absent. Anything else Zod rejects is a format problem
 * (e.g. "abc" for a number, unknown room type, malformed time).
 */
export function classifyZodIssue(
  raw: unknown,
  issue: { path: PropertyKey[] }
): { field: string | undefined; code: "missing_field" | "invalid_format" } {
  const field = issue.path.map(String).join(".") || undefined;
  const top = issue.path.length ? String(issue.path[0]) : undefined;
  if (!top) return { field, code: "invalid_format" };
  const value =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>)[top] : undefined;
  return { field, code: isBlankValue(value) ? "missing_field" : "invalid_format" };
}

export type UniqueKeyFn = (parsed: Record<string, unknown>) => string | null;

/** Composite uniqueness for time slots: day+period (fallback day+startTime) */
export function timeSlotUniqueKey(parsed: Record<string, unknown>): string | null {
  const day = String(parsed.day ?? "").trim();
  if (!day) return null;
  if (parsed.period != null && String(parsed.period).trim() !== "") {
    return `${day}|P${parsed.period}`;
  }
  const start = String(parsed.startTime ?? "").trim();
  if (start) return `${day}|${start}`;
  return day;
}

/**
 * Validates a single entity row collection and reports duplicate ids.
 * Does not throw — returns parsed rows + issues for the preview grid.
 */
export function validateEntityRows<TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  rows: unknown[],
  idField: string = "id",
  uniqueKey?: UniqueKeyFn
): { data: z.output<TSchema>[]; issues: RowValidationIssue[] } {
  const data: z.output<TSchema>[] = [];
  const issues: RowValidationIssue[] = [];
  const seenIds = new Map<string, number>();

  rows.forEach((row, rowIndex) => {
    const result = schema.safeParse(row);

    if (!result.success) {
      for (const issue of result.error.issues) {
        const { field, code } = classifyZodIssue(row, issue);

        issues.push({
          rowIndex,
          field,
          message: issue.message,
          code,
        });
      }
    }

    // Duplicate detection also covers rows that failed other checks (id still counts)
    const parsed = (result.success
      ? result.data
      : row && typeof row === "object"
        ? row
        : {}) as Record<string, unknown>;
    const key =
      uniqueKey?.(parsed) ??
      (parsed[idField] != null && String(parsed[idField]).trim() !== ""
        ? String(parsed[idField])
        : "");

    const dupField =
      uniqueKey && key.includes("|")
        ? key.includes("|P")
          ? "period"
          : "startTime"
        : idField;

    if (key && seenIds.has(key)) {
      issues.push({
        rowIndex,
        field: dupField,
        message: `Duplicate ${dupField === "id" ? "id" : "time slot"} "${key}" (also at row ${seenIds.get(key)})`,
        code: "duplicate_id",
        value: key.replace("|", " "),
        refRow: seenIds.get(key),
      });
    } else if (key) {
      seenIds.set(key, rowIndex);
    }

    if (result.success) data.push(result.data);
  });

  return { data, issues };
}
