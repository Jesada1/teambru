import gsap from "gsap";
import Lenis from "lenis";

/** Soft settle — reads clean on high-refresh displays. */
export const MOTION_EASE = "power2.out";
const HERO_Y = 36;
const DIST = 48;
const HEAD_STAGGER = 0.1;
/** Clear step between box 1 → 2 → 3 → 4 */
const BOX_STEP = 0.16;
const ENTER_DUR = 0.7;
const LEAVE_DUR = 0.4;

export type MotionRuntime = {
  refresh: () => void;
  destroy: () => void;
};

const TARGET_SELECTOR = [
  "[data-hero-item]",
  "[data-hero-cards] > *",
  "[data-reveal-head]",
  "[data-reveal-card]",
  "[data-reveal-grid] > *",
].join(", ");

function markActive() {
  document.documentElement.classList.remove("gsap-pending", "gsap-reduced");
  document.documentElement.classList.add("gsap-active");
}

function showAll(root: ParentNode = document) {
  gsap.set(root.querySelectorAll(TARGET_SELECTOR), {
    autoAlpha: 1,
    y: 0,
    clearProps: "visibility,transform",
  });
}

type StepGroup = {
  trigger: Element;
  els: HTMLElement[];
  visible: boolean;
  tween: gsap.core.Timeline | null;
};

/**
 * Lenis + direction-aware reveals.
 * Box grids always step in DOM order: 1 → 2 → 3 → 4.
 * - scroll down → rise from below
 * - scroll up   → settle from above
 */
export function createMotionRuntime(root: ParentNode = document): MotionRuntime {
  const cleanups: Array<() => void> = [];
  let lenis: Lenis | null = null;
  const groups: StepGroup[] = [];

  let scrollDir: 1 | -1 = 1;

  const destroy = () => {
    cleanups.splice(0).forEach((fn) => {
      try {
        fn();
      } catch {
        /* ignore */
      }
    });
    groups.forEach((g) => {
      try {
        g.tween?.kill();
      } catch {
        /* ignore */
      }
    });
    groups.length = 0;
    if (lenis) {
      try {
        lenis.destroy();
      } catch {
        /* ignore */
      }
      lenis = null;
    }
    const w = window as Window & { __teambruLenis?: Lenis };
    if (w.__teambruLenis) delete w.__teambruLenis;
    document.documentElement.classList.remove(
      "lenis",
      "lenis-smooth",
      "lenis-scrolling",
      "lenis-stopped"
    );
  };

  const refresh = () => {
    try {
      lenis?.resize();
    } catch {
      /* ignore */
    }
  };

  try {
    // One RAF loop for Lenis + GSAP → butter-smooth on 120/144Hz.
    gsap.ticker.lagSmoothing(0);

    lenis = new Lenis({
      // Short, frame-rate independent glide. A timed ease restarts on every
      // wheel notch (lag + stutter). ~60ms to settle keeps 144Hz frames
      // without the wheel feeling late.
      lerp: 0.85,
      smoothWheel: true,
      wheelMultiplier: 1,
      touchMultiplier: 1,
      autoRaf: false,
      allowNestedScroll: true,
      respectReducedMotion: false,
    });
    (window as Window & { __teambruLenis?: Lenis }).__teambruLenis = lenis;

    const onTick = (time: number) => {
      lenis?.raf(time * 1000);
    };
    gsap.ticker.add(onTick);
    cleanups.push(() => {
      gsap.ticker.remove(onTick);
    });

    const onLenisScroll = ({
      direction,
    }: {
      direction: 1 | -1 | 0;
    }) => {
      if (direction === 1 || direction === -1) scrollDir = direction;
    };
    lenis.on("scroll", onLenisScroll);
    cleanups.push(() => {
      try {
        lenis?.off("scroll", onLenisScroll);
      } catch {
        /* ignore */
      }
    });

    cleanups.push(() => {
      const w = window as Window & { __teambruLenis?: Lenis };
      if (w.__teambruLenis === lenis) delete w.__teambruLenis;
    });

    // —— Hero ——
    const heroCards = Array.from(
      root.querySelectorAll<HTMLElement>("[data-hero-card]")
    );
    const hero = root.querySelector<HTMLElement>("[data-hero]");
    const heroItems = hero
      ? Array.from(hero.querySelectorAll<HTMLElement>("[data-hero-item]"))
      : [];
    const loadCards = hero
      ? Array.from(
          hero.querySelectorAll<HTMLElement>("[data-hero-cards]")
        ).flatMap((grid) => Array.from(grid.children) as HTMLElement[])
      : [];
    const cardItems = heroCards.flatMap((card) =>
      Array.from(card.querySelectorAll<HTMLElement>("[data-hero-item]"))
    );
    const loadSet = new Set<Element>([
      ...heroItems,
      ...loadCards,
      ...cardItems,
    ]);

    if (heroCards.length) {
      // Whole cards rise (upload + sample demos), then inner copy settles up.
      markActive();
      const tl = gsap.timeline({
        defaults: { ease: MOTION_EASE },
        delay: 0.06,
      });

      heroCards.forEach((card, i) => {
        const items = Array.from(
          card.querySelectorAll<HTMLElement>("[data-hero-item]")
        );
        gsap.set(card, { autoAlpha: 0, y: HERO_Y + 8, force3D: true });
        if (items.length) {
          gsap.set(items, { autoAlpha: 0, y: 22, force3D: true });
        }
        tl.to(
          card,
          {
            autoAlpha: 1,
            y: 0,
            duration: 0.72,
            force3D: true,
          },
          i * 0.12
        );
        if (items.length) {
          tl.to(
            items,
            {
              autoAlpha: 1,
              y: 0,
              duration: 0.58,
              stagger: HEAD_STAGGER,
              force3D: true,
            },
            i * 0.12 + 0.28
          );
        }
      });
    } else if (heroItems.length || loadCards.length) {
      gsap.set([...heroItems, ...loadCards], { autoAlpha: 0, y: HERO_Y });
      markActive();

      const tl = gsap.timeline({
        defaults: { ease: MOTION_EASE },
        delay: 0.1,
      });

      if (heroItems.length) {
        tl.to(heroItems, {
          autoAlpha: 1,
          y: 0,
          duration: 0.75,
          stagger: HEAD_STAGGER,
          force3D: true,
        });
      }
      if (loadCards.length) {
        tl.to(
          loadCards,
          {
            autoAlpha: 1,
            y: 0,
            duration: 0.7,
            stagger: HEAD_STAGGER,
            force3D: true,
          },
          heroItems.length ? "-=0.4" : 0
        );
      }
    } else {
      markActive();
    }

    const playEnterSteps = (group: StepGroup) => {
      if (group.visible) return;
      group.visible = true;
      group.tween?.kill();

      // Scroll down → slide up from below. Scroll up → slide down from above.
      const fromY = scrollDir > 0 ? DIST : -DIST;
      gsap.set(group.els, {
        autoAlpha: 0,
        y: fromY,
        force3D: true,
      });

      // Always step 1 → 2 → 3 → 4 with a clear rise/settle motion.
      group.tween = gsap.timeline({ defaults: { ease: MOTION_EASE } }).to(
        group.els,
        {
          autoAlpha: 1,
          y: 0,
          duration: ENTER_DUR,
          stagger: { each: BOX_STEP, from: "start" },
          force3D: true,
          overwrite: "auto",
        }
      );
    };

    const playLeaveSteps = (group: StepGroup) => {
      if (!group.visible) return;
      group.visible = false;
      group.tween?.kill();

      const toY = scrollDir > 0 ? -DIST * 0.85 : DIST * 0.85;
      // Reverse steps on leave: 4 → 3 → 2 → 1
      group.tween = gsap.timeline({ defaults: { ease: "power1.in" } }).to(
        group.els,
        {
          autoAlpha: 0,
          y: toY,
          duration: LEAVE_DUR,
          stagger: { each: BOX_STEP * 0.65, from: "end" },
          force3D: true,
          overwrite: "auto",
        }
      );
    };

    const armGroup = (trigger: Element, els: HTMLElement[]) => {
      const clean = els.filter((el) => !loadSet.has(el));
      if (!clean.length) return;
      gsap.set(clean, { autoAlpha: 0, y: DIST });
      groups.push({
        trigger,
        els: clean,
        visible: false,
        tween: null,
      });
    };

    // Head blocks (title → rule → copy) as step groups
    root.querySelectorAll<HTMLElement>("[data-reveal-section]").forEach((section) => {
      const heads = Array.from(
        section.querySelectorAll<HTMLElement>("[data-reveal-head]")
      );
      const headWrap = heads[0]?.parentElement;
      if (headWrap && heads.length) armGroup(headWrap, heads);

      // Lone cards inside section (not in a grid)
      section.querySelectorAll<HTMLElement>("[data-reveal-card]").forEach((card) => {
        if (card.parentElement?.hasAttribute("data-reveal-grid")) return;
        armGroup(card, [card]);
      });
    });

    // Box grids: always step 1 → 2 → 3 → 4
    root.querySelectorAll<HTMLElement>("[data-reveal-grid]").forEach((grid) => {
      if (grid.hasAttribute("data-hero-cards")) return;
      const kids = Array.from(grid.children) as HTMLElement[];
      armGroup(grid, kids);
    });

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const group = groups.find((g) => g.trigger === entry.target);
          if (!group) continue;
          if (entry.isIntersecting) playEnterSteps(group);
          else playLeaveSteps(group);
        }
      },
      {
        threshold: 0.12,
        rootMargin: "0px 0px -14% 0px",
      }
    );

    groups.forEach((g) => io.observe(g.trigger));
    cleanups.push(() => io.disconnect());

    window.setTimeout(() => {
      const stuck = [...heroCards, ...heroItems, ...cardItems, ...loadCards].filter(
        (el) => {
          const op = Number.parseFloat(getComputedStyle(el).opacity || "1");
          return op < 0.1;
        }
      );
      if (stuck.length) {
        gsap.to(stuck, {
          autoAlpha: 1,
          y: 0,
          duration: 0.5,
          stagger: 0.06,
          ease: MOTION_EASE,
          overwrite: "auto",
        });
      }
    }, 1800);

    requestAnimationFrame(() => lenis?.resize());
    window.addEventListener("load", refresh, { once: true });
    cleanups.push(() => window.removeEventListener("load", refresh));
  } catch (err) {
    console.error("[motion] init failed", err);
    markActive();
    showAll(root);
    destroy();
    return { refresh: () => undefined, destroy: () => undefined };
  }

  return { refresh, destroy };
}
