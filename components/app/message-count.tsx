import { RiChat3Line } from "@remixicon/react";
import { en } from "@/lib/strings/en";

// How many messages a conversation has (PRD LIST-1): the replies counted in `inquiries.message_count`
// plus the original inquiry. Nothing is shown while the inquiry has no replies yet.
export function MessageCount({ replies }: { replies: number }) {
  if (replies <= 0) return null;
  const total = replies + 1;

  return (
    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-normal text-muted-foreground tabular-nums">
      <RiChat3Line aria-hidden="true" className="size-3.5" />
      <span aria-hidden="true">{total}</span>
      <span className="sr-only">{en.inquiries.messageCount(total)}</span>
    </span>
  );
}
