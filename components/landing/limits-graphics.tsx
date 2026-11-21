import type { ReactNode } from "react";
import { box, line, points, rect } from "@/components/landing/iso";

// Graphics for the dark AI limits section (docs/ui-rules.md, landing animation pass).

// ── The boundary ────────────────────────────────────────────────────────────────────────────────
// A rounded rectangle drawn as two halves that both start at the top centre and meet at the bottom
// centre. `.limits-line` draws them with the stage's scroll position.

type Frame = { w: number; h: number; inset: number; top: number; bottom: number; r: number };

function halves({ w, inset, top, bottom, r }: Frame) {
  const mid = w / 2;
  const right = w - inset;
  const left = inset;
  return [
    `M${mid} ${top} H${right - r} A${r} ${r} 0 0 1 ${right} ${top + r} V${bottom - r} A${r} ${r} 0 0 1 ${right - r} ${bottom} H${mid}`,
    `M${mid} ${top} H${left + r} A${r} ${r} 0 0 0 ${left} ${top + r} V${bottom - r} A${r} ${r} 0 0 0 ${left + r} ${bottom} H${mid}`,
  ];
}

function Boundary({ id, frame, className }: { id: string; frame: Frame; className: string }) {
  const paths = halves(frame);
  return (
    <svg
      viewBox={`0 0 ${frame.w} ${frame.h}`}
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <defs>
        <linearGradient id={`${id}-stroke`} gradientUnits="userSpaceOnUse" x1="0" y1={frame.top} x2="0" y2={frame.bottom}>
          <stop offset="0" style={{ stopColor: "var(--glow-a)" }} />
          <stop offset="1" style={{ stopColor: "var(--glow-b)" }} />
        </linearGradient>
        <filter id={`${id}-glow`} x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>
      {/* A soft blurred glow under each half, then the crisp line. */}
      {paths.map((d) => (
        <path
          key={`glow-${d}`}
          d={d}
          pathLength={1}
          className="limits-line"
          stroke={`url(#${id}-stroke)`}
          strokeWidth={6}
          opacity={0.6}
          filter={`url(#${id}-glow)`}
        />
      ))}
      {paths.map((d) => (
        <path key={d} d={d} pathLength={1} className="limits-line" stroke={`url(#${id}-stroke)`} strokeWidth={1.5} />
      ))}
    </svg>
  );
}

const DESKTOP: Frame = { w: 1000, h: 440, inset: 60, top: 60, bottom: 380, r: 48 };
const MOBILE: Frame = { w: 360, h: 440, inset: 20, top: 40, bottom: 400, r: 36 };

/** Both shapes: one per layout, so the corners never stretch. The stage's aspect ratio matches each viewBox. */
export function LimitsBoundary() {
  return (
    <>
      <Boundary id="limits-m" frame={MOBILE} className="absolute inset-0 size-full overflow-visible md:hidden" />
      <Boundary id="limits-d" frame={DESKTOP} className="absolute inset-0 hidden size-full overflow-visible md:block" />
    </>
  );
}

// ── Streaks on the pinstripes ───────────────────────────────────────────────────────────────────
// Faint white highlights that slide down single stripe lines. Each takes ~3 s to cross, then waits
// out the rest of its own 9, 12 or 15 s period, starting at a scattered delay, so only a few show at
// once and never in step. Positions and delays are fixed pseudo-random numbers (the same on server
// and client). `.limits-streak` snaps each one onto a stripe line.

const STREAK_PERIODS = ["a", "b", "c"] as const;

const STREAKS = Array.from({ length: 12 }, (_, i) => {
  const rand = (seed: number) => {
    const v = Math.sin((i + 1) * seed) * 10000;
    return v - Math.floor(v);
  };
  return {
    x: `${Math.round(6 + rand(12.9898) * 88)}%`,
    period: STREAK_PERIODS[i % STREAK_PERIODS.length]!,
    delay: `${(rand(78.233) * 14).toFixed(2)}s`,
  };
});

export function LimitsStreaks() {
  return (
    <>
      {STREAKS.map((s) => (
        <span
          key={`${s.x}-${s.delay}`}
          className={`limits-streak limits-streak-${s.period}`}
          style={{ "--x": s.x, "--delay": s.delay } as React.CSSProperties}
        />
      ))}
    </>
  );
}

// ── The four mini-drawings ──────────────────────────────────────────────────────────────────────
// Static isometric pictograms in the value section's line style (`.iso`), one detail in violet.

function Mini({ viewBox, children }: { viewBox: string; children: ReactNode }) {
  return (
    <svg viewBox={viewBox} aria-hidden="true" focusable="false" className="iso h-14 w-auto overflow-visible">
      {children}
    </svg>
  );
}

function Solid({ x0, y0, x1, y1, z0, z1 }: Record<"x0" | "y0" | "x1" | "y1" | "z0" | "z1", number>) {
  const f = box(x0, y0, x1, y1, z0, z1);
  return (
    <>
      <polygon points={f.left} className="f-side" />
      <polygon points={f.right} className="f-side" />
      <polygon points={f.top} className="f-top" />
    </>
  );
}

/** Sticks to the facts: a short stack of pages with a check mark on top. */
export function FactsMini() {
  const top = 14;
  return (
    <Mini viewBox="-42 -20 98 76">
      {[0, 6, 12].map((z) => (
        <Solid key={z} x0={0} y0={0} x1={60} y1={44} z0={z} z1={z + 2} />
      ))}
      <polyline points={points([16, 20, top], [26, 30, top], [46, 10, top])} className="limits-accent" />
    </Mini>
  );
}

/** Estimates, never promises: a price-tag slab with a hole and an "≈" mark. */
export function EstimatesMini() {
  const z0 = 0;
  const z1 = 3;
  const tag: [number, number][] = [[0, 10], [10, 0], [56, 0], [56, 40], [10, 40], [0, 30]];
  return (
    <Mini viewBox="-40 -10 92 60">
      {/* The two faces that face the viewer: x = 56 and y = 40. */}
      <polygon points={points([10, 40, z0], [56, 40, z0], [56, 40, z1], [10, 40, z1])} className="f-side" />
      <polygon points={points([56, 0, z0], [56, 40, z0], [56, 40, z1], [56, 0, z1])} className="f-side" />
      <polygon points={points(...tag.map(([x, y]) => [x, y, z1] as const))} className="f-top" />
      <polygon points={rect(7, 17, 13, 23, z1)} />
      <polyline points={points([26, 15, z1], [31, 12, z1], [36, 17, z1], [41, 14, z1], [46, 19, z1])} className="limits-accent" />
      <polyline points={points([26, 23, z1], [31, 20, z1], [36, 25, z1], [41, 22, z1], [46, 27, z1])} className="limits-accent" />
    </Mini>
  );
}

/** Knows when to step back: a block with a small striped barrier in front of it. */
export function StepBackMini() {
  return (
    <Mini viewBox="-28 -38 90 92">
      <Solid x0={8} y0={0} x1={46} y1={38} z0={0} z1={38} />
      <Solid x0={58} y0={2} x1={62} y1={6} z0={0} z1={22} />
      <Solid x0={58} y0={32} x1={62} y1={36} z0={0} z1={22} />
      <Solid x0={56} y0={-4} x1={64} y1={42} z0={13} z1={21} />
      {[0, 10, 20, 30].map((y) => (
        <line key={y} {...line([64, y, 13], [64, y + 7, 21])} className="limits-accent" />
      ))}
    </Mini>
  );
}

/** Speaks their language: two speech-bubble slabs, the reply in front and below. */
export function LanguageMini() {
  return (
    <Mini viewBox="-48 -22 112 78">
      {/* The reply (front, lower), with its tail and violet text lines. */}
      <Solid x0={22} y0={22} x1={66} y1={52} z0={0} z1={3} />
      <polygon points={points([66, 36, 3], [66, 44, 3], [74, 46, 3])} className="f-top" />
      <line {...line([30, 32, 3], [56, 32, 3])} className="limits-accent" />
      <line {...line([30, 40, 3], [48, 40, 3])} className="limits-accent" />
      {/* The customer's message (back, higher), with its tail and text lines. */}
      <Solid x0={0} y0={0} x1={44} y1={30} z0={16} z1={19} />
      <polygon points={points([8, 30, 19], [16, 30, 19], [6, 38, 19])} className="f-top" />
      <line {...line([8, 10, 19], [34, 10, 19])} />
      <line {...line([8, 18, 19], [26, 18, 19])} />
    </Mini>
  );
}
