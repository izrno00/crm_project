import { cn } from "@/lib/utils";
import { en } from "@/lib/strings/en";

type LogoProps = {
  /** Show the "Flowdesk" wordmark next to the mark (default). Without it, the name is screen-reader text. */
  showWordmark?: boolean;
  /** Sets the size: the mark scales with the font size (`text-2xl`, `text-4xl`, …). */
  className?: string;
};

// The Flowdesk logo (PRD LAND-13): two offset rounded bars, a quiet nod to "flow",
// in the primary colour, plus the wordmark. Used on the public pages, the app sidebar
// and the sign-in pages.
export function Logo({ showWordmark = true, className }: LogoProps) {
  return (
    <span className={cn("inline-flex items-center gap-[0.35em] leading-none", className)}>
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        focusable="false"
        className="size-[0.95em] shrink-0 text-primary"
      >
        <rect x="2" y="4.5" width="14" height="6" rx="3" fill="currentColor" />
        <rect x="8" y="13.5" width="14" height="6" rx="3" fill="currentColor" opacity="0.55" />
      </svg>
      {showWordmark ? <span>{en.brand}</span> : <span className="sr-only">{en.brand}</span>}
    </span>
  );
}
