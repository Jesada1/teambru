"use client";

import type { CSSProperties, ElementType, ReactNode } from "react";

export type ScrollRevealVariant = "up" | "left" | "right" | "scale" | "fade";

type ScrollRevealProps = {
  children: ReactNode;
  className?: string;
  /** Extra delay before the reveal starts (ms). */
  delay?: number;
  variant?: ScrollRevealVariant;
  as?: ElementType;
  /** When true, stagger direct children (fade-in + slide-up cascade). */
  stagger?: boolean;
};

/**
 * Marks a block for site-wide scroll-driven reveal
 * (CSS view() timeline or IntersectionObserver via ScrollMotionRoot).
 */
export function ScrollReveal({
  children,
  className = "",
  delay = 0,
  variant = "up",
  as: Tag = "div",
  stagger = false,
}: ScrollRevealProps) {
  const style =
    delay > 0
      ? ({ "--scroll-delay": `${delay}ms` } as CSSProperties)
      : undefined;

  return (
    <Tag
      data-scroll={stagger ? undefined : variant}
      data-scroll-stagger={stagger ? "" : undefined}
      className={`scroll-reveal ${className}`.trim()}
      style={style}
    >
      {children}
    </Tag>
  );
}

/** Card grid: each direct child fades in + slides up in sequence on scroll. */
export function StaggerCards({
  children,
  className = "",
  as: Tag = "div",
}: {
  children: ReactNode;
  className?: string;
  as?: ElementType;
}) {
  return (
    <Tag data-scroll-stagger="" className={className}>
      {children}
    </Tag>
  );
}
