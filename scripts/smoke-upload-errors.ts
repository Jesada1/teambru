/**
 * Smoke: upload validation classification + cross-entity checks.
 * Run: npx tsx scripts/smoke-upload-errors.ts
 */
import { readFileSync } from "node:fs";
import {
  generateContestBriefScenario,
  generateLargeDataset,
  generateMediumDataset,
  generateSmallDataset,
  generateThanyalakScenario,
} from "../lib/mockData";
import {
  buildParsedUploadState,
  parseCsv,
  scheduleInputToCsv,
} from "../lib/parseUploadFile";

function summarize(label: string, csv: string) {
  const state = buildParsedUploadState(parseCsv(csv));
  console.log(
    `\n== ${label}: total=${state.totalRowCount} errors=${state.errorRowCount} warnings=${state.warningRowCount}`
  );
  for (const row of state.previewRows) {
    for (const i of row.issues) {
      console.log(
        `  [${row.entity}#${row.rowIndex}] ${i.severity ?? "error"} ${i.code} field=${i.field ?? "-"} ${JSON.stringify(i.params ?? i.value ?? "")}`
      );
    }
  }
  return state;
}

summarize(
  "test-upload-errors.csv",
  readFileSync("docs/samples/test-upload-errors.csv", "utf8")
);

const datasets: Array<[string, ReturnType<typeof generateSmallDataset>]> = [
  ["small", generateSmallDataset()],
  ["medium", generateMediumDataset()],
  ["large", generateLargeDataset()],
  ["thanyalak", generateThanyalakScenario()],
  ["contest", generateContestBriefScenario()],
];
let bad = 0;
for (const [name, input] of datasets) {
  const s = summarize(name, scheduleInputToCsv(input));
  if (s.errorRowCount > 0) bad++;
}
if (bad) {
  console.error(`\nFAIL: ${bad} valid dataset(s) now report blocking errors`);
  process.exit(1);
}
console.log("\nOK: valid datasets have no blocking errors");
