/**
 * Parse รายวิชา.xlsx and solve; print unplaced subjects.
 * Run: npx tsx scripts/smoke-excel-solve.ts
 */
import fs from "fs";
import path from "path";
import { parseTeachingLoadExcel } from "../lib/parseTeachingLoadExcel";
import { generateDefaultTimeSlots } from "../lib/mockData";
import { solveSchedule } from "../engine/solver";
import type {
  ClassGroup,
  Room,
  ScheduleInput,
  Subject,
  Teacher,
  TimeSlotId,
} from "../types/schedule";

async function main() {
  const bytes = fs.readFileSync(path.join(__dirname, "_rayavicha.xlsx"));
  const ab = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  );
  const { rows } = await parseTeachingLoadExcel(ab);

  const teachers: Teacher[] = rows
    .filter((r) => r.entity === "teacher")
    .map((r) => ({
      id: String(r.id),
      name: String(r.name),
      maxHoursPerDay: Number(r.maxHoursPerDay),
      maxHoursPerWeek: Number(r.maxHoursPerWeek),
      unavailableSlots: String(r.unavailableSlots || "")
        .split("|")
        .filter(Boolean) as TimeSlotId[],
    }));

  const subjects: Subject[] = rows
    .filter((r) => r.entity === "subject")
    .map((r) => ({
      id: String(r.id),
      code: String(r.code || ""),
      name: String(r.name),
      periodsPerWeek: Number(r.periodsPerWeek),
      requiredRoomType: r.requiredRoomType as Subject["requiredRoomType"],
      assignedTeacherId: String(r.assignedTeacherId),
      classGroupId: String(r.classGroupId),
      coGroupIds: String(r.coGroupIds || "")
        .split("|")
        .filter(Boolean),
      lockedSlots: String(r.lockedSlots || "")
        .split("|")
        .filter(Boolean) as TimeSlotId[],
    }));

  const rooms: Room[] = rows
    .filter((r) => r.entity === "room")
    .map((r) => ({
      id: String(r.id),
      name: String(r.name),
      type: r.type as Room["type"],
      capacity: Number(r.capacity),
      unavailableSlots: [],
    }));

  const classGroups: ClassGroup[] = rows
    .filter((r) => r.entity === "classGroup")
    .map((r) => ({
      id: String(r.id),
      groupName: String(r.groupName),
      studentCount: Number(r.studentCount),
      department: String(r.department || "IT"),
      parallelGroupIds: String(r.parallelGroupIds || "")
        .split("|")
        .filter(Boolean),
      unavailableSlots: [],
    }));

  const input: ScheduleInput = {
    teachers,
    subjects,
    rooms,
    classGroups,
    timeSlots: generateDefaultTimeSlots(),
  };

  const demand = subjects.reduce((n, s) => n + s.periodsPerWeek, 0);
  const result = solveSchedule(input, 42);
  const placed = new Map<string, number>();
  for (const a of result.assignments) {
    placed.set(a.subjectId, (placed.get(a.subjectId) || 0) + 1);
  }

  const unplaced = subjects
    .map((s) => ({
      code: s.code || "(blank)",
      name: s.name,
      need: s.periodsPerWeek,
      got: placed.get(s.id) || 0,
      teacher: s.assignedTeacherId,
      group: s.classGroupId,
      locked: s.lockedSlots,
      room: s.requiredRoomType,
    }))
    .filter((s) => s.got < s.need)
    .sort((a, b) => b.need - b.got - (a.need - a.got));

  console.log(
    JSON.stringify(
      {
        demand,
        placed: result.assignments.length,
        completion: result.completionRate,
        isPartial: result.isPartial,
        soft: result.softPenaltyScore,
        ms: result.solveTimeMs,
        unplacedCount: unplaced.length,
        unplaced,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
