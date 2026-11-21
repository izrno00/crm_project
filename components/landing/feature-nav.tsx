"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

type FeatureNavProps = {
  label: string;
  items: readonly { id: string; label: string }[];
};

// The features section's sticky list (docs/ui-rules.md). It highlights the panel crossing the middle
// of the screen, with a primary line that slides along the frame's left edge. Clicking an item
// scrolls to its panel (smoothly, unless the visitor prefers reduced motion).
export function FeatureNav({ label, items }: FeatureNavProps) {
  const [active, setActive] = useState(0);
  const ids = items.map((item) => item.id).join(" ");

  useEffect(() => {
    const list = ids.split(" ");
    const panels = list.map((id) => document.getElementById(id)).filter((el) => el !== null);
    // A thin band across the middle of the viewport: the panel inside it is the active one.
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(list.indexOf(entry.target.id));
        }
      },
      { rootMargin: "-45% 0px -54% 0px" },
    );
    panels.forEach((panel) => observer.observe(panel));
    return () => observer.disconnect();
  }, [ids]);

  function scrollTo(event: React.MouseEvent<HTMLAnchorElement>, id: string) {
    const panel = document.getElementById(id);
    if (!panel) return;
    event.preventDefault();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    panel.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    history.replaceState(null, "", `#${id}`);
  }

  return (
    <nav aria-label={label} className="relative">
      <span
        aria-hidden="true"
        className="absolute top-0 -left-px h-9 w-0.5 bg-primary motion-safe:transition-transform motion-safe:duration-500 motion-safe:ease-out"
        style={{ transform: `translateY(${active * 100}%)` }}
      />
      <ul className="px-10 xl:px-14">
        {items.map((item, i) => (
          <li key={item.id}>
            <a
              href={`#${item.id}`}
              onClick={(event) => scrollTo(event, item.id)}
              aria-current={i === active ? "true" : undefined}
              className={cn(
                "flex h-9 items-center rounded-sm text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/30 motion-safe:transition-colors motion-safe:duration-300",
                i === active ? "text-foreground" : "text-muted-foreground/50 hover:text-muted-foreground",
              )}
            >
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
