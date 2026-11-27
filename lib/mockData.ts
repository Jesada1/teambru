import type {
  ClassGroup,
  DayOfWeek,
  Room,
  RoomType,
  ScheduleInput,
  Subject,
  Teacher,
  TimeSlot,
  TimeSlotId,
} from "../types/schedule";
import { synthesizeStudentsFromGroups } from "./students";
import { TIME_PROFILES, type TimeProfileId } from "./timeProfiles";

export type DatasetSize = "small" | "medium" | "large";

/** Approximate total entity rows generated for each preset */
export const DATASET_ROW_TARGETS: Record<DatasetSize, number> = {
  small: 10,
  medium: 50,
  large: 200,
};

const DAYS: DayOfWeek[] = ["MON", "TUE", "WED", "THU", "FRI"];
const ROOM_TYPES: RoomType[] = ["THEORY", "LAB", "SPECIFIC"];
const DEPARTMENTS = ["AI", "IT", "Business", "Engineering", "Design"];

/** Default school day (10 periods) — see lib/timeProfiles.ts */
const PERIOD_TIMES = TIME_PROFILES.school10;

export function generateDefaultTimeSlots(
  profile: TimeProfileId = "school10"
): TimeSlot[] {
  const periods = TIME_PROFILES[profile];
  const slots: TimeSlot[] = [];
  for (const day of DAYS) {
    for (const p of periods) {
      slots.push({
        day,
        period: p.period,
        startTime: p.startTime,
        endTime: p.endTime,
      });
    }
  }
  return slots;
}

function pad(n: number, width = 3): string {
  return String(n).padStart(width, "0");
}

function pickUnavailableSlots(seed: number, count: number): TimeSlotId[] {
  const slots: TimeSlotId[] = [];
  for (let i = 0; i < count; i++) {
    const day = DAYS[(seed + i * 3) % DAYS.length];
    const period = ((seed + i * 5) % PERIOD_TIMES.length) + 1;
    slots.push(`${day}_P${period}` as TimeSlotId);
  }
  return [...new Set(slots)];
}

/**
 * Splits a target row budget across entity kinds.
 * Teachers + subjects + rooms + classGroups ≈ targetRows.
 */
function splitBudget(targetRows: number): {
  teachers: number;
  subjects: number;
  rooms: number;
  classGroups: number;
} {
  const teachers = Math.max(2, Math.round(targetRows * 0.2));
  const rooms = Math.max(2, Math.round(targetRows * 0.2));
  const classGroups = Math.max(2, Math.round(targetRows * 0.2));
  const subjects = Math.max(2, targetRows - teachers - rooms - classGroups);
  return { teachers, subjects, rooms, classGroups };
}

export function generateTeachers(count: number): Teacher[] {
  return Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    return {
      id: `T${pad(n)}`,
      name: `Teacher ${n}`,
      maxHoursPerDay: 6,
      maxHoursPerWeek: 20 + (n % 5) * 2,
      unavailableSlots: pickUnavailableSlots(n, n % 3),
    };
  });
}

export function generateRooms(count: number): Room[] {
  return Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    const type = ROOM_TYPES[i % ROOM_TYPES.length];
    return {
      id: `R${pad(n)}`,
      name: `${type === "LAB" ? "Lab" : type === "SPECIFIC" ? "Special" : "Room"} ${n}`,
      type,
      capacity: type === "LAB" ? 30 + (n % 3) * 5 : 40 + (n % 4) * 10,
      unavailableSlots: [],
    };
  });
}

export function generateClassGroups(count: number): ClassGroup[] {
  return Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    const department = DEPARTMENTS[i % DEPARTMENTS.length];
    const parallelPartner =
      count > 1 && n % 2 === 0 ? `G${pad(n - 1)}` : undefined;

    return {
      id: `G${pad(n)}`,
      groupName: `${department}-ปวส.${((n - 1) % 3) + 1}`,
      studentCount: 20 + (n % 15),
      department,
      parallelGroupIds: parallelPartner ? [parallelPartner] : [],
      unavailableSlots: [],
    };
  });
}

export function generateSubjects(
  count: number,
  teachers: Teacher[],
  rooms: Room[],
  classGroups: ClassGroup[]
): Subject[] {
  const roomTypes = rooms.map((r) => r.type);
  return Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    const teacher = teachers[i % teachers.length];
    const classGroup = classGroups[i % classGroups.length];
    const requiredRoomType = roomTypes[i % roomTypes.length] ?? "THEORY";

    return {
      id: `S${pad(n)}`,
      code: `SUB${pad(n)}`,
      name: `Subject ${n}`,
      periodsPerWeek: 2 + (n % 3),
      requiredRoomType,
      assignedTeacherId: teacher.id,
      classGroupId: classGroup.id,
      lockedSlots: [],
    };
  });
}

/** Wed 08:15–12:15 = P1–P4 */
const WED_MORNING: TimeSlotId[] = ["WED_P1", "WED_P2", "WED_P3", "WED_P4"];
/** Thu 13:15–15:15 = P5–P6 */
const THU_AFTERNOON_BLOCK: TimeSlotId[] = ["THU_P5", "THU_P6"];
/** Tue 08:15–12:15 = P1–P4 */
const TUE_MORNING: TimeSlotId[] = ["TUE_P1", "TUE_P2", "TUE_P3", "TUE_P4"];
/** Fri 14:15–16:15 = P6–P7 */
const FRI_ACTIVITY_WINDOW: TimeSlotId[] = ["FRI_P6", "FRI_P7"];
/** Fri morning meeting 08:15–12:15 = P1–P4 */
const FRI_MORNING: TimeSlotId[] = ["FRI_P1", "FRI_P2", "FRI_P3", "FRI_P4"];
/** Mon all day */
const MON_ALL_DAY: TimeSlotId[] = [
  "MON_P1",
  "MON_P2",
  "MON_P3",
  "MON_P4",
  "MON_P5",
  "MON_P6",
  "MON_P7",
  "MON_P8",
  "MON_P9",
  "MON_P10",
];
/** Thu from 13:15 onward = P5–P10 */
const THU_FROM_AFTERNOON: TimeSlotId[] = [
  "THU_P5",
  "THU_P6",
  "THU_P7",
  "THU_P8",
  "THU_P9",
  "THU_P10",
];
/** Wed 08:15–11:15 = P1–P3 (สทลส.11 ติดวิชานอก) */
const WED_EARLY: TimeSlotId[] = ["WED_P1", "WED_P2", "WED_P3"];
/** Fri Home Room 13:15–14:15 */
const FRI_HOMEROOM: TimeSlotId[] = ["FRI_P5"];

/**
 * Real teaching-load scenario from รายวิชาสอน.xlsx (อ.ธัญลักษณ์):
 * - Rooms: 11403 (general) + 11406 (activity-only / SPECIFIC)
 * - 11403 unavailable Thu 13:15–15:15
 * - 11406 unavailable Tue 08:15–12:15 and Fri 14:15–16:15
 * - Teacher off Wed 08:15–12:15
 * - สทลส.21 off Wed 08:15–12:15
 * - กิจกรรมองค์การวิชาชีพ2 only in 11406; all other subjects use 11403
 */
export function generateThanyalakScenario(): ScheduleInput {
  const teacherId = "T_THANYALAK";

  const teachers: Teacher[] = [
    {
      id: teacherId,
      name: "นางสาวธัญลักษณ์ ปรือปรัง",
      maxHoursPerDay: 10,
      maxHoursPerWeek: 40,
      unavailableSlots: [...WED_MORNING],
    },
  ];

  const classGroups: ClassGroup[] = [
    {
      id: "G11",
      groupName: "สทลส.11",
      studentCount: 35,
      department: "IT",
      parallelGroupIds: [],
      unavailableSlots: [],
    },
    {
      id: "G12",
      groupName: "สทลส.12",
      studentCount: 35,
      department: "IT",
      parallelGroupIds: [],
      unavailableSlots: [],
    },
    {
      id: "G21",
      groupName: "สทลส.21",
      studentCount: 35,
      department: "IT",
      parallelGroupIds: [],
      unavailableSlots: [...WED_MORNING],
    },
    {
      id: "G22",
      groupName: "สทลส.22",
      studentCount: 35,
      department: "IT",
      parallelGroupIds: [],
      unavailableSlots: [],
    },
  ];

  const rooms: Room[] = [
    {
      id: "R_11403",
      name: "11403",
      type: "THEORY",
      capacity: 40,
      unavailableSlots: [...THU_AFTERNOON_BLOCK],
    },
    {
      id: "R_11406",
      name: "11406",
      // SPECIFIC → only กิจกรรมองค์การวิชาชีพ2 (requiredRoomType SPECIFIC).
      // Capacity must cover joint G21+G22 (35+35); 40 left the subject unplaceable.
      type: "SPECIFIC",
      capacity: 80,
      unavailableSlots: [...TUE_MORNING, ...FRI_ACTIVITY_WINDOW],
    },
  ];

  /** Subjects from รายวิชาสอน.xlsx — periodsPerWeek = คอลัมน์ ช */
  const subjects: Subject[] = [
    {
      id: "S_DEVOPS",
      code: "31901-2008",
      name: "การพัฒนาซอฟต์แวร์แบบเดฟออฟส์ DevOps",
      periodsPerWeek: 5,
      requiredRoomType: "THEORY",
      assignedTeacherId: teacherId,
      classGroupId: "G22",
      lockedSlots: [],
    },
    {
      id: "S_PROJECT",
      code: "31901-2015",
      name: "โครงงานด้านเทคโนโลยีสารสนเทศ",
      periodsPerWeek: 4,
      requiredRoomType: "THEORY",
      assignedTeacherId: teacherId,
      classGroupId: "G21",
      lockedSlots: [],
    },
    {
      id: "S_ACTIVITY",
      code: "30000-2003",
      name: "กิจกรรมองค์การวิชาชีพ2",
      periodsPerWeek: 2,
      requiredRoomType: "SPECIFIC",
      assignedTeacherId: teacherId,
      classGroupId: "G21",
      coGroupIds: ["G22"],
      lockedSlots: [],
    },
    {
      id: "S_UI",
      code: "31901-2001",
      name: "การออกแบบส่วนติดต่อผู้ใช้ขั้นสูง",
      periodsPerWeek: 3,
      requiredRoomType: "THEORY",
      assignedTeacherId: teacherId,
      classGroupId: "G12",
      lockedSlots: [],
    },
    {
      id: "S_BACKEND",
      code: "31901-2005",
      name: "การพัฒนาซอฟต์แวร์ด้วยเทคโนโลยี Back-End",
      periodsPerWeek: 5,
      requiredRoomType: "THEORY",
      assignedTeacherId: teacherId,
      classGroupId: "G11",
      lockedSlots: [],
    },
    {
      id: "S_DB",
      code: "31901-2007",
      name: "เทคโนโลยีการจัดการฐานข้อมูล",
      periodsPerWeek: 5,
      requiredRoomType: "THEORY",
      assignedTeacherId: teacherId,
      classGroupId: "G11",
      lockedSlots: [],
    },
    {
      id: "S_MEDIA",
      code: "31900-1003",
      name: "การสร้างสื่อดิจิทัล",
      periodsPerWeek: 5,
      requiredRoomType: "THEORY",
      assignedTeacherId: teacherId,
      classGroupId: "G11",
      lockedSlots: [],
    },
    {
      id: "S_GAME",
      code: "31905-2010",
      name: "การผลิตเกมคอมพิวเตอร์",
      periodsPerWeek: 5,
      requiredRoomType: "THEORY",
      assignedTeacherId: teacherId,
      classGroupId: "G22",
      lockedSlots: [],
    },
  ];

  return {
    teachers,
    subjects,
    rooms,
    classGroups,
    timeSlots: generateDefaultTimeSlots(),
    students: synthesizeStudentsFromGroups(classGroups),
  };
}

/**
 * Contest brief dataset (โจทย์ AI วิทยาลัยเทคนิคบุรีรัมย์):
 * 3 teachers · 4 rooms · groups with real headcounts · locked Home Room / activity · project → 11406
 */
export function generateContestBriefScenario(): ScheduleInput {
  const T_THARA = "T_THARA";
  const T_THANYALAK = "T_THANYALAK";
  const T_APICHAT = "T_APICHAT";

  const teachers: Teacher[] = [
    {
      id: T_THARA,
      name: "นายฐารรรฎร เกรัมย์",
      maxHoursPerDay: 10,
      maxHoursPerWeek: 40,
      // ติดประชุมทุกเช้าวันศุกร์
      unavailableSlots: [...FRI_MORNING],
    },
    {
      id: T_THANYALAK,
      name: "นางสาวธัญลักษณ์ ปรือปรัง",
      maxHoursPerDay: 10,
      maxHoursPerWeek: 40,
      // ติดประชุมทุกวันจันทร์
      unavailableSlots: [...MON_ALL_DAY],
    },
    {
      id: T_APICHAT,
      name: "นายอภิชาติ ไชยสงคราม",
      maxHoursPerDay: 10,
      maxHoursPerWeek: 40,
      // ไม่สะดวกสอนวันพฤหัสบดีตั้งแต่ 13:15
      unavailableSlots: [...THU_FROM_AFTERNOON],
    },
  ];

  // Groups are independent for normal classes. Joint activity / Home Room
  // occupy peers via subject.coGroupIds (not permanent parallelGroupIds —
  // that made 21+22 need 61 slots in a 50-slot exclusive window).
  const classGroups: ClassGroup[] = [
    {
      id: "G11",
      groupName: "สทลส.11",
      studentCount: 23,
      department: "IT",
      parallelGroupIds: [],
      unavailableSlots: [...WED_EARLY],
    },
    {
      id: "G12",
      groupName: "สทลส.12",
      studentCount: 11,
      department: "IT",
      parallelGroupIds: [],
      unavailableSlots: [],
    },
    {
      id: "G21",
      groupName: "สทลส.21",
      studentCount: 22,
      department: "IT",
      parallelGroupIds: [],
      unavailableSlots: [],
    },
    {
      id: "G22",
      groupName: "สทลส.22",
      studentCount: 12,
      department: "IT",
      parallelGroupIds: [],
      unavailableSlots: [],
    },
  ];

  // Capacities per brief (11402 = 40 คน)
  const rooms: Room[] = [
    {
      id: "R_11402",
      name: "11402",
      type: "THEORY",
      capacity: 40,
      unavailableSlots: [],
    },
    {
      id: "R_11403",
      name: "11403",
      type: "THEORY",
      capacity: 30,
      unavailableSlots: [],
    },
    {
      id: "R_11405",
      name: "11405",
      type: "THEORY",
      capacity: 20,
      unavailableSlots: [],
    },
    {
      id: "R_11406",
      name: "11406",
      // Project (SPECIFIC) + large joint activity/Home Room (n=32/34)
      type: "SPECIFIC",
      capacity: 40,
      unavailableSlots: [],
    },
  ];

  const subjects: Subject[] = [
    // —— นายฐารรรฎร ——
    {
      id: "S_THARA_DEVOPS_21",
      code: "31901-2008",
      name: "การพัฒนาซอฟต์แวร์แบบเดฟออฟส์ DevOps",
      periodsPerWeek: 5,
      requiredRoomType: "THEORY",
      assignedTeacherId: T_THARA,
      classGroupId: "G21",
      lockedSlots: [],
    },
    {
      id: "S_THARA_IOT_21",
      code: "31901-2010",
      name: "การประยุกต์ใช้ระบบไอโอทีในชีวิตประจำวัน",
      periodsPerWeek: 5,
      requiredRoomType: "THEORY",
      assignedTeacherId: T_THARA,
      classGroupId: "G21",
      lockedSlots: [],
    },
    {
      id: "S_THARA_NET_22",
      code: "31901-2011",
      name: "การจัดการระบบเครือข่าย",
      periodsPerWeek: 5,
      requiredRoomType: "THEORY",
      assignedTeacherId: T_THARA,
      classGroupId: "G22",
      lockedSlots: [],
    },
    {
      id: "S_THARA_HYBRID_21",
      code: "31901-2013",
      name: "การพัฒนาไฮบริดแอปพลิเคชัน",
      periodsPerWeek: 5,
      requiredRoomType: "THEORY",
      assignedTeacherId: T_THARA,
      classGroupId: "G21",
      lockedSlots: [],
    },
    {
      id: "S_THARA_GAME_22",
      code: "31905-2010",
      name: "การผลิตเกมคอมพิวเตอร์",
      periodsPerWeek: 5,
      requiredRoomType: "THEORY",
      assignedTeacherId: T_THARA,
      classGroupId: "G22",
      lockedSlots: [],
    },
    {
      id: "S_THARA_PROJECT_21",
      code: "31901-2015",
      name: "โครงงานด้านเทคโนโลยีสารสนเทศ",
      periodsPerWeek: 4,
      requiredRoomType: "SPECIFIC",
      assignedTeacherId: T_THARA,
      classGroupId: "G21",
      lockedSlots: [],
    },

    // —— นางสาวธัญลักษณ์ ——
    {
      id: "S_THANYA_DEVOPS_22",
      code: "31901-2008",
      name: "การพัฒนาซอฟต์แวร์แบบเดฟออฟส์ DevOps",
      periodsPerWeek: 5,
      requiredRoomType: "THEORY",
      assignedTeacherId: T_THANYALAK,
      classGroupId: "G22",
      lockedSlots: [],
    },
    {
      id: "S_THANYA_PROJECT_21",
      code: "31901-2015",
      name: "โครงงานด้านเทคโนโลยีสารสนเทศ",
      periodsPerWeek: 4,
      requiredRoomType: "SPECIFIC",
      assignedTeacherId: T_THANYALAK,
      classGroupId: "G21",
      lockedSlots: [],
    },
    {
      id: "S_THANYA_ACT_21",
      code: "30000-2003",
      name: "กิจกรรมองค์การวิชาชีพ2",
      periodsPerWeek: 2,
      // THEORY: may also use SPECIFIC 11406 when combined n (32) needs ≥40.
      // Fri parallel with สทลส.11-12 uses 11402 (40) + 11406 (40).
      requiredRoomType: "THEORY",
      assignedTeacherId: T_THANYALAK,
      classGroupId: "G21",
      coGroupIds: ["G22"],
      lockedSlots: [...FRI_ACTIVITY_WINDOW],
    },
    {
      id: "S_THANYA_UI_12",
      code: "31901-2001",
      name: "การออกแบบส่วนติดต่อผู้ใช้ขั้นสูง",
      periodsPerWeek: 3,
      requiredRoomType: "THEORY",
      assignedTeacherId: T_THANYALAK,
      classGroupId: "G12",
      lockedSlots: [],
    },
    {
      id: "S_THANYA_BE_11",
      code: "31901-2005",
      name: "การพัฒนาซอฟต์แวร์ด้วยเทคโนโลยี Back-End",
      periodsPerWeek: 5,
      requiredRoomType: "THEORY",
      assignedTeacherId: T_THANYALAK,
      classGroupId: "G11",
      lockedSlots: [],
    },
    {
      id: "S_THANYA_DB_11",
      code: "31901-2007",
      name: "เทคโนโลยีการจัดการฐานข้อมูล",
      periodsPerWeek: 5,
      requiredRoomType: "THEORY",
      assignedTeacherId: T_THANYALAK,
      classGroupId: "G11",
      lockedSlots: [],
    },
    {
      id: "S_THANYA_MEDIA_11",
      code: "31900-1003",
      name: "การสร้างสื่อดิจิทัล",
      periodsPerWeek: 5,
      requiredRoomType: "THEORY",
      assignedTeacherId: T_THANYALAK,
      classGroupId: "G11",
      lockedSlots: [],
    },
    {
      id: "S_THANYA_GAME_22",
      code: "31905-2010",
      name: "การผลิตเกมคอมพิวเตอร์",
      periodsPerWeek: 5,
      requiredRoomType: "THEORY",
      assignedTeacherId: T_THANYALAK,
      classGroupId: "G22",
      lockedSlots: [],
    },
    {
      id: "S_THANYA_HR_21",
      code: "",
      name: "Home Room",
      periodsPerWeek: 1,
      requiredRoomType: "THEORY",
      assignedTeacherId: T_THANYALAK,
      classGroupId: "G21",
      coGroupIds: ["G22"],
      lockedSlots: [...FRI_HOMEROOM],
    },

    // —— นายอภิชาติ ——
    {
      id: "S_API_NET_21",
      code: "31901-2011",
      name: "การจัดการระบบเครือข่าย",
      periodsPerWeek: 5,
      requiredRoomType: "THEORY",
      assignedTeacherId: T_APICHAT,
      classGroupId: "G21",
      lockedSlots: [],
    },
    {
      id: "S_API_HYBRID_22",
      code: "31901-2013",
      name: "การพัฒนาไฮบริดแอปพลิเคชัน",
      periodsPerWeek: 5,
      requiredRoomType: "THEORY",
      assignedTeacherId: T_APICHAT,
      classGroupId: "G22",
      lockedSlots: [],
    },
    {
      id: "S_API_BE_12",
      code: "31901-2005",
      name: "การพัฒนาซอฟต์แวร์ด้วยเทคโนโลยี Back-End",
      periodsPerWeek: 5,
      requiredRoomType: "THEORY",
      assignedTeacherId: T_APICHAT,
      classGroupId: "G12",
      lockedSlots: [],
    },
    {
      id: "S_API_UI_11",
      code: "31901-2001",
      name: "การออกแบบส่วนติดต่อผู้ใช้ขั้นสูง",
      periodsPerWeek: 3,
      requiredRoomType: "THEORY",
      assignedTeacherId: T_APICHAT,
      classGroupId: "G11",
      lockedSlots: [],
    },
    {
      id: "S_API_IOT_22",
      code: "31901-2010",
      name: "การประยุกต์ใช้ระบบไอโอทีในชีวิตประจำวัน",
      periodsPerWeek: 5,
      requiredRoomType: "THEORY",
      assignedTeacherId: T_APICHAT,
      classGroupId: "G22",
      lockedSlots: [],
    },
    {
      id: "S_API_ML_11",
      code: "31906-2006",
      name: "การเรียนรู้ของเครื่องเบื้องต้น",
      periodsPerWeek: 5,
      requiredRoomType: "THEORY",
      assignedTeacherId: T_APICHAT,
      classGroupId: "G11",
      lockedSlots: [],
    },
    {
      id: "S_API_OOP_11",
      code: "31901-2006",
      name: "การพัฒนาซอฟต์แวร์เชิงวัตถุ",
      periodsPerWeek: 5,
      requiredRoomType: "THEORY",
      assignedTeacherId: T_APICHAT,
      classGroupId: "G11",
      lockedSlots: [],
    },
    {
      id: "S_API_ACT_11",
      code: "30000-2002",
      name: "กิจกรรมองค์การวิชาชีพ 1",
      periodsPerWeek: 2,
      requiredRoomType: "THEORY",
      assignedTeacherId: T_APICHAT,
      classGroupId: "G11",
      coGroupIds: ["G12"],
      lockedSlots: [...FRI_ACTIVITY_WINDOW],
    },
    {
      id: "S_API_HR_11",
      code: "",
      name: "Home Room",
      periodsPerWeek: 1,
      requiredRoomType: "THEORY",
      assignedTeacherId: T_APICHAT,
      classGroupId: "G11",
      coGroupIds: ["G12"],
      lockedSlots: [...FRI_HOMEROOM],
    },
  ];

  return {
    teachers,
    subjects,
    rooms,
    classGroups,
    timeSlots: generateDefaultTimeSlots(),
    students: synthesizeStudentsFromGroups(classGroups),
  };
}

/**
 * Provincial contest brief (โจทย์จำลองการแข่งขันระดับจังหวัด):
 * 5 teachers (T01–T05) · 4 rooms (R101–R103 LAB, R201 THEORY) · 20 subjects ·
 * 4 class groups (ปวส.1/1, 1/2, 2/1, 2/2) · 8 periods Mon–Fri (08:00–17:00, lunch 12:00–13:00).
 *
 * Data is copied from the brief tables. Where the brief is silent or contradicts itself:
 * - Group headcount is not given → 35 per group (fits every room ≤ 40).
 * - SE* subjects (วิศวกรรมซอฟต์แวร์ / การทดสอบ) are treated as THEORY (R201),
 *   all other computer / AI / network subjects as LAB (rule 6).
 * - Teacher minimum 30 periods/week is stored on `minHoursPerWeek` (checked by feasibility).
 * - Subject splitting is FLEXIBLE for every row (brief: "ข้ามวันได้").
 *
 * @param opts.anyLabRoom  false (default) = each subject is pinned to the room the brief requests
 *                         true = any LAB room may be used (room type only)
 * @param opts.cleaned     false (default) = brief exactly as written.
 *                         true = proposed cleaned variant (NOT yet confirmed by the committee):
 *                           - DB101-B / CS102-B treated as THEORY (they request R201)
 *                           - LAB room unavailability removed (R101–R103)
 *                           - any LAB room may be used
 *                         Teacher loads are unchanged (31 each, total 155).
 */
export function generateProvinceBriefScenario(opts?: {
  anyLabRoom?: boolean;
  cleaned?: boolean;
}): ScheduleInput {
  const cleaned = opts?.cleaned ?? false;
  const anyLabRoom = cleaned || (opts?.anyLabRoom ?? false);
  const labUnavailable = (slots: TimeSlotId[]): TimeSlotId[] => (cleaned ? [] : slots);
  const slotsOf = (day: DayOfWeek, from: number, to: number): TimeSlotId[] =>
    Array.from({ length: to - from + 1 }, (_, i) => `${day}_P${from + i}` as TimeSlotId);

  const teachers: Teacher[] = [
    {
      id: "T01",
      name: "ดร.สมชาย ใจดี",
      maxHoursPerDay: 8,
      maxHoursPerWeek: 40,
      minHoursPerWeek: 30,
      unavailableSlots: [...slotsOf("MON", 1, 4), ...slotsOf("WED", 5, 8)],
    },
    {
      id: "T02",
      name: "อ.วิภาดา ศิริพร",
      maxHoursPerDay: 8,
      maxHoursPerWeek: 40,
      minHoursPerWeek: 30,
      unavailableSlots: [...slotsOf("TUE", 5, 8), ...slotsOf("THU", 1, 4)],
    },
    {
      id: "T03",
      name: "อ.ณรงค์ศักดิ์ ประเสริฐ",
      maxHoursPerDay: 8,
      maxHoursPerWeek: 40,
      minHoursPerWeek: 30,
      unavailableSlots: [...slotsOf("WED", 1, 4), ...slotsOf("FRI", 5, 8)],
    },
    {
      id: "T04",
      name: "อ.กนกวรรณ เพชรรัตน์",
      maxHoursPerDay: 8,
      maxHoursPerWeek: 40,
      minHoursPerWeek: 30,
      unavailableSlots: [...slotsOf("MON", 5, 8), ...slotsOf("THU", 5, 8)],
    },
    {
      id: "T05",
      name: "อ.ธีรยุทธ ชัยชนะ",
      maxHoursPerDay: 8,
      maxHoursPerWeek: 40,
      minHoursPerWeek: 30,
      unavailableSlots: [...slotsOf("TUE", 1, 4), ...slotsOf("FRI", 1, 4)],
    },
  ];

  const rooms: Room[] = [
    {
      id: "R101",
      name: "R101",
      type: "LAB",
      capacity: 40,
      unavailableSlots: labUnavailable([...slotsOf("MON", 1, 2), ...slotsOf("WED", 7, 8)]),
    },
    {
      id: "R102",
      name: "R102",
      type: "LAB",
      capacity: 40,
      unavailableSlots: labUnavailable([...slotsOf("TUE", 3, 4), ...slotsOf("THU", 1, 2)]),
    },
    {
      id: "R103",
      name: "R103",
      type: "LAB",
      capacity: 40,
      unavailableSlots: labUnavailable([...slotsOf("WED", 1, 2), ...slotsOf("FRI", 5, 6)]),
    },
    {
      id: "R201",
      name: "R201",
      type: "THEORY",
      capacity: 50,
      unavailableSlots: [...slotsOf("MON", 7, 8), ...slotsOf("FRI", 7, 8)],
    },
  ];

  const classGroups: ClassGroup[] = [
    { id: "G_1_1", groupName: "ปวส.1/1", studentCount: 35, department: "IT", parallelGroupIds: [], unavailableSlots: [] },
    { id: "G_1_2", groupName: "ปวส.1/2", studentCount: 35, department: "IT", parallelGroupIds: [], unavailableSlots: [] },
    { id: "G_2_1", groupName: "ปวส.2/1", studentCount: 35, department: "IT", parallelGroupIds: [], unavailableSlots: [] },
    { id: "G_2_2", groupName: "ปวส.2/2", studentCount: 35, department: "IT", parallelGroupIds: [], unavailableSlots: [] },
  ];

  // [code, name, teacher, group, periods, requested room]
  const rows: Array<[string, string, string, string, number, string]> = [
    ["CS101", "การเขียนโปรแกรมคอมพิวเตอร์", "T01", "G_1_1", 8, "R103"],
    ["AI201", "การเรียนรู้ของเครื่องเบื้องต้น", "T01", "G_2_1", 8, "R101"],
    ["AI202", "ปัญญาประดิษฐ์เชิงลึก", "T01", "G_2_2", 8, "R101"],
    ["DB101", "ระบบฐานข้อมูล", "T01", "G_1_2", 7, "R103"],
    ["NW101", "เครือข่ายคอมพิวเตอร์พื้นฐาน", "T02", "G_1_1", 8, "R102"],
    ["NW102", "ความปลอดภัยบนเครือข่าย", "T02", "G_2_1", 8, "R102"],
    ["SE201", "วิศวกรรมซอฟต์แวร์", "T02", "G_2_2", 7, "R201"],
    ["CS102", "โครงสร้างข้อมูลและอัลกอริทึม", "T02", "G_1_2", 8, "R103"],
    ["AI203", "คอมพิวเตอร์วิทัศน์", "T03", "G_2_1", 8, "R101"],
    ["SE202", "การทดสอบและประกันคุณภาพ", "T03", "G_2_2", 7, "R201"],
    ["AI201-B", "การเรียนรู้ของเครื่อง (กลุ่ม 2)", "T03", "G_2_2", 8, "R101"],
    ["SE201-B", "วิศวกรรมซอฟต์แวร์ (กลุ่ม 2)", "T03", "G_2_1", 8, "R201"],
    ["DB102", "การบริหารจัดการฐานข้อมูล", "T04", "G_1_2", 8, "R103"],
    ["Web101", "การพัฒนาเว็บแอปพลิเคชัน", "T04", "G_1_1", 8, "R103"],
    ["Web102", "เว็บแอปพลิเคชันขั้นสูง", "T04", "G_2_1", 7, "R101"],
    ["DB101-B", "ระบบฐานข้อมูล (กลุ่ม 2)", "T04", "G_1_1", 8, "R201"],
    ["CS101-B", "การเขียนโปรแกรม (กลุ่ม 2)", "T05", "G_1_2", 8, "R103"],
    ["CS102-B", "โครงสร้างข้อมูล (กลุ่ม 2)", "T05", "G_1_1", 8, "R201"],
    ["Web101-B", "การพัฒนาเว็บ (กลุ่ม 2)", "T05", "G_1_2", 7, "R103"],
    ["AI203-B", "คอมพิวเตอร์วิทัศน์ (กลุ่ม 2)", "T05", "G_2_2", 8, "R101"],
  ];

  const roomTypeById = new Map(rooms.map((r) => [r.id, r.type]));
  const subjects: Subject[] = rows.map(([code, name, teacher, group, periods, room]) => {
    const isTheory =
      code.startsWith("SE") || (cleaned && (code === "DB101-B" || code === "CS102-B"));
    const roomType: RoomType = isTheory ? "THEORY" : "LAB";
    const id = `S_${code.replace(/[^A-Za-z0-9]/g, "_")}`;
    // Pin only when the requested room matches the subject's room type.
    // DB101-B / CS102-B request R201 (THEORY) but rule 6 requires a lab → pin dropped.
    const pinnable = roomTypeById.get(room) === roomType;
    return {
      id,
      code,
      name,
      periodsPerWeek: periods,
      requiredRoomType: roomType,
      assignedTeacherId: teacher,
      classGroupId: group,
      lockedSlots: [],
      preferredRoomId: !anyLabRoom && pinnable ? room : undefined,
      splitPolicy: "FLEXIBLE",
    };
  });

  return {
    teachers,
    subjects,
    rooms,
    classGroups,
    timeSlots: generateDefaultTimeSlots("province8"),
    students: synthesizeStudentsFromGroups(classGroups),
  };
}

/**
 * Provincial brief v2 (ฉบับแก้ไขล่าสุดจาก PDF "โจทย์จำลองการแข่งขันทักษะวิชาชีพ ระดับจังหวัด").
 * Copied row-by-row from the brief tables:
 * - 5 teachers, 30 subjects (6 per teacher), 4 class groups, 4 rooms.
 * - Teacher minimum 30 periods/week on `minHoursPerWeek` (checked by feasibility, not forced).
 * - Room type rule (hard): computer / AI / network / practical-computing subjects → LAB,
 *   other subjects → THEORY (R201). Requested rooms are kept as reference only
 *   (not pinned) because pinning makes the brief even less feasible.
 * - Group headcount not given → 35 per group.
 */
export function generateProvinceBriefV2Scenario(): ScheduleInput {
  const slotsOf = (day: DayOfWeek, from: number, to: number): TimeSlotId[] =>
    Array.from({ length: to - from + 1 }, (_, i) => `${day}_P${from + i}` as TimeSlotId);

  const teacher = (
    id: string,
    name: string,
    unavailableSlots: TimeSlotId[]
  ): Teacher => ({
    id,
    name,
    maxHoursPerDay: 8,
    maxHoursPerWeek: 40,
    minHoursPerWeek: 30,
    unavailableSlots,
  });

  const teachers: Teacher[] = [
    teacher("T01", "ดร.สมชาย ใจดี", [...slotsOf("MON", 1, 4), ...slotsOf("WED", 5, 8)]),
    teacher("T02", "อ.วิภาดา ศิริพร", [...slotsOf("TUE", 5, 8), ...slotsOf("THU", 1, 4)]),
    teacher("T03", "อ.ณรงค์ศักดิ์ ประเสริฐ", [...slotsOf("WED", 1, 4), ...slotsOf("FRI", 5, 8)]),
    teacher("T04", "อ.กนกวรรณ เพชรรัตน์", [...slotsOf("MON", 5, 8), ...slotsOf("THU", 5, 8)]),
    teacher("T05", "อ.ธีรยุทธ ชัยชนะ", [...slotsOf("TUE", 1, 4), ...slotsOf("FRI", 1, 4)]),
  ];

  const rooms: Room[] = [
    {
      id: "R101",
      name: "R101 ห้องปฏิบัติการ AI & Data Science",
      type: "LAB",
      capacity: 40,
      unavailableSlots: [...slotsOf("MON", 1, 2), ...slotsOf("WED", 7, 8)],
    },
    {
      id: "R102",
      name: "R102 ห้องปฏิบัติการเครือข่ายและระบบ",
      type: "LAB",
      capacity: 40,
      unavailableSlots: [...slotsOf("TUE", 3, 4), ...slotsOf("THU", 1, 2)],
    },
    {
      id: "R103",
      name: "R103 ห้องปฏิบัติการพัฒนาซอฟต์แวร์",
      type: "LAB",
      capacity: 40,
      unavailableSlots: [...slotsOf("WED", 1, 2), ...slotsOf("FRI", 5, 6)],
    },
    {
      id: "R201",
      name: "R201 ห้องเรียนทฤษฎีไอที",
      type: "THEORY",
      capacity: 50,
      unavailableSlots: [...slotsOf("MON", 7, 8), ...slotsOf("FRI", 7, 8)],
    },
  ];

  const classGroups: ClassGroup[] = [
    { id: "G_1_1", groupName: "ปวส.1/1", studentCount: 35, department: "IT", parallelGroupIds: [], unavailableSlots: [] },
    { id: "G_1_2", groupName: "ปวส.1/2", studentCount: 35, department: "IT", parallelGroupIds: [], unavailableSlots: [] },
    { id: "G_2_1", groupName: "ปวส.2/1", studentCount: 35, department: "IT", parallelGroupIds: [], unavailableSlots: [] },
    { id: "G_2_2", groupName: "ปวส.2/2", studentCount: 35, department: "IT", parallelGroupIds: [], unavailableSlots: [] },
  ];

  const groupIdOf = (label: string): string =>
    ({ "ปวส.1/1": "G_1_1", "ปวส.1/2": "G_1_2", "ปวส.2/1": "G_2_1", "ปวส.2/2": "G_2_2" })[label]!;

  // [code, name, teacher, periods, group, requested room (reference)]
  const rows: Array<[string, string, string, number, string, string]> = [
    ["30901-1001", "การเขียนโปรแกรมคอมพิวเตอร์ชั้นสูง", "T01", 5, "ปวส.1/1", "R103"],
    ["30901-2001", "การเรียนรู้ของเครื่องและการประยุกต์", "T01", 6, "ปวส.2/1", "R101"],
    ["30901-2002", "ปัญญาประดิษฐ์เชิงลึกและระบบผู้เชี่ยวชาญ", "T01", 5, "ปวส.2/2", "R101"],
    ["30901-1002", "ระบบจัดการฐานข้อมูล", "T01", 4, "ปวส.1/2", "R103"],
    ["30901-2003", "การประมวลผลข้อมูลขนาดใหญ่", "T01", 5, "ปวส.2/1", "R101"],
    ["30901-1003", "การวิเคราะห์และออกแบบระบบงาน", "T01", 5, "ปวส.1/1", "R201"],
    ["30901-1004", "เครือข่ายคอมพิวเตอร์และการสื่อสาร", "T02", 5, "ปวส.1/1", "R102"],
    ["30901-2004", "ความมั่นคงปลอดภัยบนระบบเครือข่าย", "T02", 5, "ปวส.2/1", "R102"],
    ["30901-2005", "วิศวกรรมซอฟต์แวร์และการบริหารโครงการ", "T02", 5, "ปวส.2/2", "R201"],
    ["30901-1005", "โครงสร้างข้อมูลและอัลกอริทึม", "T02", 5, "ปวส.1/2", "R103"],
    ["30901-2006", "การบริหารจัดการระบบปฏิบัติการคอมพิวเตอร์", "T02", 5, "ปวส.2/2", "R102"],
    ["30901-1006", "ระบบคอมพิวเตอร์และสถาปัตยกรรม", "T02", 6, "ปวส.1/2", "R201"],
    ["30901-2007", "คอมพิวเตอร์วิทัศน์และการประมวลผลภาพ", "T03", 5, "ปวส.2/1", "R101"],
    ["30901-2008", "การทดสอบและประกันคุณภาพซอฟต์แวร์", "T03", 5, "ปวส.2/2", "R201"],
    ["30901-2009", "การประมวลผลภาษาธรรมชาติ (NLP)", "T03", 5, "ปวส.2/2", "R101"],
    ["30901-2010", "การพัฒนาโมเดลปัญญาประดิษฐ์ในงานอุตสาหกรรม", "T03", 6, "ปวส.2/1", "R101"],
    ["30901-1007", "คณิตศาสตร์สำหรับวิทยาการคอมพิวเตอร์", "T03", 5, "ปวส.1/1", "R201"],
    ["30901-1008", "สถิติและการวิเคราะห์ข้อมูลเบื้องต้น", "T03", 4, "ปวส.1/2", "R201"],
    ["30901-1009", "การบริหารจัดการระบบฐานข้อมูลขั้นสูง", "T04", 5, "ปวส.1/2", "R103"],
    ["30901-1010", "การพัฒนาเว็บแอปพลิเคชัน", "T04", 5, "ปวส.1/1", "R103"],
    ["30901-2011", "การพัฒนาเว็บแอปพลิเคชันด้วยเทคโนโลยีสมัยใหม่", "T04", 5, "ปวส.2/1", "R101"],
    ["30901-2012", "เทคโนโลยีคลาวด์และเดฟออปส์ (DevOps)", "T04", 5, "ปวส.2/2", "R102"],
    ["30901-1011", "การออกแบบส่วนติดต่อและประสบการณ์ผู้ใช้ (UI/UX)", "T04", 5, "ปวส.1/1", "R103"],
    ["30901-1012", "เทคโนโลยีสารสนเทศเพื่อการจัดการ", "T04", 5, "ปวส.1/2", "R201"],
    ["30901-1013", "การโปรแกรมอุปกรณ์อินเทอร์เน็ตในทุกสิ่ง (IoT)", "T05", 5, "ปวส.1/2", "R103"],
    ["30901-2013", "การพัฒนาแอปพลิเคชันบนอุปกรณ์เคลื่อนที่", "T05", 5, "ปวส.2/2", "R103"],
    ["30901-2014", "ความก้าวหน้าทางเทคโนโลยีปัญญาประดิษฐ์", "T05", 5, "ปวส.2/1", "R101"],
    ["30901-2015", "กฎหมายและจริยธรรมทางเทคโนโลยีสารสนเทศ", "T05", 5, "ปวส.2/2", "R201"],
    ["30901-1014", "เทคโนโลยีมัลติมีเดียและดิจิทัลคอนเทนต์", "T05", 5, "ปวส.1/1", "R103"],
    ["30901-1015", "สัมมนาเทคโนโลยีสารสนเทศ", "T05", 5, "ปวส.1/2", "R201"],
  ];

  // Theory subjects (non-computer). Everything else in this brief is computer / AI / network practical.
  const THEORY_CODES = new Set([
    "30901-1003", "30901-2005", "30901-2008", "30901-1007",
    "30901-1008", "30901-1012", "30901-2015", "30901-1015",
  ]);

  const subjects: Subject[] = rows.map(([code, name, teacherId, periods, groupLabel]) => {
    const roomType: RoomType = THEORY_CODES.has(code) ? "THEORY" : "LAB";
    return {
      id: `S_${code.replace(/[^A-Za-z0-9]/g, "_")}`,
      code,
      name,
      periodsPerWeek: periods,
      requiredRoomType: roomType,
      assignedTeacherId: teacherId,
      classGroupId: groupIdOf(groupLabel),
      lockedSlots: [],
      splitPolicy: "FLEXIBLE",
    };
  });

  return {
    teachers,
    subjects,
    rooms,
    classGroups,
    timeSlots: generateDefaultTimeSlots("province8"),
    students: synthesizeStudentsFromGroups(classGroups),
  };
}

export function generateMockDataset(size: DatasetSize): ScheduleInput {
  const budget = splitBudget(DATASET_ROW_TARGETS[size]);
  const teachers = generateTeachers(budget.teachers);
  const rooms = generateRooms(budget.rooms);
  const classGroups = generateClassGroups(budget.classGroups);
  const subjects = generateSubjects(
    budget.subjects,
    teachers,
    rooms,
    classGroups
  );
  const timeSlots = generateDefaultTimeSlots();
  const students = synthesizeStudentsFromGroups(classGroups);

  return { teachers, subjects, rooms, classGroups, timeSlots, students };
}

export function generateSmallDataset(): ScheduleInput {
  return generateMockDataset("small");
}

export function generateMediumDataset(): ScheduleInput {
  return generateMockDataset("medium");
}

export function generateLargeDataset(): ScheduleInput {
  return generateMockDataset("large");
}

/** Flat row count across the four uploadable entity collections (excludes timeSlots) */
export function countEntityRows(input: ScheduleInput): number {
  return (
    input.teachers.length +
    input.subjects.length +
    input.rooms.length +
    input.classGroups.length
  );
}
