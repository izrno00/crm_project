"use client";

import { useEffect } from "react";

// Same-page section links on the public pages (header, mobile menu, hero, footer) glide to their
// section instead of jumping (docs/ui-rules.md). Scoped to MarketingShell on purpose: a global
// `scroll-behavior: smooth` would also animate the app's route changes (Next 16 no longer resets it).
// - Only plain left clicks on links to an id on the current page; anything already handled
//   (e.g. the features list, which calls preventDefault) or opening a new tab is left alone.
// - scrollIntoView honours each target's scroll-margin, so sections still land below the header.
// - From the mobile menu, the scroll waits for the sheet to close and release its scroll lock.
// - Reduced motion: an instant jump, as before.
export function SmoothAnchors() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self")) return;

      const url = new URL(link.href);
      if (url.origin !== window.location.origin || url.pathname !== window.location.pathname || !url.hash) return;
      const target = document.getElementById(decodeURIComponent(url.hash.slice(1)));
      if (!target) return;

      event.preventDefault();
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const scroll = () => target.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      if (link.closest('[role="dialog"]')) window.setTimeout(scroll, 350);
      else scroll();
      if (window.location.hash !== url.hash) window.history.pushState(null, "", url.hash);
    };

    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return null;
}
