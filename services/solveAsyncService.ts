/**
 * Logic layer — async / worker-backed solve for the UI.
 * Presentation imports from here instead of lib/solveAsync.
 */
export {
  solveScheduleAsync,
  warmSolverWorker,
  type SolveAsyncOptions,
  type SolveProgressInfo,
} from "../lib/solveAsync";
