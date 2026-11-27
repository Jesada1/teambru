import {
  buildParsedUploadState,
  buildScheduleInputFromState,
  parseJsonText,
} from "../lib/parseUploadFile";
import { generateMockDataset } from "../lib/mockData";
import { solveSchedule } from "../engine/solver";

function assert(cond: unknown, msg: string): void {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exit(1);
  }
  console.log("ok:", msg);
}

// 1) Entity-map (ScheduleInput shape)
const input = generateMockDataset("small");
const json1 = JSON.stringify({
  teachers: input.teachers,
  subjects: input.subjects,
  rooms: input.rooms,
  classGroups: input.classGroups,
  timeSlots: input.timeSlots,
});
const state1 = buildParsedUploadState(parseJsonText(json1));
assert(state1.errorRowCount === 0, `entity-map: 0 error rows (got ${state1.errorRowCount})`);
const built1 = buildScheduleInputFromState(state1);
assert(built1.input != null, "entity-map: builds ScheduleInput");
const res = solveSchedule(built1.input!, 42);
console.log("   solver ok, assignments:", JSON.stringify(Object.keys(res)));

// 2) Wrapper + numeric ids + object slots
const json2 = JSON.stringify({
  data: {
    teachers: [
      {
        id: 1,
        name: "ครู A",
        maxHoursPerWeek: 20,
        unavailableSlots: [{ day: "mon", period: 1 }, "TUE_P2"],
      },
    ],
    subjects: [
      {
        id: 10,
        code: "S1",
        name: "Math",
        periodsPerWeek: 2,
        requiredRoomType: "THEORY",
        assignedTeacherId: 1,
        classGroupId: 5,
      },
    ],
    rooms: [{ id: 3, name: "R1", type: "THEORY", capacity: 40 }],
    classGroups: [{ id: 5, groupName: "G1", studentCount: 30, department: "IT" }],
  },
});
const state2 = buildParsedUploadState(parseJsonText(json2));
assert(state2.errorRowCount === 0, `wrapper/numeric: 0 error rows (got ${state2.errorRowCount})`);
assert(state2.teachers[0]?.unavailableSlots === "MON_P1|TUE_P2", "object slots → MON_P1|TUE_P2");
assert(buildScheduleInputFromState(state2).input != null, "wrapper: builds input");

// 3) Flat array with entity column
const json3 = JSON.stringify([
  { entity: "teacher", id: "T1", name: "A", maxHoursPerWeek: 10 },
  { entity: "room", id: "R1", name: "R", type: "LAB", capacity: 20 },
]);
const state3 = buildParsedUploadState(parseJsonText(json3));
assert(state3.totalRowCount === 2, "flat array: 2 rows recognized");

// 4) Errors
for (const bad of ["", "{not json", "{}", "[]"]) {
  let threw = false;
  try {
    parseJsonText(bad);
  } catch {
    threw = true;
  }
  assert(threw, `rejects ${JSON.stringify(bad)}`);
}
console.log("ALL JSON SMOKE TESTS PASSED");

