/**
 * Logic layer — upload parse, preview, auto-fix, and user requirements.
 * Presentation imports from here instead of lib/parse* / validations.
 */
export {
  DAY_TH,
  buildRequirementsText,
  countFormConstraints,
  emptyRequirementsForm,
  emptyTimedRow,
  findSubjectRoomLockConflicts,
  type DayCode,
  type RequirementsFormState,
  type SubjectRoomLockConflict,
  type TimePreset,
  type TimedConstraintRow,
} from "../lib/buildRequirementsText";
export {
  buildParsedUploadState,
  buildScheduleInputFromState,
  downloadExcelTemplate,
  downloadJsonTemplate,
  downloadMockDataset,
  parseUploadFile,
  type ParsedUploadState,
  type PreviewRow,
} from "../lib/parseUploadFile";
export {
  isRegionalScheduleInput,
  looksLikeRegionalPack,
  parseRegionalPackFiles,
  scheduleInputToEntityRows,
  REGIONAL_FILE_KEYS,
} from "../lib/parseRegionalPack";
export { applyUserRequirements } from "../lib/parseUserRequirements";
export {
  REQUIREMENTS_CATEGORIES,
  countByCategory,
  firstFilledCategory,
  formOptionsFromUploadState,
  requirementsTextToForm,
  type RequirementsCategory,
  type RequirementsFormOptions,
  type TextToFormResult,
} from "../lib/requirementsTextToForm";
export { buildSolveRequestJson } from "../lib/solveTrace";
export { autoFixRows, type InvalidRow } from "../lib/validations/autoFix";
export {
  isBlockingIssue,
  type RowValidationIssue,
} from "../lib/validations/upload";
