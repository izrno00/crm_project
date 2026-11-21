import { cn } from "@/lib/utils";

type SectionHeadingProps = {
  title: string;
  lead?: string;
  align?: "center" | "left";
  id?: string;
};

// h2 + lead, the same on every section (docs/ui-rules.md). No eyebrow above the title.
export function SectionHeading({ title, lead, align = "center", id }: SectionHeadingProps) {
  return (
    <div className={cn("flex flex-col gap-3", align === "center" && "items-center text-center")}>
      <h2 id={id} className="max-w-3xl text-3xl font-semibold tracking-tight text-balance md:text-4xl">
        {title}
      </h2>
      {lead ? <p className="max-w-2xl text-lg text-pretty text-muted-foreground">{lead}</p> : null}
    </div>
  );
}
