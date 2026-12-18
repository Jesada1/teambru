import type { ConflictReport, ConstraintCode } from "../../types/schedule";
import type {
  ConstraintContext,
  HardConstraintRule,
  RuleEvaluationResult,
} from "./types";

function slotKey(day: string, period: number): string {
  return `${day}_P${period}`;
}

function makeConflict(
  code: ConstraintCode,
  message: string,
  assignmentIds: string[],
  entityIds?: ConflictReport["entityIds"]
): ConflictReport {
  return {
    id: `${code}:${assignmentIds.slice().sort().join("+")}`,
    code,
    severity: "HARD",
    message,
    assignmentIds,
    entityIds,
    penalty: 0,
  };
}

function emptyHardResult(conflicts: ConflictReport[]): RuleEvaluationResult {
  return {
    satisfied: conflicts.length === 0,
    conflicts,
    penalty: 0,
  };
}

/** H1 — Teacher cannot teach more than one class in the same time slot */
export class TeacherOverlapRule implements HardConstraintRule {
  readonly code = "H1" as const;
  readonly name = "Teacher Overlap";
  readonly description = "ครูห้ามสอนซ้อนคาบ";
  readonly severity = "HARD" as const;

  evaluate(context: ConstraintContext): RuleEvaluationResult {
    const byTeacherSlot = new Map<string, string[]>();

    for (const a of context.assignments) {
      const key = `${a.teacherId}|${slotKey(a.timeSlot.day, a.timeSlot.period)}`;
      const list = byTeacherSlot.get(key) ?? [];
      list.push(a.id);
      byTeacherSlot.set(key, list);
    }

    const conflicts: ConflictReport[] = [];
    for (const [key, ids] of byTeacherSlot) {
      if (ids.length < 2) continue;
      const teacherId = key.split("|")[0];
      const teacher = context.teachersById.get(teacherId);
      conflicts.push(
        makeConflict(
          "H1",
          `Teacher "${teacher?.name ?? teacherId}" has overlapping assignments`,
          ids,
          { teacherId }
        )
      );
    }

    return emptyHardResult(conflicts);
  }
}

/** H2 — Room cannot host more than one class in the same time slot */
export class RoomOverlapRule implements HardConstraintRule {
  readonly code = "H2" as const;
  readonly name = "Room Overlap";
  readonly description = "ห้องเรียนห้ามใช้ซ้ำเวลาเดียวกัน";
  readonly severity = "HARD" as const;

  evaluate(context: ConstraintContext): RuleEvaluationResult {
    const byRoomSlot = new Map<string, string[]>();

    for (const a of context.assignments) {
      const key = `${a.roomId}|${slotKey(a.timeSlot.day, a.timeSlot.period)}`;
      const list = byRoomSlot.get(key) ?? [];
      list.push(a.id);
      byRoomSlot.set(key, list);
    }

    const conflicts: ConflictReport[] = [];
    for (const [key, ids] of byRoomSlot) {
      if (ids.length < 2) continue;
      const roomId = key.split("|")[0];
      const room = context.roomsById.get(roomId);
      conflicts.push(
        makeConflict(
          "H2",
          `Room "${room?.name ?? roomId}" is double-booked`,
          ids,
          { roomId }
        )
      );
    }

    return emptyHardResult(conflicts);
  }
}

/**
 * H3 — Class group (and its parallel groups) cannot attend
 * more than one class in the same time slot
 */
export class ClassGroupOverlapRule implements HardConstraintRule {
  readonly code = "H3" as const;
  readonly name = "ClassGroup Overlap";
  readonly description = "กลุ่มเรียนห้ามมีเรียนซ้อนกัน";
  readonly severity = "HARD" as const;

  evaluate(context: ConstraintContext): RuleEvaluationResult {
    const conflicts: ConflictReport[] = [];
    const byGroupSlot = new Map<string, typeof context.assignments>();

    for (const a of context.assignments) {
      const key = `${a.classGroupId}|${slotKey(a.timeSlot.day, a.timeSlot.period)}`;
      const list = byGroupSlot.get(key) ?? [];
      list.push(a);
      byGroupSlot.set(key, list);
    }

    for (const [key, list] of byGroupSlot) {
      if (list.length < 2) continue;
      const classGroupId = key.split("|")[0];
      const group = context.classGroupsById.get(classGroupId);
      conflicts.push(
        makeConflict(
          "H3",
          `Class group "${group?.groupName ?? classGroupId}" has overlapping classes`,
          list.map((a) => a.id),
          { classGroupId }
        )
      );
    }

    // Parallel groups must not share a time slot (bidirectional adjacency)
    const reported = new Set<string>();
    const peersOf = new Map<string, Set<string>>();
    for (const group of context.classGroupsById.values()) {
      for (const peerId of group.parallelGroupIds) {
        if (!peersOf.has(group.id)) peersOf.set(group.id, new Set());
        if (!peersOf.has(peerId)) peersOf.set(peerId, new Set());
        peersOf.get(group.id)!.add(peerId);
        peersOf.get(peerId)!.add(group.id);
      }
    }

    for (const a of context.assignments) {
      const peers = peersOf.get(a.classGroupId);
      if (!peers?.size) continue;
      const group = context.classGroupsById.get(a.classGroupId);
      const aKey = slotKey(a.timeSlot.day, a.timeSlot.period);
      for (const parallelId of peers) {
        const peerAssignments = context.assignments.filter(
          (b) =>
            b.classGroupId === parallelId &&
            slotKey(b.timeSlot.day, b.timeSlot.period) === aKey
        );
        for (const peer of peerAssignments) {
          const pairKey = [a.id, peer.id].sort().join("|");
          if (reported.has(pairKey)) continue;
          reported.add(pairKey);
          conflicts.push(
            makeConflict(
              "H3",
              `Parallel groups "${group?.groupName ?? a.classGroupId}" and "${
                context.classGroupsById.get(parallelId)?.groupName ?? parallelId
              }" overlap`,
              [a.id, peer.id],
              { classGroupId: a.classGroupId }
            )
          );
        }
      }
    }

    // Joint lessons (coGroupIds) occupy peer groups for that slot
    for (const a of context.assignments) {
      const subject = context.subjectsById.get(a.subjectId);
      const coIds = subject?.coGroupIds ?? [];
      if (!coIds.length) continue;
      const aKey = slotKey(a.timeSlot.day, a.timeSlot.period);
      for (const coId of coIds) {
        if (coId === a.classGroupId) continue;
        const peerAssignments = context.assignments.filter(
          (b) =>
            b.id !== a.id &&
            slotKey(b.timeSlot.day, b.timeSlot.period) === aKey &&
            (b.classGroupId === coId ||
              (context.subjectsById.get(b.subjectId)?.coGroupIds ?? []).includes(
                a.classGroupId
              ))
        );
        for (const peer of peerAssignments) {
          const pairKey = [a.id, peer.id].sort().join("|");
          if (reported.has(pairKey)) continue;
          reported.add(pairKey);
          conflicts.push(
            makeConflict(
              "H3",
              `Joint group "${
                context.classGroupsById.get(coId)?.groupName ?? coId
              }" is occupied by overlapping classes`,
              [a.id, peer.id],
              { classGroupId: coId }
            )
          );
        }
      }
    }

    return emptyHardResult(conflicts);
  }
}

/** H4 — Room capacity must fit session headcount (incl. joint coGroups). */
export class RoomCapacityRule implements HardConstraintRule {
  readonly code = "H4" as const;
  readonly name = "Room Capacity";
  readonly description = "ขนาดห้องต้องรองรับจำนวนนักเรียน";
  readonly severity = "HARD" as const;

  evaluate(context: ConstraintContext): RuleEvaluationResult {
    const conflicts: ConflictReport[] = [];

    for (const a of context.assignments) {
      const room = context.roomsById.get(a.roomId);
      const group = context.classGroupsById.get(a.classGroupId);
      if (!room || !group) continue;

      const subject = context.subjectsById.get(a.subjectId);
      let students = group.studentCount;
      for (const coId of subject?.coGroupIds ?? []) {
        if (coId === group.id) continue;
        students += context.classGroupsById.get(coId)?.studentCount ?? 0;
      }

      if (students > room.capacity) {
        conflicts.push(
          makeConflict(
            "H4",
            `Room "${room.name}" capacity ${room.capacity} < session size ${students} (group "${group.groupName}")`,
            [a.id],
            { roomId: room.id, classGroupId: group.id }
          )
        );
      }
    }

    return emptyHardResult(conflicts);
  }
}

/**
 * H5 — Subject required room type must match the assigned room
 * (LAB / SPECIFIC courses cannot be placed in THEORY rooms).
 * Exception: joint THEORY sessions (coGroups) may use a SPECIFIC hall.
 */
export class SpecialRoomRequirementRule implements HardConstraintRule {
  readonly code = "H5" as const;
  readonly name = "Special Room Requirement";
  readonly description = "วิชาปฏิบัติ/แล็บต้องใช้ห้องเฉพาะ";
  readonly severity = "HARD" as const;

  evaluate(context: ConstraintContext): RuleEvaluationResult {
    const conflicts: ConflictReport[] = [];

    for (const a of context.assignments) {
      const subject = context.subjectsById.get(a.subjectId);
      const room = context.roomsById.get(a.roomId);
      if (!subject || !room) continue;

      if (subject.requiredRoomType === room.type) continue;
      const jointAllowsSpecificHall =
        subject.requiredRoomType === "THEORY" &&
        room.type === "SPECIFIC" &&
        (subject.coGroupIds?.length ?? 0) > 0;
      if (jointAllowsSpecificHall) continue;

      conflicts.push(
        makeConflict(
          "H5",
          `Subject "${subject.name}" requires ${subject.requiredRoomType} but room "${room.name}" is ${room.type}`,
          [a.id],
          { subjectId: subject.id, roomId: room.id }
        )
      );
    }

    return emptyHardResult(conflicts);
  }
}

/**
 * H6 — Teacher must not be scheduled in any `unavailableSlots` entry.
 * Strict hard constraint (0 tolerance).
 */
export class TeacherUnavailableRule implements HardConstraintRule {
  readonly code = "H6" as const;
  readonly name = "Teacher Unavailable Slot";
  readonly description = "ห้ามจัดคาบในช่วงเวลาที่ครูไม่สะดวก";
  readonly severity = "HARD" as const;

  evaluate(context: ConstraintContext): RuleEvaluationResult {
    const conflicts: ConflictReport[] = [];

    for (const a of context.assignments) {
      const teacher = context.teachersById.get(a.teacherId);
      if (!teacher) continue;
      const key = slotKey(a.timeSlot.day, a.timeSlot.period);
      if (!(teacher.unavailableSlots as string[]).includes(key)) continue;

      conflicts.push(
        makeConflict(
          "H6",
          `Teacher "${teacher.name}" is unavailable at ${key}`,
          [a.id],
          { teacherId: teacher.id }
        )
      );
    }

    return emptyHardResult(conflicts);
  }
}

/**
 * H7 — Teacher must not exceed `maxHoursPerDay` on any weekday.
 * Strict hard constraint (0 tolerance).
 */
export class TeacherMaxHoursPerDayRule implements HardConstraintRule {
  readonly code = "H7" as const;
  readonly name = "Teacher Max Hours Per Day";
  readonly description = "ห้ามสอนเกินชั่วโมงสูงสุดต่อวัน";
  readonly severity = "HARD" as const;

  evaluate(context: ConstraintContext): RuleEvaluationResult {
    const conflicts: ConflictReport[] = [];
    const byTeacherDay = new Map<string, string[]>();

    for (const a of context.assignments) {
      const key = `${a.teacherId}|${a.timeSlot.day}`;
      const list = byTeacherDay.get(key) ?? [];
      list.push(a.id);
      byTeacherDay.set(key, list);
    }

    for (const [key, ids] of byTeacherDay) {
      const [teacherId, day] = key.split("|");
      const teacher = context.teachersById.get(teacherId!);
      if (!teacher) continue;
      if (ids.length <= teacher.maxHoursPerDay) continue;

      conflicts.push(
        makeConflict(
          "H7",
          `Teacher "${teacher.name}" exceeds maxHoursPerDay (${teacher.maxHoursPerDay}) on ${day} with ${ids.length} periods`,
          ids,
          { teacherId: teacher.id }
        )
      );
    }

    return emptyHardResult(conflicts);
  }
}

/**
 * H8 — Teacher must not exceed `maxHoursPerWeek` across the whole timetable.
 * Strict hard constraint (0 tolerance).
 */
export class TeacherMaxHoursPerWeekRule implements HardConstraintRule {
  readonly code = "H8" as const;
  readonly name = "Teacher Max Hours Per Week";
  readonly description = "ห้ามสอนเกินชั่วโมงสูงสุดต่อสัปดาห์";
  readonly severity = "HARD" as const;

  evaluate(context: ConstraintContext): RuleEvaluationResult {
    const conflicts: ConflictReport[] = [];
    const byTeacher = new Map<string, string[]>();

    for (const a of context.assignments) {
      const list = byTeacher.get(a.teacherId) ?? [];
      list.push(a.id);
      byTeacher.set(a.teacherId, list);
    }

    for (const [teacherId, ids] of byTeacher) {
      const teacher = context.teachersById.get(teacherId);
      if (!teacher) continue;
      if (ids.length <= teacher.maxHoursPerWeek) continue;

      conflicts.push(
        makeConflict(
          "H8",
          `Teacher "${teacher.name}" exceeds maxHoursPerWeek (${teacher.maxHoursPerWeek}) with ${ids.length} periods`,
          ids,
          { teacherId: teacher.id }
        )
      );
    }

    return emptyHardResult(conflicts);
  }
}

/**
 * H9 — Class group must not be scheduled in any `unavailableSlots` entry.
 */
export class ClassGroupUnavailableRule implements HardConstraintRule {
  readonly code = "H9" as const;
  readonly name = "Class Group Unavailable Slot";
  readonly description = "ห้ามจัดคาบในช่วงที่กลุ่มเรียนไม่ว่าง";
  readonly severity = "HARD" as const;

  evaluate(context: ConstraintContext): RuleEvaluationResult {
    const conflicts: ConflictReport[] = [];

    for (const a of context.assignments) {
      const group = context.classGroupsById.get(a.classGroupId);
      if (!group) continue;
      const unavailable = (group.unavailableSlots ?? []) as string[];
      if (!unavailable.length) continue;
      const key = slotKey(a.timeSlot.day, a.timeSlot.period);
      if (!unavailable.includes(key)) continue;

      conflicts.push(
        makeConflict(
          "H9",
          `Class group "${group.groupName}" is unavailable at ${key}`,
          [a.id],
          { classGroupId: group.id, subjectId: a.subjectId }
        )
      );
    }

    return emptyHardResult(conflicts);
  }
}

/**
 * H10 — Room must not be used in any `unavailableSlots` entry.
 */
export class RoomUnavailableRule implements HardConstraintRule {
  readonly code = "H10" as const;
  readonly name = "Room Unavailable Slot";
  readonly description = "ห้ามใช้ห้องในช่วงที่ห้องไม่ว่าง";
  readonly severity = "HARD" as const;

  evaluate(context: ConstraintContext): RuleEvaluationResult {
    const conflicts: ConflictReport[] = [];

    for (const a of context.assignments) {
      const room = context.roomsById.get(a.roomId);
      if (!room) continue;
      const unavailable = (room.unavailableSlots ?? []) as string[];
      if (!unavailable.length) continue;
      const key = slotKey(a.timeSlot.day, a.timeSlot.period);
      if (!unavailable.includes(key)) continue;

      conflicts.push(
        makeConflict(
          "H10",
          `Room "${room.name}" is unavailable at ${key}`,
          [a.id],
          { roomId: room.id, subjectId: a.subjectId }
        )
      );
    }

    return emptyHardResult(conflicts);
  }
}

/**
 * H11 — Subjects with lockedSlots may only occupy those slots;
 * reserved locked slots cannot be taken by other subjects.
 */
export class SubjectLockedSlotRule implements HardConstraintRule {
  readonly code = "H11" as const;
  readonly name = "Subject Locked Slot";
  readonly description = "วิชาที่ล็อกคาบต้องอยู่เฉพาะช่วงที่กำหนด และห้ามวิชาอื่นทับ";
  readonly severity = "HARD" as const;

  evaluate(context: ConstraintContext): RuleEvaluationResult {
    const conflicts: ConflictReport[] = [];
    const reservedOwners = new Map<string, Set<string>>();

    for (const subject of context.subjectsById.values()) {
      const locked = (subject.lockedSlots ?? []) as string[];
      for (const slot of locked) {
        const owners = reservedOwners.get(slot) ?? new Set<string>();
        owners.add(subject.id);
        reservedOwners.set(slot, owners);
      }
    }

    for (const a of context.assignments) {
      const subject = context.subjectsById.get(a.subjectId);
      if (!subject) continue;
      const key = slotKey(a.timeSlot.day, a.timeSlot.period);
      const locked = (subject.lockedSlots ?? []) as string[];

      if (locked.length > 0 && !locked.includes(key)) {
        conflicts.push(
          makeConflict(
            "H11",
            `Subject "${subject.code}" must stay in locked slots (${locked.join(", ")}), got ${key}`,
            [a.id],
            { subjectId: subject.id, classGroupId: a.classGroupId }
          )
        );
      }

      const owners = reservedOwners.get(key);
      if (owners && owners.size > 0 && !owners.has(a.subjectId)) {
        conflicts.push(
          makeConflict(
            "H11",
            `Slot ${key} is reserved for locked subject(s) and cannot host "${subject.code}"`,
            [a.id],
            { subjectId: subject.id }
          )
        );
      }
    }

    return emptyHardResult(conflicts);
  }
}

/**
 * H12 — Column ช hours form ONE same-day block: consecutive period
 * numbers, same room, not split across days. No lunch teaching slot;
 * P4→P5 may continue after พักเที่ยง (เว้นไปบ่ายได้).
 */
export class ContiguousSubjectBlockRule implements HardConstraintRule {
  readonly code = "H12" as const;
  readonly name = "Contiguous Subject Block";
  readonly description =
    "ชั่วโมงช. ต้องสอนติดกันวันเดียว (เว้นพักเที่ยงแล้วต่อบ่ายได้) ไม่แยกหลายวัน";
  readonly severity = "HARD" as const;

  evaluate(context: ConstraintContext): RuleEvaluationResult {
    const conflicts: ConflictReport[] = [];
    const bySubjectDay = new Map<
      string,
      Array<{ id: string; period: number; roomId: string; subjectId: string }>
    >();
    const daysBySubject = new Map<string, Set<string>>();
    const idsBySubject = new Map<string, string[]>();

    for (const a of context.assignments) {
      // FLEXIBLE subjects (brief: ข้ามวันได้) are exempt from the same-day block rule
      if (context.subjectsById.get(a.subjectId)?.splitPolicy === "FLEXIBLE") {
        continue;
      }
      const key = `${a.subjectId}|${a.timeSlot.day}`;
      const list = bySubjectDay.get(key) ?? [];
      list.push({
        id: a.id,
        period: a.timeSlot.period,
        roomId: a.roomId,
        subjectId: a.subjectId,
      });
      bySubjectDay.set(key, list);

      const days = daysBySubject.get(a.subjectId) ?? new Set<string>();
      days.add(a.timeSlot.day);
      daysBySubject.set(a.subjectId, days);
      const ids = idsBySubject.get(a.subjectId) ?? [];
      ids.push(a.id);
      idsBySubject.set(a.subjectId, ids);
    }

    for (const [subjectId, days] of daysBySubject) {
      if (days.size <= 1) continue;
      const subject = context.subjectsById.get(subjectId);
      conflicts.push(
        makeConflict(
          "H12",
          `Subject "${subject?.code || subject?.name || subjectId}" must teach all ช hours on one day (got ${[...days].join(", ")})`,
          idsBySubject.get(subjectId) ?? [],
          { subjectId }
        )
      );
    }

    for (const [, items] of bySubjectDay) {
      if (items.length < 2) continue;
      const sorted = [...items].sort((a, b) => a.period - b.period);
      const rooms = new Set(sorted.map((i) => i.roomId));
      let broken = rooms.size > 1;

      if (!broken) {
        const strict = Boolean(context.input.strictContiguousBlocks);
        const periodSample = new Map<number, { startTime: string; endTime: string }>();
        for (const slot of context.input.timeSlots) {
          if (!periodSample.has(slot.period)) {
            periodSample.set(slot.period, {
              startTime: slot.startTime,
              endTime: slot.endTime,
            });
          }
        }
        for (let i = 1; i < sorted.length; i++) {
          const prev = sorted[i - 1]!.period;
          const next = sorted[i]!.period;
          if (next !== prev + 1) {
            broken = true;
            break;
          }
          if (strict) {
            const a = periodSample.get(prev);
            const b = periodSample.get(next);
            if (a && b && a.endTime !== b.startTime) {
              broken = true;
              break;
            }
          }
        }
      }

      if (!broken) continue;
      const subject = context.subjectsById.get(sorted[0]!.subjectId);
      conflicts.push(
        makeConflict(
          "H12",
          `Subject "${subject?.code || subject?.name || sorted[0]!.subjectId}" must teach all ช hours as one consecutive same-day block (lunch skip OK)`,
          sorted.map((i) => i.id),
          { subjectId: sorted[0]!.subjectId }
        )
      );
    }

    return emptyHardResult(conflicts);
  }
}

/**
 * H13 — Class group must not exceed `maxPeriodsPerDay` on any weekday
 * (Regional contest: 5 periods/day).
 */
export class ClassGroupMaxPeriodsPerDayRule implements HardConstraintRule {
  readonly code = "H13" as const;
  readonly name = "Class Group Max Periods Per Day";
  readonly description = "กลุ่มเรียนห้ามเรียนเกินจำนวนคาบสูงสุดต่อวัน";
  readonly severity = "HARD" as const;

  evaluate(context: ConstraintContext): RuleEvaluationResult {
    const conflicts: ConflictReport[] = [];
    const byGroupDay = new Map<string, string[]>();

    for (const a of context.assignments) {
      const key = `${a.classGroupId}|${a.timeSlot.day}`;
      const list = byGroupDay.get(key) ?? [];
      list.push(a.id);
      byGroupDay.set(key, list);
    }

    for (const [key, ids] of byGroupDay) {
      const [groupId, day] = key.split("|");
      const group = context.classGroupsById.get(groupId!);
      if (!group || typeof group.maxPeriodsPerDay !== "number") continue;
      if (ids.length <= group.maxPeriodsPerDay) continue;

      conflicts.push(
        makeConflict(
          "H13",
          `Class group "${group.groupName}" exceeds maxPeriodsPerDay (${group.maxPeriodsPerDay}) on ${day} with ${ids.length} periods`,
          ids,
          { classGroupId: group.id }
        )
      );
    }

    return emptyHardResult(conflicts);
  }
}

export const hardRules: HardConstraintRule[] = [
  new TeacherOverlapRule(),
  new RoomOverlapRule(),
  new ClassGroupOverlapRule(),
  new RoomCapacityRule(),
  new SpecialRoomRequirementRule(),
  new TeacherUnavailableRule(),
  new TeacherMaxHoursPerDayRule(),
  new TeacherMaxHoursPerWeekRule(),
  new ClassGroupUnavailableRule(),
  new RoomUnavailableRule(),
  new SubjectLockedSlotRule(),
  new ContiguousSubjectBlockRule(),
  new ClassGroupMaxPeriodsPerDayRule(),
];
