"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

export type DemoRole = "admin" | "teacher" | "student";

export type DemoAccount = {
  role: DemoRole;
  username: string;
  displayNameTh: string;
  displayNameEn: string;
  passwordHint: string;
};

export const DEMO_ACCOUNTS: Record<DemoRole, DemoAccount> = {
  admin: {
    role: "admin",
    username: "admin_demo",
    displayNameTh: "ฝ่ายวิชาการ (Academic Admin)",
    displayNameEn: "Academic Admin",
    passwordHint: "demo1234",
  },
  teacher: {
    role: "teacher",
    username: "teacher_demo",
    displayNameTh: "อาจารย์ (Teacher)",
    displayNameEn: "Teacher",
    passwordHint: "demo1234",
  },
  student: {
    role: "student",
    username: "student_demo",
    displayNameTh: "นักเรียน (Student)",
    displayNameEn: "Student",
    passwordHint: "demo1234",
  },
};

export const DEMO_PASSWORD = "demo1234";

const STORAGE_KEY = "teambru_demo_auth_v1";

export type DemoPermissions = {
  canUpload: boolean;
  canEditSchedule: boolean;
  canRunAgent: boolean;
  canRunBenchmark: boolean;
  canExport: boolean;
  canUpdateAvailability: boolean;
  forcedView: "student" | null;
};

function permissionsFor(role: DemoRole): DemoPermissions {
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

type StoredAuth = { role: DemoRole; authenticated: true };

function parseStoredAuth(raw: string | null): StoredAuth | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredAuth>;
    if (
      parsed?.authenticated === true &&
      (parsed.role === "admin" ||
        parsed.role === "teacher" ||
        parsed.role === "student")
    ) {
      return { role: parsed.role, authenticated: true };
    }
  } catch {
    /* ignore corrupt storage */
  }
  return null;
}

/**
 * localStorage so login survives new tabs (/guide opened in another tab).
 * Migrates legacy sessionStorage entries once.
 */
function readStoredAuth(): StoredAuth | null {
  if (typeof window === "undefined") return null;
  const fromLocal = parseStoredAuth(window.localStorage.getItem(STORAGE_KEY));
  if (fromLocal) return fromLocal;

  const fromSession = parseStoredAuth(
    window.sessionStorage.getItem(STORAGE_KEY)
  );
  if (fromSession) {
    writeStoredAuth(fromSession.role);
    window.sessionStorage.removeItem(STORAGE_KEY);
    return fromSession;
  }
  return null;
}

function writeStoredAuth(role: DemoRole | null) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  if (!role) {
    window.localStorage.removeItem(STORAGE_KEY);
    return;
  }
  const payload: StoredAuth = { role, authenticated: true };
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}

export type LoginResult =
  | { ok: true }
  | { ok: false; code: "BAD_CREDENTIALS" | "ROLE_MISMATCH" };

type DemoAuthContextValue = {
  ready: boolean;
  isAuthenticated: boolean;
  role: DemoRole;
  account: DemoAccount;
  permissions: DemoPermissions;
  setRole: (role: DemoRole) => void;
  login: (username: string, password: string, role: DemoRole) => LoginResult;
  logout: () => void;
};

const DemoAuthContext = createContext<DemoAuthContextValue | null>(null);

export function DemoAuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [role, setRoleState] = useState<DemoRole>("admin");

  useEffect(() => {
    const stored = readStoredAuth();
    if (stored) {
      setRoleState(stored.role);
      setIsAuthenticated(true);
    }
    setReady(true);
  }, []);

  const setRole = useCallback((next: DemoRole) => {
    setRoleState(next);
    writeStoredAuth(next);
    setIsAuthenticated(true);
  }, []);

  const login = useCallback(
    (username: string, password: string, selectedRole: DemoRole): LoginResult => {
      const account = DEMO_ACCOUNTS[selectedRole];
      const user = username.trim().toLowerCase();
      const pass = password.trim();

      if (pass !== DEMO_PASSWORD) {
        return { ok: false, code: "BAD_CREDENTIALS" };
      }

      const matched = (Object.values(DEMO_ACCOUNTS) as DemoAccount[]).find(
        (a) => a.username.toLowerCase() === user
      );
      if (!matched) {
        return { ok: false, code: "BAD_CREDENTIALS" };
      }
      if (matched.role !== selectedRole) {
        return { ok: false, code: "ROLE_MISMATCH" };
      }
      if (user !== account.username.toLowerCase()) {
        return { ok: false, code: "BAD_CREDENTIALS" };
      }

      setRoleState(selectedRole);
      setIsAuthenticated(true);
      writeStoredAuth(selectedRole);
      return { ok: true };
    },
    []
  );

  const logout = useCallback(() => {
    setIsAuthenticated(false);
    writeStoredAuth(null);
  }, []);

  const value = useMemo<DemoAuthContextValue>(() => {
    const account = DEMO_ACCOUNTS[role];
    return {
      ready,
      isAuthenticated,
      role,
      account,
      permissions: permissionsFor(role),
      setRole,
      login,
      logout,
    };
  }, [ready, isAuthenticated, role, setRole, login, logout]);

  return (
    <DemoAuthContext.Provider value={value}>{children}</DemoAuthContext.Provider>
  );
}

export function useDemoAuth(): DemoAuthContextValue {
  const ctx = useContext(DemoAuthContext);
  if (!ctx) {
    throw new Error("useDemoAuth must be used within DemoAuthProvider");
  }
  return ctx;
}
