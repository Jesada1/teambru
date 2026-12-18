/**
 * Logic layer — CSP solve entry points.
 * Presentation and workers import from here instead of engine/solver.
 */
export {
  checkHardConstraints,
  solveNaiveGreedy,
  solveSchedule,
} from "../engine/solver";
