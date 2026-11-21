"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type AiFlowProps = {
  /** The badge, heading and button, rendered on the server. */
  intro: React.ReactNode;
  stepsLabel: string;
  steps: readonly { title: string; body: string }[];
  nodes: { inquiry: string; info: string; reply: string; leave: string };
};

// "How the AI handles an inquiry" (docs/ui-rules.md): three steps that advance every 5 s with a
// progress bar, looping back to the first, and a line diagram whose paths carry travelling light
// pulses. The active step's paths and nodes glow. The bar's animationend advances the step, so CSS
// pauses the cycle only while the block is off screen (`data-paused`). With reduced motion nothing
// auto-advances.

type PathId = "s1" | "s2" | "s3" | "p1" | "p2" | "p3";
type NodeId = keyof AiFlowProps["nodes"];

// The diagram, drawn in 560 × 420 coordinates: website forms flow into "New inquiry", down to "Your business
// info", then branch to "Reply" and "Left to you".
const PATHS: { id: PathId; d: string; tone: "a" | "b"; delay: number }[] = [
  { id: "s1", d: "M120 0 C120 40 280 30 280 68", tone: "a", delay: 0 },
  { id: "s2", d: "M280 0 V68", tone: "a", delay: 0.9 },
  { id: "s3", d: "M440 0 C440 40 280 30 280 68", tone: "a", delay: 1.7 },
  { id: "p1", d: "M280 112 V198", tone: "a", delay: 0.4 },
  { id: "p2", d: "M280 242 V280 Q280 300 260 300 H160 Q140 300 140 320 V348", tone: "b", delay: 0.2 },
  { id: "p3", d: "M280 242 V280 Q280 300 300 300 H400 Q420 300 420 320 V348", tone: "b", delay: 1.1 },
];

// The end nodes glow violet, like the pulses that reach them.
const NODES: { id: NodeId; x: number; y: number; w: number; tone: "a" | "b" }[] = [
  { id: "inquiry", x: 280, y: 90, w: 150, tone: "a" },
  { id: "info", x: 280, y: 220, w: 190, tone: "a" },
  { id: "reply", x: 140, y: 370, w: 150, tone: "b" },
  { id: "leave", x: 420, y: 370, w: 150, tone: "b" },
];

// The drawing only uses x 60–500, so the box is cropped to that and the diagram renders larger.
const VIEW = { x: 40, w: 480, h: 420 };

const ACTIVE: { paths: PathId[]; nodes: NodeId[] }[] = [
  { paths: ["s1", "s2", "s3", "p1"], nodes: ["inquiry"] },
  { paths: ["p1"], nodes: ["info"] },
  { paths: ["p2", "p3"], nodes: ["reply", "leave"] },
];

const pct = (n: number, of: number) => `${(n / of) * 100}%`;

export function AiFlow({ intro, stepsLabel, steps, nodes }: AiFlowProps) {
  const [active, setActive] = useState(0);
  const [onScreen, setOnScreen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry?.isIntersecting ?? false), {
      threshold: 0.25,
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const now = ACTIVE[active] ?? ACTIVE[0]!;

  return (
    <div ref={ref} data-paused={onScreen ? undefined : ""} className="ai-flow grid lg:grid-cols-2 lg:divide-x">
      <div className="flex flex-col justify-between gap-14 py-16 lg:p-14">
        <div>{intro}</div>
        <ol aria-label={stepsLabel} className="flex flex-col">
          {steps.map((step, i) => {
            const isActive = i === active;
            return (
              <li key={step.title}>
                <button
                  type="button"
                  onClick={() => setActive(i)}
                  aria-current={isActive ? "step" : undefined}
                  className="w-full rounded-sm py-4 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
                >
                  <span
                    className={cn(
                      "text-lg font-medium motion-safe:transition-colors motion-safe:duration-300",
                      isActive ? "text-foreground" : "text-muted-foreground/60 hover:text-muted-foreground",
                    )}
                  >
                    {step.title}
                  </span>
                  {/* The description opens smoothly under the active step. Every step's panel stacks
                      all three descriptions in one grid cell (only its own is visible), so an open
                      panel is always as tall as the longest description and the section's height
                      never changes between steps. */}
                  <span
                    className={cn(
                      "grid motion-safe:transition-[grid-template-rows] motion-safe:duration-500",
                      isActive ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                    )}
                  >
                    <span className="overflow-hidden">
                      <span className="grid max-w-sm pt-2 text-pretty text-muted-foreground">
                        {steps.map((other, j) => (
                          <span
                            key={other.title}
                            aria-hidden={j === i ? undefined : true}
                            className={cn("[grid-area:1/1]", j !== i && "invisible")}
                          >
                            {other.body}
                          </span>
                        ))}
                      </span>
                    </span>
                  </span>
                </button>
                <div className="relative h-px overflow-hidden bg-border">
                  {isActive ? (
                    <div
                      key={active}
                      className="ai-step-bar absolute inset-0 bg-foreground/70"
                      onAnimationEnd={() => setActive((i + 1) % steps.length)}
                    />
                  ) : null}
                </div>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="flow-grid flex items-center justify-center border-t py-12 lg:border-t-0 lg:p-8">
        <div aria-hidden="true" className="relative aspect-[480/420] w-full max-w-xl">
          <svg
            viewBox={`${VIEW.x} 0 ${VIEW.w} ${VIEW.h}`}
            className="absolute inset-0 size-full overflow-visible [mask-image:linear-gradient(to_bottom,transparent,black_12%)]"
          >
            {PATHS.map((p) => {
              const on = now.paths.includes(p.id) ? "" : undefined;
              return (
                <g key={p.id}>
                  <path d={p.d} className="flow-line" data-active={on} />
                  <path
                    d={p.d}
                    pathLength={100}
                    className={cn("flow-pulse", p.tone === "a" ? "flow-pulse-a" : "flow-pulse-b")}
                    data-active={on}
                    style={{ animationDelay: `${p.delay}s` }}
                  />
                </g>
              );
            })}
          </svg>
          {NODES.map((n) => (
            <div
              key={n.id}
              data-active={now.nodes.includes(n.id) ? "" : undefined}
              data-tone={n.tone}
              className="flow-node absolute -translate-x-1/2 -translate-y-1/2 rounded-lg border bg-background px-2 py-2 text-center text-xs text-muted-foreground sm:text-sm"
              style={{ left: pct(n.x - VIEW.x, VIEW.w), top: pct(n.y, VIEW.h), width: pct(n.w, VIEW.w) }}
            >
              {nodes[n.id]}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
