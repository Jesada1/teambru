import type { NextApiRequest, NextApiResponse } from "next";
import { getDatabaseStatus } from "../../../lib/persistSchedule";

/** GET /api/db/status — connection health, table row counts and the last 10 saved runs. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false });
  }
  res.setHeader("Cache-Control", "no-store");
  const status = await getDatabaseStatus();
  return res.status(200).json({ ok: status.connected && status.schemaReady, ...status });
}
