/**
 * HTTP smoke test for the DB save API. Requires the app running on :3000
 * (npm run start or npm run dev) and PostgreSQL reachable via DATABASE_URL.
 * Run: npx tsx scripts/smoke-db-api.ts
 */
import { generateSmallDataset } from "../lib/mockData";
import { solveSchedule } from "../services/solveService";

const BASE = process.env.APP_URL ?? "http://localhost:3000";

async function main() {
  const input = generateSmallDataset();
  const result = solveSchedule(input, 42);

  const res = await fetch(`${BASE}/api/schedule/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ input, result }),
  });
  const body = (await res.json()) as { ok: boolean; runId?: string; error?: string };
  console.log("POST /api/schedule/runs ->", res.status, body);
  if (res.status !== 201 || !body.ok) throw new Error("save failed");

  const status = (await (await fetch(`${BASE}/api/db/status`)).json()) as {
    counts?: Record<string, number>;
    recentRuns?: Array<{ id: string }>;
  };
  console.log("counts:", status.counts);
  if (status.recentRuns?.[0]?.id !== body.runId) throw new Error("latest run not returned by status");
  console.log("OK: run saved via HTTP and visible in /api/db/status");
}

main().catch((err) => {
  console.error("SMOKE FAILED:", err);
  process.exitCode = 1;
});
