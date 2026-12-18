/**
 * Logic layer — recompute dashboard metrics after edits.
 * Presentation imports from here instead of engine/solver.
 */
export { recomputeScheduleMetrics } from "../engine/solver";
export {
  HARD_CHECK_CODES,
  buildHardChecklist,
  type HardCheckCode,
  type HardCheckItem,
} from "../engine/hardChecklist";
