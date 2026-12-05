"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/router";
import {
  createMotionRuntime,
  type MotionRuntime,
} from "../lib/motion/choreography";
import "lenis/dist/lenis.css";

const READY_SELECTOR = "[data-hero], [data-reveal-section], [data-reveal-grid]";

function waitForMotionDom(timeoutMs = 6000): Promise<void> {
  if (typeof document === "undefined") return Promise.resolve();
  if (document.querySelector(READY_SELECTOR)) return Promise.resolve();

  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      mo.disconnect();
      window.clearTimeout(timer);
      resolve();
    };
    const mo = new MutationObserver(() => {
      if (document.querySelector(READY_SELECTOR)) done();
    });
    mo.observe(document.body, { childList: true, subtree: true });
    const timer = window.setTimeout(done, timeoutMs);
  });
}

/**
 * Site-wide GSAP timelines + Lenis smooth scroll (IO-driven reveals).
 */
export function MotionRoot() {
  const router = useRouter();
  const runtimeRef = useRef<MotionRuntime | null>(null);
  const genRef = useRef(0);
  const rebindTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;

    const boot = async () => {
      const gen = ++genRef.current;
      runtimeRef.current?.destroy();
      runtimeRef.current = null;

      document.documentElement.classList.add("gsap-pending");
      document.documentElement.classList.remove("gsap-active", "gsap-reduced");

      try {
        await waitForMotionDom();
        await new Promise<void>((r) =>
          requestAnimationFrame(() => requestAnimationFrame(() => r()))
        );
        // Let dynamically imported pages paint markers
        await new Promise((r) => setTimeout(r, 80));

        if (cancelled || gen !== genRef.current) return;
        runtimeRef.current = createMotionRuntime(document);
      } catch (err) {
        console.error("[motion] boot failed", err);
        document.documentElement.classList.remove("gsap-pending");
        document.documentElement.classList.add("gsap-active");
      }
    };

    void boot();

    const onStart = () => {
      genRef.current += 1;
      runtimeRef.current?.destroy();
      runtimeRef.current = null;
      document.documentElement.classList.add("gsap-pending");
      document.documentElement.classList.remove("gsap-active");
    };

    const onDone = () => {
      void boot();
    };

    router.events.on("routeChangeStart", onStart);
    router.events.on("routeChangeComplete", onDone);
    router.events.on("routeChangeError", onDone);

    const onResize = () => runtimeRef.current?.refresh();
    window.addEventListener("resize", onResize);

    const onRebind = () => {
      if (rebindTimer.current) clearTimeout(rebindTimer.current);
      rebindTimer.current = setTimeout(() => {
        void boot();
      }, 100);
    };
    window.addEventListener("teambru:motion-rebind", onRebind);

    // Refresh positions only — never reboot on every DOM tweak
    const mo = new MutationObserver(() => {
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      refreshTimer.current = setTimeout(() => {
        runtimeRef.current?.refresh();
      }, 250);
    });
    mo.observe(document.body, { childList: true, subtree: true });

    return () => {
      cancelled = true;
      genRef.current += 1;
      if (rebindTimer.current) clearTimeout(rebindTimer.current);
      if (refreshTimer.current) clearTimeout(refreshTimer.current);
      mo.disconnect();
      router.events.off("routeChangeStart", onStart);
      router.events.off("routeChangeComplete", onDone);
      router.events.off("routeChangeError", onDone);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("teambru:motion-rebind", onRebind);
      runtimeRef.current?.destroy();
      runtimeRef.current = null;
      document.documentElement.classList.remove(
        "gsap-pending",
        "gsap-active",
        "gsap-reduced",
        "lenis",
        "lenis-smooth",
        "lenis-scrolling"
      );
    };
  }, [router.events]);

  return null;
}
