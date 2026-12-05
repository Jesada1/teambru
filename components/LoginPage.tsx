"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  Eye,
  EyeOff,
  GraduationCap,
  Loader2,
  Moon,
  Shield,
  Sun,
  UserRound,
} from "lucide-react";
import {
  DEMO_ACCOUNTS,
  DEMO_PASSWORD,
  useDemoAuth,
  type DemoRole,
} from "../context/DemoAuthContext";
import {
  LanguageSwitcher,
  useLanguage,
} from "../context/LanguageContext";
import { useTheme } from "../context/ThemeContext";
import { LoginBootSequence } from "./LoginBootSequence";
import type { TranslationKey } from "../lib/i18n";

const ROLE_ORDER: DemoRole[] = ["admin", "teacher", "student"];

const ROLE_ICON: Record<DemoRole, typeof Shield> = {
  admin: Shield,
  teacher: UserRound,
  student: GraduationCap,
};

const JOURNEY_STEPS: { n: number; key: TranslationKey }[] = [
  { n: 1, key: "login.step1" },
  { n: 2, key: "login.step2" },
  { n: 3, key: "login.step3" },
];

export function LoginPage() {
  const { t, lang } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { login } = useDemoAuth();

  const [role, setRole] = useState<DemoRole>("admin");
  const [username, setUsername] = useState(DEMO_ACCOUNTS.admin.username);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [booting, setBooting] = useState(false);
  const [pendingRole, setPendingRole] = useState<DemoRole>("admin");

  const activeStep = busy ? 3 : password.trim().length > 0 ? 2 : 1;

  useEffect(() => {
    setUsername(DEMO_ACCOUNTS[role].username);
    setError(null);
  }, [role]);

  const roleLabel = useMemo(() => {
    const account = DEMO_ACCOUNTS[role];
    return lang === "th" ? account.displayNameTh : account.displayNameEn;
  }, [role, lang]);

  const pendingDisplayName = useMemo(() => {
    const account = DEMO_ACCOUNTS[pendingRole];
    return lang === "th" ? account.displayNameTh : account.displayNameEn;
  }, [pendingRole, lang]);

  const finishBoot = useCallback(() => {
    login(
      DEMO_ACCOUNTS[pendingRole].username,
      DEMO_PASSWORD,
      pendingRole
    );
  }, [login, pendingRole]);

  const validateAndBoot = (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    setBusy(true);

    const user = username.trim().toLowerCase();
    const pass = (password || DEMO_PASSWORD).trim();
    const account = DEMO_ACCOUNTS[role];

    if (pass !== DEMO_PASSWORD) {
      setBusy(false);
      setError(t("login.errorCreds"));
      return;
    }
    if (user !== account.username.toLowerCase()) {
      const matched = (
        Object.values(DEMO_ACCOUNTS) as Array<(typeof DEMO_ACCOUNTS)[DemoRole]>
      ).find((a) => a.username.toLowerCase() === user);
      setBusy(false);
      setError(
        matched && matched.role !== role
          ? t("login.errorRole")
          : t("login.errorCreds")
      );
      return;
    }

    setPendingRole(role);
    setBooting(true);
  };

  if (booting) {
    return (
      <LoginBootSequence
        role={pendingRole}
        displayName={pendingDisplayName}
        onDone={finishBoot}
      />
    );
  }

  return (
    <div data-hero="" className="login-shell relative grid min-h-dvh lg:grid-cols-2">
      {/* Full-height brand pane — compact on phones so the form stays above the fold */}
      <aside className="login-brand relative flex flex-col justify-between px-5 py-5 text-white pt-safe sm:px-10 sm:py-10 lg:px-14 lg:py-12">
        <div className="login-brand__grid pointer-events-none absolute inset-0" aria-hidden />

        <div className="relative z-10">
          <div data-hero-item="" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded bg-white/12 ring-1 ring-white/20 sm:h-10 sm:w-10">
              <CalendarDays className="h-4 w-4 sm:h-5 sm:w-5" aria-hidden />
            </span>
            <div>
              <p className="font-display text-sm font-semibold tracking-tight sm:text-base">
                teamBRU
              </p>
              <p className="text-[11px] text-white/65">{t("login.boot.tagline")}</p>
            </div>
          </div>

          <p
            data-hero-item=""
            className="login-brand__eyebrow mt-5 hidden text-xs font-semibold uppercase tracking-[0.18em] text-[color:var(--ui-accent)] sm:mt-10 sm:block"
          >
            {t("login.badge")}
          </p>
          <h1
            data-hero-item=""
            className="font-display mt-3 max-w-lg text-2xl font-semibold leading-tight tracking-tight sm:text-4xl xl:text-5xl"
          >
            {t("app.title")}
          </h1>
          <div
            data-hero-item=""
            className="mt-3 h-[3px] w-12 bg-[color:var(--ui-accent)] sm:mt-5 sm:w-14"
          />
          <p
            data-hero-item=""
            className="mt-4 hidden max-w-md text-sm leading-relaxed text-white/75 sm:mt-5 sm:block sm:text-base"
          >
            {t("login.journeyHint")}
          </p>
        </div>

        <div
          data-hero-cards=""
          className="relative z-10 mt-6 hidden grid-cols-3 gap-2.5 sm:mt-10 sm:gap-3 lg:grid"
        >
          {JOURNEY_STEPS.map((step) => {
            const on = activeStep === step.n;
            return (
              <div
                key={step.n}
                className={
                  on
                    ? "login-step login-step--active rounded p-3 sm:p-3.5"
                    : "login-step rounded p-3 sm:p-3.5"
                }
              >
                <span
                  className={
                    on
                      ? "flex h-7 w-7 items-center justify-center rounded bg-brand text-xs font-bold text-white"
                      : "flex h-7 w-7 items-center justify-center rounded border border-white/35 text-xs font-semibold text-white"
                  }
                >
                  {step.n}
                </span>
                <p
                  className={
                    on
                      ? "mt-2 text-[11px] font-semibold leading-snug text-slate-800 sm:text-xs"
                      : "mt-2 text-[11px] font-medium leading-snug text-white/80 sm:text-xs"
                  }
                >
                  {t(step.key)}
                </p>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Full-height form pane */}
      <section className="relative flex flex-col bg-[var(--ui-bg)] px-4 py-5 text-[var(--ui-ink)] pb-safe sm:px-10 sm:py-8 lg:px-14 lg:py-10">
        <div className="mb-5 flex items-center justify-end gap-2 sm:mb-6 lg:mb-8">
          <LanguageSwitcher />
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={t("app.themeToggle")}
            className="ui-btn inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded border border-slate-300 bg-[var(--ui-surface)] text-slate-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand dark:border-slate-600 dark:text-slate-200 sm:h-9 sm:w-9"
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>
        </div>

        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center">
          <h2
            data-hero-item=""
            className="font-display text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-50 sm:text-3xl"
          >
            {t("login.formTitle")}
          </h2>
          <p
            data-hero-item=""
            className="mt-2 text-sm leading-relaxed text-slate-500 dark:text-slate-400"
          >
            {t("login.hint")}
          </p>

          <form className="mt-6 flex flex-col sm:mt-8" onSubmit={validateAndBoot}>
            <fieldset className="mb-5">
              <legend className="mb-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100">
                {t("login.step1")}
              </legend>
              <div data-hero-cards="" className="grid grid-cols-3 gap-2">
                {ROLE_ORDER.map((r) => {
                  const active = role === r;
                  const Icon = ROLE_ICON[r];
                  const account = DEMO_ACCOUNTS[r];
                  const label =
                    r === "admin"
                      ? t("login.role.admin")
                      : r === "teacher"
                        ? t("login.role.teacher")
                        : t("login.role.student");
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRole(r)}
                      disabled={busy}
                      title={
                        lang === "th"
                          ? account.displayNameTh
                          : account.displayNameEn
                      }
                      className={
                        active
                          ? "flex min-h-[72px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded border border-brand bg-brand-soft px-1.5 py-2 text-center touch-manipulation dark:border-sky-400/60 sm:min-h-[80px] sm:py-2.5"
                          : "flex min-h-[72px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded border border-slate-300 bg-[var(--ui-surface)] px-1.5 py-2 text-center transition-colors touch-manipulation hover:border-slate-400 dark:border-slate-600 dark:hover:border-slate-500 sm:min-h-[80px] sm:py-2.5"
                      }
                    >
                      <span
                        className={
                          active
                            ? "flex h-8 w-8 items-center justify-center rounded bg-brand text-white"
                            : "flex h-8 w-8 items-center justify-center rounded bg-slate-100 text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700"
                        }
                      >
                        <Icon className="h-4 w-4" aria-hidden />
                      </span>
                      <span
                        className={
                          active
                            ? "text-[11px] font-semibold text-brand dark:text-sky-300"
                            : "text-[11px] font-medium text-slate-600 dark:text-slate-300"
                        }
                      >
                        {label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            <label className="mb-4 block">
              <span className="mb-1.5 block text-sm font-semibold text-slate-800 dark:text-slate-100">
                {t("login.username")}
              </span>
              <input
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                disabled={busy}
                className="login-field min-h-[46px] w-full rounded px-3.5 text-sm outline-none disabled:opacity-60"
              />
            </label>

            <label className="mb-2 block">
              <span className="mb-1.5 block text-sm font-semibold text-slate-800 dark:text-slate-100">
                {t("login.password")}
              </span>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t("login.passwordPlaceholder")}
                  disabled={busy}
                  className="login-field min-h-[46px] w-full rounded px-3.5 pr-11 text-sm outline-none disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
              <span className="mt-1.5 block text-xs leading-relaxed text-slate-400">
                {t("login.passwordHelp")}
              </span>
            </label>

            <p className="mb-4 rounded border border-dashed border-slate-300 bg-[var(--ui-bg-muted)] px-3 py-2.5 text-xs leading-relaxed text-slate-600 dark:border-slate-600 dark:text-slate-400">
              {t("login.demoHint", {
                role: roleLabel,
                user: DEMO_ACCOUNTS[role].username,
                pass: DEMO_PASSWORD,
              })}
            </p>

            {error ? (
              <p
                role="alert"
                className="mb-3 rounded border border-rose-300 bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-300"
              >
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={busy}
              className="ui-btn-primary inline-flex min-h-[48px] w-full items-center justify-center gap-2 text-sm font-semibold disabled:opacity-70"
            >
              {busy ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {t("login.busy")}
                </>
              ) : (
                t("login.submit")
              )}
            </button>

            <p className="mt-5 text-center text-xs text-slate-400">
              {t("login.subtitle")}
            </p>
          </form>
        </div>
      </section>
    </div>
  );
}
