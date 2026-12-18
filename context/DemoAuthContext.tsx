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
import {
  permissionsFor,
  type DemoPermissions,
  type DemoRole,
} from "../types/auth";

export type { DemoRole, DemoPermissions };
export { permissionsFor };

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

type AuthMode = "demo" | "db";

type StoredAuth = {
  role: DemoRole;
  authenticated: true;
  mode?: AuthMode;
  userId?: string;
  username?: string;
  displayName?: string;
  avatarUrl?: string | null;
  accountKind?: "SYSTEM" | "BUSINESS";
};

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
      return {
        role: parsed.role,
        authenticated: true,
        mode: parsed.mode === "db" ? "db" : "demo",
        userId: parsed.userId,
        username: parsed.username,
        displayName: parsed.displayName,
        avatarUrl: parsed.avatarUrl ?? null,
        accountKind: parsed.accountKind,
      };
    }
  } catch {
    /* ignore corrupt storage */
  }
  return null;
}

function readStoredAuth(): StoredAuth | null {
  if (typeof window === "undefined") return null;
  const fromLocal = parseStoredAuth(window.localStorage.getItem(STORAGE_KEY));
  if (fromLocal) return fromLocal;

  const fromSession = parseStoredAuth(
    window.sessionStorage.getItem(STORAGE_KEY)
  );
  if (fromSession) {
    writeStoredAuth(fromSession);
    window.sessionStorage.removeItem(STORAGE_KEY);
    return fromSession;
  }
  return null;
}

function writeStoredAuth(auth: StoredAuth | null) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
  if (!auth) {
    window.localStorage.removeItem(STORAGE_KEY);
    return;
  }
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(auth));
}

export type SessionUserPayload = {
  id: string;
  username: string;
  displayName: string;
  role: DemoRole;
  accountKind?: "SYSTEM" | "BUSINESS";
  avatarUrl?: string | null;
};

export type LoginResult =
  | { ok: true; mode: AuthMode; user?: SessionUserPayload }
  | {
      ok: false;
      code:
        | "BAD_CREDENTIALS"
        | "ROLE_MISMATCH"
        | "USERNAME_TAKEN"
        | "INVALID_INPUT"
        | "DB_NOT_CONFIGURED"
        | "ERROR";
    };

export type AuthUser = {
  id: string | null;
  username: string;
  displayName: string;
  role: DemoRole;
  accountKind: "SYSTEM" | "BUSINESS";
  avatarUrl: string | null;
  mode: AuthMode;
};

type DemoAuthContextValue = {
  ready: boolean;
  isAuthenticated: boolean;
  role: DemoRole;
  account: DemoAccount;
  user: AuthUser;
  permissions: DemoPermissions;
  setRole: (role: DemoRole) => void;
  /** Demo-only login (client). Prefer loginAsync when DB is available. */
  login: (username: string, password: string, role: DemoRole) => LoginResult;
  loginAsync: (
    username: string,
    password: string,
    role: DemoRole,
    options?: { apply?: boolean }
  ) => Promise<LoginResult>;
  registerAsync: (
    input: {
      username: string;
      password: string;
      displayName: string;
      role: DemoRole;
      accountKind?: "SYSTEM" | "BUSINESS";
    },
    options?: { apply?: boolean }
  ) => Promise<LoginResult>;
  /** Apply a successful DB/demo session after boot animation. */
  establishSession: (payload: SessionUserPayload | { mode: "demo"; role: DemoRole }) => void;
  uploadAvatarAsync: (webpDataUrl: string) => Promise<{ ok: boolean; avatarUrl?: string; error?: string }>;
  logout: () => void;
};

const DemoAuthContext = createContext<DemoAuthContextValue | null>(null);

function demoAccountAsUser(role: DemoRole): AuthUser {
  const account = DEMO_ACCOUNTS[role];
  return {
    id: null,
    username: account.username,
    displayName: account.displayNameTh,
    role,
    accountKind: "BUSINESS",
    avatarUrl: null,
    mode: "demo",
  };
}

export function DemoAuthProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [role, setRoleState] = useState<DemoRole>("admin");
  const [user, setUser] = useState<AuthUser>(demoAccountAsUser("admin"));

  useEffect(() => {
    const stored = readStoredAuth();
    if (stored) {
      setRoleState(stored.role);
      setIsAuthenticated(true);
      if (stored.mode === "db" && stored.userId) {
        setUser({
          id: stored.userId,
          username: stored.username ?? DEMO_ACCOUNTS[stored.role].username,
          displayName:
            stored.displayName ?? DEMO_ACCOUNTS[stored.role].displayNameTh,
          role: stored.role,
          accountKind: stored.accountKind ?? "BUSINESS",
          avatarUrl: stored.avatarUrl ?? null,
          mode: "db",
        });
        void fetch("/api/auth/me", { credentials: "include" })
          .then(async (res) => {
            if (!res.ok) return;
            const data = (await res.json()) as {
              user?: {
                id: string;
                username: string;
                displayName: string;
                role: DemoRole;
                accountKind?: "SYSTEM" | "BUSINESS";
                avatarUrl?: string | null;
              };
            };
            if (!data.user) return;
            const next: AuthUser = {
              id: data.user.id,
              username: data.user.username,
              displayName: data.user.displayName,
              role: data.user.role,
              accountKind: data.user.accountKind ?? "BUSINESS",
              avatarUrl: data.user.avatarUrl ?? null,
              mode: "db",
            };
            setUser(next);
            setRoleState(next.role);
            writeStoredAuth({
              authenticated: true,
              role: next.role,
              mode: "db",
              userId: next.id ?? undefined,
              username: next.username,
              displayName: next.displayName,
              avatarUrl: next.avatarUrl,
              accountKind: next.accountKind,
            });
          })
          .catch(() => {
            /* keep cached profile */
          });
      } else {
        setUser(demoAccountAsUser(stored.role));
      }
    }
    setReady(true);
  }, []);

  const setRole = useCallback((next: DemoRole) => {
    setRoleState(next);
    const demoUser = demoAccountAsUser(next);
    setUser(demoUser);
    setIsAuthenticated(true);
    writeStoredAuth({
      authenticated: true,
      role: next,
      mode: "demo",
    });
  }, []);

  const login = useCallback(
    (username: string, password: string, selectedRole: DemoRole): LoginResult => {
      const account = DEMO_ACCOUNTS[selectedRole];
      const userName = username.trim().toLowerCase();
      const pass = password.trim();

      if (pass !== DEMO_PASSWORD) {
        return { ok: false, code: "BAD_CREDENTIALS" };
      }

      const matched = (Object.values(DEMO_ACCOUNTS) as DemoAccount[]).find(
        (a) => a.username.toLowerCase() === userName
      );
      if (!matched) {
        return { ok: false, code: "BAD_CREDENTIALS" };
      }
      if (matched.role !== selectedRole) {
        return { ok: false, code: "ROLE_MISMATCH" };
      }
      if (userName !== account.username.toLowerCase()) {
        return { ok: false, code: "BAD_CREDENTIALS" };
      }

      setRoleState(selectedRole);
      setUser(demoAccountAsUser(selectedRole));
      setIsAuthenticated(true);
      writeStoredAuth({ authenticated: true, role: selectedRole, mode: "demo" });
      return { ok: true, mode: "demo" };
    },
    []
  );

  const applyDbUser = useCallback(
    (payload: {
      id: string;
      username: string;
      displayName: string;
      role: DemoRole;
      accountKind?: "SYSTEM" | "BUSINESS";
      avatarUrl?: string | null;
    }) => {
      const next: AuthUser = {
        id: payload.id,
        username: payload.username,
        displayName: payload.displayName,
        role: payload.role,
        accountKind: payload.accountKind ?? "BUSINESS",
        avatarUrl: payload.avatarUrl ?? null,
        mode: "db",
      };
      setUser(next);
      setRoleState(next.role);
      setIsAuthenticated(true);
      writeStoredAuth({
        authenticated: true,
        role: next.role,
        mode: "db",
        userId: next.id ?? undefined,
        username: next.username,
        displayName: next.displayName,
        avatarUrl: next.avatarUrl,
        accountKind: next.accountKind,
      });
    },
    []
  );

  const establishSession = useCallback(
    (payload: SessionUserPayload | { mode: "demo"; role: DemoRole }) => {
      if ("mode" in payload && payload.mode === "demo") {
        setRoleState(payload.role);
        setUser(demoAccountAsUser(payload.role));
        setIsAuthenticated(true);
        writeStoredAuth({
          authenticated: true,
          role: payload.role,
          mode: "demo",
        });
        return;
      }
      applyDbUser(payload as SessionUserPayload);
    },
    [applyDbUser]
  );

  const loginAsync = useCallback(
    async (
      username: string,
      password: string,
      selectedRole: DemoRole,
      options?: { apply?: boolean }
    ): Promise<LoginResult> => {
      const apply = options?.apply !== false;
      try {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ username, password }),
        });
        if (res.status === 503) {
          const demo = login(username, password, selectedRole);
          if (demo.ok && !apply) {
            // undo demo apply from login(); caller will establish later
            setIsAuthenticated(false);
            writeStoredAuth(null);
            return { ok: true, mode: "demo", user: undefined };
          }
          return demo;
        }
        const data = (await res.json()) as {
          error?: string;
          user?: SessionUserPayload;
        };
        if (!res.ok || !data.user) {
          if (data.error === "DB_NOT_CONFIGURED") {
            const demo = login(username, password, selectedRole);
            if (demo.ok && !apply) {
              setIsAuthenticated(false);
              writeStoredAuth(null);
              return { ok: true, mode: "demo" };
            }
            return demo;
          }
          return {
            ok: false,
            code:
              data.error === "BAD_CREDENTIALS"
                ? "BAD_CREDENTIALS"
                : data.error === "INVALID_INPUT"
                  ? "INVALID_INPUT"
                  : "ERROR",
          };
        }
        if (data.user.role !== selectedRole) {
          return { ok: false, code: "ROLE_MISMATCH" };
        }
        if (apply) applyDbUser(data.user);
        return { ok: true, mode: "db", user: data.user };
      } catch {
        const demo = login(username, password, selectedRole);
        if (demo.ok && !apply) {
          setIsAuthenticated(false);
          writeStoredAuth(null);
          return { ok: true, mode: "demo" };
        }
        return demo;
      }
    },
    [applyDbUser, login]
  );

  const registerAsync = useCallback(
    async (
      input: {
        username: string;
        password: string;
        displayName: string;
        role: DemoRole;
        accountKind?: "SYSTEM" | "BUSINESS";
      },
      options?: { apply?: boolean }
    ): Promise<LoginResult> => {
      const apply = options?.apply !== false;
      try {
        const res = await fetch("/api/auth/register", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        });
        const data = (await res.json()) as {
          error?: string;
          user?: SessionUserPayload;
        };
        if (!res.ok || !data.user) {
          return {
            ok: false,
            code:
              data.error === "USERNAME_TAKEN"
                ? "USERNAME_TAKEN"
                : data.error === "DB_NOT_CONFIGURED"
                  ? "DB_NOT_CONFIGURED"
                  : data.error === "INVALID_INPUT"
                    ? "INVALID_INPUT"
                    : "ERROR",
          };
        }
        if (apply) applyDbUser(data.user);
        return { ok: true, mode: "db", user: data.user };
      } catch {
        return { ok: false, code: "ERROR" };
      }
    },
    [applyDbUser]
  );

  const uploadAvatarAsync = useCallback(
    async (webpDataUrl: string) => {
      try {
        const res = await fetch("/api/auth/avatar", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ webpBase64: webpDataUrl }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          avatarUrl?: string;
          error?: string;
        };
        if (!res.ok || !data.avatarUrl) {
          return { ok: false, error: data.error ?? "ERROR" };
        }
        setUser((prev) => {
          if (!prev.id && prev.mode !== "db") return prev;
          const next = { ...prev, avatarUrl: data.avatarUrl ?? null };
          if (prev.mode === "db" && prev.id) {
            writeStoredAuth({
              authenticated: true,
              role: next.role,
              mode: "db",
              userId: next.id ?? undefined,
              username: next.username,
              displayName: next.displayName,
              avatarUrl: next.avatarUrl,
              accountKind: next.accountKind,
            });
          }
          return next;
        });
        return { ok: true, avatarUrl: data.avatarUrl };
      } catch {
        return { ok: false, error: "ERROR" };
      }
    },
    []
  );

  const logout = useCallback(() => {
    void fetch("/api/auth/logout", {
      method: "POST",
      credentials: "include",
    }).catch(() => undefined);
    setIsAuthenticated(false);
    setUser(demoAccountAsUser("admin"));
    setRoleState("admin");
    writeStoredAuth(null);
  }, []);

  const value = useMemo<DemoAuthContextValue>(() => {
    const account = DEMO_ACCOUNTS[role];
    return {
      ready,
      isAuthenticated,
      role,
      account,
      user,
      permissions: permissionsFor(role),
      setRole,
      login,
      loginAsync,
      registerAsync,
      establishSession,
      uploadAvatarAsync,
      logout,
    };
  }, [
    ready,
    isAuthenticated,
    role,
    user,
    setRole,
    login,
    loginAsync,
    registerAsync,
    establishSession,
    uploadAvatarAsync,
    logout,
  ]);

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
