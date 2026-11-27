import { solveSchedule } from "../engine/solver";
import { generateContestBriefScenario } from "../lib/mockData";

const input = generateContestBriefScenario();
for (const seed of [42, 7, 123, 59, 2026]) {
  const t0 = Date.now();
  const r = solveSchedule(input, seed);
  console.log(
    JSON.stringify({
      seed,
      wall: Date.now() - t0,
      ms: r.executionTimeMs,
      completion: r.completionRate,
      placed: r.assignments.length,
      outSeed: r.seed,
      hard: r.hardConflictCount,
    })
  );
}
