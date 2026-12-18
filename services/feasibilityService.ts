/**
 * Logic layer — feasibility checks for the UI.
 * Presentation imports from here instead of engine/*.
 */
export {
  checkFeasibility,
  type FeasibilityReport,
  type FeasibilityIssue,
} from "../engine/feasibility";
export {
  explainLeftovers,
  type LeftoverCauseCode,
  type LeftoverSubject,
} from "../engine/leftoverCause";
