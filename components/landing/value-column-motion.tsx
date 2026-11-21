"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

// Drives a value column's drawing (components/landing/value-graphics.tsx).
// - Mouse or pen: writes the cursor position over the column to --vc-x / --vc-y (-1..1). CSS eases
//   the change, tilts the figure and shifts its layers. Hover lift is pure CSS.
// - Touch screens (no hover): plays the `vc-play` sweep once when the column scrolls into view.
// - Reduced motion: does nothing; the drawing stays still.
export function ValueColumnMotion({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
      const observer = new IntersectionObserver(
        ([entry]) => {
          if (!entry?.isIntersecting) return;
          el.classList.add("vc-play");
          observer.disconnect();
        },
        { threshold: 0.6 },
      );
      observer.observe(el);
      return () => observer.disconnect();
    }

    let frame = 0;
    const clamp = (n: number) => Math.max(-1, Math.min(1, n));
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      const r = el.getBoundingClientRect();
      const x = clamp(((event.clientX - r.left) / r.width) * 2 - 1);
      const y = clamp(((event.clientY - r.top) / r.height) * 2 - 1);
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        el.style.setProperty("--vc-x", x.toFixed(3));
        el.style.setProperty("--vc-y", y.toFixed(3));
      });
    };
    const onLeave = () => {
      cancelAnimationFrame(frame);
      el.style.removeProperty("--vc-x");
      el.style.removeProperty("--vc-y");
    };

    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <div ref={ref} className={cn("vc", className)}>
      {children}
    </div>
  );
}
