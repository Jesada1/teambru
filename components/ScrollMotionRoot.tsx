"use client";

import { useEffect } from "react";

/** Whole-block reveals (native view() or IO). */
const BLOCK_SELECTOR = "[data-scroll], .scroll-reveal";
/** Card grids — always IO so children cascade one-by-one when the section enters. */
const STAGGER_SELECTOR = "[data-scroll-stagger]";

function supportsViewTimeline(): boolean {
  try {
    return (
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("animation-timeline", "view()")
    );
  } catch {
    return false;
  }
}

/**
 * Site-wide scroll motion:
 * - Block reveals: CSS view() timeline when supported, else IntersectionObserver
 * - Staggered card grids: always IntersectionObserver (fade-in + slide-up cascade)
 */
export function ScrollMotionRoot() {
  useEffect(() => {
    const root = document.documentElement;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");

    let blockIo: IntersectionObserver | null = null;
    let staggerIo: IntersectionObserver | null = null;
    let mo: MutationObserver | null = null;

    const applyMode = () => {
      root.classList.remove(
        "scroll-motion-native",
        "scroll-motion-io",
        "scroll-motion-off"
      );
      if (reduce.matches) {
        root.classList.add("scroll-motion-off");
        return "off" as const;
      }
      if (supportsViewTimeline()) {
        root.classList.add("scroll-motion-native");
        return "native" as const;
      }
      root.classList.add("scroll-motion-io");
      return "io" as const;
    };

    const markWatched = (el: Element, key: string) => {
      if (el.getAttribute(key) === "1") return false;
      el.setAttribute(key, "1");
      return true;
    };

    const watchBlocks = (scope: ParentNode = document) => {
      if (!blockIo) return;
      scope.querySelectorAll(BLOCK_SELECTOR).forEach((el) => {
        // Stagger grids handle their own children — skip parent block fade
        if (el.hasAttribute("data-scroll-stagger")) return;
        if (!markWatched(el, "data-scroll-watched")) return;
        blockIo!.observe(el);
      });
    };

    const watchStagger = (scope: ParentNode = document) => {
      if (!staggerIo) return;
      scope.querySelectorAll(STAGGER_SELECTOR).forEach((el) => {
        if (!markWatched(el, "data-stagger-watched")) return;
        staggerIo!.observe(el);
      });
    };

    const startStaggerIo = () => {
      staggerIo = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            entry.target.classList.add("is-inview");
            staggerIo?.unobserve(entry.target);
          }
        },
        { threshold: 0.14, rootMargin: "0px 0px -8% 0px" }
      );
      watchStagger();
    };

    const startBlockIo = () => {
      blockIo = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            entry.target.classList.add("is-inview");
            blockIo?.unobserve(entry.target);
          }
        },
        { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
      );
      watchBlocks();
    };

    const startMutation = () => {
      mo = new MutationObserver((mutations) => {
        for (const m of mutations) {
          m.addedNodes.forEach((node) => {
            if (!(node instanceof Element)) return;
            if (
              node.matches(STAGGER_SELECTOR) &&
              markWatched(node, "data-stagger-watched")
            ) {
              staggerIo?.observe(node);
            }
            if (
              node.matches(BLOCK_SELECTOR) &&
              !node.hasAttribute("data-scroll-stagger") &&
              blockIo &&
              markWatched(node, "data-scroll-watched")
            ) {
              blockIo.observe(node);
            }
            watchStagger(node);
            if (blockIo) watchBlocks(node);
          });
        }
      });
      mo.observe(document.body, { childList: true, subtree: true });
    };

    const teardown = () => {
      mo?.disconnect();
      blockIo?.disconnect();
      staggerIo?.disconnect();
      mo = null;
      blockIo = null;
      staggerIo = null;
      document.querySelectorAll(BLOCK_SELECTOR).forEach((el) => {
        el.removeAttribute("data-scroll-watched");
        el.classList.remove("is-inview");
      });
      document.querySelectorAll(STAGGER_SELECTOR).forEach((el) => {
        el.removeAttribute("data-stagger-watched");
        el.classList.remove("is-inview");
      });
    };

    const boot = () => {
      teardown();
      const mode = applyMode();
      if (mode === "off") return;
      startStaggerIo();
      if (mode === "io") startBlockIo();
      startMutation();
    };

    boot();
    reduce.addEventListener("change", boot);
    return () => {
      reduce.removeEventListener("change", boot);
      teardown();
    };
  }, []);

  return null;
}
