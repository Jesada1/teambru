/**
 * Smoke: two subjects locked to the SAME room + overlapping time
 * must NOT both be fully placed (H2 room overlap).
 *
 * Run: npx tsx scripts/smoke-room-lock-conflict.ts
 */
import {
  buildRequirementsText,
  emptyRequirementsForm,
  emptyTimedRow,
  findSubjectRoomLockConflicts,
} from "../lib/buildRequirementsText";
import { applyUserRequirements } from "../lib/parseUserRequirements";
import { generateDefaultTimeSlots } from "../lib/mockData";
import {
  checkHardConstraints,
  expandLessonDemands,
  solveSchedule,
} from "../engine/solver";
import type { ScheduleInput } from "../types/schedule";

function baseInput(): ScheduleInput {
  return {
    teachers: [
      {
        id: "T1",
        name: "ครูเอ",
        maxHoursPerDay: 8,
        maxHoursPerWeek: 30,
        unavailableSlots: [],
      },
      {
        id: "T2",
        name: "ครูบี",
        maxHoursPerDay: 8,
        maxHoursPerWeek: 30,
        unavailableSlots: [],
      },
    ],
    rooms: [
      {
        id: "R_11403",
        name: "11403",
        type: "THEORY",
        capacity: 40,
        unavailableSlots: [],
      },
      {
        id: "R_11404",
        name: "11404",
        type: "THEORY",
        capacity: 40,
        unavailableSlots: [],
      },
    ],
    classGroups: [
      {
        id: "G1",
        groupName: "สทลส.21",
        studentCount: 30,
        department: "IT",
        parallelGroupIds: [],
      },
      {
        id: "G2",
        groupName: "สทลส.22",
        studentCount: 30,
        department: "IT",
        parallelGroupIds: [],
      },
    ],
    subjects: [
      {
        id: "S1",
        code: "SUB-A",
        name: "Subject A",
        periodsPerWeek: 4,
        requiredRoomType: "THEORY",
        assignedTeacherId: "T1",
        classGroupId: "G1",
      },
      {
        id: "S2",
        code: "SUB-B",
        name: "Subject B",
        periodsPerWeek: 4,
        requiredRoomType: "THEORY",
        assignedTeacherId: "T2",
        classGroupId: "G2",
      },
    ],
    timeSlots: generateDefaultTimeSlots(),
  };
}

const form = emptyRequirementsForm();
const a = emptyTimedRow();
a.target = "SUB-A Subject A";
a.day = "MON";
a.time = "morning";
a.room = "11403";
const b = emptyTimedRow();
b.target = "SUB-B Subject B";
b.day = "MON";
b.time = "morning";
b.room = "11403"; // same room + same morning → must conflict
form.subjectLocks = [a, b];

const formConflicts = findSubjectRoomLockConflicts(form);
if (formConflicts.length !== 1) {
  throw new Error(
    `form should flag 1 room conflict, got ${formConflicts.length}`
  );
}
console.log("FORM CONFLICT:", formConflicts[0]);

// Control: same room but afternoon vs morning → no conflict
const okForm = emptyRequirementsForm();
const okA = emptyTimedRow();
okA.target = "SUB-A Subject A";
okA.day = "MON";
okA.time = "morning";
okA.room = "11403";
const okB = emptyTimedRow();
okB.target = "SUB-B Subject B";
okB.day = "MON";
okB.time = "afternoon";
okB.room = "11403";
okForm.subjectLocks = [okA, okB];
if (findSubjectRoomLockConflicts(okForm).length !== 0) {
  throw new Error("morning+afternoon same room should NOT conflict");
}

const text = buildRequirementsText(form);
console.log("NL:\n", text);

const { input, summary } = applyUserRequirements(baseInput(), text);
console.log("SUMMARY:", summary);
console.log(
  "locks:",
  input.subjects.map((s) => ({
    code: s.code,
    preferredRoomId: s.preferredRoomId,
    lockedSlots: s.lockedSlots,
    periodsPerWeek: s.periodsPerWeek,
  }))
);

const demands = expandLessonDemands(input).length;
const result = solveSchedule(input, { seed: 42, timeLimitMs: 5000 });
const hard = checkHardConstraints(input, result.assignments);

const byRoomSlot = new Map<string, string[]>();
for (const asg of result.assignments) {
  const key = `${asg.roomId}|${asg.timeSlot.day}_P${asg.timeSlot.period}`;
  const list = byRoomSlot.get(key) ?? [];
  list.push(asg.subjectId);
  byRoomSlot.set(key, list);
}
const doubleBooked = [...byRoomSlot.entries()].filter(
  ([, ids]) => ids.length > 1
);

const s1Placed = result.assignments.filter((x) => x.subjectId === "S1").length;
const s2Placed = result.assignments.filter((x) => x.subjectId === "S2").length;
const bothFullyPlaced = s1Placed >= 4 && s2Placed >= 4;

console.log({
  demands,
  placed: result.assignments.length,
  s1Placed,
  s2Placed,
  completionRate: result.completionRate,
  isPartial: result.isPartial,
  hardConflictCount: hard.hardConflictCount,
  doubleBooked,
});

if (doubleBooked.length > 0) {
  throw new Error(
    `H2 violated: room double-booked at ${JSON.stringify(doubleBooked)}`
  );
}
if (hard.hardConflictCount > 0) {
  throw new Error(`unexpected hard conflicts: ${hard.hardConflictCount}`);
}
if (bothFullyPlaced) {
  throw new Error(
    "BUG: both subjects fully placed in same room+morning — should be impossible"
  );
}

// Expected: incomplete / only one subject gets the morning room slots
console.log(
  "SMOKE OK — overlapping same-room locks correctly blocked (cannot both place fully)"
);
