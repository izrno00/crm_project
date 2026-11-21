import Image, { type StaticImageData } from "next/image";
import { cn } from "@/lib/utils";

type ScreenshotProps = {
  src: StaticImageData;
  alt: string;
  sizes: string;
  /** Only for the hero image, the page's largest paint. */
  preload?: boolean;
  className?: string;
};

// A real Flowdesk screen (PRD LAND-5) in a quiet frame: just the app viewport, no browser chrome.
export function Screenshot({ src, alt, sizes, preload = false, className }: ScreenshotProps) {
  return (
    <div className={cn("rounded-xl border bg-card p-1.5 shadow-xl shadow-foreground/5", className)}>
      <Image
        src={src}
        alt={alt}
        sizes={sizes}
        preload={preload}
        placeholder="blur"
        className="h-auto w-full rounded-lg border border-border/60"
      />
    </div>
  );
}
