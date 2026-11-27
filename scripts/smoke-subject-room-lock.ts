/**
 * Smoke: subject lock + room from form → preferredRoomId
 * Run: npx tsx scripts/smoke-subject-room-lock.ts
 */
import {
  buildRequirementsText,
  emptyRequirementsForm,
  emptyTimedRow,
} from "../lib/buildRequirementsText";
import { applyUserRequirements } from "../lib/parseUserRequirements";
import type { ScheduleInput } from "../types/schedule";

const form = emptyRequirementsForm();
const row = emptyTimedRow();
row.target = "31901-2005 Back-End Development";
row.day = "MON";
row.time = "morning";
row.room = "11403";
form.subjectLocks = [row];
const text = buildRequirementsText(form);
console.log("TEXT:", text);

const base: ScheduleInput = {
  teachers: [
    {
      id: "T1",
      name: "A",
      maxHoursPerDay: 6,
      maxHoursPerWeek: 20,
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
      id: "R_11406",
      name: "11406",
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
  ],
  subjects: [
    {
      id: "S1",
      code: "31901-2005",
      name: "Back-End Development",
      periodsPerWeek: 4,
      requiredRoomType: "THEORY",
      assignedTeacherId: "T1",
      classGroupId: "G1",
    },
  ],
  timeSlots: [],
};

const { input, summary } = applyUserRequirements(base, text);
console.log("SUMMARY:", summary);
const subj = input.subjects[0]!;
console.log("preferredRoomId:", subj.preferredRoomId);
console.log("lockedSlots:", subj.lockedSlots);

if (!text.includes("ล็อกห้อง 11403")) throw new Error("NL missing room");
if (subj.preferredRoomId !== "R_11403") throw new Error("preferredRoomId");
if (!subj.lockedSlots?.includes("MON_P1")) throw new Error("MON_P1");
if (!subj.lockedSlots?.includes("MON_P4")) throw new Error("MON_P4");
console.log("SMOKE OK");
