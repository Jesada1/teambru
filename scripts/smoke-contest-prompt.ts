/**
 * Smoke: contest NL prompt → parsed constraints (summary only).
 * Run: npx tsx scripts/smoke-contest-prompt.ts
 */
import { readFileSync } from "node:fs";
import { generateContestBriefScenario } from "../lib/mockData";
import { applyUserRequirements } from "../lib/parseUserRequirements";

const base0 = readFileSync("scripts/contest-prompt.txt", "utf8").trim().split("\n");
const projectVariants = [
  "โครงงานด้านเทคโนโลยีสารสนเทศ ต้องเรียนที่ห้อง 11406",
  "โครงงานด้านเทคโนโลยีสารสนเทศ ล็อกห้อง 11406",
  "โครงงานด้านเทคโนโลยีสารสนเทศ ใช้ห้อง 11406",
];

for (const project of projectVariants) {
  const prompt = [...base0.slice(0, -1), project].join("\n");
  const base = generateContestBriefScenario();
  base.teachers = base.teachers.map((t) => ({ ...t, unavailableSlots: [] }));
  base.rooms = base.rooms.map((r) => ({ ...r, unavailableSlots: [] }));
  base.classGroups = base.classGroups.map((g) => ({ ...g, unavailableSlots: [] }));
  base.subjects = base.subjects.map((s) => ({ ...s, lockedSlots: [] }));

  const { input, summary } = applyUserRequirements(base, prompt);
  console.log(`\n===== ${project}`);
  for (const line of summary.filter((l) => /ห้อง|โครงงาน|ล็อก|ครู|กลุ่ม/.test(l))) console.log(" -", line);
  const proj = input.subjects.filter((s) => /โครงงาน/.test(s.name));
  for (const s of proj) {
    console.log(
      `   project "${s.name}" locked=${(s.lockedSlots ?? []).join(",") || "-"} room=${(s as { preferredRoomId?: string }).preferredRoomId ?? "-"}`
    );
  }
}
