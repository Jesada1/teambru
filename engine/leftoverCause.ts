import type { FeasibilityReport } from "./feasibility";
import type { ScheduleAssignment, ScheduleInput } from "../types/schedule";

/**
 * One-line reason a subject did not receive every required period.
 * Uses the pre-solve capacity report, so the cause names a real bottleneck.
 */

export type LeftoverCauseCode =
  | "ROOM_PINNED"
  | "TEACHER"
  | "GROUP"
  | "ROOM_TYPE"
  | "LOCK"
  | "SEARCH";

export type LeftoverSubject = {
  subjectId: string;
  code: string;
  name: string;
  placed: number;
  required: number;
  roomType: string;
  cause: LeftoverCauseCode;
  params: Record<string, string | number>;
};

export function explainLeftovers(
  input: ScheduleInput,
  assignments: ScheduleAssignment[],
  report: FeasibilityReport
): LeftoverSubject[] {
  const placedBySubject = new Map<string, number>();
  for (const assignment of assignments) {
    placedBySubject.set(
      assignment.subjectId,
      (placedBySubject.get(assignment.subjectId) ?? 0) + 1
    );
  }

  const roomById = new Map(report.byRoom.map((r) => [r.roomId, r]));
  const teacherById = new Map(report.byTeacher.map((t) => [t.teacherId, t]));
  const groupById = new Map(report.byGroup.map((g) => [g.groupId, g]));
  const typeByName = new Map(report.byRoomType.map((t) => [t.type, t]));
  const rooms = new Map(input.rooms.map((r) => [r.id, r]));
  const teachers = new Map(input.teachers.map((t) => [t.id, t]));
  const groups = new Map(input.classGroups.map((g) => [g.id, g]));

  const leftovers: LeftoverSubject[] = [];
  for (const subject of input.subjects) {
    const placed = placedBySubject.get(subject.id) ?? 0;
    if (placed >= subject.periodsPerWeek) continue;

    const room = subject.preferredRoomId
      ? roomById.get(subject.preferredRoomId)
      : undefined;
    const teacher = teacherById.get(subject.assignedTeacherId);
    const group = groupById.get(subject.classGroupId);
    const roomType = typeByName.get(subject.requiredRoomType);
    const locked = subject.lockedSlots?.length ?? 0;

    let cause: LeftoverCauseCode = "SEARCH";
    let params: Record<string, string | number> = {};
    if (room && room.pinnedDemand > room.available) {
      cause = "ROOM_PINNED";
      params = { room: room.name, shortfall: room.shortfall };
    } else if (teacher && teacher.shortfall > 0) {
      cause = "TEACHER";
      params = { teacher: teacher.name, shortfall: teacher.shortfall };
    } else if (group && (group.shortfall > 0 || (group.demand > 0 && group.demand >= group.available))) {
      cause = "GROUP";
      params = { group: group.name };
    } else if (roomType && roomType.shortfall > 0) {
      cause = "ROOM_TYPE";
      params = { type: roomType.type, shortfall: roomType.shortfall };
    } else if (locked > 0 && placed < Math.min(locked, subject.periodsPerWeek)) {
      cause = "LOCK";
      params = { locked };
    }

    leftovers.push({
      subjectId: subject.id,
      code: subject.code,
      name: subject.name,
      placed,
      required: subject.periodsPerWeek,
      roomType: subject.requiredRoomType,
      cause,
      params: {
        ...params,
        roomName: rooms.get(subject.preferredRoomId ?? "")?.name ?? "",
        teacherName: teachers.get(subject.assignedTeacherId)?.name ?? "",
        groupName: groups.get(subject.classGroupId)?.groupName ?? "",
      },
    });
  }
  return leftovers;
}
