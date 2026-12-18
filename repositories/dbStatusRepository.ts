import { getPrisma } from "./prisma";

/**
 * Data layer — database health, table counts, and recent schedule runs.
 */

export type DatabaseStatusRecord = {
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
export async function fetchDatabaseStatus(): Promise<DatabaseStatusRecord> {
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
