"use client";

import type { CSSProperties, ReactNode } from "react";

/** Split multiline text into staggered fade-up lines (for popup previews). */
export function RevealTextLines({
  text,
  className = "",
  lineClassName = "text-xs leading-relaxed text-emerald-950/80",
}: {
  text: string;
  className?: string;
  lineClassName?: string;
}) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return null;

  return (
    <div className={className} aria-live="polite">
      {lines.map((line, i) => (
        <p
          key={`${i}-${line.slice(0, 24)}`}
          className={`ui-line-reveal ${lineClassName}`}
          style={{ ["--reveal-i" as string]: i } as CSSProperties}
        >
          {line}
        </p>
      ))}
    </div>
  );
}

/** Wrapper that staggers direct children on mount / remount (use key= to replay). */
export function RevealLines({
  children,
  className = "",
  replayKey,
}: {
  children: ReactNode;
  className?: string;
  replayKey?: string | number;
}) {
  return (
    <div key={replayKey} className={`ui-reveal-lines ${className}`}>
      {children}
    </div>
  );
}
