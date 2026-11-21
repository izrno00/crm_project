import type { ReactNode } from "react";
import { RetryButton } from "@/components/app/inquiry-detail/retry-button";
import { ThreadView, type ThreadEntry } from "@/components/app/inquiry-detail/thread-view";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { calendarDay, formatDateTime, formatDayLabel, formatTime } from "@/lib/format";
import {
  groupThread,
  type TimelineInbound,
  type TimelineItem,
  type TimelineOutbound,
} from "@/lib/inquiry-timeline";
import type { InquiryDetail } from "@/lib/queries/inquiry-detail";
import { en } from "@/lib/strings/en";
import { cn } from "@/lib/utils";

const t = en.inquiries.detail.timeline;
const inboundText = t.inbound;

type Row = Omit<ThreadEntry, "day" | "groupEnd"> & { at: string };

// The conversation as a messenger-style chat window (PRD DET-4 to DET-5, agreed 2026-11-20), oldest
// first: the customer's messages on the left, the owner's replies on the right, status changes and
// days as centred chips, and `footer` (the reply composer, or the archived note) docked at the
// bottom. Bubbles hold only the message text, in full. Everything is rendered here on the server;
// ThreadView only places the "New" marker and scrolls. All text is plain and rendered as text nodes.
export function InquiryThread({
  inquiry,
  timeZone,
  footer,
}: {
  inquiry: Pick<
    InquiryDetail,
    "customerName" | "customerEmail" | "message" | "createdAt" | "timeline" | "firstNewMessageId" | "isArchived" | "now"
  >;
  timeZone: string;
  footer: ReactNode;
}) {
  const customerName = inquiry.customerName || inquiry.customerEmail;
  const rows: Row[] = [
    {
      key: "original",
      side: "customer",
      at: inquiry.createdAt,
      node: (
        <Bubble side="customer" at={inquiry.createdAt} timeZone={timeZone} label={t.customerWrote(customerName)}>
          {inquiry.message}
        </Bubble>
      ),
      meta: <CustomerMeta at={inquiry.createdAt} timeZone={timeZone} />,
    },
    ...inquiry.timeline.map((item) => toRow(item, { customerName, timeZone, canRetry: !inquiry.isArchived })),
  ];

  const layout = groupThread(rows.map((row) => ({ side: row.side, day: calendarDay(row.at, timeZone) })));
  const entries: ThreadEntry[] = rows.map(({ at, ...row }, i) => ({
    ...row,
    groupEnd: layout[i]!.groupEnd,
    day: layout[i]!.dayStart ? <DayChip at={at} timeZone={timeZone} now={inquiry.now} /> : undefined,
  }));

  return (
    <Card className="h-[calc(100svh-7.5rem)] min-h-[28rem] gap-0 py-0 lg:h-auto lg:min-h-0">
      <h2 className="sr-only">{t.label}</h2>
      <ThreadView
        entries={entries}
        firstNewKey={inquiry.firstNewMessageId ? messageKey(inquiry.firstNewMessageId) : null}
      />
      <div className="border-t">{footer}</div>
    </Card>
  );
}

const messageKey = (id: string) => `message-${id}`;

function toRow(
  item: TimelineItem,
  { customerName, timeZone, canRetry }: { customerName: string; timeZone: string; canRetry: boolean },
): Row {
  if (item.kind === "event") {
    return {
      key: `event-${item.id}`,
      side: null,
      at: item.createdAt,
      node: (
        <Badge
          variant="outline"
          className="h-auto max-w-full flex-wrap justify-center gap-x-1.5 py-1 text-center font-normal whitespace-normal text-muted-foreground"
        >
          <span>{item.automatic ? t.restoredByCustomer : t.events[item.type]}</span>
          <span aria-hidden="true">·</span>
          <Time at={item.createdAt} timeZone={timeZone} />
        </Badge>
      ),
    };
  }
  if (item.direction === "inbound") return inboundRow(item, customerName, timeZone);
  return outboundRow(item, timeZone, canRetry);
}

// A customer reply imported from email (PRD IN-1 to IN-9): only their new text. Notes about it
// (another sender, attachments, shortened) go in the line under the bubble, which then always shows.
function inboundRow(message: TimelineInbound, customerName: string, timeZone: string): Row {
  const notes = [
    ...(message.differentSender ? [inboundText.sentFrom(message.fromEmail)] : []),
    ...(message.attachmentNames.length ? [inboundText.attachments(message.attachmentNames)] : []),
    ...(message.isTruncated ? [inboundText.truncated] : []),
  ];
  const name = message.fromName?.trim() || customerName || message.fromEmail;
  return {
    key: messageKey(message.id),
    side: "customer",
    at: message.createdAt,
    node: (
      <Bubble side="customer" at={message.createdAt} timeZone={timeZone} label={t.customerWrote(name)}>
        {message.content.trim() ? (
          message.content
        ) : (
          <span className="text-muted-foreground italic">{inboundText.noText}</span>
        )}
      </Bubble>
    ),
    meta: <CustomerMeta at={message.createdAt} timeZone={timeZone} notes={notes} />,
    metaAlways: notes.length > 0,
  };
}

// The owner's reply: what they typed (the signature and quote go only into the email). Under it,
// "Sent · 09:24"; a failed or stuck one also shows the reason and Retry (REP-9), except on an
// archived inquiry, which is read-only.
function outboundRow(message: TimelineOutbound, timeZone: string, canRetry: boolean): Row {
  const at = message.sentAt ?? message.createdAt;
  const failed = message.state === "failed";
  const unknown = message.state === "unknown";
  return {
    key: messageKey(message.id),
    side: "owner",
    at,
    node: (
      <Bubble side="owner" at={at} timeZone={timeZone} label={t.youWrote} failed={failed}>
        {message.content}
      </Bubble>
    ),
    meta: (
      <div className="flex max-w-[85%] flex-col items-end gap-1.5 px-1 text-right sm:max-w-[75%]">
        <p className={cn("text-xs", failed ? "font-medium text-destructive" : "text-muted-foreground")}>
          {t.states[message.state]} <span aria-hidden="true">·</span> <Time at={at} timeZone={timeZone} />
        </p>
        {failed && message.errorMessage ? (
          <p className="text-xs text-destructive [overflow-wrap:anywhere]">{message.errorMessage}</p>
        ) : null}
        {unknown ? <p className="text-xs text-muted-foreground">{t.unknownHelp}</p> : null}
        {canRetry && (failed || unknown) ? <RetryButton messageId={message.id} /> : null}
      </div>
    ),
    metaAlways: failed || unknown,
  };
}

// A chat bubble: text only, always in full. The sender is said to screen readers only, and the full
// date and time show on hover.
function Bubble({
  side,
  at,
  timeZone,
  label,
  failed = false,
  children,
}: {
  side: "customer" | "owner";
  at: string;
  timeZone: string;
  label: string;
  failed?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      title={formatDateTime(at, timeZone)}
      className={cn(
        "w-fit max-w-[85%] rounded-2xl px-3.5 py-2 text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere] sm:max-w-[75%]",
        side === "customer" ? "rounded-bl-md bg-muted" : "rounded-br-md border border-primary/20 bg-primary/10",
        failed && "border-destructive/50",
      )}
    >
      <span className="sr-only">{label} </span>
      {children}
    </div>
  );
}

function CustomerMeta({ at, timeZone, notes = [] }: { at: string; timeZone: string; notes?: string[] }) {
  return (
    <div className="flex max-w-[85%] flex-col gap-0.5 px-1 text-xs text-muted-foreground sm:max-w-[75%]">
      <Time at={at} timeZone={timeZone} />
      {notes.map((note) => (
        <p key={note} className="[overflow-wrap:anywhere]">
          {note}
        </p>
      ))}
    </div>
  );
}

function Time({ at, timeZone }: { at: string; timeZone: string }) {
  return (
    <time dateTime={at} title={formatDateTime(at, timeZone)}>
      {formatTime(at, timeZone)}
    </time>
  );
}

function DayChip({ at, timeZone, now }: { at: string; timeZone: string; now: number }) {
  return (
    <Badge variant="secondary" className="font-normal">
      <time dateTime={calendarDay(at, timeZone)}>{formatDayLabel(at, timeZone, now)}</time>
    </Badge>
  );
}
