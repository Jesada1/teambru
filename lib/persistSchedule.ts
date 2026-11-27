import { Prisma } from "@prisma/client";
import { getPrisma } from "./db";
import type { ScheduleInput, ScheduleResult } from "../types/schedule";

/**
 * Server-only persistence for a generated timetable.
 * Master data (teachers, rooms, groups, subjects, time slots) is upserted first so
 * assignment foreign keys always resolve. The run, its assignments and conflicts are
 * then written in a single transaction.
 */

export type SaveRunOutcome = {
  runId: string;
  assignmentCount: number;
  conflictCount: number;
  hardConflictCount: number;
  completionRate: number;
  createdAt: string;
};

export function slotId(day: string, period: number): string {
  return `${day}_P${period}`;
}

export async function saveScheduleRun(
  input: ScheduleInput,
  result: ScheduleResult
): Promise<SaveRunOutcome> {
  const prisma = getPrisma();

  return prisma.$transaction(
    async (tx) => {
      for (const ts of input.timeSlots) {
        const id = slotId(ts.day, ts.period);
        await tx.timeSlot.upsert({
          where: { id },
          create: {
            id,
            day: ts.day,
            period: ts.period,
            startTime: ts.startTime,
            endTime: ts.endTime,
          },
          update: { startTime: ts.startTime, endTime: ts.endTime },
        });
      }

      for (const t of input.teachers) {
        const data = {
          name: t.name,
          maxHoursPerDay: t.maxHoursPerDay,
          maxHoursPerWeek: t.maxHoursPerWeek,
          unavailableSlots: t.unavailableSlots as unknown as Prisma.InputJsonValue,
        };
        await tx.teacher.upsert({
          where: { id: t.id },
          create: { id: t.id, ...data },
          update: data,
        });
      }

      for (const r of input.rooms) {
        const data = { name: r.name, type: r.type, capacity: r.capacity };
        await tx.room.upsert({
          where: { id: r.id },
          create: { id: r.id, ...data },
          update: data,
        });
      }

      for (const g of input.classGroups) {
        const data = {
          groupName: g.groupName,
          studentCount: g.studentCount,
          department: g.department,
          parallelGroupIds: g.parallelGroupIds as unknown as Prisma.InputJsonValue,
        };
        await tx.classGroup.upsert({
          where: { id: g.id },
          create: { id: g.id, ...data },
          update: data,
        });
      }

      for (const s of input.subjects) {
        const data = {
          code: s.code,
          name: s.name,
          periodsPerWeek: s.periodsPerWeek,
          requiredRoomType: s.requiredRoomType,
          assignedTeacherId: s.assignedTeacherId,
          classGroupId: s.classGroupId,
        };
        await tx.subject.upsert({
          where: { id: s.id },
          create: { id: s.id, ...data },
          update: data,
        });
      }

      const run = await tx.scheduleRun.create({
        data: {
          seed: result.seed,
          hardConflictCount: result.hardConflictCount,
          softPenaltyTotal: result.softPenaltyTotal,
          fitnessScore: result.fitnessScore,
          elapsedMs: Math.round(result.executionTimeMs ?? result.elapsedMs ?? 0),
          completionRate: result.completionRate ?? 0,
          isPartial: Boolean(result.isPartial),
          roomUtilizationPercent: result.roomUtilizationPercent ?? 0,
          teacherWorkloadBalance: result.teacherWorkloadBalance ?? 0,
        },
      });

      // Prefix ids with the run id so repeated saves of the same engine ids never collide.
      const assignmentId = (raw: string) => `${run.id}_${raw}`;

      await tx.scheduleAssignment.createMany({
        data: result.assignments.map((a) => ({
          id: assignmentId(a.id),
          subjectId: a.subjectId,
          teacherId: a.teacherId,
          roomId: a.roomId,
          classGroupId: a.classGroupId,
          timeSlotId: slotId(a.timeSlot.day, a.timeSlot.period),
          scheduleRunId: run.id,
        })),
      });

      if (result.conflicts.length > 0) {
        await tx.conflictReport.createMany({
          data: result.conflicts.map((c) => ({
            id: `${run.id}_${c.id}`,
            code: c.code,
            severity: c.severity,
            message: c.message,
            assignmentIds: c.assignmentIds.map(assignmentId) as unknown as Prisma.InputJsonValue,
            entityIds: c.entityIds
              ? (c.entityIds as unknown as Prisma.InputJsonValue)
              : Prisma.JsonNull,
            penalty: c.penalty,
            scheduleRunId: run.id,
          })),
        });
      }

      return {
        runId: run.id,
        assignmentCount: result.assignments.length,
        conflictCount: result.conflicts.length,
        hardConflictCount: result.hardConflictCount,
        completionRate: result.completionRate ?? 0,
        createdAt: run.createdAt.toISOString(),
      };
    },
    { timeout: 60_000, maxWait: 10_000 }
  );
}

export type DatabaseStatus = {
  configured: boolean;
  connected: boolean;
  schemaReady: boolean;
  serverVersion?: string;
  counts?: Record<string, number>;
  recentRuns?: Array<{
    id: string;
    createdAt: string;
    seed: number;
    completionRate: number;
    hardConflictCount: number;
    isPartial: boolean;
    assignmentCount: number;
    conflictCount: number;
  }>;
  error?: string;
};

/** Health + table counts + last 10 runs. Never throws; reports problems in the payload. */
export async function getDatabaseStatus(): Promise<DatabaseStatus> {
  if (!process.env.DATABASE_URL) {
    return { configured: false, connected: false, schemaReady: false };
  }

  try {
    const prisma = getPrisma();
    const [versionRow] = await prisma.$queryRaw<{ version: string }[]>`SELECT version()`;

    try {
      const [teachers, subjects, rooms, classGroups, timeSlots, runs, assignments, conflicts] =
        await Promise.all([
          prisma.teacher.count(),
          prisma.subject.count(),
          prisma.room.count(),
          prisma.classGroup.count(),
          prisma.timeSlot.count(),
          prisma.scheduleRun.count(),
          prisma.scheduleAssignment.count(),
          prisma.conflictReport.count(),
        ]);

      const recent = await prisma.scheduleRun.findMany({
        orderBy: { createdAt: "desc" },
        take: 10,
        include: { _count: { select: { assignments: true, conflicts: true } } },
      });

      return {
        configured: true,
        connected: true,
        schemaReady: true,
        serverVersion: versionRow?.version?.split(",")[0],
        counts: {
          teachers,
          subjects,
          rooms,
          classGroups,
          timeSlots,
          scheduleRuns: runs,
          scheduleAssignments: assignments,
          conflictReports: conflicts,
        },
        recentRuns: recent.map((r) => ({
          id: r.id,
          createdAt: r.createdAt.toISOString(),
          seed: r.seed,
          completionRate: r.completionRate,
          hardConflictCount: r.hardConflictCount,
          isPartial: r.isPartial,
          assignmentCount: r._count.assignments,
          conflictCount: r._count.conflicts,
        })),
      };
    } catch {
      return {
        configured: true,
        connected: true,
        schemaReady: false,
        serverVersion: versionRow?.version?.split(",")[0],
        error: "Tables are missing. Run `npm run db:migrate`.",
      };
    }
  } catch (err) {
    return {
      configured: true,
      connected: false,
      schemaReady: false,
      error: err instanceof Error ? err.message : "Unknown database error",
    };
  }
}
