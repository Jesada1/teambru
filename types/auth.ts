export type DemoRole = "admin" | "teacher" | "student";

export type DemoPermissions = {
  canUpload: boolean;
  canEditSchedule: boolean;
  canRunAgent: boolean;
  canRunBenchmark: boolean;
  canExport: boolean;
  canUpdateAvailability: boolean;
  forcedView: "student" | null;
};

export function permissionsFor(role: DemoRole): DemoPermissions {
  switch (role) {
    case "admin":
      return {
        canUpload: true,
        canEditSchedule: true,
        canRunAgent: true,
        canRunBenchmark: true,
        canExport: true,
        canUpdateAvailability: true,
        forcedView: null,
      };
    case "teacher":
      return {
        canUpload: false,
        canEditSchedule: false,
        canRunAgent: false,
        canRunBenchmark: false,
        canExport: true,
        canUpdateAvailability: true,
        forcedView: null,
      };
    case "student":
      return {
        canUpload: false,
        canEditSchedule: false,
        canRunAgent: false,
        canRunBenchmark: false,
        canExport: true,
        canUpdateAvailability: false,
        forcedView: "student",
      };
  }
}
