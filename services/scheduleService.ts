import {
  insertScheduleRun,
  type SaveRunRecord,
} from "../repositories/scheduleRepository";
import type { ScheduleInput, ScheduleResult } from "../types/schedule";

/**
 * Logic layer — save a generated timetable.
 * Presentation (API) calls this; this calls the data repository.
 */

export type SaveRunOutcome = SaveRunRecord;

export async function saveScheduleRun(
  input: ScheduleInput,
  result: ScheduleResult
): Promise<SaveRunOutcome> {
  return insertScheduleRun(input, result);
}
