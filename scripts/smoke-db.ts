/**
 * End-to-end DB smoke test: solve the provincial-brief scenario, save the run
 * through the same persistence code the API uses, then read status back.
 * Run: npx tsx --env-file=.env scripts/smoke-db.ts
 */
import { generateProvinceBriefV2Scenario } from "../services/scenarioService";
import {
  countAssignmentsByRunId,
  disconnectPrisma,
} from "../repositories/scheduleRepository";
import { getDatabaseStatus } from "../services/dbStatusService";
import { saveScheduleRun } from "../services/scheduleService";
import { solveSchedule } from "../services/solveService";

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

  const stored = await countAssignmentsByRunId(saved.runId);
  if (stored !== result.assignments.length) {
    throw new Error(`Assignment mismatch: stored=${stored} expected=${result.assignments.length}`);
  }
  console.log("OK: stored assignment count matches solver output");
  await disconnectPrisma();
}

main().catch(async (err) => {
  console.error("SMOKE FAILED:", err);
  process.exitCode = 1;
  await disconnectPrisma().catch(() => undefined);
});
