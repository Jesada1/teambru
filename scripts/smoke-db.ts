/**
 * End-to-end DB smoke test: solve the provincial-brief scenario, save the run
 * through the same persistence code the API uses, then read status back.
 * Run: npx tsx --env-file=.env scripts/smoke-db.ts
 */
import { generateProvinceBriefV2Scenario } from "../lib/mockData";
import { solveSchedule } from "../engine/solver";
import { saveScheduleRun, getDatabaseStatus } from "../lib/persistSchedule";
import { getPrisma } from "../lib/db";

async function main() {
  const input = generateProvinceBriefV2Scenario();
  const result = solveSchedule(input, 42);
  console.log(
    `solved: assignments=${result.assignments.length} conflicts=${result.conflicts.length} hard=${result.hardConflictCount} completion=${result.completionRate.toFixed(1)}%`
  );

  const saved = await saveScheduleRun(input, result);
  console.log("saved run:", saved);

  const status = await getDatabaseStatus();
  console.log("status.connected:", status.connected, "schemaReady:", status.schemaReady);
  console.log("counts:", status.counts);
  console.log("latest run:", status.recentRuns?.[0]);

  const stored = await getPrisma().scheduleAssignment.count({ where: { scheduleRunId: saved.runId } });
  if (stored !== result.assignments.length) {
    throw new Error(`Assignment mismatch: stored=${stored} expected=${result.assignments.length}`);
  }
  console.log("OK: stored assignment count matches solver output");
  await getPrisma().$disconnect();
}

main().catch(async (err) => {
  console.error("SMOKE FAILED:", err);
  process.exitCode = 1;
  await getPrisma().$disconnect().catch(() => undefined);
});
