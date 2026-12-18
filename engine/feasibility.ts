import type { RoomType, ScheduleInput } from "../types/schedule";

/**
 * Pre-solve capacity check. Pure counting (no search): compares lesson demand
 * with the periods each room / teacher / group can actually use. Shows why a
 * brief cannot be fully scheduled before the solver runs.
 *
 * Each issue carries a stable `code` plus `params`, so the UI can render a
 * localized message. `message` is a Thai fallback for scripts and logs.
 */

export type FeasibilityParams = Record<string, string | number>;

export interface FeasibilityIssue {
  severity: "ERROR" | "WARN";
  code: string;
  message: string;
  params: FeasibilityParams;
}

export interface FeasibilityReport {
  /** True when no ERROR issues were found (counting checks pass). */
  ok: boolean;
  /** Periods in the week (days × periods per day). */
  slotsPerWeek: number;
  totalDemandPeriods: number;
  /** Upper bound on placeable periods after room capacity is applied. */
  maxPlaceablePeriods: number;
  /** totalDemandPeriods − maxPlaceablePeriods (periods that cannot fit anywhere). */
  unplaceablePeriods: number;
  byRoom: Array<{
    roomId: string;
    name: string;
    type: RoomType;
    available: number;
    pinnedDemand: number;
    shortfall: number;
  }>;
  byRoomType: Array<{
    type: RoomType;
    available: number;
    demand: number;
    shortfall: number;
  }>;
  byTeacher: Array<{
    teacherId: string;
    name: string;
    available: number;
    demand: number;
    minHours: number | null;
    shortfall: number;
  }>;
  byGroup: Array<{
    groupId: string;
    name: string;
    available: number;
    demand: number;
    shortfall: number;
  }>;
  issues: FeasibilityIssue[];
}

function slotKey(day: string, period: number): string {
  return `${day}_P${period}`;
}

export function checkFeasibility(input: ScheduleInput): FeasibilityReport {
  const issues: FeasibilityIssue[] = [];
  const validSlots = new Set(
    input.timeSlots.map((s) => slotKey(s.day, s.period))
  );
  const slotsPerWeek = validSlots.size;

  const availableFor = (unavailable: readonly string[] | undefined): number => {
    const blocked = new Set((unavailable ?? []).map(String));
    let n = 0;
    for (const key of validSlots) if (!blocked.has(key)) n += 1;
    return n;
  };

  const roomsById = new Map(input.rooms.map((r) => [r.id, r]));
  const teachersById = new Map(input.teachers.map((t) => [t.id, t]));
  const groupsById = new Map(input.classGroups.map((g) => [g.id, g]));

  // ── Referential checks ───────────────────────────────────────────
  for (const s of input.subjects) {
    if (!teachersById.has(s.assignedTeacherId)) {
      issues.push({
        severity: "ERROR",
        code: "UNKNOWN_TEACHER",
        message: `รายวิชา ${s.name} อ้างอิงครู ${s.assignedTeacherId} ที่ไม่มีในข้อมูล`,
        params: { subject: s.name, teacherId: s.assignedTeacherId },
      });
    }
    const group = groupsById.get(s.classGroupId);
    if (!group) {
      issues.push({
        severity: "ERROR",
        code: "UNKNOWN_GROUP",
        message: `รายวิชา ${s.name} อ้างอิงกลุ่ม ${s.classGroupId} ที่ไม่มีในข้อมูล`,
        params: { subject: s.name, groupId: s.classGroupId },
      });
    }
    if (s.preferredRoomId && !roomsById.has(s.preferredRoomId)) {
      issues.push({
        severity: "ERROR",
        code: "UNKNOWN_ROOM",
        message: `รายวิชา ${s.name} กำหนดห้อง ${s.preferredRoomId} ที่ไม่มีในข้อมูล`,
        params: { subject: s.name, roomId: s.preferredRoomId },
      });
    }
    const pinnedRoom = s.preferredRoomId ? roomsById.get(s.preferredRoomId) : undefined;
    if (pinnedRoom && pinnedRoom.type !== s.requiredRoomType) {
      issues.push({
        severity: "ERROR",
        code: "PINNED_ROOM_TYPE",
        message: `รายวิชา ${s.name} ต้องใช้ห้องประเภท ${s.requiredRoomType} แต่กำหนดห้อง ${pinnedRoom.name} (${pinnedRoom.type})`,
        params: {
          subject: s.name,
          requiredType: s.requiredRoomType,
          roomName: pinnedRoom.name,
          roomType: pinnedRoom.type,
        },
      });
    }
    // Capacity: some eligible room must hold the class
    const headcount = group?.studentCount ?? 0;
    const eligible = s.preferredRoomId
      ? input.rooms.filter((r) => r.id === s.preferredRoomId)
      : input.rooms.filter((r) => r.type === s.requiredRoomType);
    if (eligible.length === 0) {
      issues.push({
        severity: "ERROR",
        code: "NO_ROOM_TYPE",
        message: `รายวิชา ${s.name} ต้องใช้ห้องประเภท ${s.requiredRoomType} แต่ไม่มีห้องประเภทนี้`,
        params: { subject: s.name, requiredType: s.requiredRoomType },
      });
    } else if (!eligible.some((r) => r.capacity >= headcount)) {
      issues.push({
        severity: "ERROR",
        code: "CAPACITY",
        message: `รายวิชา ${s.name} มีนักเรียน ${headcount} คน ไม่มีห้องที่จุพอ`,
        params: { subject: s.name, headcount },
      });
    }
  }

  // ── Rooms: pinned demand (preferredRoomId) vs available periods ──
  const pinnedByRoom = new Map<string, number>();
  const freeByType = new Map<RoomType, number>();
  for (const s of input.subjects) {
    if (s.preferredRoomId && roomsById.has(s.preferredRoomId)) {
      pinnedByRoom.set(
        s.preferredRoomId,
        (pinnedByRoom.get(s.preferredRoomId) ?? 0) + s.periodsPerWeek
      );
    } else {
      freeByType.set(
        s.requiredRoomType,
        (freeByType.get(s.requiredRoomType) ?? 0) + s.periodsPerWeek
      );
    }
  }

  const byRoom = input.rooms.map((room) => {
    const available = availableFor(room.unavailableSlots);
    const pinnedDemand = pinnedByRoom.get(room.id) ?? 0;
    const shortfall = Math.max(0, pinnedDemand - available);
    if (shortfall > 0) {
      issues.push({
        severity: "ERROR",
        code: "ROOM_PINNED_SHORTAGE",
        message: `ห้อง ${room.name} ถูกกำหนดให้ ${pinnedDemand} คาบ แต่ว่างได้เพียง ${available} คาบ (ขาด ${shortfall})`,
        params: { room: room.name, demand: pinnedDemand, available, shortfall },
      });
    } else if (pinnedDemand > 0 && pinnedDemand === available) {
      issues.push({
        severity: "WARN",
        code: "ROOM_NO_SLACK",
        message: `ห้อง ${room.name} ถูกกำหนดไว้เต็มทุกคาบที่ว่าง (${pinnedDemand}/${available}) ไม่มีช่องสำรอง`,
        params: { room: room.name, demand: pinnedDemand, available },
      });
    }
    return {
      roomId: room.id,
      name: room.name,
      type: room.type,
      available,
      pinnedDemand,
      shortfall,
    };
  });

  // ── Room types: pooled demand (no pinned room) vs pooled supply ──
  const types = [...new Set(input.rooms.map((r) => r.type))];
  const byRoomType = types.map((type) => {
    const rooms = byRoom.filter((r) => r.type === type);
    const available = rooms.reduce((sum, r) => sum + r.available, 0);
    const pinned = rooms.reduce((sum, r) => sum + r.pinnedDemand, 0);
    const demand = pinned + (freeByType.get(type) ?? 0);
    const shortfall = Math.max(0, demand - available);
    if (shortfall > 0) {
      issues.push({
        severity: "ERROR",
        code: "ROOM_TYPE_SHORTAGE",
        message: `ห้องประเภท ${type} ต้องการ ${demand} คาบ แต่ว่างรวมได้ ${available} คาบ (ขาด ${shortfall})`,
        params: { type, demand, available, shortfall },
      });
    }
    return { type, available, demand, shortfall };
  });

  // ── Upper bound on placeable periods (room side) ────────────────
  // Pinned periods can use only their room; pooled periods use what is left of their type.
  let maxPlaceable = 0;
  for (const type of types) {
    const rooms = byRoom.filter((r) => r.type === type);
    const pinnedPlaced = rooms.reduce(
      (sum, r) => sum + Math.min(r.pinnedDemand, r.available),
      0
    );
    const poolLeft = Math.max(
      0,
      rooms.reduce((sum, r) => sum + r.available, 0) - pinnedPlaced
    );
    const poolPlaced = Math.min(freeByType.get(type) ?? 0, poolLeft);
    maxPlaceable += pinnedPlaced + poolPlaced;
  }

  // ── Teachers ─────────────────────────────────────────────────────
  const demandByTeacher = new Map<string, number>();
  for (const s of input.subjects) {
    demandByTeacher.set(
      s.assignedTeacherId,
      (demandByTeacher.get(s.assignedTeacherId) ?? 0) + s.periodsPerWeek
    );
  }
  let minTotal = 0;
  const byTeacher = input.teachers.map((t) => {
    const available = availableFor(t.unavailableSlots);
    const demand = demandByTeacher.get(t.id) ?? 0;
    const minHours = t.minHoursPerWeek ?? null;
    const shortfall = Math.max(0, demand - available);
    if (shortfall > 0) {
      issues.push({
        severity: "ERROR",
        code: "TEACHER_OVERLOAD",
        message: `${t.name} มีคาบสอน ${demand} คาบ แต่ว่างได้เพียง ${available} คาบ`,
        params: { teacher: t.name, demand, available },
      });
    } else if (demand > 0 && demand === available) {
      issues.push({
        severity: "WARN",
        code: "TEACHER_NO_SLACK",
        message: `${t.name} ใช้เวลาว่างครบทุกคาบ (${demand}/${available}) ไม่มีช่องสำรองถ้าต้องหลบห้องหรือกลุ่ม`,
        params: { teacher: t.name, demand, available },
      });
    }
    if (minHours != null) {
      minTotal += minHours;
      const reachable = Math.min(available, t.maxHoursPerWeek, demand);
      if (reachable < minHours) {
        issues.push({
          severity: "ERROR",
          code: "TEACHER_MIN_UNREACHABLE",
          message: `${t.name} ต้องสอนอย่างน้อย ${minHours} คาบ แต่เวลาว่างและภาระสอนรองรับได้สูงสุด ${reachable} คาบ`,
          params: { teacher: t.name, min: minHours, reachable },
        });
      }
    }
    return { teacherId: t.id, name: t.name, available, demand, minHours, shortfall };
  });

  // ── Groups ───────────────────────────────────────────────────────
  const demandByGroup = new Map<string, number>();
  for (const s of input.subjects) {
    demandByGroup.set(
      s.classGroupId,
      (demandByGroup.get(s.classGroupId) ?? 0) + s.periodsPerWeek
    );
  }
  const byGroup = input.classGroups.map((g) => {
    const available = availableFor(g.unavailableSlots);
    const demand = demandByGroup.get(g.id) ?? 0;
    const shortfall = Math.max(0, demand - available);
    if (shortfall > 0) {
      issues.push({
        severity: "ERROR",
        code: "GROUP_OVERLOAD",
        message: `กลุ่ม ${g.groupName} มีคาบเรียน ${demand} คาบ แต่ว่างได้เพียง ${available} คาบ`,
        params: { group: g.groupName, demand, available },
      });
    } else if (demand > 0 && demand === available) {
      issues.push({
        severity: "WARN",
        code: "GROUP_NO_SLACK",
        message: `กลุ่ม ${g.groupName} เต็มทุกคาบที่ว่าง (${demand}/${available}) ไม่มีช่องสำรอง`,
        params: { group: g.groupName, demand, available },
      });
    }
    return { groupId: g.id, name: g.groupName, available, demand, shortfall };
  });

  const unknownSize = input.classGroups.filter((g) => !(g.studentCount > 0));
  if (unknownSize.length > 0) {
    issues.push({
      severity: "WARN",
      code: "CAPACITY_UNKNOWN",
      message: `ยังไม่รู้จำนวนนักเรียน ${unknownSize.length} กลุ่ม จึงตรวจความจุห้องไม่ได้`,
      params: {
        n: unknownSize.length,
        groups: unknownSize.map((g) => g.groupName).slice(0, 4).join(", "),
      },
    });
  }

  // ── Global totals (merged so one shortage is shown once) ─────────
  const totalDemandPeriods = input.subjects.reduce(
    (sum, s) => sum + s.periodsPerWeek,
    0
  );
  const unplaceablePeriods = Math.max(0, totalDemandPeriods - maxPlaceable);
  if (minTotal > 0 && minTotal > maxPlaceable) {
    // Teacher minimums and the room ceiling are the same bottleneck: report once.
    issues.push({
      severity: "ERROR",
      code: "TEACHER_MIN_TOTAL",
      message: `ครูทุกคนต้องการอย่างน้อยรวม ${minTotal} คาบ คาบเรียนทั้งหมด ${totalDemandPeriods} คาบ แต่ห้องจัดได้สูงสุด ${maxPlaceable} คาบ`,
      params: {
        minTotal,
        demand: totalDemandPeriods,
        maxPlaceable,
        unplaceable: unplaceablePeriods,
        teacherShort: minTotal - maxPlaceable,
      },
    });
  } else if (unplaceablePeriods > 0) {
    issues.push({
      severity: "ERROR",
      code: "TOTAL_UNPLACEABLE",
      message: `คาบเรียนทั้งหมด ${totalDemandPeriods} คาบ แต่ห้องรองรับได้สูงสุด ${maxPlaceable} คาบ (จัดไม่ได้ ${unplaceablePeriods} คาบ)`,
      params: {
        demand: totalDemandPeriods,
        maxPlaceable,
        unplaceable: unplaceablePeriods,
      },
    });
  }

  return {
    ok: !issues.some((i) => i.severity === "ERROR"),
    slotsPerWeek,
    totalDemandPeriods,
    maxPlaceablePeriods: maxPlaceable,
    unplaceablePeriods,
    byRoom,
    byRoomType,
    byTeacher,
    byGroup,
    issues,
  };
}
