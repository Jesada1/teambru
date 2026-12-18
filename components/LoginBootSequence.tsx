"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { useTheme } from "../context/ThemeContext";
import type { DemoRole } from "../context/DemoAuthContext";
import type { TranslationKey } from "../lib/i18n";

/** Keep the boot scene short for judges; video loops muted underneath. */
const BOOT_MS = 3000;

const STAGE_KEYS: TranslationKey[] = [
  "login.boot.stage1",
  "login.boot.stage2",
  "login.boot.stage3",
  "login.boot.stage4",
];

type LoginBootSequenceProps = {
  role: DemoRole;
  displayName: string;
  onDone: () => void;
};

/** Full-screen cinematic boot (~3s) with collage video background. */
export function LoginBootSequence({
  role,
  displayName,
  onDone,
}: LoginBootSequenceProps) {
  const { t } = useLanguage();
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [progress, setProgress] = useState(0);
  const [stageIndex, setStageIndex] = useState(0);
  const [videoReady, setVideoReady] = useState(false);
  const [exiting, setExiting] = useState(false);

  const roleLabel =
    role === "admin"
      ? t("login.role.admin")
      : role === "teacher"
        ? t("login.role.teacher")
        : t("login.role.student");

  const stageText = useMemo(() => {
    const key = STAGE_KEYS[Math.min(stageIndex, STAGE_KEYS.length - 1)]!;
    return t(key, { role: roleLabel, name: displayName });
  }, [stageIndex, t, roleLabel, displayName]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const tryPlay = async () => {
      try {
        video.muted = true;
        video.defaultMuted = true;
        await video.play();
        setVideoReady(true);
      } catch {
        setVideoReady(false);
      }
    };

    void tryPlay();
  }, []);

  useEffect(() => {
    const started = performance.now();
    let frame = 0;
    let done = false;

    const tick = (now: number) => {
      // The first rAF timestamp can precede `started`; negative time would
      // show "-2%" and index STAGE_KEYS[-1].
      const elapsed = Math.max(0, now - started);
      const pct = Math.min(100, (elapsed / BOOT_MS) * 100);
      setProgress(pct);
      setStageIndex(
        Math.min(
          STAGE_KEYS.length - 1,
          Math.floor((pct / 100) * STAGE_KEYS.length)
        )
      );

      // Soft exit in the last ~350ms so the cut into the app feels less abrupt.
      if (elapsed >= BOOT_MS - 350) setExiting(true);

      if (elapsed >= BOOT_MS) {
        if (!done) {
          done = true;
          setProgress(100);
          onDone();
        }
        return;
      }
      frame = window.requestAnimationFrame(tick);
    };

    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [onDone]);

  return (
    <div
      className={`login-boot fixed inset-0 z-[80] flex min-h-dvh items-end justify-center overflow-hidden sm:items-center ${
        isDark
          ? "bg-[#0a121c] text-white"
          : "bg-zinc-100 text-zinc-900"
      } ${exiting ? "login-boot-exit" : ""}`}
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={t("login.boot.aria")}
      data-theme={theme}
    >
      <video
        ref={videoRef}
        className={`login-boot-video pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-1000 ${
          videoReady ? (isDark ? "opacity-100" : "opacity-70") : "opacity-0"
        }`}
        src="/media/login-boot.mp4?v=8e5f0118"
        autoPlay
        muted
        playsInline
        loop
        preload="auto"
        aria-hidden
      />

      {/* Soft cinematic scrims — keep collage visible */}
      <div
        aria-hidden
        className={
          isDark
            ? "pointer-events-none absolute inset-0 bg-gradient-to-t from-[#070d16]/85 via-[#070d16]/25 to-[#070d16]/45"
            : "pointer-events-none absolute inset-0 bg-gradient-to-t from-zinc-100/95 via-zinc-100/55 to-zinc-50/70"
        }
      />
      <div
        aria-hidden
        className={
          isDark
            ? "pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,_transparent_0%,_transparent_42%,_rgba(7,13,22,0.55)_100%)]"
            : "pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,_transparent_0%,_transparent_45%,_rgba(244,244,245,0.75)_100%)]"
        }
      />

      {/* HUD sits lower so the moving panels stay the hero */}
      <div className="login-boot-hud relative z-10 mb-[max(2.5rem,env(safe-area-inset-bottom))] w-full max-w-lg px-5 pb-2 pt-10 sm:mb-0 sm:pb-0">
        <div className="flex flex-col items-center text-center">
          <div className="login-boot-mark relative mb-5 flex h-14 w-14 items-center justify-center">
            <span
              aria-hidden
              className={`login-boot-ring absolute -inset-2 rounded-full border ${
                isDark ? "border-white/20" : "border-zinc-300"
              }`}
            />
            <span
              className={`relative flex h-14 w-14 items-center justify-center rounded ${
                isDark
                  ? "bg-white/12 ring-1 ring-white/25"
                  : "bg-white ring-1 ring-slate-300"
              }`}
            >
              <span
                className={`font-display text-lg font-bold tracking-tight ${
                  isDark ? "text-white" : "text-brand"
                }`}
              >
                AI
              </span>
            </span>
          </div>

          <p
            className={`login-boot-fade font-display text-xl font-semibold tracking-tight sm:text-2xl ${
              isDark
                ? "text-white drop-shadow-[0_2px_18px_rgba(0,0,0,0.55)]"
                : "text-zinc-900"
            }`}
          >
            {t("app.title")}
          </p>
          <p
            className={`mt-1.5 text-xs font-medium tracking-wide sm:text-sm ${
              isDark ? "text-white/70 drop-shadow" : "text-zinc-500"
            }`}
          >
            {t("login.boot.tagline")}
          </p>
        </div>

        <div
          className={`login-boot-panel mt-7 rounded px-4 py-3.5 ${
            isDark
              ? "border border-white/20 bg-black/35"
              : "border border-slate-300 bg-white/95"
          }`}
        >
          <div
            className={`mb-2.5 flex items-center justify-between gap-3 text-[11px] font-semibold tracking-[0.14em] ${
              isDark ? "text-white/65" : "text-zinc-500"
            }`}
          >
            <span className="uppercase">{t("login.boot.progress")}</span>
            <span
              className={`tabular-nums ${
                isDark ? "text-white/85" : "text-zinc-800"
              }`}
            >
              {Math.round(progress)}%
            </span>
          </div>

          <div
            className={`h-[3px] overflow-hidden rounded-full ${
              isDark ? "bg-white/15" : "bg-zinc-200"
            }`}
          >
            <div
              className={`login-boot-bar h-full rounded-full ${
                isDark
                  ? "bg-gradient-to-r from-white/70 via-sky-200 to-sky-300"
                  : "bg-gradient-to-r from-brand via-sky-500 to-sky-400"
              }`}
              style={{ width: `${progress}%` }}
            />
          </div>

          <p
            key={stageIndex}
            className={`login-boot-stage mt-3 min-h-[1.25rem] text-sm font-medium ${
              isDark ? "text-white/88" : "text-zinc-700"
            }`}
          >
            {stageText}
          </p>
        </div>
      </div>
    </div>
  );
}
