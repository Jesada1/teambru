"use client";

import type { ReactNode } from "react";
import {
  ArrowDown,
  ArrowLeft,
  BookOpen,
  Moon,
  Sparkles,
  Sun,
} from "lucide-react";
import { getAboutContent } from "../lib/aboutContent";
import {
  LanguageProvider,
  LanguageSwitcher,
  useLanguage,
} from "../context/LanguageContext";
import { ThemeProvider, useTheme } from "../context/ThemeContext";

/** Devonix-style bento card: big number + label + title + body */
function BentoCard({
  index,
  label,
  title,
  body,
  children,
}: {
  index: number;
  label: string;
  title: string;
  body?: string;
  children?: ReactNode;
}) {
  const num = String(index + 1).padStart(2, "0");
  return (
    <article className="about-bento-card group relative h-full overflow-hidden">
      <div className="about-bento-card__header">
        <span className="about-bento-card__number" aria-hidden>
          {num}
        </span>
        <span className="about-bento-card__label">{label}</span>
      </div>
      <div className="about-bento-card__content">
        <h3 className="about-bento-card__title">{title}</h3>
        {body ? <p className="about-bento-card__description">{body}</p> : null}
        {children}
      </div>
    </article>
  );
}

function SectionBlock({
  id,
  title,
  body,
  children,
  tone = "plain",
  /** First content band — cards play on page load with the hero timeline */
  heroBand = false,
}: {
  id: string;
  title: string;
  body: string;
  children: ReactNode;
  tone?: "plain" | "muted";
  heroBand?: boolean;
}) {
  return (
    <section
      id={id}
      data-reveal-section={heroBand ? undefined : ""}
      className={`about-section relative px-4 py-14 sm:px-6 sm:py-24 ${
        tone === "muted" ? "about-section--muted" : "about-section--plain"
      }`}
    >
      <div className="mx-auto max-w-5xl">
        <div
          className="mb-8 sm:mb-12 md:text-center"
          {...(heroBand
            ? {}
            : {})}
        >
          <h2
            data-reveal-head={heroBand ? undefined : ""}
            data-hero-item={heroBand ? "" : undefined}
            className="about-ink font-display text-2xl font-semibold tracking-tight sm:text-4xl md:text-5xl"
          >
            {title}
          </h2>
          <div
            data-reveal-head={heroBand ? undefined : ""}
            data-hero-item={heroBand ? "" : undefined}
            className="about-title-rule mx-0 mt-3 h-[3px] w-12 origin-left sm:mt-4 sm:w-14 md:mx-auto md:origin-center"
          />
          <p
            data-reveal-head={heroBand ? undefined : ""}
            data-hero-item={heroBand ? "" : undefined}
            className="about-muted-text mx-auto mt-4 max-w-2xl text-sm leading-relaxed sm:mt-5 sm:text-base"
          >
            {body}
          </p>
        </div>
        <div className="about-section-body">{children}</div>
      </div>
    </section>
  );
}

function AboutShell() {
  const { t, lang } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const c = getAboutContent(lang);

  return (
    <div className="about-page min-h-dvh">
      <header className="about-header sticky top-0 z-40 pt-safe">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-2.5 sm:gap-3 sm:px-6 sm:py-3">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded bg-[color:var(--about-brand)] text-white sm:h-9 sm:w-9">
              <Sparkles className="h-4 w-4 sm:h-[18px] sm:w-[18px]" aria-hidden />
            </span>
            <div className="min-w-0">
              <p className="about-ink font-display truncate text-sm font-semibold tracking-tight sm:text-base">
                {t("app.title")}
              </p>
              <p className="about-muted-text hidden truncate text-[11px] sm:block">
                {c.eyebrow}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <LanguageSwitcher />
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={t("app.themeToggle")}
              className="ui-btn inline-flex h-10 w-10 items-center justify-center rounded border border-[color:var(--about-line)] bg-[color:var(--about-surface)] text-[color:var(--about-muted)] sm:h-8 sm:w-8"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
            <a
              href="/"
              aria-label={t("guide.backToApp")}
              className="ui-btn-primary inline-flex min-h-[40px] items-center gap-1.5 px-2.5 text-xs sm:px-3"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden />
              <span className="hidden sm:inline">{t("guide.backToApp")}</span>
            </a>
          </div>
        </div>
      </header>

      {/* Above-the-fold hero — GSAP load timeline */}
      <div data-hero="">
        <section className="about-hero relative overflow-hidden">
          <div className="relative mx-auto flex min-h-[min(88vh,640px)] max-w-5xl flex-col justify-center px-4 py-12 sm:min-h-[78vh] sm:px-6 sm:py-16">
            <p
              data-hero-item=""
              className="about-eyebrow text-xs font-semibold uppercase tracking-[0.18em]"
            >
              {c.eyebrow}
            </p>
            <h1
              data-hero-item=""
              className="about-ink font-display mt-3 max-w-3xl text-[1.75rem] font-semibold leading-tight tracking-tight sm:text-5xl"
            >
              {c.heroTitle}
            </h1>
            <div
              data-hero-item=""
              className="about-title-rule mt-4 h-[3px] w-12 origin-left sm:mt-5 sm:w-14"
            />
            <p
              data-hero-item=""
              className="about-muted-text mt-4 max-w-2xl text-sm leading-relaxed sm:mt-5 sm:text-lg"
            >
              {c.heroBody}
            </p>
            <a
              data-hero-item=""
              href="#purpose"
              className="about-eyebrow mt-8 inline-flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-semibold sm:mt-10"
            >
              {c.scrollHint}
              <ArrowDown className="about-scroll-hint h-4 w-4" aria-hidden />
            </a>
          </div>
        </section>
      </div>

      {/* Purpose — scroll reveal so stagger is visible on scroll */}
      <SectionBlock id="purpose" title={c.purposeTitle} body={c.purposeBody}>
        <div data-reveal-grid="" className="about-bento-grid">
          {c.purposeCards.map((card, index) => (
            <BentoCard
              key={card.title}
              index={index}
              label={card.label}
              title={card.title}
              body={card.body}
            />
          ))}
        </div>
      </SectionBlock>

      <SectionBlock
        id="tech"
        title={c.techTitle}
        body={c.techBody}
        tone="muted"
      >
        <div data-reveal-grid="" className="about-bento-grid">
          {c.techGroups.map((group, index) => (
            <BentoCard
              key={group.title}
              index={index}
              label={group.label}
              title={group.title}
            >
              <ul className="about-muted-text mt-4 space-y-2 text-sm">
                {group.items.map((item) => (
                  <li key={item} className="flex gap-2">
                    <span className="mt-[0.55rem] h-1 w-1 shrink-0 rounded-full bg-[color:var(--about-brand)]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </BentoCard>
          ))}
        </div>
      </SectionBlock>

      <SectionBlock id="engine" title={c.engineTitle} body={c.engineBody}>
        <div data-reveal-grid="" className="about-bento-grid">
          {c.engineSteps.map((step, index) => (
            <BentoCard
              key={step.title}
              index={index}
              label={step.label}
              title={step.title}
              body={step.body}
            />
          ))}
        </div>
        <div
          data-reveal-card=""
          className="about-pipeline mt-6 overflow-x-auto overscroll-x-contain scrollbar-thin px-3 py-3 text-center text-xs font-medium sm:px-4 sm:text-sm"
        >
          <span className="inline-block whitespace-nowrap">
            Prompt / Form → Rules → CSP Solve → Check & Export
          </span>
        </div>
      </SectionBlock>

      <SectionBlock
        id="compare"
        title={c.compareTitle}
        body={c.compareBody}
        tone="muted"
      >
        <div data-reveal-grid="" className="about-compare-grid">
          <article className="about-compare-card about-compare-card--legacy">
            <div className="about-bento-card__header">
              <span className="about-bento-card__number" aria-hidden>
                01
              </span>
              <span className="about-bento-card__label">LEGACY</span>
            </div>
            <h3 className="about-bento-card__title">{c.compareLegacyLabel}</h3>
            <ul className="about-compare-list">
              {c.compareRows.map((row) => (
                <li key={`legacy-${row.aspect}`}>
                  <p className="about-compare-aspect">{row.aspect}</p>
                  <p className="about-compare-value">{row.legacy}</p>
                </li>
              ))}
            </ul>
          </article>

          <article className="about-compare-card about-compare-card--ai">
            <div className="about-bento-card__header">
              <span className="about-bento-card__number" aria-hidden>
                02
              </span>
              <span className="about-bento-card__label">AI + CSP</span>
            </div>
            <h3 className="about-bento-card__title">{c.compareAiLabel}</h3>
            <ul className="about-compare-list">
              {c.compareRows.map((row) => (
                <li key={`ai-${row.aspect}`}>
                  <p className="about-compare-aspect">{row.aspect}</p>
                  <p className="about-compare-value about-compare-value--ai">
                    {row.ai}
                  </p>
                </li>
              ))}
            </ul>
          </article>
        </div>
      </SectionBlock>

      <SectionBlock id="future" title={c.futureTitle} body={c.futureBody}>
        <div data-reveal-grid="" className="about-bento-grid">
          {c.futureItems.map((item, index) => (
            <BentoCard
              key={item.title}
              index={index}
              label={item.label}
              title={item.title}
              body={item.body}
            />
          ))}
        </div>
      </SectionBlock>

      <section
        data-reveal-section=""
        className="about-cta px-4 py-14 pb-safe sm:px-6 sm:py-20"
      >
        <div className="mx-auto max-w-5xl md:text-center">
          <h2
            data-reveal-head=""
            className="font-display text-2xl font-semibold tracking-tight sm:text-4xl"
          >
            {c.ctaTitle}
          </h2>
          <div
            data-reveal-head=""
            className="about-title-rule mx-0 mt-3 h-[3px] w-12 origin-left sm:mt-4 sm:w-14 md:mx-auto md:origin-center"
          />
          <a
            href="/"
            data-reveal-head=""
            className="about-cta-home-link mx-auto mt-4 inline-flex max-w-2xl sm:mt-5"
          >
            {c.ctaBody}
          </a>
          <div
            data-reveal-grid=""
            className="mt-8 flex w-full flex-col gap-3 sm:flex-row sm:flex-wrap md:justify-center"
          >
            <a href="/" className="about-cta-btn w-full justify-center sm:w-auto">
              {c.ctaApp}
            </a>
            <a
              href="/guide"
              className="about-cta-btn-ghost w-full justify-center sm:w-auto"
            >
              <BookOpen className="h-4 w-4" aria-hidden />
              {c.ctaGuide}
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function AboutPage() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <AboutShell />
      </LanguageProvider>
    </ThemeProvider>
  );
}
