"use client";

import { useCallback, useEffect, useState } from "react";
import { Database, RefreshCw } from "lucide-react";

type Status = {
  ok: boolean;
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

const COUNT_LABELS: Record<string, string> = {
  teachers: "ครู (Teacher)",
  subjects: "วิชา (Subject)",
  rooms: "ห้อง (Room)",
  classGroups: "กลุ่มเรียน (ClassGroup)",
  timeSlots: "ช่วงเวลา (TimeSlot)",
  scheduleRuns: "การรันตาราง (ScheduleRun)",
  scheduleAssignments: "รายการจัดคาบ (ScheduleAssignment)",
  conflictReports: "รายงานข้อขัดแย้ง (ConflictReport)",
};

function StatusBadge({ status }: { status: Status | null }) {
  if (!status) return <Pill tone="zinc">กำลังตรวจสอบ…</Pill>;
  if (!status.configured) return <Pill tone="amber">ยังไม่ตั้งค่า DATABASE_URL</Pill>;
  if (!status.connected) return <Pill tone="red">เชื่อมต่อไม่ได้</Pill>;
  if (!status.schemaReady) return <Pill tone="amber">เชื่อมต่อได้ แต่ยังไม่มีตาราง</Pill>;
  return <Pill tone="green">เชื่อมต่อสำเร็จ</Pill>;
}

function Pill({
  tone,
  children,
}: {
  tone: "green" | "amber" | "red" | "zinc";
  children: React.ReactNode;
}) {
  const cls = {
    green: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    amber: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
    red: "bg-red-500/15 text-red-700 dark:text-red-300",
    zinc: "bg-zinc-500/15 text-zinc-700 dark:text-zinc-300",
  }[tone];
  return (
    <span className={`inline-flex items-center rounded-full px-3 py-1 text-sm font-semibold ${cls}`}>
      {children}
    </span>
  );
}

export function DatabasePage() {
  const [status, setStatus] = useState<Status | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/db/status", { cache: "no-store" });
      setStatus((await res.json()) as Status);
    } catch {
      setStatus({ ok: false, configured: true, connected: false, schemaReady: false, error: "Network error" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="min-h-dvh bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <header className="border-b border-zinc-200 bg-white pt-safe dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-600 text-white">
              <Database className="h-4 w-4" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="truncate text-base font-semibold">ฐานข้อมูล PostgreSQL</p>
              <p className="truncate text-xs text-zinc-500">
                PostgreSQL · Prisma 7 · ตรวจสอบผลที่บันทึกไว้
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-md border border-zinc-200 bg-white px-3 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:hover:bg-zinc-700 sm:min-h-[40px] sm:flex-none"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden />
              รีเฟรช
            </button>
            <a
              href="/"
              className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-md bg-sky-600 px-3 text-sm font-medium text-white hover:bg-sky-700 sm:min-h-[40px] sm:flex-none"
            >
              กลับหน้าหลัก
            </a>
          </div>
        </div>
      </header>

      <main data-hero="" className="mx-auto max-w-5xl space-y-6 px-3 py-5 pb-safe sm:px-6 sm:py-6">
        <section
          data-hero-item=""
          className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm text-zinc-500">สถานะการเชื่อมต่อ</p>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <StatusBadge status={status} />
                {status?.serverVersion ? (
                  <span className="text-xs text-zinc-500">{status.serverVersion}</span>
                ) : null}
              </div>
            </div>
            {status?.error ? (
              <p className="max-w-md text-sm text-red-600 dark:text-red-400">{status.error}</p>
            ) : null}
          </div>
          {status && !status.configured ? (
            <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">
              ตั้งค่า <code className="rounded bg-zinc-100 px-1 dark:bg-zinc-800">DATABASE_URL</code> ในไฟล์ .env
              แล้วรัน <code className="rounded bg-zinc-100 px-1 dark:bg-zinc-800">npm run db:up</code> และ{" "}
              <code className="rounded bg-zinc-100 px-1 dark:bg-zinc-800">npm run db:migrate</code>
            </p>
          ) : null}
        </section>

        {status?.counts ? (
          <section data-reveal-section="">
            <h2
              data-reveal-head=""
              className="mb-3 text-sm font-semibold text-zinc-600 dark:text-zinc-300"
            >
              จำนวนข้อมูลในแต่ละตาราง
            </h2>
            <div
              data-reveal-grid=""
              className="grid grid-cols-2 gap-3 md:grid-cols-4"
            >
              {Object.entries(status.counts).map(([key, value]) => (
                <div key={key} className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
                  <p className="text-2xl font-bold tabular-nums">{value.toLocaleString()}</p>
                  <p className="mt-1 text-xs text-zinc-500">{COUNT_LABELS[key] ?? key}</p>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {status?.recentRuns ? (
          <section
            data-reveal-section=""
            className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
          >
            <div className="border-b border-zinc-200 px-5 py-3 dark:border-zinc-800">
              <h2 className="text-sm font-semibold">การรันตารางที่บันทึกล่าสุด (10 รายการ)</h2>
            </div>
            {status.recentRuns.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-zinc-500">
                ยังไม่มีข้อมูล — กดปุ่ม “บันทึกลงฐานข้อมูล” ในหน้าตารางสอน
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-zinc-50 text-xs text-zinc-500 dark:bg-zinc-800/50">
                    <tr>
                      <th className="px-4 py-2 font-medium">เวลาที่บันทึก</th>
                      <th className="px-4 py-2 font-medium">Seed</th>
                      <th className="px-4 py-2 font-medium">ความสมบูรณ์</th>
                      <th className="px-4 py-2 font-medium">Hard conflicts</th>
                      <th className="px-4 py-2 font-medium">Assignments</th>
                      <th className="px-4 py-2 font-medium">Conflicts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                    {status.recentRuns.map((run) => (
                      <tr key={run.id}>
                        <td className="px-4 py-2 tabular-nums">
                          {new Date(run.createdAt).toLocaleString("th-TH")}
                        </td>
                        <td className="px-4 py-2 tabular-nums">{run.seed}</td>
                        <td className="px-4 py-2 tabular-nums">
                          {run.completionRate.toFixed(1)}%{run.isPartial ? " (partial)" : ""}
                        </td>
                        <td className="px-4 py-2 tabular-nums">{run.hardConflictCount}</td>
                        <td className="px-4 py-2 tabular-nums">{run.assignmentCount}</td>
                        <td className="px-4 py-2 tabular-nums">{run.conflictCount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ) : null}

        <section className="rounded-xl border border-dashed border-zinc-300 p-5 text-sm text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
          <p className="font-semibold text-zinc-800 dark:text-zinc-200">ดูตารางแบบละเอียด (Prisma Studio)</p>
          <p className="mt-1">
            รัน <code className="rounded bg-zinc-100 px-1 dark:bg-zinc-800">npm run db:studio</code> แล้วเปิด{" "}
            <a className="text-sky-600 underline" href="http://localhost:5555" target="_blank" rel="noreferrer">
              http://localhost:5555
            </a>
          </p>
        </section>
      </main>
    </div>
  );
}
