import { solveSchedule } from "../engine/solver";
import {
  generateContestBriefScenario,
  generateThanyalakScenario,
} from "../lib/mockData";

function bench(name: string, gen: () => ReturnType<typeof generateThanyalakScenario>) {
  const input = gen();
  const runs = [];
  for (let i = 0; i < 3; i++) {
    const wall0 = Date.now();
    const r = solveSchedule(input, 42);
    runs.push({
      ms: r.executionTimeMs,
      wall: Date.now() - wall0,
      completion: r.completionRate,
      placed: r.assignments.length,
      seed: r.seed,
      timedOut: r.timedOut ?? false,
    });
  }
  const avg =
    runs.reduce((s, r) => s + r.ms, 0) / Math.max(1, runs.length);
  console.log(JSON.stringify({ name, avgMs: Math.round(avg), runs }, null, 2));
}

bench("thanyalak", generateThanyalakScenario);
bench("contest", generateContestBriefScenario);
