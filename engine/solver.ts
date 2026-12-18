import type {
  Room,
  RoomType,
  ScheduleAssignment,
  ScheduleInput,
  ScheduleResult,
  TimeSlot,
} from "../types/schedule";
import {
  buildConstraintContext,
  evaluateRules,
  hardRules,
  softRules,
} from "./rules";
import { teacherRankKey } from "../lib/teacherLoad";

/** Interactive target — prefer returning a strong feasible schedule quickly. */
const TIME_LIMIT_MS = 1400;
/** Cap for large packs (Regional 120 periods / teaching-load workbooks). */
const TIME_LIMIT_MAX_MS = 28000;
/** Stop exploring a seed if the best depth has not improved for this long. */
const PLATEAU_MS = 500;
export interface LessonDemand {
  id: string;
  subjectId: string;
  teacherId: string;
  classGroupId: string;
  requiredRoomType: RoomType;
  studentCount: number;
  /** Parallel group ids that must not share this slot (H3) */
  parallelGroupIds: string[];
  /** Joint-session peers also occupied when this lesson is placed */
  coGroupIds: string[];
  /** Hard-locked slots for this subject (H11); empty = unrestricted */
  lockedSlots: string[];
  /** Forced room id when set from requirements (preferredRoomId) */
  preferredRoomId?: string;
}

/** Precomputed hard-gate lookups shared by candidate filtering / MRV */
type HardGateMaps = {
  teacherUnavailable: Map<string, Set<string>>;
  groupUnavailable: Map<string, Set<string>>;
  roomUnavailable: Map<string, Set<string>>;
  /** slotKey → subject ids that reserve the slot via lockedSlots */
  reservedSlotOwners: Map<string, Set<string>>;
  maxDayHoursByTeacher: Map<string, number>;
  maxWeekHoursByTeacher: Map<string, number>;
  /** classGroupId → max periods/day (contest Regional: 5); absent = no cap */
  maxDayHoursByGroup: Map<string, number>;
  parallelPeers: Map<string, Set<string>>;
  /** teacherId → class group ids they teach (for fill-in when a peer is off) */
  teacherGroupIds: Map<string, string[]>;
  /** period → TimeSlot sample (any day) for lunch/contiguous checks */
  periodSlotByPeriod: Map<number, TimeSlot>;
  /** subjectId → periodsPerWeek (ช) — must form one same-day block (SAME_DAY_BLOCK only) */
  subjectPeriodTotals: Map<string, number>;
  /** subjects whose periods may be split across days (splitPolicy FLEXIBLE) */
  flexibleSubjects: Set<string>;
  /** Forbid lunch-gap blocks (Regional contest) */
  strictContiguousBlocks: boolean;
};

type SubjectDayBlock = {
  periods: number[];
  roomId: string;
};

interface Candidate {
  timeSlot: TimeSlot;
  roomId: string;
  slotKey: string;
}

interface Occupancy {
  teachers: Set<string>;
  rooms: Set<string>;
  groups: Set<string>;
  /** `${teacherId}|${day}` → periods already placed that day (H7) */
  teacherDayHours: Map<string, number>;
  /** teacherId → cumulative weekly periods already placed (H8) */
  teacherWeekHours: Map<string, number>;
  /** `${classGroupId}|${day}` → periods already placed that day */
  groupDayHours: Map<string, number>;
  /** `${subjectId}|${day}` → contiguous block so far (H12) */
  subjectDayBlocks: Map<string, SubjectDayBlock>;
}

/** Deterministic PRNG — same seed ⇒ same sequence */
export function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function slotKeyOf(slot: TimeSlot): string {
  return `${slot.day}_P${slot.period}`;
}

function occupancyKey(entityId: string, slotKey: string): string {
  return `${entityId}|${slotKey}`;
}

function shuffleInPlace<T>(items: T[], rand: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function createOccupancy(): Occupancy {
  return {
    teachers: new Set(),
    rooms: new Set(),
    groups: new Set(),
    teacherDayHours: new Map(),
    teacherWeekHours: new Map(),
    groupDayHours: new Map(),
    subjectDayBlocks: new Map(),
  };
}

function subjectDayKey(subjectId: string, day: string): string {
  return `${subjectId}|${day}`;
}

/** True only when period numbers and wall-clock times are contiguous (no lunch gap). */
export function isClockContiguous(
  periodSlotByPeriod: Map<number, TimeSlot>,
  prevPeriod: number,
  nextPeriod: number
): boolean {
  if (nextPeriod !== prevPeriod + 1) return false;
  const prev = periodSlotByPeriod.get(prevPeriod);
  const next = periodSlotByPeriod.get(nextPeriod);
  if (!prev || !next) return true;
  return prev.endTime === next.startTime;
}

/**
 * H12 — Column ช on ONE day, same room:
 * - Period numbers consecutive; same room.
 * - Default: P4→P5 lunch skip OK.
 * - strictContiguousBlocks: wall-clock contiguous only (no lunch skip).
 */
function wouldKeepContiguousBlock(
  block: SubjectDayBlock | undefined,
  period: number,
  roomId: string,
  periodSlotByPeriod: Map<number, TimeSlot>,
  strict: boolean
): boolean {
  if (!block || block.periods.length === 0) return true;
  if (block.roomId !== roomId) return false;
  if (block.periods.includes(period)) return false;
  const min = Math.min(...block.periods);
  const max = Math.max(...block.periods);
  if (period === max + 1) {
    return strict
      ? isClockContiguous(periodSlotByPeriod, max, period)
      : true;
  }
  if (period === min - 1) {
    return strict
      ? isClockContiguous(periodSlotByPeriod, period, min)
      : true;
  }
  return false;
}

function isSlotFreeForDemand(
  occupancy: Occupancy,
  demand: LessonDemand,
  slotKey: string,
  roomId: string,
  gates: HardGateMaps
): boolean {
  if (occupancy.teachers.has(occupancyKey(demand.teacherId, slotKey))) {
    return false;
  }
  if (occupancy.rooms.has(occupancyKey(roomId, slotKey))) return false;
  if (occupancy.groups.has(occupancyKey(demand.classGroupId, slotKey))) {
    return false;
  }
  const peers =
    gates.parallelPeers.get(demand.classGroupId) ??
    new Set(demand.parallelGroupIds);
  for (const parallelId of peers) {
    if (occupancy.groups.has(occupancyKey(parallelId, slotKey))) return false;
  }
  for (const coId of demand.coGroupIds) {
    if (occupancy.groups.has(occupancyKey(coId, slotKey))) return false;
  }
  if (gates.teacherUnavailable.get(demand.teacherId)?.has(slotKey)) {
    return false;
  }
  if (gates.groupUnavailable.get(demand.classGroupId)?.has(slotKey)) {
    return false;
  }
  if (gates.roomUnavailable.get(roomId)?.has(slotKey)) return false;
  if (demand.lockedSlots.length > 0 && !demand.lockedSlots.includes(slotKey)) {
    return false;
  }
  const reservedOwners = gates.reservedSlotOwners.get(slotKey);
  if (
    reservedOwners &&
    reservedOwners.size > 0 &&
    !reservedOwners.has(demand.subjectId)
  ) {
    return false;
  }
  return true;
}

function maxFreeRunInPeriodRange(
  occupancy: Occupancy,
  demand: LessonDemand,
  day: string,
  roomId: string,
  periodLo: number,
  periodHi: number,
  gates: HardGateMaps
): number {
  let best = 0;
  let run = 0;
  let prev = -1;
  for (let p = periodLo; p <= periodHi; p++) {
    const free = isSlotFreeForDemand(
      occupancy,
      demand,
      `${day}_P${p}`,
      roomId,
      gates
    );
    const contiguous =
      prev < 0 ||
      !gates.strictContiguousBlocks ||
      isClockContiguous(gates.periodSlotByPeriod, prev, p);
    if (free && (run === 0 || contiguous)) {
      run += 1;
      best = Math.max(best, run);
      prev = p;
    } else if (free && !contiguous) {
      run = 1;
      best = Math.max(best, run);
      prev = p;
    } else {
      run = 0;
      prev = -1;
    }
  }
  return best;
}

function teacherDayKey(teacherId: string, day: string): string {
  return `${teacherId}|${day}`;
}

/** Expand each subject into `periodsPerWeek` lesson demands */
export function expandLessonDemands(input: ScheduleInput): LessonDemand[] {
  const groupsById = new Map(input.classGroups.map((g) => [g.id, g]));
  const demands: LessonDemand[] = [];

  for (const subject of input.subjects) {
    const group = groupsById.get(subject.classGroupId);
    const parallelGroupIds = group?.parallelGroupIds ?? [];
    const coGroupIds = (subject.coGroupIds ?? []).filter(
      (id) => id && id !== subject.classGroupId
    );
    // Brief rule 8: capacity ≥ students in the session (joint rows use 32/34)
    let studentCount = group?.studentCount ?? 0;
    for (const coId of coGroupIds) {
      studentCount += groupsById.get(coId)?.studentCount ?? 0;
    }

    const lockedSlots = (subject.lockedSlots ?? []).map(String);
    const preferredRoomId = subject.preferredRoomId;

    for (let i = 0; i < subject.periodsPerWeek; i++) {
      demands.push({
        id: `${subject.id}#${i + 1}`,
        subjectId: subject.id,
        teacherId: subject.assignedTeacherId,
        classGroupId: subject.classGroupId,
        requiredRoomType: subject.requiredRoomType,
        studentCount,
        parallelGroupIds,
        coGroupIds,
        lockedSlots,
        preferredRoomId,
      });
    }
  }

  return demands;
}

function buildHardGateMaps(input: ScheduleInput): HardGateMaps {
  const reservedSlotOwners = new Map<string, Set<string>>();
  for (const subject of input.subjects) {
    for (const slot of subject.lockedSlots ?? []) {
      const key = String(slot);
      const owners = reservedSlotOwners.get(key) ?? new Set<string>();
      owners.add(subject.id);
      reservedSlotOwners.set(key, owners);
    }
  }

  const teacherGroupIds = new Map<string, string[]>();
  for (const subject of input.subjects) {
    const list = teacherGroupIds.get(subject.assignedTeacherId) ?? [];
    if (!list.includes(subject.classGroupId)) {
      list.push(subject.classGroupId);
      teacherGroupIds.set(subject.assignedTeacherId, list);
    }
  }

  const periodSlotByPeriod = new Map<number, TimeSlot>();
  for (const slot of input.timeSlots) {
    if (!periodSlotByPeriod.has(slot.period)) {
      periodSlotByPeriod.set(slot.period, slot);
    }
  }

  return {
    teacherUnavailable: new Map(
      input.teachers.map((t) => [t.id, new Set(t.unavailableSlots as string[])])
    ),
    groupUnavailable: new Map(
      input.classGroups.map((g) => [
        g.id,
        new Set((g.unavailableSlots ?? []) as string[]),
      ])
    ),
    roomUnavailable: new Map(
      input.rooms.map((r) => [
        r.id,
        new Set((r.unavailableSlots ?? []) as string[]),
      ])
    ),
    reservedSlotOwners,
    maxDayHoursByTeacher: new Map(
      input.teachers.map((t) => [t.id, t.maxHoursPerDay])
    ),
    maxWeekHoursByTeacher: new Map(
      input.teachers.map((t) => [t.id, t.maxHoursPerWeek])
    ),
    maxDayHoursByGroup: new Map(
      input.classGroups
        .filter((g) => typeof g.maxPeriodsPerDay === "number")
        .map((g) => [g.id, g.maxPeriodsPerDay as number])
    ),
    parallelPeers: buildParallelPeers(input.classGroups),
    teacherGroupIds,
    periodSlotByPeriod,
    subjectPeriodTotals: new Map(
      input.subjects
        .filter((s) => s.splitPolicy !== "FLEXIBLE")
        .map((s) => [s.id, s.periodsPerWeek])
    ),
    flexibleSubjects: new Set(
      input.subjects.filter((s) => s.splitPolicy === "FLEXIBLE").map((s) => s.id)
    ),
    strictContiguousBlocks: Boolean(input.strictContiguousBlocks),
  };
}

/** H4 + H5 room pre-filter */
export function filterCandidateRooms(
  rooms: Room[],
  requiredRoomType: RoomType,
  studentCount: number,
  opts?: { allowSpecificHall?: boolean }
): Room[] {
  return rooms.filter((room) => {
    if (room.capacity < studentCount) return false;
    if (room.type === requiredRoomType) return true;
    // Joint activity/Home Room (THEORY + coGroups) may use SPECIFIC 11406
    // so Fri parallel sessions fit in 11402(40) + 11406(40).
    if (
      opts?.allowSpecificHall &&
      requiredRoomType === "THEORY" &&
      room.type === "SPECIFIC"
    ) {
      return true;
    }
    return false;
  });
}

/** Bidirectional parallel-group adjacency (fixes one-way mock data links) */
function buildParallelPeers(
  classGroups: ScheduleInput["classGroups"]
): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  const ensure = (id: string) => {
    let set = map.get(id);
    if (!set) {
      set = new Set();
      map.set(id, set);
    }
    return set;
  };
  for (const group of classGroups) {
    for (const peer of group.parallelGroupIds) {
      ensure(group.id).add(peer);
      ensure(peer).add(group.id);
    }
  }
  return map;
}

function isHardFeasible(
  occupancy: Occupancy,
  demand: LessonDemand,
  candidate: Candidate,
  gates: HardGateMaps
): boolean {
  const { slotKey, roomId, timeSlot } = candidate;

  if (occupancy.teachers.has(occupancyKey(demand.teacherId, slotKey))) {
    return false; // H1
  }
  if (occupancy.rooms.has(occupancyKey(roomId, slotKey))) {
    return false; // H2
  }
  if (occupancy.groups.has(occupancyKey(demand.classGroupId, slotKey))) {
    return false; // H3
  }
  const peers =
    gates.parallelPeers.get(demand.classGroupId) ??
    new Set(demand.parallelGroupIds);
  for (const parallelId of peers) {
    if (occupancy.groups.has(occupancyKey(parallelId, slotKey))) {
      return false; // H3 parallel (bidirectional)
    }
  }
  // Joint activity / Home Room: co-groups must also be free
  for (const coId of demand.coGroupIds) {
    if (occupancy.groups.has(occupancyKey(coId, slotKey))) {
      return false;
    }
  }

  // H6 — teacher unavailable
  if (gates.teacherUnavailable.get(demand.teacherId)?.has(slotKey)) {
    return false;
  }

  // H7 — maxHoursPerDay
  const dayKey = teacherDayKey(demand.teacherId, timeSlot.day);
  const usedDay = occupancy.teacherDayHours.get(dayKey) ?? 0;
  const maxDay =
    gates.maxDayHoursByTeacher.get(demand.teacherId) ??
    Number.POSITIVE_INFINITY;
  if (usedDay + 1 > maxDay) {
    return false;
  }

  // H8 — maxHoursPerWeek
  const usedWeek = occupancy.teacherWeekHours.get(demand.teacherId) ?? 0;
  const maxWeek =
    gates.maxWeekHoursByTeacher.get(demand.teacherId) ??
    Number.POSITIVE_INFINITY;
  if (usedWeek + 1 > maxWeek) {
    return false;
  }

  // Group max periods per day (Regional contest: ≤5)
  const maxGroupDay = gates.maxDayHoursByGroup.get(demand.classGroupId);
  if (typeof maxGroupDay === "number") {
    const groupDayKey = teacherDayKey(demand.classGroupId, timeSlot.day);
    const usedGroupDay = occupancy.groupDayHours.get(groupDayKey) ?? 0;
    if (usedGroupDay + 1 > maxGroupDay) {
      return false;
    }
  }

  // H9 — class group unavailable
  if (gates.groupUnavailable.get(demand.classGroupId)?.has(slotKey)) {
    return false;
  }

  // H10 — room unavailable
  if (gates.roomUnavailable.get(roomId)?.has(slotKey)) {
    return false;
  }

  // H11 — locked / reserved slots
  if (demand.lockedSlots.length > 0 && !demand.lockedSlots.includes(slotKey)) {
    return false;
  }
  const reservedOwners = gates.reservedSlotOwners.get(slotKey);
  if (
    reservedOwners &&
    reservedOwners.size > 0 &&
    !reservedOwners.has(demand.subjectId)
  ) {
    return false;
  }

  // H12 — full ช hours = one same-day consecutive-period block
  // Default: P4→P5 lunch skip OK. strictContiguousBlocks: no lunch skip.
  // H12 applies only to SAME_DAY_BLOCK subjects; FLEXIBLE subjects may split across days.
  if (gates.flexibleSubjects.has(demand.subjectId)) return true;

  const blockKey = subjectDayKey(demand.subjectId, timeSlot.day);
  const existingBlock = occupancy.subjectDayBlocks.get(blockKey);
  const placedDays = subjectPlacedDays(occupancy, demand.subjectId);
  if (placedDays.length > 0 && !placedDays.includes(timeSlot.day)) {
    return false; // already started on another day
  }
  if (
    !wouldKeepContiguousBlock(
      existingBlock,
      timeSlot.period,
      roomId,
      gates.periodSlotByPeriod,
      gates.strictContiguousBlocks
    )
  ) {
    return false;
  }

  const total = gates.subjectPeriodTotals.get(demand.subjectId) ?? 1;
  const placed = countPlacedPeriodsForSubject(occupancy, demand.subjectId);
  const remaining = total - placed;
  // First period: day must have a free consecutive run of all ช hours
  if ((!existingBlock || existingBlock.periods.length === 0) && remaining >= 2) {
    const run = maxFreeRunInPeriodRange(
      occupancy,
      demand,
      timeSlot.day,
      roomId,
      1,
      Math.max(...gates.periodSlotByPeriod.keys()),
      gates
    );
    if (run < remaining) return false;
  }

  return true;
}

function subjectPlacedDays(
  occupancy: Occupancy,
  subjectId: string
): string[] {
  const prefix = `${subjectId}|`;
  const days: string[] = [];
  for (const [key, block] of occupancy.subjectDayBlocks) {
    if (!key.startsWith(prefix) || block.periods.length === 0) continue;
    days.push(key.slice(prefix.length));
  }
  return days;
}

function countPlacedPeriodsForSubject(
  occupancy: Occupancy,
  subjectId: string
): number {
  const prefix = `${subjectId}|`;
  let n = 0;
  for (const [key, block] of occupancy.subjectDayBlocks) {
    if (key.startsWith(prefix)) n += block.periods.length;
  }
  return n;
}


function place(
  occupancy: Occupancy,
  demand: LessonDemand,
  candidate: Candidate
): void {
  const { slotKey, roomId, timeSlot } = candidate;
  occupancy.teachers.add(occupancyKey(demand.teacherId, slotKey));
  occupancy.rooms.add(occupancyKey(roomId, slotKey));
  occupancy.groups.add(occupancyKey(demand.classGroupId, slotKey));
  for (const coId of demand.coGroupIds) {
    occupancy.groups.add(occupancyKey(coId, slotKey));
  }
  const dayKey = teacherDayKey(demand.teacherId, timeSlot.day);
  occupancy.teacherDayHours.set(
    dayKey,
    (occupancy.teacherDayHours.get(dayKey) ?? 0) + 1
  );
  occupancy.teacherWeekHours.set(
    demand.teacherId,
    (occupancy.teacherWeekHours.get(demand.teacherId) ?? 0) + 1
  );
  const groupDayKey = teacherDayKey(demand.classGroupId, timeSlot.day);
  occupancy.groupDayHours.set(
    groupDayKey,
    (occupancy.groupDayHours.get(groupDayKey) ?? 0) + 1
  );

  const blockKey = subjectDayKey(demand.subjectId, timeSlot.day);
  const existing = occupancy.subjectDayBlocks.get(blockKey);
  if (existing) {
    existing.periods.push(timeSlot.period);
  } else {
    occupancy.subjectDayBlocks.set(blockKey, {
      periods: [timeSlot.period],
      roomId,
    });
  }
}

function unplace(
  occupancy: Occupancy,
  demand: LessonDemand,
  candidate: Candidate
): void {
  const { slotKey, roomId, timeSlot } = candidate;
  occupancy.teachers.delete(occupancyKey(demand.teacherId, slotKey));
  occupancy.rooms.delete(occupancyKey(roomId, slotKey));
  occupancy.groups.delete(occupancyKey(demand.classGroupId, slotKey));
  for (const coId of demand.coGroupIds) {
    occupancy.groups.delete(occupancyKey(coId, slotKey));
  }
  const dayKey = teacherDayKey(demand.teacherId, timeSlot.day);
  const nextDay = (occupancy.teacherDayHours.get(dayKey) ?? 1) - 1;
  if (nextDay <= 0) occupancy.teacherDayHours.delete(dayKey);
  else occupancy.teacherDayHours.set(dayKey, nextDay);

  const nextWeek = (occupancy.teacherWeekHours.get(demand.teacherId) ?? 1) - 1;
  if (nextWeek <= 0) occupancy.teacherWeekHours.delete(demand.teacherId);
  else occupancy.teacherWeekHours.set(demand.teacherId, nextWeek);

  const groupDayKey = teacherDayKey(demand.classGroupId, timeSlot.day);
  const nextGroupDay = (occupancy.groupDayHours.get(groupDayKey) ?? 1) - 1;
  if (nextGroupDay <= 0) occupancy.groupDayHours.delete(groupDayKey);
  else occupancy.groupDayHours.set(groupDayKey, nextGroupDay);

  const blockKey = subjectDayKey(demand.subjectId, timeSlot.day);
  const block = occupancy.subjectDayBlocks.get(blockKey);
  if (block) {
    block.periods = block.periods.filter((p) => p !== timeSlot.period);
    if (block.periods.length === 0) occupancy.subjectDayBlocks.delete(blockKey);
  }
}

function roomsForDemand(rooms: Room[], demand: LessonDemand): Room[] {
  if (demand.preferredRoomId) {
    const forced = rooms.find((r) => r.id === demand.preferredRoomId);
    if (forced) return [forced];
  }
  return filterCandidateRooms(
    rooms,
    demand.requiredRoomType,
    demand.studentCount,
    { allowSpecificHall: demand.coGroupIds.length > 0 }
  );
}

function buildCandidates(
  demand: LessonDemand,
  timeSlots: TimeSlot[],
  rooms: Room[],
  occupancy: Occupancy,
  rand: () => number,
  gates: HardGateMaps
): Candidate[] {
  const eligibleRooms = roomsForDemand(rooms, demand);
  const candidates: Candidate[] = [];

  for (const timeSlot of timeSlots) {
    const key = slotKeyOf(timeSlot);
    for (const room of eligibleRooms) {
      const candidate: Candidate = {
        timeSlot,
        roomId: room.id,
        slotKey: key,
      };
      if (isHardFeasible(occupancy, demand, candidate, gates)) {
        candidates.push(candidate);
      }
    }
  }

  return shuffleInPlace(candidates, rand);
}

/**
 * Cheap soft heuristic: prefer contiguous same-subject blocks (readable
 * official forms), same-room adjacency, and capacity headroom.
 * Unavailable / maxHours are hard-filtered already.
 */
function softHeuristicDelta(
  demand: LessonDemand,
  candidate: Candidate,
  partial: ScheduleAssignment[],
  roomsById: Map<string, Room>,
  gates?: HardGateMaps
): number {
  let score = 0;

  // Prefer slots where another group of the same teacher is unavailable
  // (e.g. สทลส.21 off-dept → สทลส.11/12 can fill that window)
  if (gates) {
    const peerGroups =
      gates.teacherGroupIds.get(demand.teacherId) ?? demand.parallelGroupIds;
    for (const peerId of peerGroups) {
      if (peerId === demand.classGroupId) continue;
      if (gates.groupUnavailable.get(peerId)?.has(candidate.slotKey)) {
        score += 14;
        break;
      }
    }
  }

  const sameSubject = partial.filter((a) => a.subjectId === demand.subjectId);
  if (sameSubject.length > 0) {
    const sameSubjectDay = sameSubject.filter(
      (a) => a.timeSlot.day === candidate.timeSlot.day
    );
    if (sameSubjectDay.length > 0) {
      score += 4; // keep a subject on fewer days
      const adjacent = sameSubjectDay.some(
        (a) =>
          Math.abs(a.timeSlot.period - candidate.timeSlot.period) === 1 &&
          a.roomId === candidate.roomId
      );
      if (adjacent) score += 10; // strong contiguous block bonus
      else {
        const minGap = sameSubjectDay.reduce(
          (best, a) =>
            Math.min(
              best,
              Math.abs(a.timeSlot.period - candidate.timeSlot.period)
            ),
          Number.POSITIVE_INFINITY
        );
        score -= Math.min(4, minGap * 0.5);
      }
    } else {
      score -= 1.5; // mild penalty for spreading one subject across many days
    }
  }

  const sameDay = partial.filter(
    (a) =>
      a.classGroupId === demand.classGroupId &&
      a.timeSlot.day === candidate.timeSlot.day
  );

  if (sameDay.length > 0) {
    const prev = sameDay.reduce((best, a) =>
      Math.abs(a.timeSlot.period - candidate.timeSlot.period) <
      Math.abs(best.timeSlot.period - candidate.timeSlot.period)
        ? a
        : best
    );
    const gap = Math.abs(prev.timeSlot.period - candidate.timeSlot.period);
    if (gap === 1) {
      if (
        prev.subjectId === demand.subjectId &&
        prev.roomId === candidate.roomId
      ) {
        score += 2;
      } else if (prev.roomId === candidate.roomId) {
        score += 1; // S2
      } else {
        score -= 1.5;
      }
    } else if (gap > 1) {
      score -= gap * 0.25; // S4 idle gaps
    }
  }

  const room = roomsById.get(candidate.roomId);
  if (room) {
    score += Math.min(1, (room.capacity - demand.studentCount) / 40);
  }

  return score;
}

/**
 * Order demands by subject blocks (hardest subject first) so periods of the
 * same subject stay adjacent in the search — produces contiguous timetable cells.
 */
function orderDemandsByMrv(
  demands: LessonDemand[],
  timeSlots: TimeSlot[],
  rooms: Room[],
  occupancy: Occupancy,
  rand: () => number,
  gates: HardGateMaps
): LessonDemand[] {
  const bySubject = new Map<string, LessonDemand[]>();
  for (const demand of demands) {
    const list = bySubject.get(demand.subjectId) ?? [];
    list.push(demand);
    bySubject.set(demand.subjectId, list);
  }

  const subjectBlocks = [...bySubject.entries()].map(([subjectId, items]) => {
    const options = buildCandidates(
      items[0]!,
      timeSlots,
      rooms,
      occupancy,
      () => 0.5,
      gates
    ).length;
    const lockedPriority = items[0]!.lockedSlots.length > 0 ? 0 : 1;
    return {
      subjectId,
      items,
      options,
      lockedPriority,
      tie: rand(),
    };
  });

  // Locked + large blocks first (5-คาบ subjects need afternoon windows before
  // smaller subjects fragment the day).
  subjectBlocks.sort(
    (a, b) =>
      a.lockedPriority - b.lockedPriority ||
      b.items.length - a.items.length ||
      a.options - b.options ||
      a.tie - b.tie
  );

  // Round-robin across class groups so one room does not consume the whole
  // search budget before the peer room (e.g. สทลส.12) gets any placements.
  const byGroup = new Map<string, typeof subjectBlocks>();
  for (const block of subjectBlocks) {
    const gid = block.items[0]?.classGroupId ?? "_";
    const list = byGroup.get(gid) ?? [];
    list.push(block);
    byGroup.set(gid, list);
  }
  const queues = [...byGroup.values()];
  const interleaved: typeof subjectBlocks = [];
  let remaining = subjectBlocks.length;
  let qi = 0;
  while (remaining > 0 && queues.length > 0) {
    const q = queues[qi % queues.length]!;
    const next = q.shift();
    if (next) {
      interleaved.push(next);
      remaining -= 1;
    }
    if (q.length === 0) {
      queues.splice(qi % queues.length, 1);
      if (queues.length === 0) break;
      continue;
    }
    qi += 1;
  }

  return interleaved.flatMap((block) => block.items);
}

function completionOf(assigned: number, total: number): number {
  if (total <= 0) return 100;
  return Math.round((assigned / total) * 1000) / 10;
}

function stdev(values: number[]): number {
  if (values.length === 0) return 0;
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const variance =
    values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

function computeRoomUtilizationPercent(
  assignments: ScheduleAssignment[],
  roomCount: number,
  slotCount: number
): number {
  const total = roomCount * slotCount;
  if (total === 0) return 0;
  const used = new Set(
    assignments.map((a) => `${a.roomId}|${slotKeyOf(a.timeSlot)}`)
  );
  return (used.size / total) * 100;
}

function computeTeacherWorkloadBalance(
  assignments: ScheduleAssignment[],
  teacherIds: string[]
): number {
  if (teacherIds.length === 0) return 1;

  const hours = teacherIds.map(
    (id) => assignments.filter((a) => a.teacherId === id).length
  );
  const mean = hours.reduce((s, h) => s + h, 0) / hours.length;
  if (mean === 0) return 1;

  const balance = 1 - stdev(hours) / mean;
  return Math.min(1, Math.max(0, balance));
}

function softFitness(
  input: ScheduleInput,
  assignments: ScheduleAssignment[]
): { score: number; softPenaltyTotal: number } {
  const context = buildConstraintContext(input, assignments);
  const { softPenaltyTotal } = evaluateRules(softRules, context);
  return {
    softPenaltyTotal,
    score: -softPenaltyTotal,
  };
}

/** Lightweight hard-constraint check for manual edits / slot swaps */
export function checkHardConstraints(
  input: ScheduleInput,
  assignments: ScheduleAssignment[]
): {
  ok: boolean;
  conflicts: ReturnType<typeof evaluateRules>["conflicts"];
  hardConflictCount: number;
} {
  const context = buildConstraintContext(input, assignments);
  const { conflicts, hardConflictCount } = evaluateRules(hardRules, context);
  return {
    ok: hardConflictCount === 0,
    conflicts,
    hardConflictCount,
  };
}

/** Recompute KPIs after a manual schedule mutation */
export function recomputeScheduleMetrics(
  input: ScheduleInput,
  assignments: ScheduleAssignment[],
  seed: number,
  elapsedMs = 0
): ScheduleResult {
  const hard = checkHardConstraints(input, assignments);
  const context = buildConstraintContext(input, assignments);
  const softEval = evaluateRules(softRules, context);
  const roomUtilizationPercent = computeRoomUtilizationPercent(
    assignments,
    input.rooms.length,
    input.timeSlots.length
  );
  const teacherWorkloadBalance = computeTeacherWorkloadBalance(
    assignments,
    input.teachers.map((t) => t.id)
  );
  const totalRequiredSlots = expandLessonDemands(input).length;
  const completionRate = completionOf(assignments.length, totalRequiredSlots);

  return {
    assignments,
    conflicts: softEval.conflicts,
    hardConflictCount: hard.hardConflictCount,
    softPenaltyTotal: softEval.softPenaltyTotal,
    fitnessScore:
      assignments.length === 0
        ? Number.NEGATIVE_INFINITY
        : -softEval.softPenaltyTotal,
    seed,
    elapsedMs,
    executionTimeMs: elapsedMs,
    roomUtilizationPercent,
    teacherWorkloadBalance,
    completionRate,
    isPartial: completionRate < 100,
    totalRequiredSlots,
  };
}

/**
 * Prefers results that move more teachers toward their minimum (coverage),
 * then more total periods, then a fairer spread across teachers, then lower soft penalty.
 */
function isBetterResult(
  input: ScheduleInput,
  candidate: ScheduleResult,
  incumbent: ScheduleResult
): boolean {
  const a = teacherRankKey(input, candidate);
  const b = teacherRankKey(input, incumbent);
  if (a.teachersMet !== b.teachersMet) return a.teachersMet > b.teachersMet;
  if (a.coverage !== b.coverage) return a.coverage > b.coverage;
  if (a.placedTotal !== b.placedTotal) return a.placedTotal > b.placedTotal;
  if (a.minPlaced !== b.minPlaced) return a.minPlaced > b.minPlaced;
  return candidate.softPenaltyTotal < incumbent.softPenaltyTotal;
}

/**
 * CSP backtracking solver with seeded heuristics and soft-constraint optimization.
 * Guarantees 0 hard conflicts for returned assignments by only placing via
 * occupancy-checked candidates (H1–H12). Early-stops on the first complete
 * zero-conflict schedule (completionRate 100%). On timeout, returns the best
 * feasible partial found so far.
 */
export function solveSchedule(
  input: ScheduleInput,
  seed = 42
): ScheduleResult {
  const overallStart = Date.now();
  const demands = expandLessonDemands(input);
  // Small demos stay snappy but still finish leftover locked/activity periods;
  // larger packs keep enough budget to finish 100%.
  const perDemandMs =
    demands.length <= 40 ? 70 : demands.length <= 80 ? 110 : 160;
  const timeBudgetMs = Math.min(
    TIME_LIMIT_MAX_MS,
    Math.max(TIME_LIMIT_MS, demands.length * perDemandMs)
  );
  // Reserve a slice of the budget for the local-search repair pass
  const repairMs = Math.min(4000, Math.floor(timeBudgetMs * 0.2));
  const overallDeadline = overallStart + timeBudgetMs - repairMs;

  // Fewer seeds for small problems; still explore a couple alternates when needed
  const seedAttempts =
    demands.length <= 40
      ? [seed, seed + 17, 7]
      : demands.length <= 80
        ? [seed, seed + 17, 7, 123, seed + 41]
        : [seed, seed + 17, 7, 123, seed + 41, 2026, seed + 99];
  let bestResult: ScheduleResult | null = null;

  for (let si = 0; si < seedAttempts.length; si++) {
    const trySeed = seedAttempts[si]!;
    if (Date.now() >= overallDeadline) break;
    // First seed gets most of the budget; retries share the remainder
    const remaining = overallDeadline - Date.now();
    const slice =
      si === 0
        ? Math.max(700, Math.floor(remaining * 0.72))
        : Math.max(350, Math.floor(remaining / Math.max(1, seedAttempts.length - si)));
    const result = solveScheduleOnce(input, trySeed, slice);
    if (!bestResult || isBetterResult(input, result, bestResult)) {
      bestResult = {
        ...result,
        seed: trySeed,
        elapsedMs: Date.now() - overallStart,
        executionTimeMs: Date.now() - overallStart,
      };
    }
    if (result.completionRate >= 100) break;
  }

  if (
    bestResult &&
    bestResult.hardConflictCount === 0 &&
    bestResult.assignments.length < demands.length
  ) {
    const repaired = improveTeacherCoverage(
      input,
      bestResult.assignments,
      overallStart + timeBudgetMs
    );
    const candidate = recomputeScheduleMetrics(
      input,
      repaired,
      bestResult.seed,
      Date.now() - overallStart
    );
    if (
      candidate.hardConflictCount === 0 &&
      isBetterResult(input, candidate, bestResult)
    ) {
      bestResult = {
        ...candidate,
        seed: bestResult.seed,
        elapsedMs: Date.now() - overallStart,
        executionTimeMs: Date.now() - overallStart,
      };
    }
  }

  return (
    bestResult ?? {
      assignments: [],
      conflicts: [],
      hardConflictCount: 0,
      softPenaltyTotal: 0,
      fitnessScore: Number.NEGATIVE_INFINITY,
      seed,
      elapsedMs: Date.now() - overallStart,
      executionTimeMs: Date.now() - overallStart,
      roomUtilizationPercent: 0,
      teacherWorkloadBalance: 0,
      completionRate: 0,
      isPartial: true,
      timedOut: true,
      totalRequiredSlots: demands.length,
    }
  );
}

/**
 * Local search run after the DFS. Works on period-level moves with the same
 * occupancy gates as the search (isHardFeasible), so hard conflicts stay 0.
 * Objective, compared lexicographically: teachers at their minimum, then total
 * periods placed. Moves:
 *  1. fill — place any unplaced period that fits.
 *  2. swap — for a teacher below minimum, take a slot held by someone else,
 *     move that period elsewhere if possible, and give the slot to the teacher.
 * A move is kept only when it improves the objective; otherwise it is rolled back.
 */
export function improveTeacherCoverage(
  input: ScheduleInput,
  assignments: ScheduleAssignment[],
  deadlineMs: number
): ScheduleAssignment[] {
  const demands = expandLessonDemands(input);
  const gates = buildHardGateMaps(input);
  const repBySubject = new Map<string, LessonDemand>();
  for (const d of demands) {
    if (!repBySubject.has(d.subjectId)) repBySubject.set(d.subjectId, d);
  }
  const subjectById = new Map(input.subjects.map((s) => [s.id, s]));
  const minBy = new Map(
    input.teachers.map((t) => [t.id, t.minHoursPerWeek ?? 0])
  );
  let occupancy = createOccupancy();
  const liveById = new Map<string, ScheduleAssignment>();
  const countByTeacher = new Map<string, number>();
  const countBySubject = new Map<string, number>();
  let seq = 0;

  const candOf = (a: ScheduleAssignment): Candidate => ({
    timeSlot: a.timeSlot,
    roomId: a.roomId,
    slotKey: slotKeyOf(a.timeSlot),
  });

  const addLive = (a: ScheduleAssignment): void => {
    const cand = candOf(a);
    place(occupancy, repBySubject.get(a.subjectId)!, cand);
    liveById.set(a.id, a);
    countByTeacher.set(a.teacherId, (countByTeacher.get(a.teacherId) ?? 0) + 1);
    countBySubject.set(a.subjectId, (countBySubject.get(a.subjectId) ?? 0) + 1);
  };
  const removeLive = (a: ScheduleAssignment): void => {
    unplace(occupancy, repBySubject.get(a.subjectId)!, candOf(a));
    liveById.delete(a.id);
    countByTeacher.set(a.teacherId, (countByTeacher.get(a.teacherId) ?? 1) - 1);
    countBySubject.set(a.subjectId, (countBySubject.get(a.subjectId) ?? 1) - 1);
  };
  const placeNew = (subjectId: string, cand: Candidate): ScheduleAssignment => {
    const rep = repBySubject.get(subjectId)!;
    // Input may already carry ids from an earlier repair pass; never reuse one
    let id: string;
    do {
      seq += 1;
      id = `R${seq}`;
    } while (liveById.has(id));
    const a: ScheduleAssignment = {
      id,
      subjectId,
      teacherId: rep.teacherId,
      roomId: cand.roomId,
      classGroupId: rep.classGroupId,
      timeSlot: { ...cand.timeSlot },
    };
    addLive(a);
    return a;
  };
  const remainingOf = (subjectId: string): number =>
    (subjectById.get(subjectId)?.periodsPerWeek ?? 0) -
    (countBySubject.get(subjectId) ?? 0);
  const feasibleAt = (subjectId: string, cand: Candidate): boolean =>
    isHardFeasible(occupancy, repBySubject.get(subjectId)!, cand, gates);
  const candidatesFor = (subjectId: string): Candidate[] => {
    const rep = repBySubject.get(subjectId)!;
    const rooms = roomsForDemand(input.rooms, rep);
    const out: Candidate[] = [];
    for (const slot of input.timeSlots) {
      const slotKey = slotKeyOf(slot);
      for (const room of rooms) {
        out.push({ timeSlot: slot, roomId: room.id, slotKey });
      }
    }
    return out;
  };
  /** Lexicographic potential: teachers at minimum, Σ min(placed, minimum), total placed */
  const potential = (): [number, number, number] => {
    let met = 0;
    let coverage = 0;
    for (const t of input.teachers) {
      const min = minBy.get(t.id) ?? 0;
      if (min <= 0) continue;
      const placed = countByTeacher.get(t.id) ?? 0;
      if (placed >= min) met += 1;
      coverage += Math.min(placed, min);
    }
    return [met, coverage, liveById.size];
  };
  const improvesOn = (
    after: [number, number, number],
    before: [number, number, number]
  ): boolean => {
    for (let i = 0; i < 3; i++) {
      if (after[i] !== before[i]) return after[i]! > before[i]!;
    }
    return false;
  };
  const underMin = (teacherId: string): boolean => {
    const min = minBy.get(teacherId) ?? 0;
    return min > 0 && (countByTeacher.get(teacherId) ?? 0) < min;
  };

  for (const a of assignments) {
    addLive({ ...a, timeSlot: { ...a.timeSlot } });
  }

  const fillFree = (excludeTeacherId?: string): boolean => {
    let progressed = false;
    const order = input.subjects
      .filter(
        (s) =>
          remainingOf(s.id) > 0 && s.assignedTeacherId !== excludeTeacherId
      )
      .sort(
        (a, b) =>
          Number(!underMin(a.assignedTeacherId)) -
          Number(!underMin(b.assignedTeacherId))
      );
    for (const s of order) {
      while (remainingOf(s.id) > 0) {
        if (Date.now() >= deadlineMs) return progressed;
        const cand = candidatesFor(s.id).find((c) => feasibleAt(s.id, c));
        if (!cand) break;
        placeNew(s.id, cand);
        progressed = true;
      }
    }
    return progressed;
  };

  const trySwap = (teacherId: string): boolean => {
    const before = potential();
    for (const s of input.subjects) {
      if (s.assignedTeacherId !== teacherId || remainingOf(s.id) <= 0) continue;
      for (const cand of candidatesFor(s.id)) {
        if (Date.now() >= deadlineMs) return false;
        if (feasibleAt(s.id, cand)) continue;
        const blockers = [...liveById.values()].filter(
          (x) => slotKeyOf(x.timeSlot) === cand.slotKey
        );
        for (const X of blockers) {
          if (X.teacherId === teacherId) continue;
          removeLive(X);
          if (!feasibleAt(s.id, cand)) {
            addLive(X);
            continue;
          }
          const incoming = placeNew(s.id, cand);
          let reseated = false;
          for (const c2 of candidatesFor(X.subjectId)) {
            if (feasibleAt(X.subjectId, c2)) {
              placeNew(X.subjectId, c2);
              reseated = true;
              break;
            }
          }
          if (reseated || improvesOn(potential(), before)) return true;
          removeLive(incoming);
          addLive(X);
        }
      }
    }
    return false;
  };

  let improved = true;
  while (improved && Date.now() < deadlineMs) {
    improved = fillFree();
    const under = input.teachers
      .filter((t) => underMin(t.id))
      .map((t) => t.id);
    for (const teacherId of under) {
      if (trySwap(teacherId)) {
        improved = true;
        break;
      }
    }
  }

  // Ruin & recreate: release some periods of one teacher, refill the others
  // (that teacher excluded from refilling), keep the result only if it improves.
  const rand = mulberry32(20260601);
  const withMin = input.teachers.filter((t) => (minBy.get(t.id) ?? 0) > 0);
  const restore = (snapshot: ScheduleAssignment[]): void => {
    occupancy = createOccupancy();
    liveById.clear();
    countByTeacher.clear();
    countBySubject.clear();
    for (const a of snapshot) addLive(a);
  };
  while (withMin.length > 0 && Date.now() < deadlineMs) {
    const snapshot = [...liveById.values()].map((a) => ({
      ...a,
      timeSlot: { ...a.timeSlot },
    }));
    const before = potential();
    const donor = withMin[Math.floor(rand() * withMin.length)]!;
    const own = snapshot
      .filter((a) => a.teacherId === donor.id)
      .sort(() => rand() - 0.5);
    const release = 1 + Math.floor(rand() * Math.min(6, own.length));
    for (let i = 0; i < release; i++) {
      const a = liveById.get(own[i]!.id);
      if (a) removeLive(a);
    }
    for (let round = 0; round < 6; round++) {
      if (!fillFree(donor.id)) break;
    }
    if (!improvesOn(potential(), before)) restore(snapshot);
  }

  return [...liveById.values()].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  );
}

function solveScheduleOnce(
  input: ScheduleInput,
  seed: number,
  timeBudgetMs: number
): ScheduleResult {
  const startedAt = Date.now();
  const rand = mulberry32(seed);

  const gates = buildHardGateMaps(input);
  const roomsById = new Map(input.rooms.map((r) => [r.id, r]));

  let demands = expandLessonDemands(input);
  const deadline = startedAt + timeBudgetMs;
  // Keep subject period-blocks intact; only shuffle/order across subjects
  demands = orderDemandsByMrv(
    demands.slice(),
    input.timeSlots,
    input.rooms,
    createOccupancy(),
    rand,
    gates
  );

  let bestAssignments: ScheduleAssignment[] = [];
  let bestDepth = -1;
  let bestScore = -Infinity;
  let timedOut = false;
  let foundComplete = false;
  let assignmentSeq = 0;
  let expansions = 0;
  let lastImproveAt = startedAt;

  /** Prefer deeper partials; run soft fitness only on complete solutions (perf). */
  const considerPartial = (
    partial: ScheduleAssignment[],
    complete: boolean
  ) => {
    const depth = partial.length;
    const score = complete
      ? softFitness(input, partial).score
      : depth * 1_000_000;
    if (depth > bestDepth || (depth === bestDepth && score > bestScore)) {
      bestDepth = depth;
      bestScore = score;
      bestAssignments = partial.map((a) => ({
        ...a,
        timeSlot: { ...a.timeSlot },
      }));
      lastImproveAt = Date.now();
    }
  };

  const timeSlotByDayPeriod = new Map<string, TimeSlot>();
  for (const s of input.timeSlots) {
    timeSlotByDayPeriod.set(`${s.day}_P${s.period}`, s);
  }

  // Hoist once — rebuild inside buildBlockStarts was a hot-path tax
  const slotsByDay = new Map<string, TimeSlot[]>();
  for (const s of input.timeSlots) {
    const list = slotsByDay.get(s.day) ?? [];
    list.push(s);
    slotsByDay.set(s.day, list);
  }
  for (const list of slotsByDay.values()) {
    list.sort((a, b) => a.period - b.period);
  }

  /**
   * Starts where a forward window of `blockLen` consecutive periods fits.
   * P4→P5 allowed (เว้นพักเที่ยงแล้วต่อบ่าย); never across days.
   */
  const buildBlockStarts = (
    demand: LessonDemand,
    blockLen: number,
    occupancy: Occupancy
  ): Candidate[] => {
    const starts: Candidate[] = [];
    const eligibleRooms = roomsForDemand(input.rooms, demand);
    for (const daySlots of slotsByDay.values()) {
      for (const room of eligibleRooms) {
        for (let i = 0; i <= daySlots.length - blockLen; i++) {
          const window = daySlots.slice(i, i + blockLen);
          let seqOk = true;
          for (let j = 1; j < window.length; j++) {
            if (window[j]!.period !== window[j - 1]!.period + 1) {
              seqOk = false;
              break;
            }
          }
          if (!seqOk) continue;

          const trial: Candidate[] = [];
          let ok = true;
          for (const slot of window) {
            const c: Candidate = {
              timeSlot: slot,
              roomId: room.id,
              slotKey: slotKeyOf(slot),
            };
            if (!isHardFeasible(occupancy, demand, c, gates)) {
              ok = false;
              break;
            }
            place(occupancy, demand, c);
            trial.push(c);
          }
          for (let k = trial.length - 1; k >= 0; k--) {
            unplace(occupancy, demand, trial[k]!);
          }
          if (ok && window[0]) {
            starts.push({
              timeSlot: window[0],
              roomId: room.id,
              slotKey: slotKeyOf(window[0]),
            });
          }
        }
      }
    }
    return shuffleInPlace(starts, rand);
  };

  const shouldStopSearch = (partial: ScheduleAssignment[]): boolean => {
    const now = Date.now();
    if (now >= deadline) {
      timedOut = true;
      considerPartial(partial, false);
      return true;
    }
    // Plateau only late in the slice when we're already one period short —
    // earlier cutoffs left locked/activity leftovers unplaced.
    if (demands.length <= 40) {
      const sliceElapsed = now - startedAt;
      if (
        bestDepth > 0 &&
        bestDepth >= demands.length - 1 &&
        sliceElapsed >= Math.max(700, Math.floor(timeBudgetMs * 0.8)) &&
        now - lastImproveAt >= PLATEAU_MS
      ) {
        timedOut = true;
        considerPartial(partial, false);
        return true;
      }
    }
    return false;
  };

  const search = (
    index: number,
    partial: ScheduleAssignment[],
    occupancy: Occupancy
  ): void => {
    if (foundComplete) return;

    expansions += 1;
    if (expansions % 96 === 0 && shouldStopSearch(partial)) {
      return;
    }

    if (index === demands.length) {
      considerPartial(partial, true);
      foundComplete = true;
      return;
    }

    const demand = demands[index]!;
    const blockLen = gates.subjectPeriodTotals.get(demand.subjectId) ?? 1;
    const blockDemands = demands.slice(index, index + blockLen);
    const atomic =
      blockDemands.length === blockLen &&
      blockDemands.every((d) => d.subjectId === demand.subjectId);

    // Place entire ช-hour block in one move (P4→P5 lunch skip OK)
    if (atomic && blockLen >= 1) {
      const starts = buildBlockStarts(demand, blockLen, occupancy);
      // Prefer P1 / P6 starts for large blocks so one day can hold two ช≥5 lessons
      const packRank = (period: number) =>
        period === 1 || period === 6 ? 0 : period === 5 ? 1 : 2;
      starts.sort((a, b) => {
        const pr =
          packRank(a.timeSlot.period) - packRank(b.timeSlot.period);
        if (pr !== 0) return pr;
        const sa = softHeuristicDelta(demand, a, partial, roomsById, gates);
        const sb = softHeuristicDelta(demand, b, partial, roomsById, gates);
        return sb - sa;
      });
      if (starts.length === 0) {
        considerPartial(partial, false);
        return;
      }

      for (const start of starts) {
        if (foundComplete || timedOut) return;
        if (expansions % 96 === 0 && shouldStopSearch(partial)) return;

        const placedCands: Candidate[] = [];
        let ok = true;
        for (let o = 0; o < blockLen; o++) {
          const period = start.timeSlot.period + o;
          const slot = timeSlotByDayPeriod.get(
            `${start.timeSlot.day}_P${period}`
          );
          if (!slot) {
            ok = false;
            break;
          }
          const c: Candidate = {
            timeSlot: slot,
            roomId: start.roomId,
            slotKey: slotKeyOf(slot),
          };
          if (!isHardFeasible(occupancy, demand, c, gates)) {
            ok = false;
            break;
          }
          place(occupancy, demand, c);
          placedCands.push(c);
          assignmentSeq += 1;
          partial.push({
            id: `A${assignmentSeq}`,
            subjectId: demand.subjectId,
            teacherId: demand.teacherId,
            roomId: c.roomId,
            classGroupId: demand.classGroupId,
            timeSlot: { ...c.timeSlot },
          });
        }

        if (ok && placedCands.length === blockLen) {
          search(index + blockLen, partial, occupancy);
        }

        for (let k = placedCands.length - 1; k >= 0; k--) {
          partial.pop();
          unplace(occupancy, demand, placedCands[k]!);
        }
        if (foundComplete || timedOut) return;
      }
      return;
    }

    // Fallback: single-period placement
    const candidates = buildCandidates(
      demand,
      input.timeSlots,
      input.rooms,
      occupancy,
      rand,
      gates
    );
    candidates.sort((a, b) => {
      const sa = softHeuristicDelta(demand, a, partial, roomsById, gates);
      const sb = softHeuristicDelta(demand, b, partial, roomsById, gates);
      return sb - sa;
    });
    if (candidates.length === 0) {
      considerPartial(partial, false);
      return;
    }
    for (const candidate of candidates) {
      if (foundComplete || timedOut) return;
      assignmentSeq += 1;
      place(occupancy, demand, candidate);
      partial.push({
        id: `A${assignmentSeq}`,
        subjectId: demand.subjectId,
        teacherId: demand.teacherId,
        roomId: candidate.roomId,
        classGroupId: demand.classGroupId,
        timeSlot: { ...candidate.timeSlot },
      });
      search(index + 1, partial, occupancy);
      partial.pop();
      unplace(occupancy, demand, candidate);
      if (foundComplete || timedOut) return;
    }
  };

  search(0, [], createOccupancy());

  // Greedy repair: fill leftover periods into the best hard-feasible partial
  // (common when timeout stops one period short of 100%).
  if (bestAssignments.length < demands.length) {
    const occ = createOccupancy();
    const repaired: ScheduleAssignment[] = bestAssignments.map((a) => ({
      ...a,
      timeSlot: { ...a.timeSlot },
    }));
    const placedCount = new Map<string, number>();
    const demandBySubject = new Map<string, LessonDemand>();
    const needCount = new Map<string, number>();
    for (const d of demands) {
      needCount.set(d.subjectId, (needCount.get(d.subjectId) ?? 0) + 1);
      demandBySubject.set(d.subjectId, d);
    }
    for (const a of repaired) {
      const d = demandBySubject.get(a.subjectId);
      if (!d) continue;
      place(occ, d, {
        timeSlot: a.timeSlot,
        roomId: a.roomId,
        slotKey: slotKeyOf(a.timeSlot),
      });
      placedCount.set(a.subjectId, (placedCount.get(a.subjectId) ?? 0) + 1);
    }
    // Prefer whole ช-blocks for subjects not started yet
    for (const [subjectId, need] of needCount) {
      const demand = demandBySubject.get(subjectId);
      if (!demand) continue;
      let have = placedCount.get(subjectId) ?? 0;
      if (have === 0 && need >= 1) {
        const starts = buildBlockStarts(demand, need, occ);
        starts.sort((a, b) => {
          const sa = softHeuristicDelta(demand, a, repaired, roomsById, gates);
          const sb = softHeuristicDelta(demand, b, repaired, roomsById, gates);
          return sb - sa;
        });
        const start = starts[0];
        if (start) {
          let ok = true;
          const trial: Candidate[] = [];
          for (let o = 0; o < need; o++) {
            const period = start.timeSlot.period + o;
            const slot = timeSlotByDayPeriod.get(
              `${start.timeSlot.day}_P${period}`
            );
            if (!slot) {
              ok = false;
              break;
            }
            const c: Candidate = {
              timeSlot: slot,
              roomId: start.roomId,
              slotKey: slotKeyOf(slot),
            };
            if (!isHardFeasible(occ, demand, c, gates)) {
              ok = false;
              break;
            }
            place(occ, demand, c);
            trial.push(c);
          }
          if (ok && trial.length === need) {
            for (const c of trial) {
              assignmentSeq += 1;
              repaired.push({
                id: `A${assignmentSeq}`,
                subjectId: demand.subjectId,
                teacherId: demand.teacherId,
                roomId: c.roomId,
                classGroupId: demand.classGroupId,
                timeSlot: { ...c.timeSlot },
              });
            }
            have = need;
            placedCount.set(subjectId, have);
            continue;
          }
          for (let k = trial.length - 1; k >= 0; k--) {
            unplace(occ, demand, trial[k]!);
          }
        }
      }
      while (have < need) {
        const candidates = buildCandidates(
          demand,
          input.timeSlots,
          input.rooms,
          occ,
          rand,
          gates
        );
        candidates.sort((a, b) => {
          const sa = softHeuristicDelta(demand, a, repaired, roomsById, gates);
          const sb = softHeuristicDelta(demand, b, repaired, roomsById, gates);
          return sb - sa;
        });
        const candidate = candidates[0];
        if (!candidate) break;
        assignmentSeq += 1;
        place(occ, demand, candidate);
        repaired.push({
          id: `A${assignmentSeq}`,
          subjectId: demand.subjectId,
          teacherId: demand.teacherId,
          roomId: candidate.roomId,
          classGroupId: demand.classGroupId,
          timeSlot: { ...candidate.timeSlot },
        });
        have += 1;
        placedCount.set(subjectId, have);
      }
    }
    // One-level displace repair: free a room at a teacher+group-free slot by
    // moving its occupant, then place the leftover demand (fixes near-100%).
    if (repaired.length < demands.length) {
      for (const [subjectId, need] of needCount) {
        const demand = demandBySubject.get(subjectId);
        if (!demand) continue;
        let have = placedCount.get(subjectId) ?? 0;
        while (have < need) {
          let placedOne = false;
          for (const timeSlot of input.timeSlots) {
            if (placedOne) break;
            const slotKey = slotKeyOf(timeSlot);
            const rooms = roomsForDemand(input.rooms, demand);
            for (const room of rooms) {
              const candidate: Candidate = {
                timeSlot,
                roomId: room.id,
                slotKey,
              };
              if (isHardFeasible(occ, demand, candidate, gates)) {
                assignmentSeq += 1;
                const assignment: ScheduleAssignment = {
                  id: `A${assignmentSeq}`,
                  subjectId: demand.subjectId,
                  teacherId: demand.teacherId,
                  roomId: room.id,
                  classGroupId: demand.classGroupId,
                  timeSlot: { ...timeSlot },
                };
                place(occ, demand, candidate);
                repaired.push(assignment);
                have += 1;
                placedCount.set(subjectId, have);
                placedOne = true;
                break;
              }

              // Room blocked — try moving the occupant away first
              const blockerIdx = repaired.findIndex(
                (a) =>
                  a.roomId === room.id &&
                  a.timeSlot.day === timeSlot.day &&
                  a.timeSlot.period === timeSlot.period
              );
              if (blockerIdx < 0) continue;
              const blocker = repaired[blockerIdx]!;
              const blockerDemand = demandBySubject.get(blocker.subjectId);
              if (!blockerDemand) continue;

              const blockerCandidate: Candidate = {
                timeSlot: blocker.timeSlot,
                roomId: blocker.roomId,
                slotKey: slotKeyOf(blocker.timeSlot),
              };
              unplace(occ, blockerDemand, blockerCandidate);
              repaired.splice(blockerIdx, 1);
              placedCount.set(
                blocker.subjectId,
                (placedCount.get(blocker.subjectId) ?? 1) - 1
              );

              const canPlaceDemand = isHardFeasible(
                occ,
                demand,
                candidate,
                gates
              );
              let movedBlocker: ScheduleAssignment | null = null;
              if (canPlaceDemand) {
                place(occ, demand, candidate);
                const alt = buildCandidates(
                  blockerDemand,
                  input.timeSlots,
                  input.rooms,
                  occ,
                  rand,
                  gates
                );
                alt.sort((a, b) => {
                  const sa = softHeuristicDelta(
                    blockerDemand,
                    a,
                    repaired,
                    roomsById,
                    gates
                  );
                  const sb = softHeuristicDelta(
                    blockerDemand,
                    b,
                    repaired,
                    roomsById,
                    gates
                  );
                  return sb - sa;
                });
                const altCand = alt[0];
                if (altCand) {
                  assignmentSeq += 1;
                  movedBlocker = {
                    id: `A${assignmentSeq}`,
                    subjectId: blockerDemand.subjectId,
                    teacherId: blockerDemand.teacherId,
                    roomId: altCand.roomId,
                    classGroupId: blockerDemand.classGroupId,
                    timeSlot: { ...altCand.timeSlot },
                  };
                  place(occ, blockerDemand, altCand);
                } else {
                  unplace(occ, demand, candidate);
                }
              }

              if (canPlaceDemand && movedBlocker) {
                assignmentSeq += 1;
                repaired.push({
                  id: `A${assignmentSeq}`,
                  subjectId: demand.subjectId,
                  teacherId: demand.teacherId,
                  roomId: room.id,
                  classGroupId: demand.classGroupId,
                  timeSlot: { ...timeSlot },
                });
                repaired.push(movedBlocker);
                have += 1;
                placedCount.set(subjectId, have);
                placedCount.set(
                  blocker.subjectId,
                  (placedCount.get(blocker.subjectId) ?? 0) + 1
                );
                placedOne = true;
                break;
              }

              // Restore blocker
              place(occ, blockerDemand, blockerCandidate);
              repaired.splice(blockerIdx, 0, blocker);
              placedCount.set(
                blocker.subjectId,
                (placedCount.get(blocker.subjectId) ?? 0) + 1
              );
            }
          }
          if (!placedOne) break;
        }
      }
    }

    if (repaired.length > bestAssignments.length) {
      bestAssignments = repaired;
      bestDepth = repaired.length;
    }
  }

  const elapsedMs = Date.now() - startedAt;
  const context = buildConstraintContext(input, bestAssignments);
  const hardEval = evaluateRules(hardRules, context);
  // Occupancy search should already be hard-clean; keep only if verified.
  const safeAssignments =
    hardEval.hardConflictCount === 0 ? bestAssignments : [];

  const finalContext = buildConstraintContext(input, safeAssignments);
  const softEval = evaluateRules(softRules, finalContext);

  const roomUtilizationPercent = computeRoomUtilizationPercent(
    safeAssignments,
    input.rooms.length,
    input.timeSlots.length
  );
  const teacherWorkloadBalance = computeTeacherWorkloadBalance(
    safeAssignments,
    input.teachers.map((t) => t.id)
  );

  const completionRate = completionOf(safeAssignments.length, demands.length);
  const isPartial = completionRate < 100;

  const fitnessScore =
    safeAssignments.length === 0 && demands.length > 0
      ? Number.NEGATIVE_INFINITY
      : -softEval.softPenaltyTotal;

  return {
    assignments: safeAssignments,
    conflicts: softEval.conflicts,
    // Returned schedule is always hard-clean (or empty)
    hardConflictCount: 0,
    softPenaltyTotal: softEval.softPenaltyTotal,
    fitnessScore,
    seed,
    elapsedMs,
    executionTimeMs: elapsedMs,
    roomUtilizationPercent,
    teacherWorkloadBalance,
    completionRate,
    isPartial,
    // Only surface timeout when the returned schedule is still incomplete
    timedOut: timedOut && isPartial,
    totalRequiredSlots: demands.length,
  };
}

/**
 * Naive greedy baseline for competition benchmarks.
 * Only avoids basic double-booking (teacher/room/group) and ignores
 * unavailable slots, maxHoursPerDay, and preferred room types — so it
 * typically accumulates H4–H8 hard conflicts that CSP prevents.
 */
export function solveNaiveGreedy(
  input: ScheduleInput,
  seed = 42
): ScheduleResult {
  const startedAt = Date.now();
  const rand = mulberry32(seed);
  const occupancy = createOccupancy();
  const demands = shuffleInPlace(expandLessonDemands(input).slice(), rand);
  const assignments: ScheduleAssignment[] = [];
  let assignmentSeq = 0;

  for (const demand of demands) {
    let placed = false;
    const slots = shuffleInPlace(input.timeSlots.slice(), rand);
    const rooms = shuffleInPlace(input.rooms.slice(), rand);

    for (const timeSlot of slots) {
      if (placed) break;
      const key = slotKeyOf(timeSlot);
      for (const room of rooms) {
        const candidate: Candidate = {
          timeSlot,
          roomId: room.id,
          slotKey: key,
        };
        // Naive: only H1–H3 occupancy checks
        if (occupancy.teachers.has(occupancyKey(demand.teacherId, key))) continue;
        if (occupancy.rooms.has(occupancyKey(room.id, key))) continue;
        if (occupancy.groups.has(occupancyKey(demand.classGroupId, key))) continue;
        let parallelHit = false;
        for (const parallelId of demand.parallelGroupIds) {
          if (occupancy.groups.has(occupancyKey(parallelId, key))) {
            parallelHit = true;
            break;
          }
        }
        if (parallelHit) continue;
        let coHit = false;
        for (const coId of demand.coGroupIds) {
          if (occupancy.groups.has(occupancyKey(coId, key))) {
            coHit = true;
            break;
          }
        }
        if (coHit) continue;

        assignmentSeq += 1;
        const assignment: ScheduleAssignment = {
          id: `N${assignmentSeq}`,
          subjectId: demand.subjectId,
          teacherId: demand.teacherId,
          roomId: room.id,
          classGroupId: demand.classGroupId,
          timeSlot: { ...timeSlot },
        };
        place(occupancy, demand, candidate);
        assignments.push(assignment);
        placed = true;
        break;
      }
    }
  }

  const elapsedMs = Date.now() - startedAt;
  const hard = checkHardConstraints(input, assignments);
  const context = buildConstraintContext(input, assignments);
  const softEval = evaluateRules(softRules, context);
  const totalRequiredSlots = expandLessonDemands(input).length;
  const completionRate = completionOf(assignments.length, totalRequiredSlots);
  const incompletenessPenalty = (totalRequiredSlots - assignments.length) * 10;

  return {
    assignments,
    conflicts: [...hard.conflicts, ...softEval.conflicts],
    hardConflictCount: hard.hardConflictCount,
    softPenaltyTotal: softEval.softPenaltyTotal,
    fitnessScore:
      assignments.length === 0
        ? Number.NEGATIVE_INFINITY
        : -softEval.softPenaltyTotal -
          hard.hardConflictCount * 50 -
          incompletenessPenalty,
    seed,
    elapsedMs,
    executionTimeMs: elapsedMs,
    roomUtilizationPercent: computeRoomUtilizationPercent(
      assignments,
      input.rooms.length,
      input.timeSlots.length
    ),
    teacherWorkloadBalance: computeTeacherWorkloadBalance(
      assignments,
      input.teachers.map((t) => t.id)
    ),
    completionRate,
    isPartial: completionRate < 100,
    totalRequiredSlots,
  };
}
