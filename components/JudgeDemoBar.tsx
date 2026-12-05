"use client";

import {
  DEMO_ACCOUNTS,
  useDemoAuth,
  type DemoRole,
} from "../context/DemoAuthContext";
import { useLanguage } from "../context/LanguageContext";

const ROLE_ORDER: DemoRole[] = ["admin", "teacher", "student"];

export function JudgeDemoBar() {
  const { t, lang } = useLanguage();
  const { role, account, setRole, logout } = useDemoAuth();

  return (
    <div className="no-print border-b border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
      <div className="flex min-w-0 items-center gap-2 overflow-x-auto overflow-y-hidden overscroll-x-contain px-2 py-1 scrollbar-thin sm:px-5">
        <p className="min-w-0 truncate text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
          <span className="sm:hidden">{account.username}</span>
          <span className="hidden sm:inline">
            {t("judge.short")}
            <span className="ml-1.5 font-medium normal-case tracking-normal text-zinc-500">
              {account.username}
            </span>
          </span>
        </p>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {ROLE_ORDER.map((r) => {
            const active = role === r;
            const labelKey =
              r === "admin"
                ? "judge.role.admin"
                : r === "teacher"
                  ? "judge.role.teacher"
                  : "judge.role.student";
            const short =
              r === "admin" ? "Admin" : r === "teacher" ? "Teacher" : "Student";
            const tiny =
              r === "admin" ? "Adm" : r === "teacher" ? "Tch" : "Stu";
            return (
              <button
                key={r}
                type="button"
                onClick={() => setRole(r)}
                className={
                  active
                    ? "ui-btn inline-flex min-h-[32px] items-center rounded-md bg-brand px-1.5 py-0.5 text-[10px] font-semibold text-white sm:min-h-[26px] sm:px-2"
                    : "ui-btn inline-flex min-h-[32px] items-center rounded-md border border-zinc-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 sm:min-h-[26px] sm:px-2"
                }
                title={`${DEMO_ACCOUNTS[r].username} / ${DEMO_ACCOUNTS[r].passwordHint} · ${
                  lang === "th"
                    ? DEMO_ACCOUNTS[r].displayNameTh
                    : DEMO_ACCOUNTS[r].displayNameEn
                }`}
                aria-label={t(labelKey)}
              >
                <span className="sm:hidden">{tiny}</span>
                <span className="hidden sm:inline">{short}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={logout}
            className="ui-btn ml-0.5 inline-flex min-h-[32px] items-center rounded-md border border-zinc-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 hover:bg-rose-50 hover:text-rose-700 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-rose-950/40 dark:hover:text-rose-300 sm:ml-1 sm:min-h-[26px] sm:px-2"
          >
            {t("judge.logout")}
          </button>
        </div>
      </div>
    </div>
  );
}
