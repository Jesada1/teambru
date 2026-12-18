/**
 * Smoke: AI Prompt text → advanced-settings form → text must yield the same
 * solver constraints as the original prompt.
 * Run: npx tsx scripts/smoke-prompt-to-form.ts
 */
import {
  generateContestBriefScenario,
  generateProvinceBriefV2Scenario,
  generateThanyalakScenario,
} from "../services/scenarioService";
import {
  applyUserRequirements,
  buildRequirementsText,
  countByCategory,
  requirementsTextToForm,
  type RequirementsFormOptions,
} from "../services/uploadService";
import type { ScheduleInput } from "../types/schedule";

function optionsFromInput(input: ScheduleInput): RequirementsFormOptions {
  return {
    teachers: input.teachers.map((t) => t.name),
    rooms: input.rooms.map((r) => r.name),
    groups: input.classGroups.map((g) => g.groupName),
    subjects: input.subjects.map((s) => `${s.code} ${s.name}`),
    periods: input.timeSlots
      .filter((s) => s.day === "MON")
      .map((s) => ({ period: s.period, startTime: s.startTime, endTime: s.endTime })),
  };
}

/** Constraint lines the CSP actually consumes, one per entity. */
function fingerprint(input: ScheduleInput): string[] {
  const sorted = (xs: readonly string[] | undefined) => [...(xs ?? [])].sort().join(",");
  return [
    ...input.teachers.map((t) => `teacher ${t.id} off=${sorted(t.unavailableSlots)}`),
    ...input.rooms.map((r) => `room ${r.id} ${r.type} off=${sorted(r.unavailableSlots)}`),
    ...input.classGroups.map(
      (g) => `group ${g.id} off=${sorted(g.unavailableSlots)} par=${sorted(g.parallelGroupIds)}`
    ),
    ...input.subjects.map(
      (s) =>
        `subject ${s.id} g=${s.classGroupId} room=${s.preferredRoomId ?? ""} lock=${sorted(s.lockedSlots)} ppw=${s.periodsPerWeek}`
    ),
  ].sort();
}

function diff(a: string[], b: string[]): string[] {
  const sa = new Set(a);
  const sb = new Set(b);
  return [
    ...a.filter((x) => !sb.has(x)).map((x) => `- ${x}`),
    ...b.filter((x) => !sa.has(x)).map((x) => `+ ${x}`),
  ];
}

const CASES: Array<{ name: string; scenario: () => ScheduleInput; text: string; minMapped: number }> = [
  {
    name: "contest prompt",
    scenario: generateContestBriefScenario,
    text: `ครูฐารรรฎร ไม่ว่างวันศุกร์ เช้า
ครูธัญลักษณ์ ไม่ว่างวันจันทร์ ทั้งวัน
ครูอภิชาติ ไม่ว่างวันพฤหัสบดี 13:15-19:15
กลุ่ม สทลส.11 ไม่ว่างวันพุธ 08:15-11:15
Home Room เรียนช่วงวันศุกร์ เวลา 13:15-14:15
กิจกรรมองค์การวิชาชีพ2 เรียนช่วงวันศุกร์ เวลา 14:15-16:15`,
    minMapped: 4,
  },
  {
    name: "sample prompt",
    scenario: generateThanyalakScenario,
    text: `ครูไม่ว่างวันพุธ 08:15-12:15
ห้อง 11403 ไม่ว่างพฤหัส 13:15-15:15
ห้อง 11406 ใช้เฉพาะกิจกรรม
ใช้กลุ่ม สทลส.21-22`,
    minMapped: 2,
  },
  {
    name: "province mixed paragraph",
    scenario: generateProvinceBriefV2Scenario,
    text: `ห้อง 11405 ไม่ว่างวันอังคาร คาบ 1-2 วันพุธ บ่าย
นักเรียนห้อง สทลส.11 ติดเรียนวิชานอกแผนก วันพฤหัสบดี เช้า
วิชาอื่นๆทั้งหมดที่ไม่ได้กำหนดห้องเรียนต้องเรียนที่ห้อง 11405
ครูทุกคนไม่ว่างวันศุกร์ คาบ 8`,
    minMapped: 2,
  },
  {
    name: "non-สทลส group name",
    scenario: () => {
      const input = generateThanyalakScenario();
      const first = input.classGroups[0]!;
      input.classGroups = input.classGroups.map((g) =>
        g.id === first.id ? { ...g, groupName: "ปวช.1/1" } : g
      );
      return input;
    },
    text: `กลุ่ม ปวช.1/1 ไม่ว่างวันอังคาร บ่าย`,
    minMapped: 1,
  },
];

let failures = 0;
for (const c of CASES) {
  const base = c.scenario();
  const { form, mappedClauses, unmappedClauses } = requirementsTextToForm(
    c.text,
    optionsFromInput(base)
  );
  const rebuilt = buildRequirementsText(form);
  const a = applyUserRequirements(base, c.text);
  const b = applyUserRequirements(base, rebuilt);
  const delta = diff(fingerprint(a.input), fingerprint(b.input));
  const same = delta.length === 0;
  if (c.name === "non-สทลส group name") {
    const g = a.input.classGroups.find((x) => x.groupName === "ปวช.1/1");
    if (!g?.unavailableSlots?.includes("TUE_P5")) {
      console.log("  FAIL: ปวช.1/1 should be unavailable TUE afternoon");
      failures += 1;
    }
  }
  const ok = same && mappedClauses >= c.minMapped;
  if (!ok) failures += 1;

  console.log(`\n[${ok ? "OK" : "FAIL"}] ${c.name}`);
  console.log("  categories:", countByCategory(form));
  console.log(`  mapped=${mappedClauses} notes=${unmappedClauses.length}`);
  if (!same) {
    console.log("  constraint diff (original → rebuilt):");
    for (const line of delta) console.log("    " + line);
    console.log("  rebuilt text:\n" + rebuilt.replace(/^/gm, "    "));
  }
}

if (failures) {
  console.error(`\n${failures} case(s) failed`);
  process.exitCode = 1;
} else {
  console.log("\nOK: prompt → form → prompt keeps solver constraints identical");
}
