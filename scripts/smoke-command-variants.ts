/**
 * Smoke: many phrasings of the same constraint types.
 * Run: npx tsx scripts/smoke-command-variants.ts
 */
import { generateContestBriefScenario } from "../lib/mockData";
import { applyUserRequirements } from "../lib/parseUserRequirements";

const cases: Array<[string, RegExp[]]> = [
  ["ครูธัญลักษณ์ ไม่ว่างวันจันทร์และวันพุธ เช้า", [/ธัญลักษณ์.*MON.*P4/, /ธัญลักษณ์.*WED P1,P2,P3,P4/]],
  ["อาจารย์อภิชาติ ไม่ว่าง จันทร์-ศุกร์ บ่าย", [/อภิชาติ.*MON\/TUE\/WED\/THU\/FRI P5,P6,P7,P8/]],
  ["ครูฐารรรฎร ไม่ว่างวันอังคาร เช้า วันพฤหัสบดี บ่าย", [/ฐารรรฎร.*TUE P1,P2,P3,P4/, /ฐารรรฎร.*THU P5,P6,P7,P8/]],
  ["ครูอภิชาติ ติดประชุม วันพุธ คาบ 1-3", [/อภิชาติ.*WED P1,P2,P3/]],
  ["ครูธัญลักษณ์ ไม่ว่างวันศุกร์ ตั้งแต่ 13:15", [/ธัญลักษณ์.*FRI P5,P6,P7,P8,P9,P10/]],
  ["ครูธัญลักษณ์ ไม่ว่างวันพุธ ก่อน 10:15", [/ธัญลักษณ์.*WED P1,P2/]],
  ["Teacher ธัญลักษณ์ unavailable Monday morning", [/ธัญลักษณ์.*MON P1,P2,P3,P4/]],
  ["ครูธัญลักษณ์ ไม่ว่างทุกวัน เช้า", [/ธัญลักษณ์.*MON\/TUE\/WED\/THU\/FRI P1,P2,P3,P4/]],
  ["ครูธัญลักษณ์ ไม่ว่างวันอังคาร ทั้งวัน", [/ธัญลักษณ์.*TUE P1,P2,P3,P4,P5/]],
  ["ห้อง 11403 ไม่ว่างวันพุธ บ่าย", [/ห้อง 11403.*WED P5,P6,P7,P8/]],
];

let bad = 0;
for (const [text, expects] of cases) {
  const { summary } = applyUserRequirements(generateContestBriefScenario(), text);
  const ok = expects.every((re) => summary.some((l) => re.test(l)));
  if (!ok) bad += 1;
  console.log(ok ? "OK  " : "FAIL", text, ok ? "" : `\n     got: ${JSON.stringify(summary)}`);
}
if (bad) throw new Error(`${bad} variant(s) failed`);
console.log("SMOKE OK");
