/// <reference lib="webworker" />
import { solveSchedule } from "../services/solveService";
import type { ScheduleInput, ScheduleResult } from "../types/schedule";

export type SolveWorkerRequest = {
  type: "solve";
  input: ScheduleInput;
  seed: number;
};

export type SolveWorkerResponse =
  | { type: "done"; result: ScheduleResult }
  | { type: "error"; message: string };

const ctx: DedicatedWorkerGlobalScope = self as unknown as DedicatedWorkerGlobalScope;

ctx.onmessage = (event: MessageEvent<SolveWorkerRequest>) => {
  const data = event.data;
  if (!data || data.type !== "solve") return;
  try {
    const result = solveSchedule(data.input, data.seed);
    const response: SolveWorkerResponse = { type: "done", result };
    ctx.postMessage(response);
  } catch (err) {
    const response: SolveWorkerResponse = {
      type: "error",
      message: err instanceof Error ? err.message : String(err),
    };
    ctx.postMessage(response);
  }
};
