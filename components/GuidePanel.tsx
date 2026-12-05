"use client";

import { useCallback, useState, type ReactNode } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  FileDown,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
  UserCog,
  Users,
} from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import {
  GUIDE_PASSWORD,
  getGuideContent,
  type GuideSectionId,
} from "../lib/guideContent";

const SECTION_ORDER: GuideSectionId[] = [
  "start",
  "prompt",
  "advanced",
  "results",
  "roles",
  "faq",
];

const STEP_ICONS = [Users, Upload, Sparkles, LayoutDashboard] as const;

const ROLE_ICONS = {
  admin: UserCog,
  teacher: GraduationCap,
  student: Users,
} as const;

const card =
  "rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900";

function SectionShell({
  id,
  eyebrow,
  title,
  intro,
  children,
}: {
  id: GuideSectionId;
  eyebrow: string;
  title: string;
  intro?: string;
  children: ReactNode;
}) {
  return (
    <section id={`guide-${id}`} className="scroll-mt-20">
      <p className="text-[0.6875rem] font-semibold uppercase tracking-wider text-brand dark:text-blue-300">
        {eyebrow}
      </p>
      <h2 className="font-display mt-1 text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-xl">
        {title}
      </h2>
      {intro ? (
        <p className="mt-1.5 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
          {intro}
        </p>
      ) : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function CopyLine({
  text,
  copyLabel,
  copiedLabel,
}: {
  text: string;
  copyLabel: string;
  copiedLabel: string;
}) {
  const [copied, setCopied] = useState(false);

  const copy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard unavailable — ignore */
    }
  }, [text]);

  return (
    <div className="group flex items-start gap-2 rounded-lg border border-zinc-200 bg-zinc-50 py-2 pl-3 pr-2 dark:border-zinc-700 dark:bg-zinc-950">
      <code className="min-w-0 flex-1 whitespace-pre-wrap break-words font-mono text-[0.8125rem] leading-relaxed text-zinc-800 dark:text-zinc-100">
        {text}
      </code>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={copied ? copiedLabel : copyLabel}
        className={`ui-btn inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-md border px-2 py-1 text-[0.6875rem] font-semibold ${
          copied
            ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
            : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100 dark:border-zinc-600 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
        }`}
      >
        {copied ? (
          <Check className="h-3.5 w-3.5" aria-hidden />
        ) : (
          <Copy className="h-3.5 w-3.5" aria-hidden />
        )}
        {copied ? copiedLabel : copyLabel}
      </button>
    </div>
  );
}

/**
 * Full user-guide body. Shared by the in-app modal and the standalone
 * /guide page; the host provides the scroll container.
 */
export function GuidePanel() {
  const { lang } = useLanguage();
  const g = getGuideContent(lang);

  const jump = useCallback((id: GuideSectionId) => {
    document
      .getElementById(`guide-${id}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  return (
    /* gap (not space-y): margin-top on sticky creates a hole under the modal header */
    <div className="flex flex-col gap-8">
      {/* Hero — static (no GSAP; keeps modal/page scroll smooth) */}
      <div className="relative overflow-hidden rounded border border-brand/30 bg-brand-soft p-5 dark:border-blue-500/30 dark:bg-blue-950/40 sm:p-6">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-brand/10 blur-2xl dark:bg-blue-500/15"
        />
        <p className="inline-flex items-center gap-1.5 rounded-full bg-brand px-2.5 py-1 text-[0.6875rem] font-semibold tracking-wide text-white">
          <Sparkles className="h-3 w-3" aria-hidden />
          {g.hero.badge}
        </p>
        <h1 className="font-display mt-3 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-3xl">
          {g.hero.title}
        </h1>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
          {g.hero.subtitle}
        </p>
        <ol className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
          {g.hero.pipeline.map((label, i) => (
            <li key={label} className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                  i === g.hero.pipeline.length - 1
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
                    : "border-brand/25 bg-white text-brand dark:border-blue-400/30 dark:bg-zinc-900 dark:text-blue-200"
                }`}
              >
                {i === g.hero.pipeline.length - 1 ? (
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
                ) : null}
                {label}
              </span>
              {i < g.hero.pipeline.length - 1 ? (
                <ArrowRight
                  className="hidden h-4 w-4 shrink-0 text-zinc-400 sm:block"
                  aria-hidden
                />
              ) : null}
            </li>
          ))}
        </ol>
      </div>

      {/* Section pills — flush under modal/page chrome while scrolling */}
      <nav
        aria-label={g.hero.title}
        className="guide-section-nav sticky top-0 z-10 -mx-4 border-b border-zinc-200 bg-white px-4 py-2 dark:border-zinc-800 dark:bg-zinc-950 sm:-mx-6 sm:px-6"
      >
        <div className="flex gap-1.5 overflow-x-auto scrollbar-thin">
          {SECTION_ORDER.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => jump(id)}
              className="ui-btn shrink-0 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-600 hover:border-brand/40 hover:bg-brand-soft hover:text-brand dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-blue-400/40 dark:hover:bg-blue-500/10 dark:hover:text-blue-200"
            >
              {g.nav[id]}
            </button>
          ))}
        </div>
      </nav>

      {/* 1. Quick start */}
      <SectionShell
        id="start"
        eyebrow={g.nav.start}
        title={g.start.title}
        intro={g.start.intro}
      >
        <ol className="grid gap-3 sm:grid-cols-2">
          {g.start.steps.map((step, i) => {
            const Icon = STEP_ICONS[i] ?? Sparkles;
            return (
              <li key={step.title} className={`${card} flex gap-3`}>
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand dark:bg-blue-500/15 dark:text-blue-300">
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="text-[0.6875rem] font-semibold uppercase tracking-wider text-zinc-400">
                    {lang === "th" ? "ขั้นที่" : "Step"} {i + 1}
                  </p>
                  <h3 className="font-display mt-0.5 text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                    {step.title}
                  </h3>
                  <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                    {step.body}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      </SectionShell>

      {/* 2. AI Prompt */}
      <SectionShell
        id="prompt"
        eyebrow={g.nav.prompt}
        title={g.prompt.title}
        intro={g.prompt.intro}
      >
        <div className="space-y-4">
          {g.prompt.groups.map((group) => (
            <div key={group.label}>
              <p className="mb-1.5 text-xs font-semibold text-zinc-500 dark:text-zinc-400">
                {group.label}
              </p>
              <div className="space-y-1.5">
                {group.lines.map((line) => (
                  <CopyLine
                    key={line}
                    text={line}
                    copyLabel={g.prompt.copy}
                    copiedLabel={g.prompt.copied}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
        <ul className="mt-4 space-y-2 rounded-xl border border-amber-500/25 bg-amber-50 p-3.5 dark:border-amber-400/25 dark:bg-amber-500/10">
          {g.prompt.tips.map((tip) => (
            <li
              key={tip}
              className="flex gap-2 text-sm leading-relaxed text-amber-950 dark:text-amber-100"
            >
              <Sparkles
                className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300"
                aria-hidden
              />
              <span>{tip}</span>
            </li>
          ))}
        </ul>
      </SectionShell>

      {/* 3. Advanced */}
      <SectionShell
        id="advanced"
        eyebrow={g.nav.advanced}
        title={g.advanced.title}
        intro={g.advanced.intro}
      >
        <ul className="grid gap-3 sm:grid-cols-3">
          {g.advanced.items.map((item) => (
            <li key={item.title} className={card}>
              <SlidersHorizontal
                className="h-5 w-5 text-brand dark:text-blue-300"
                aria-hidden
              />
              <h3 className="font-display mt-2 text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                {item.title}
              </h3>
              <p className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                {item.body}
              </p>
            </li>
          ))}
        </ul>
      </SectionShell>

      {/* 4. Results */}
      <SectionShell
        id="results"
        eyebrow={g.nav.results}
        title={g.results.title}
        intro={g.results.intro}
      >
        <dl className="grid gap-3 sm:grid-cols-2">
          {g.results.items.map((item) => (
            <div key={item.term} className={card}>
              <dt className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-900 dark:text-zinc-50">
                <ShieldCheck
                  className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                  aria-hidden
                />
                {item.term}
              </dt>
              <dd className="mt-1 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                {item.body}
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-3 flex gap-3 rounded-xl border border-sky-500/25 bg-sky-50 p-3.5 dark:border-sky-400/25 dark:bg-sky-500/10">
          <FileDown
            className="mt-0.5 h-5 w-5 shrink-0 text-sky-700 dark:text-sky-300"
            aria-hidden
          />
          <div>
            <p className="text-sm font-semibold text-sky-950 dark:text-sky-100">
              {g.results.exportTitle}
            </p>
            <p className="mt-0.5 text-sm leading-relaxed text-sky-900/90 dark:text-sky-100/85">
              {g.results.exportBody}
            </p>
          </div>
        </div>
      </SectionShell>

      {/* 5. Roles */}
      <SectionShell
        id="roles"
        eyebrow={g.nav.roles}
        title={g.roles.title}
        intro={g.roles.intro}
      >
        <ul className="grid gap-3 sm:grid-cols-3">
          {g.roles.items.map((role) => {
            const Icon = ROLE_ICONS[role.key];
            return (
              <li key={role.key} className={`${card} flex flex-col`}>
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-soft text-brand dark:bg-blue-500/15 dark:text-blue-300">
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <h3 className="font-display mt-2 text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
                  {role.name}
                </h3>
                <p className="mt-1 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                  {role.username} · {g.roles.passwordLabel}{" "}
                  <span className="font-semibold text-zinc-700 dark:text-zinc-200">
                    {GUIDE_PASSWORD}
                  </span>
                </p>
                <ul className="mt-2.5 space-y-1.5 border-t border-zinc-100 pt-2.5 dark:border-zinc-800">
                  {role.can.map((c) => (
                    <li
                      key={c}
                      className="flex gap-1.5 text-sm leading-snug text-zinc-600 dark:text-zinc-300"
                    >
                      <Check
                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400"
                        aria-hidden
                      />
                      <span>{c}</span>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      </SectionShell>

      {/* 6. FAQ */}
      <SectionShell id="faq" eyebrow={g.nav.faq} title={g.faq.title}>
        <div className="space-y-2">
          {g.faq.items.map((item) => (
            <details
              key={item.q}
              className="group rounded-xl border border-zinc-200 bg-white open:border-brand/30 open:shadow-soft dark:border-zinc-700 dark:bg-zinc-900 dark:open:border-blue-400/30"
            >
              <summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-2.5 px-4 py-3 text-sm font-semibold text-zinc-900 marker:content-none dark:text-zinc-50 [&::-webkit-details-marker]:hidden">
                <HelpCircle
                  className="h-4 w-4 shrink-0 text-brand dark:text-blue-300"
                  aria-hidden
                />
                <span className="min-w-0 flex-1">{item.q}</span>
                <ChevronDown
                  className="h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-200 group-open:rotate-180"
                  aria-hidden
                />
              </summary>
              <p className="border-t border-zinc-100 px-4 py-3 text-sm leading-relaxed text-zinc-600 dark:border-zinc-800 dark:text-zinc-300">
                {item.a}
              </p>
            </details>
          ))}
        </div>
      </SectionShell>

      <p className="pb-2 text-center text-xs text-zinc-400 dark:text-zinc-500">
        {g.footer}
      </p>
    </div>
  );
}
