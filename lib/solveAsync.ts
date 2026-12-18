import { solveSchedule } from "../services/solveService";
import type { ScheduleInput, ScheduleResult } from "../types/schedule";

export type SolveProgressInfo = {
  /** 0–100 display progress */
  percent: number;
  /** Elapsed wall time since solve started */
  elapsedMs: number;
};

export type SolveAsyncOptions = {
  seed?: number;
  signal?: AbortSignal;
  onProgress?: (info: SolveProgressInfo) => void;
};

function estimateBudgetMs(input: ScheduleInput): number {
  const periods = input.subjects.reduce(
    (sum, s) => sum + Math.max(0, s.periodsPerWeek || 0),
    0
  );
  // Keep in sync with engine/solver interactive budgets
  const per = periods <= 40 ? 70 : 110;
  return Math.min(15_000, Math.max(1_200, periods * per));
}

/** Asymptotic progress toward 95% based on elapsed vs expected budget. */
function percentForElapsed(elapsedMs: number, budgetMs: number): number {
  const tau = Math.max(280, budgetMs * 0.32);
  const eased = 1 - Math.exp(-elapsedMs / tau);
  return Math.min(95, 8 + eased * 87);
}

function runProgressTicker(
  budgetMs: number,
  onProgress: ((info: SolveProgressInfo) => void) | undefined,
  signal?: AbortSignal
): { stop: (finalPercent?: number) => void } {
  const started = performance.now();
  let raf = 0;
  let stopped = false;

  const tick = () => {
    if (stopped || signal?.aborted) return;
    const elapsedMs = performance.now() - started;
    onProgress?.({
      percent: percentForElapsed(elapsedMs, budgetMs),
      elapsedMs,
    });
    raf = window.requestAnimationFrame(tick);
  };

  onProgress?.({ percent: 4, elapsedMs: 0 });
  raf = window.requestAnimationFrame(tick);

  return {
    stop(finalPercent?: number) {
      stopped = true;
      if (raf) window.cancelAnimationFrame(raf);
      if (finalPercent == null) return;
      const elapsedMs = performance.now() - started;
      onProgress?.({ percent: finalPercent, elapsedMs });
    },
  };
}

function solveOnMainThread(
  input: ScheduleInput,
  seed: number,
  signal?: AbortSignal
): Promise<ScheduleResult> {
  // Yield one frame so the loading overlay (and Cancel) can paint first.
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      if (signal?.aborted) {
        reject(new DOMException("Aborted", "AbortError"));
        return;
      }
      try {
        const result = solveSchedule(input, seed);
        if (signal?.aborted) {
          reject(new DOMException("Aborted", "AbortError"));
          return;
        }
        resolve(result);
      } catch (err) {
        reject(err);
      }
    }, 0);

    const onAbort = () => {
      window.clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function solveViaWorker(
  input: ScheduleInput,
  seed: number,
  signal?: AbortSignal
): Promise<ScheduleResult> {
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(
        new URL("../workers/solve.worker.ts", import.meta.url)
      );
    } catch (err) {
      reject(err);
      return;
    }

    const cleanup = () => {
      signal?.removeEventListener("abort", onAbort);
      worker.terminate();
    };

    const onAbort = () => {
      cleanup();
      reject(new DOMException("Aborted", "AbortError"));
    };

    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener("abort", onAbort, { once: true });

    worker.onmessage = (event: MessageEvent) => {
      const data = event.data as
        | { type: "done"; result: ScheduleResult }
        | { type: "error"; message: string }
        | undefined;
      cleanup();
      if (!data) {
        reject(new Error("Empty worker response"));
        return;
      }
      if (data.type === "done") resolve(data.result);
      else reject(new Error(data.message || "Solver worker failed"));
    };

    worker.onerror = (event) => {
      cleanup();
      reject(event.error ?? new Error(event.message || "Solver worker error"));
    };

    worker.postMessage({ type: "solve", input, seed });
  });
}

let warmedWorker: Worker | null = null;

/** Prefetch the solver worker so the first Solve click isn't cold. */
export function warmSolverWorker(): void {
  if (typeof window === "undefined" || warmedWorker) return;
  try {
    warmedWorker = new Worker(
      new URL("../workers/solve.worker.ts", import.meta.url)
    );
  } catch {
    warmedWorker = null;
  }
}

function solveViaWarmedOrFresh(
  input: ScheduleInput,
  seed: number,
  signal?: AbortSignal
): Promise<ScheduleResult> {
  if (warmedWorker) {
    const worker = warmedWorker;
    warmedWorker = null;
    return new Promise((resolve, reject) => {
      const cleanup = () => {
        signal?.removeEventListener("abort", onAbort);
        worker.terminate();
      };
      const onAbort = () => {
        cleanup();
        reject(new DOMException("Aborted", "AbortError"));
      };
      if (signal?.aborted) {
        onAbort();
        return;
      }
      signal?.addEventListener("abort", onAbort, { once: true });
      worker.onmessage = (event: MessageEvent) => {
        const data = event.data as
          | { type: "done"; result: ScheduleResult }
          | { type: "error"; message: string }
          | undefined;
        cleanup();
        // Re-warm for the next solve while this one finishes handing off
        warmSolverWorker();
        if (!data) {
          reject(new Error("Empty worker response"));
          return;
        }
        if (data.type === "done") resolve(data.result);
        else reject(new Error(data.message || "Solver worker failed"));
      };
      worker.onerror = (event) => {
        cleanup();
        warmSolverWorker();
        reject(event.error ?? new Error(event.message || "Solver worker error"));
      };
      worker.postMessage({ type: "solve", input, seed });
    });
  }
  return solveViaWorker(input, seed, signal).finally(() => {
    warmSolverWorker();
  });
}

/**
 * Run CSP solve off the UI-critical path when possible (Web Worker),
 * with realtime progress ticks on the main thread via rAF.
 */
export async function solveScheduleAsync(
  input: ScheduleInput,
  options: SolveAsyncOptions = {}
): Promise<ScheduleResult> {
  const seed = options.seed ?? 42;
  const budgetMs = estimateBudgetMs(input);
  const ticker = runProgressTicker(
    budgetMs,
    options.onProgress,
    options.signal
  );

  try {
    if (options.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }

    let result: ScheduleResult;
    try {
      result = await solveViaWarmedOrFresh(input, seed, options.signal);
    } catch (err) {
      if (options.signal?.aborted || (err as DOMException)?.name === "AbortError") {
        throw err;
      }
      // Worker unavailable (SSR / bundler) → main-thread fallback
      result = await solveOnMainThread(input, seed, options.signal);
    }

    if (options.signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }

    ticker.stop(100);
    return result;
  } catch (err) {
    if ((err as DOMException)?.name === "AbortError") ticker.stop(0);
    else ticker.stop();
    throw err;
  }
}
