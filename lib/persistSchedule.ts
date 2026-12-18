/**
 * Compatibility shim — prefer `services/scheduleService` and `services/dbStatusService`.
 * Kept so smoke scripts that import `lib/persistSchedule` keep working.
 */
export { saveScheduleRun, type SaveRunOutcome } from "../services/scheduleService";
export { getDatabaseStatus, type DatabaseStatus } from "../services/dbStatusService";
export { slotId } from "../repositories/scheduleRepository";
