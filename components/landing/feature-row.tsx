import type { StaticImageData } from "next/image";
import { RiCheckLine } from "@remixicon/react";
import { Screenshot } from "@/components/landing/screenshot";
import { cn } from "@/lib/utils";

type FeatureRowProps = {
  title: string;
  body: string;
  points?: readonly string[];
  image: StaticImageData;
  imageAlt: string;
  /** On large screens the image sits on the left. On small screens the text always comes first. */
  imageLeft?: boolean;
};

// Text and a screenshot side by side, alternating sides down the page.
export function FeatureRow({ title, body, points, image, imageAlt, imageLeft = false }: FeatureRowProps) {
  return (
    <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
      <div className="flex flex-col gap-4">
        <h3 className="text-2xl font-semibold tracking-tight text-balance md:text-3xl">{title}</h3>
        <p className="text-lg text-pretty text-muted-foreground">{body}</p>
        {points?.length ? (
          <ul className="mt-2 flex flex-col gap-3">
            {points.map((point) => (
              <li key={point} className="flex gap-3">
                <RiCheckLine className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                <span className="text-pretty">{point}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <Screenshot
        src={image}
        alt={imageAlt}
        sizes="(min-width: 1152px) 544px, (min-width: 1024px) 46vw, calc(100vw - 2rem)"
        className={cn("reveal", imageLeft && "lg:order-first")}
      />
    </div>
  );
}
