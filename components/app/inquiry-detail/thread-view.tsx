"use client";

import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { RiArrowDownSLine } from "@remixicon/react";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Separator } from "@/components/ui/separator";
import { collapseRange } from "@/lib/inquiry-timeline";
import { en } from "@/lib/strings/en";
import { cn } from "@/lib/utils";

const t = en.inquiries.detail.timeline;

export type ThreadEntry = {
  key: string;
  /** 0 = the original inquiry, then 1, 2, … for each reply in order; null for a status event. */
  message: number | null;
  /** The server-rendered bubble or event row. */
  node: ReactNode;
};

// The client part of the conversation thread (PRD DET-4a to DET-4c, Tech.md §11.4). The bubbles are
// rendered on the server and passed in; this component only decides what is collapsed, where the
// "New" marker goes, and where the page scrolls when it opens.
export function ThreadView({
  entries,
  firstNewKey = null,
}: {
  entries: ThreadEntry[];
  /** The entry the "New" marker goes before, if any. */
  firstNewKey?: string | null;
}) {
  // Captured once. Opening an unread inquiry marks it read, and that refresh re-renders the page
  // without a first-new entry, which would drop the marker and collapse the new message again.
  const [newKey] = useState(firstNewKey);
  const [open, setOpen] = useState(false);
  const listRef = useRef<HTMLOListElement>(null);
  const markerRef = useRef<HTMLLIElement>(null);
  const latestRef = useRef<HTMLLIElement>(null);

  const firstNewMessage = entries.find((entry) => entry.key === newKey)?.message ?? null;
  const range = collapseRange(
    entries.map((entry) => entry.message),
    firstNewMessage,
  );
  const latestIndex = entries.map((entry) => entry.message !== null).lastIndexOf(true);

  // Once, when the page opens: to the "New" marker if there is one; otherwise to the latest message,
  // but only when the thread is taller than the screen. A short thread opens at the top.
  useEffect(() => {
    if (markerRef.current) {
      markerRef.current.scrollIntoView({ block: "start" });
      return;
    }
    const list = listRef.current;
    if (list && list.getBoundingClientRect().height > window.innerHeight) {
      latestRef.current?.scrollIntoView({ block: "start" });
    }
  }, []);

  const renderEntry = (entry: ThreadEntry, index: number) => (
    <Fragment key={entry.key}>
      {entry.key === newKey ? (
        <li ref={markerRef} className="flex scroll-mt-4 items-center gap-3">
          <Separator className="flex-1 bg-primary/40" />
          <span className="text-xs font-medium text-primary">{t.newMarker}</span>
          <Separator className="flex-1 bg-primary/40" />
        </li>
      ) : null}
      <li ref={index === latestIndex ? latestRef : undefined} className="scroll-mt-4">
        {entry.node}
      </li>
    </Fragment>
  );

  if (!range) {
    return (
      <ol ref={listRef} aria-label={t.label} className="flex flex-col gap-4">
        {entries.map(renderEntry)}
      </ol>
    );
  }

  return (
    <ol ref={listRef} aria-label={t.label} className="flex flex-col gap-4">
      {entries.slice(0, range.from).map((entry, i) => renderEntry(entry, i))}
      <li>
        <Collapsible open={open} onOpenChange={setOpen} className="flex flex-col gap-4">
          <div className="flex justify-center">
            <CollapsibleTrigger render={<Button variant="outline" size="sm" />}>
              <RiArrowDownSLine
                data-icon="inline-start"
                className={cn("transition-transform", open && "rotate-180")}
              />
              {open ? t.hideEarlier : t.showEarlier(range.hiddenMessages)}
            </CollapsibleTrigger>
          </div>
          <CollapsibleContent>
            <ol className="flex flex-col gap-4">
              {entries.slice(range.from, range.to).map((entry, i) => renderEntry(entry, range.from + i))}
            </ol>
          </CollapsibleContent>
        </Collapsible>
      </li>
      {entries.slice(range.to).map((entry, i) => renderEntry(entry, range.to + i))}
    </ol>
  );
}
