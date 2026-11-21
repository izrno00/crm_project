"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

// Plays a one-time entrance for its `.reveal-once-item` children the first time it scrolls into view
// (app/globals.css). Server-rendered without the attribute, so the content is simply visible without
// JavaScript; with reduced motion it never arms. Off screen at mount it hides ("armed") and then
// animates in ("shown").
export function RevealOnce({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<"armed" | "shown" | undefined>(undefined);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setState("shown");
          observer.disconnect();
        } else {
          setState((s) => s ?? "armed");
        }
      },
      { threshold: 0.35 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} data-reveal={state} className={cn("reveal-once", className)}>
      {children}
    </div>
  );
}
