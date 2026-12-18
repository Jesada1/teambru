import { checkHardConstraints } from "./solver";
import type { ScheduleAssignment, ScheduleInput } from "../types/schedule";

/** Hard rules shown to judges as a pass/fail checklist. */
export const HARD_CHECK_CODES = [
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "H7",
  "H8",
  "H9",
  "H10",
  "H11",
  "H12",
  "H13",
] as const;

export type HardCheckCode = (typeof HARD_CHECK_CODES)[number];

export type HardCheckItem = {
  code: HardCheckCode;
  passed: boolean;
  count: number;
};

export function buildHardChecklist(
  input: ScheduleInput,
  assignments: ScheduleAssignment[]
): HardCheckItem[] {
  const hard = checkHardConstraints(input, assignments);
  const counts = new Map<string, number>();
  for (const conflict of hard.conflicts) {
    counts.set(conflict.code, (counts.get(conflict.code) ?? 0) + 1);
  }
  return HARD_CHECK_CODES.map((code) => {
    const count = counts.get(code) ?? 0;
    return { code, count, passed: count === 0 };
  });
}
