import type { TimeSlot } from "../types/schedule";

/** Period clock definition used by generators, requirement parsing and exports. */
export type PeriodClock = { period: number; startTime: string; endTime: string };

export type TimeProfileId = "school10" | "province8";

/**
 * school10 — existing school day: 10 periods, lunch 12:15–13:15 (P4 → P5).
 * province8 — provincial contest brief: 8 periods, lunch 12:00–13:00 (P4 → P5).
 */
export const TIME_PROFILES: Record<TimeProfileId, PeriodClock[]> = {
  school10: [
    { period: 1, startTime: "08:15", endTime: "09:15" },
    { period: 2, startTime: "09:15", endTime: "10:15" },
    { period: 3, startTime: "10:15", endTime: "11:15" },
    { period: 4, startTime: "11:15", endTime: "12:15" },
    { period: 5, startTime: "13:15", endTime: "14:15" },
    { period: 6, startTime: "14:15", endTime: "15:15" },
    { period: 7, startTime: "15:15", endTime: "16:15" },
    { period: 8, startTime: "16:15", endTime: "17:15" },
    { period: 9, startTime: "17:15", endTime: "18:15" },
    { period: 10, startTime: "18:15", endTime: "19:15" },
  ],
  province8: [
    { period: 1, startTime: "08:00", endTime: "09:00" },
    { period: 2, startTime: "09:00", endTime: "10:00" },
    { period: 3, startTime: "10:00", endTime: "11:00" },
    { period: 4, startTime: "11:00", endTime: "12:00" },
    { period: 5, startTime: "13:00", endTime: "14:00" },
    { period: 6, startTime: "14:00", endTime: "15:00" },
    { period: 7, startTime: "15:00", endTime: "16:00" },
    { period: 8, startTime: "16:00", endTime: "17:00" },
  ],
};

export function toMinutesOfDay(hhmm: string): number {
  const [h = "0", m = "0"] = hhmm.split(":");
  return Number(h) * 60 + Number(m);
}

/** Period bounds in minutes from midnight, derived from a list of slots. */
export function periodBoundsFromSlots(
  slots: Array<Pick<TimeSlot, "period" | "startTime" | "endTime">>
): Array<{ period: number; start: number; end: number }> {
  const byPeriod = new Map<number, { period: number; start: number; end: number }>();
  for (const s of slots) {
    if (byPeriod.has(s.period)) continue;
    byPeriod.set(s.period, {
      period: s.period,
      start: toMinutesOfDay(s.startTime),
      end: toMinutesOfDay(s.endTime),
    });
  }
  return [...byPeriod.values()].sort((a, b) => a.period - b.period);
}

/**
 * Splits the sorted periods into morning / afternoon around the lunch gap
 * (first gap where the next period starts later than the previous one ends).
 * Morning = periods before lunch (max 4), afternoon = after lunch (max 4),
 * which matches the "เช้า = P1–P4 / บ่าย = P5–P8" wording in requirements.
 */
export function morningAfternoonPeriods(
  slots: Array<Pick<TimeSlot, "period" | "startTime" | "endTime">>
): { morning: number[]; afternoon: number[]; lunch: { start: string; end: string } | null } {
  const bounds = periodBoundsFromSlots(slots);
  let split = bounds.length;
  let lunch: { start: string; end: string } | null = null;
  for (let i = 0; i < bounds.length - 1; i++) {
    const cur = bounds[i]!;
    const next = bounds[i + 1]!;
    if (next.period === cur.period + 1 && next.start > cur.end) {
      split = i + 1;
      lunch = { start: minutesToHhmm(cur.end), end: minutesToHhmm(next.start) };
      break;
    }
  }
  const morning = bounds.slice(0, split).slice(0, 4).map((b) => b.period);
  const afternoon = bounds.slice(split).slice(0, 4).map((b) => b.period);
  return { morning, afternoon, lunch };
}

export function minutesToHhmm(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Lunch label such as "12:00-13:00" for the active profile (falls back to school default). */
export function lunchRangeLabel(
  slots: Array<Pick<TimeSlot, "period" | "startTime" | "endTime">>
): string {
  const { lunch } = morningAfternoonPeriods(slots);
  return lunch ? `${lunch.start}-${lunch.end}` : "12:15-13:15";
}
