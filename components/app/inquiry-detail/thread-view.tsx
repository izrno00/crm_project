"use client";

import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Separator } from "@/components/ui/separator";
import { en } from "@/lib/strings/en";
import { cn } from "@/lib/utils";

const t = en.inquiries.detail.timeline;

export type ThreadEntry = {
  key: string;
  /** Which side a message is on; null for a status event (a centred chip). */
  side: "customer" | "owner" | null;
  /** The day chip shown before this entry, when it starts a new day. */
  day?: ReactNode;
  /** The server-rendered bubble or status chip. */
  node: ReactNode;
  /** The time / status line under a message bubble. */
  meta?: ReactNode;
  /** Show `meta` even inside a group: a failed or unknown reply, or a reply with notes. */
  metaAlways?: boolean;
  /** The last message of its group (`groupThread()` in lib/inquiry-timeline.ts). */
  groupEnd: boolean;
};

// The scrolling part of the chat window (PRD DET-4b, DET-4c, DET-4f; Tech.md §11.4). The bubbles are
// rendered on the server and passed in; this component places the "New" marker, decides which time
// lines show inside a group, and scrolls the window (never the page).
export function ThreadView({
  entries,
  firstNewKey = null,
}: {
  entries: ThreadEntry[];
  /** The entry the "New" marker goes before, if any. */
  firstNewKey?: string | null;
}) {
  // Captured once. Opening an unread inquiry marks it read, and that refresh re-renders the page
  // without a first-new entry, which would drop the marker.
  const [newKey] = useState(firstNewKey);
  const regionRef = useRef<HTMLDivElement>(null);
  const markerRef = useRef<HTMLLIElement>(null);
  // The last entry we scrolled for. Set on the first run, so React's dev double-run does not
  // scroll twice, and a re-render with the same entries (the MarkRead refresh) does not scroll.
  const scrolledFor = useRef<string | null>(null);
  const lastKey = entries.at(-1)?.key ?? null;

  useLayoutEffect(() => {
    const region = regionRef.current;
    if (!region || scrolledFor.current === lastKey) return;
    const firstRun = scrolledFor.current === null;
    scrolledFor.current = lastKey;
    // On open: to the "New" marker if there is one. Otherwise, and after a send or an imported
    // reply adds a message, to the bottom.
    if (firstRun && markerRef.current) {
      region.scrollTop = Math.max(0, markerRef.current.offsetTop - 16);
    } else {
      region.scrollTop = region.scrollHeight;
    }
  }, [lastKey]);

  return (
    <div
      ref={regionRef}
      role="region"
      aria-label={t.label}
      // Focusable so keyboard users can scroll it (it may hold no other focusable element).
      tabIndex={0}
      className="relative min-h-0 flex-1 overflow-y-auto px-4 py-5 outline-none focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:ring-inset sm:px-6"
    >
      <ol className="flex flex-col">
        {entries.map((entry, i) => {
          const previous = entries[i - 1];
          const markerHere = entry.key === newKey;
          // Inside a group, bubbles sit close together; anything else gets the full gap.
          const tight = !!previous && !previous.groupEnd && !entry.day && !markerHere;
          // The marker splits a group, so the message just before it shows its time line.
          const endsHere = entry.groupEnd || entries[i + 1]?.key === newKey;
          const showMeta = !!entry.meta && (endsHere || entry.metaAlways);

          return (
            <Fragment key={entry.key}>
              {entry.day ? <li className="mt-6 flex justify-center first:mt-0">{entry.day}</li> : null}
              {markerHere ? (
                <li ref={markerRef} className="mt-4 flex items-center gap-3">
                  <Separator className="flex-1 bg-primary/40" />
                  <span className="text-xs font-medium text-primary">{t.newMarker}</span>
                  <Separator className="flex-1 bg-primary/40" />
                </li>
              ) : null}
              <li
                className={cn(
                  "flex flex-col gap-1",
                  tight ? "mt-1" : "mt-4 first:mt-0",
                  entry.side === "owner" && "items-end",
                  entry.side === "customer" && "items-start",
                  entry.side === null && "items-center",
                )}
              >
                {entry.node}
                {showMeta ? entry.meta : null}
              </li>
            </Fragment>
          );
        })}
      </ol>
    </div>
  );
}
