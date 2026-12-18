import type { NextApiRequest, NextApiResponse } from "next";
import { DbNotConfiguredError } from "../../../repositories/prisma";
import { saveScheduleRun } from "../../../services/scheduleService";
import type { ScheduleInput, ScheduleResult } from "../../../types/schedule";

/**
 * Presentation (API) — POST /api/schedule/runs
 * Body: { input: ScheduleInput, result: ScheduleResult }
 * Delegates to scheduleService (logic) → scheduleRepository (data).
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, code: "METHOD_NOT_ALLOWED" });
  }

  const body = req.body as { input?: ScheduleInput; result?: ScheduleResult } | undefined;
  const input = body?.input;
  const result = body?.result;

  const shapeOk =
    input &&
    result &&
    Array.isArray(input.teachers) &&
    Array.isArray(input.subjects) &&
    Array.isArray(input.rooms) &&
    Array.isArray(input.classGroups) &&
    Array.isArray(input.timeSlots) &&
    Array.isArray(result.assignments) &&
    Array.isArray(result.conflicts);

  if (!shapeOk) {
    return res.status(400).json({
      ok: false,
      code: "INVALID_PAYLOAD",
      error: "Expected { input, result } with teachers, subjects, rooms, classGroups, timeSlots, assignments and conflicts.",
    });
  }

  try {
    const saved = await saveScheduleRun(input, result);
    return res.status(201).json({ ok: true, ...saved });
  } catch (err) {
    if (err instanceof DbNotConfiguredError) {
      return res.status(503).json({ ok: false, code: "DB_NOT_CONFIGURED", error: err.message });
    }
    const message = err instanceof Error ? err.message : "Unknown error";
    const missingTable = /does not exist|P2021|P2022/.test(message);
    return res.status(missingTable ? 503 : 500).json({
      ok: false,
      code: missingTable ? "SCHEMA_MISSING" : "SAVE_FAILED",
      error: missingTable
        ? "Database tables are missing. Run `npm run db:migrate` first."
        : message,
    });
  }
}
