/**
 * Smoke test รายวิชา.xlsx → entity rows.
 * Run: npx tsx scripts/smoke-teaching-load-excel.ts
 */
import fs from "fs";
import path from "path";
import { parseTeachingLoadExcel } from "../lib/parseTeachingLoadExcel";

async function main() {
  const filePath = path.join(__dirname, "_rayavicha.xlsx");
  if (!fs.existsSync(filePath)) {
    console.error("SMOKE FAILED: missing", filePath);
    process.exit(1);
  }

  const bytes = fs.readFileSync(filePath);
  const ab = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  );

  const { rows, meta } = await parseTeachingLoadExcel(ab);
  const subjects = rows.filter((r) => r.entity === "subject");
  const teachers = rows.filter((r) => r.entity === "teacher");
  const groups = rows.filter((r) => r.entity === "classGroup");
  const rooms = rows.filter((r) => r.entity === "room");

  const homeRooms = subjects.filter((r) =>
    /home\s*room/i.test(String(r.name ?? ""))
  );
  const activities = subjects.filter((r) =>
    String(r.code ?? "").startsWith("30000")
  );
  const projects = subjects.filter((r) => r.code === "31901-2015");
  const parallel = groups.filter(
    (r) => String(r.parallelGroupIds ?? "").length > 0
  );

  console.log(
    JSON.stringify(
      {
        meta,
        counts: {
          teachers: teachers.length,
          subjects: subjects.length,
          groups: groups.length,
          rooms: rooms.length,
          homeRooms: homeRooms.length,
          activities: activities.length,
          projects: projects.length,
          parallelGroups: parallel.length,
        },
        teachers: teachers.map((t) => t.name),
        homeRooms: homeRooms.map((s) => ({
          name: s.name,
          periods: s.periodsPerWeek,
          locked: s.lockedSlots,
          group: s.classGroupId,
        })),
        activities: activities.map((s) => ({
          code: s.code,
          periods: s.periodsPerWeek,
          locked: s.lockedSlots,
          group: s.classGroupId,
        })),
        projects: projects.map((s) => ({
          code: s.code,
          roomType: s.requiredRoomType,
          periods: s.periodsPerWeek,
          group: s.classGroupId,
        })),
        groups: groups.map((g) => ({
          name: g.groupName,
          n: g.studentCount,
          parallel: g.parallelGroupIds,
        })),
      },
      null,
      2
    )
  );

  if (meta.sheetCount !== 3) {
    console.error("SMOKE FAILED: expected 3 sheets", meta.sheetCount);
    process.exit(1);
  }
  if (meta.subjectCount < 20) {
    console.error("SMOKE FAILED: too few subjects", meta.subjectCount);
    process.exit(1);
  }
  if (teachers.length !== 3) {
    console.error("SMOKE FAILED: teachers", teachers.length);
    process.exit(1);
  }
  if (homeRooms.length < 2) {
    console.error("SMOKE FAILED: Home Room rows", homeRooms);
    process.exit(1);
  }
  if (
    !homeRooms.every((s) => String(s.lockedSlots ?? "").includes("FRI_P5"))
  ) {
    console.error("SMOKE FAILED: Home Room lock", homeRooms);
    process.exit(1);
  }
  if (
    !activities.every((s) => String(s.lockedSlots ?? "").includes("FRI_P6"))
  ) {
    console.error("SMOKE FAILED: activity lock", activities);
    process.exit(1);
  }
  if (!projects.every((s) => s.requiredRoomType === "SPECIFIC")) {
    console.error("SMOKE FAILED: project room type", projects);
    process.exit(1);
  }
  if (parallel.length < 2) {
    console.error("SMOKE FAILED: parallel groups", parallel);
    process.exit(1);
  }

  console.log("SMOKE OK: teaching-load Excel");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
