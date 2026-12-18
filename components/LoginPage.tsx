"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  Eye,
  EyeOff,
  GraduationCap,
  ImagePlus,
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
import { fileToWebpDataUrl } from "../lib/clientImageToWebp";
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

type AuthTab = "login" | "register";

export function LoginPage() {
  const { t, lang } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { loginAsync, registerAsync, uploadAvatarAsync, establishSession } =
    useDemoAuth();

  const [tab, setTab] = useState<AuthTab>("login");
  const [role, setRole] = useState<DemoRole>("admin");
  const [username, setUsername] = useState(DEMO_ACCOUNTS.admin.username);
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [accountKind, setAccountKind] = useState<"BUSINESS" | "SYSTEM">(
    "BUSINESS"
  );
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarWebp, setAvatarWebp] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [booting, setBooting] = useState(false);
  const [pendingRole, setPendingRole] = useState<DemoRole>("admin");
  const [pendingName, setPendingName] = useState("");
  const [pendingSession, setPendingSession] = useState<
    | { mode: "demo"; role: DemoRole }
    | {
        mode: "db";
        user: {
          id: string;
          username: string;
          displayName: string;
          role: DemoRole;
          accountKind?: "SYSTEM" | "BUSINESS";
          avatarUrl?: string | null;
        };
      }
    | null
  >(null);

  const activeStep = busy ? 3 : password.trim().length > 0 ? 2 : 1;

  useEffect(() => {
    if (tab === "login") {
      setUsername(DEMO_ACCOUNTS[role].username);
    }
    setError(null);
  }, [role, tab]);

  const roleLabel = useMemo(() => {
    const account = DEMO_ACCOUNTS[role];
    return lang === "th" ? account.displayNameTh : account.displayNameEn;
  }, [role, lang]);

  const finishBoot = useCallback(() => {
    if (!pendingSession) return;
    if (pendingSession.mode === "demo") {
      establishSession({ mode: "demo", role: pendingSession.role });
      return;
    }
    establishSession(pendingSession.user);
  }, [establishSession, pendingSession]);

  const onAvatarPick = async (file: File | null) => {
    if (!file) {
      setAvatarPreview(null);
      setAvatarWebp(null);
      return;
    }
    try {
      const webp = await fileToWebpDataUrl(file);
      setAvatarWebp(webp);
      setAvatarPreview(webp);
      setError(null);
    } catch (err) {
      const code = err instanceof Error ? err.message : "ERROR";
      setError(
        code === "IMAGE_TOO_LARGE"
          ? t("auth.avatarTooLarge")
          : code === "WEBP_UNSUPPORTED"
            ? t("auth.avatarWebpUnsupported")
            : t("auth.avatarInvalid")
      );
      setAvatarPreview(null);
      setAvatarWebp(null);
    }
  };

  const validateAndBoot = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);
    setBusy(true);

    if (tab === "register") {
      const result = await registerAsync(
        {
          username,
          password,
          displayName: displayName.trim() || username.trim(),
          role,
          accountKind: role === "admin" ? accountKind : "BUSINESS",
        },
        { apply: false }
      );
      if (!result.ok || !result.user) {
        setBusy(false);
        setError(
          result.ok === false && result.code === "USERNAME_TAKEN"
            ? t("auth.errorUsernameTaken")
            : result.ok === false && result.code === "DB_NOT_CONFIGURED"
              ? t("auth.errorDb")
              : result.ok === false && result.code === "INVALID_INPUT"
                ? t("auth.errorInvalid")
                : t("login.errorCreds")
        );
        return;
      }
      let avatarUrl = result.user.avatarUrl ?? null;
      if (avatarWebp) {
        const up = await uploadAvatarAsync(avatarWebp);
        if (up.ok && up.avatarUrl) avatarUrl = up.avatarUrl;
      }
      setPendingSession({
        mode: "db",
        user: { ...result.user, avatarUrl },
      });
      setPendingRole(role);
      setPendingName(displayName.trim() || username.trim());
      setBooting(true);
      setBusy(false);
      return;
    }

    const result = await loginAsync(
      username,
      password || DEMO_PASSWORD,
      role,
      { apply: false }
    );
    if (!result.ok) {
      setBusy(false);
      setError(
        result.code === "ROLE_MISMATCH"
          ? t("login.errorRole")
          : t("login.errorCreds")
      );
      return;
    }
    if (result.mode === "db" && result.user) {
      setPendingSession({ mode: "db", user: result.user });
      setPendingName(result.user.displayName);
    } else {
      setPendingSession({ mode: "demo", role });
      setPendingName(
        lang === "th"
          ? DEMO_ACCOUNTS[role].displayNameTh
          : DEMO_ACCOUNTS[role].displayNameEn
      );
    }
    setPendingRole(role);
    setBooting(true);
    setBusy(false);
  };

  if (booting) {
    return (
      <LoginBootSequence
        role={pendingRole}
        displayName={pendingName || roleLabel}
        onDone={finishBoot}
      />
    );
  }

  return (
    <div data-hero="" className="login-shell relative grid min-h-dvh lg:grid-cols-2">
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
            {tab === "register" ? t("auth.registerTitle") : t("login.formTitle")}
          </h2>
          <p
            data-hero-item=""
            className="mt-2 text-sm leading-relaxed text-slate-500 dark:text-slate-400"
          >
            {tab === "register" ? t("auth.registerHint") : t("login.hint")}
          </p>

          <div className="mt-4 grid grid-cols-2 gap-1 rounded border border-slate-200 bg-[var(--ui-bg-muted)] p-1 dark:border-slate-700">
            <button
              type="button"
              onClick={() => setTab("login")}
              className={
                tab === "login"
                  ? "rounded bg-white px-3 py-2 text-sm font-semibold text-slate-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-50"
                  : "rounded px-3 py-2 text-sm font-medium text-slate-500"
              }
            >
              {t("auth.tabLogin")}
            </button>
            <button
              type="button"
              onClick={() => setTab("register")}
              className={
                tab === "register"
                  ? "rounded bg-white px-3 py-2 text-sm font-semibold text-slate-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-50"
                  : "rounded px-3 py-2 text-sm font-medium text-slate-500"
              }
            >
              {t("auth.tabRegister")}
            </button>
          </div>

          <form className="mt-6 flex flex-col sm:mt-8" onSubmit={(e) => void validateAndBoot(e)}>
            <fieldset className="mb-5">
              <legend className="mb-2.5 text-sm font-semibold text-slate-800 dark:text-slate-100">
                {t("login.step1")}
              </legend>
              <div data-hero-cards="" className="grid grid-cols-3 gap-2">
                {ROLE_ORDER.map((r) => {
                  const active = role === r;
                  const Icon = ROLE_ICON[r];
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

            {tab === "register" && role === "admin" ? (
              <fieldset className="mb-4">
                <legend className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {t("auth.accountKind")}
                </legend>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAccountKind("BUSINESS")}
                    className={
                      accountKind === "BUSINESS"
                        ? "rounded border border-brand bg-brand-soft px-3 py-2 text-left text-xs font-semibold text-brand"
                        : "rounded border border-slate-300 px-3 py-2 text-left text-xs text-slate-600 dark:border-slate-600"
                    }
                  >
                    {t("auth.kindBusiness")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAccountKind("SYSTEM")}
                    className={
                      accountKind === "SYSTEM"
                        ? "rounded border border-brand bg-brand-soft px-3 py-2 text-left text-xs font-semibold text-brand"
                        : "rounded border border-slate-300 px-3 py-2 text-left text-xs text-slate-600 dark:border-slate-600"
                    }
                  >
                    {t("auth.kindSystem")}
                  </button>
                </div>
              </fieldset>
            ) : null}

            {tab === "register" ? (
              <label className="mb-4 block">
                <span className="mb-1.5 block text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {t("auth.displayName")}
                </span>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  disabled={busy}
                  maxLength={80}
                  className="login-field min-h-[46px] w-full rounded px-3.5 text-sm outline-none disabled:opacity-60"
                />
              </label>
            ) : null}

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
                  autoComplete={
                    tab === "register" ? "new-password" : "current-password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={
                    tab === "register"
                      ? t("auth.passwordPlaceholder")
                      : t("login.passwordPlaceholder")
                  }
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
                {tab === "register"
                  ? t("auth.passwordHelp")
                  : t("login.passwordHelp")}
              </span>
            </label>

            {tab === "register" ? (
              <label className="mb-4 mt-3 flex cursor-pointer items-center gap-3 rounded border border-dashed border-slate-300 bg-[var(--ui-bg-muted)] px-3 py-3 dark:border-slate-600">
                <span className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                  {avatarPreview ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={avatarPreview}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <ImagePlus className="h-5 w-5 text-slate-500" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {t("auth.avatar")}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    {t("auth.avatarHint")}
                  </span>
                </span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  className="sr-only"
                  disabled={busy}
                  onChange={(e) =>
                    void onAvatarPick(e.target.files?.[0] ?? null)
                  }
                />
              </label>
            ) : (
              <p className="mb-4 rounded border border-dashed border-slate-300 bg-[var(--ui-bg-muted)] px-3 py-2.5 text-xs leading-relaxed text-slate-600 dark:border-slate-600 dark:text-slate-400">
                {t("login.demoHint", {
                  role: roleLabel,
                  user: DEMO_ACCOUNTS[role].username,
                  pass: DEMO_PASSWORD,
                })}
              </p>
            )}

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
              ) : tab === "register" ? (
                t("auth.registerSubmit")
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
