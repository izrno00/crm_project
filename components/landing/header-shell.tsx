"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

// The public pages' sticky header frame (docs/ui-rules.md). While a `[data-header-tone="dark"]` section
// sits under the header's bottom edge, the header takes the dark tokens (`landing-dark`) and turns
// solid near-black; it fades back to the frosted light bar when the section leaves. The fade is
// instant under reduced motion. The header's contents stay server-rendered (children).
export function HeaderShell({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    let frame = 0;
    const check = () => {
      frame = 0;
      const edge = ref.current?.offsetHeight ?? 64;
      const sections = document.querySelectorAll<HTMLElement>('[data-header-tone="dark"]');
      setDark(
        Array.from(sections).some((section) => {
          const r = section.getBoundingClientRect();
          return r.top <= edge && r.bottom > edge;
        }),
      );
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    check();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  return (
    <header
      ref={ref}
      className={cn(
        "sticky top-0 z-40 border-b text-foreground motion-safe:transition-[background-color,border-color,color] motion-safe:duration-[400ms]",
        dark ? "landing-dark bg-background" : "bg-background/80 backdrop-blur supports-backdrop-filter:bg-background/70",
      )}
    >
      {children}
    </header>
  );
}
