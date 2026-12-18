import type { NextApiRequest, NextApiResponse } from "next";
import { getDatabaseStatus } from "../../../services/dbStatusService";

/**
 * Presentation (API) — GET /api/db/status
 * Delegates to dbStatusService (logic) → dbStatusRepository (data).
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false });
  }
  res.setHeader("Cache-Control", "no-store");
  const status = await getDatabaseStatus();
  return res.status(200).json({ ok: status.connected && status.schemaReady, ...status });
}
