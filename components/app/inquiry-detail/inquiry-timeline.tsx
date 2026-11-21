import type { ReactNode } from "react";
import { PendingAiRow } from "@/components/app/inquiry-detail/pending-ai-row";
import { RetryButton } from "@/components/app/inquiry-detail/retry-button";
import { ThreadView, type ThreadEntry } from "@/components/app/inquiry-detail/thread-view";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { calendarDay, formatDateTime, formatDayLabel, formatScheduledAt, formatTime } from "@/lib/format";
import {
  groupThread,
  type PendingAiJob,
  type TimelineAiJob,
  type TimelineInbound,
  type TimelineItem,
  type TimelineOutbound,
} from "@/lib/inquiry-timeline";
import type { InquiryDetail } from "@/lib/queries/inquiry-detail";
import { en } from "@/lib/strings/en";
import { cn } from "@/lib/utils";

const t = en.inquiries.detail.timeline;
const inboundText = t.inbound;
const aiText = t.ai;

type Row = Omit<ThreadEntry, "day" | "groupEnd"> & { at: string; ai?: boolean };

// The conversation as a messenger-style chat window (PRD DET-4 to DET-5, agreed 2026-11-20), oldest
// first: the customer's messages on the left, the owner's replies on the right, the AI's replies and
// follow-ups on the right in violet (DET-4g), status changes, days and AI messages that were not sent
// as centred chips, the AI message still to come after the last entry, and `footer` (the reply
// composer, or the archived note) docked at the bottom. Bubbles hold only the message text, in full.
// Everything is rendered here on the server; ThreadView only places the "New" marker and scrolls.
// All text is plain and rendered as text nodes.
export function InquiryThread({
  inquiry,
  timeZone,
  footer,
}: {
  inquiry: Pick<
    InquiryDetail,
    | "customerName"
    | "customerEmail"
    | "message"
    | "createdAt"
    | "timeline"
    | "pendingAiJob"
    | "firstNewMessageId"
    | "isArchived"
    | "now"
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
        <Bubble variant="customer" at={inquiry.createdAt} timeZone={timeZone} label={t.customerWrote(customerName)}>
          {inquiry.message}
        </Bubble>
      ),
      meta: <CustomerMeta at={inquiry.createdAt} timeZone={timeZone} />,
    },
    ...inquiry.timeline.map((item) => toRow(item, { customerName, timeZone, canRetry: !inquiry.isArchived })),
  ];

  const layout = groupThread(
    rows.map((row) => ({ side: row.side, day: calendarDay(row.at, timeZone), ai: row.ai })),
  );
  const entries: ThreadEntry[] = rows.map(({ at, key, side, node, meta, metaAlways }, i) => ({
    key,
    side,
    node,
    meta,
    metaAlways,
    groupEnd: layout[i]!.groupEnd,
    day: layout[i]!.dayStart ? <DayChip at={at} timeZone={timeZone} now={inquiry.now} /> : undefined,
  }));
  // The AI message still to come goes after the last entry, not in time order (Tech.md §11.4). It
  // has no day chip and is never part of a group.
  if (inquiry.pendingAiJob) {
    entries.push(pendingRow(inquiry.pendingAiJob, timeZone, inquiry.now));
  }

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
        <Chip at={item.createdAt} timeZone={timeZone}>
          {item.automatic ? t.restoredByCustomer : t.events[item.type]}
        </Chip>
      ),
    };
  }
  if (item.kind === "ai_job") return aiJobRow(item, timeZone);
  if (item.direction === "inbound") return inboundRow(item, customerName, timeZone);
  if (item.ai) return aiMessageRow(item, item.ai, timeZone);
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
      <Bubble variant="customer" at={message.createdAt} timeZone={timeZone} label={t.customerWrote(name)}>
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
      <Bubble variant="owner" at={at} timeZone={timeZone} label={t.youWrote} failed={failed}>
        {message.content}
      </Bubble>
    ),
    meta: (
      <OwnerMeta>
        <p className={cn("text-xs", failed ? "font-medium text-destructive" : "text-muted-foreground")}>
          {t.states[message.state]} <span aria-hidden="true">·</span> <Time at={at} timeZone={timeZone} />
        </p>
        {failed && message.errorMessage ? (
          <p className="text-xs text-destructive [overflow-wrap:anywhere]">{message.errorMessage}</p>
        ) : null}
        {unknown ? <p className="text-xs text-muted-foreground">{t.unknownHelp}</p> : null}
        {canRetry && (failed || unknown) ? <RetryButton messageId={message.id} /> : null}
      </OwnerMeta>
    ),
    metaAlways: failed || unknown,
  };
}

// An AI reply or follow-up (PRD DET-4g, AI-24): a violet bubble on the owner's side, always with its
// own status line ("Sent by AI · 09:24"), and never a Retry button: the runner retries it. A failure
// it will still retry says so in muted text; only a final failure is red, with the reason. A send
// that looks stuck shows "Sending…", because the runner resends it itself (agreed 2026-11-21).
function aiMessageRow(message: TimelineOutbound, kind: NonNullable<TimelineOutbound["ai"]>, timeZone: string): Row {
  const at = message.sentAt ?? message.createdAt;
  const failed = message.state === "failed" && !message.aiRetrying;
  const time = <Time at={at} timeZone={timeZone} />;
  const dot = <span aria-hidden="true">·</span>;

  let line: ReactNode;
  if (message.state === "sent") {
    line = (
      <p className="text-xs text-muted-foreground">
        {aiText.sentBy[kind]} {dot} {time}
      </p>
    );
  } else if (message.state === "failed" && message.aiRetrying) {
    line = (
      <p className="text-xs text-muted-foreground" title={formatDateTime(at, timeZone)}>
        {t.states.failed} {dot} {aiText.willRetry}
      </p>
    );
  } else if (failed) {
    line = (
      <p className="text-xs font-medium text-destructive">
        {t.states.failed} {dot} {time}
      </p>
    );
  } else {
    line = (
      <p className="text-xs text-muted-foreground">
        {t.states.sending} {dot} {time}
      </p>
    );
  }

  return {
    key: messageKey(message.id),
    side: "owner",
    ai: true,
    at,
    node: (
      <Bubble variant="ai" at={at} timeZone={timeZone} label={aiText.wrote[kind]} failed={failed}>
        {message.content}
      </Bubble>
    ),
    meta: (
      <OwnerMeta>
        {line}
        {failed && message.errorMessage ? (
          <p className="text-xs text-destructive [overflow-wrap:anywhere]">{message.errorMessage}</p>
        ) : null}
      </OwnerMeta>
    ),
    metaAlways: true,
  };
}

// An AI message that was not sent (PRD DET-4g, AI-19, AI-24, AI-25): a centred chip like the status
// events, at the time the job ended. "AI didn't reply: {reason}", "AI follow-up 1 cancelled: the
// customer replied", "AI reply failed: {plain reason}". The AI's own skip reason is plain text.
function aiJobRow(job: TimelineAiJob, timeZone: string): Row {
  const name = aiText.names[job.jobKind];
  let text: string;
  if (job.status === "skipped") {
    const reason =
      job.skipCode === "ai_decision" ? job.skipReason : job.skipCode ? aiText.skipReasons[job.skipCode] : null;
    text = aiText.withReason(aiText.skipped[job.jobKind], reason);
  } else if (job.status === "cancelled") {
    text = aiText.withReason(
      aiText.cancelledChip(name),
      job.cancelReason ? aiText.cancelReasons[job.cancelReason] : null,
    );
  } else {
    text = aiText.withReason(aiText.failedChip(name), job.errorMessage);
  }
  return {
    key: `ai-job-${job.id}`,
    side: null,
    at: job.createdAt,
    node: (
      <Chip at={job.createdAt} timeZone={timeZone}>
        {text}
      </Chip>
    ),
  };
}

// The AI message still to come (PRD DET-4g): "AI reply scheduled for 14:30" (or "Mon 14:30" when it
// is not today), "AI is writing the reply…" or "AI is sending the reply…". Cancel while it is
// scheduled or being written; once it is being sent it can no longer be stopped.
function pendingRow(job: PendingAiJob, timeZone: string, now: number): ThreadEntry {
  const name = aiText.names[job.kind];
  const text =
    job.status === "scheduled"
      ? aiText.scheduled(name, formatScheduledAt(job.dueAt, timeZone, now))
      : job.status === "running"
        ? aiText.writing[job.kind]
        : aiText.sending[job.kind];
  return {
    key: `ai-pending-${job.id}`,
    side: "owner",
    groupEnd: true,
    node: (
      <PendingAiRow
        jobId={job.id}
        dueAt={job.dueAt}
        name={name}
        text={text}
        canCancel={job.status !== "sending"}
        busy={job.status !== "scheduled"}
      />
    ),
  };
}

// A chat bubble: text only, always in full. The sender is said to screen readers only, and the full
// date and time show on hover.
function Bubble({
  variant,
  at,
  timeZone,
  label,
  failed = false,
  children,
}: {
  variant: "customer" | "owner" | "ai";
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
        variant === "customer" && "rounded-bl-md bg-muted",
        variant === "owner" && "rounded-br-md border border-primary/20 bg-primary/10",
        variant === "ai" && "rounded-br-md border border-ai/25 bg-ai/10",
        failed && "border-destructive/50",
      )}
    >
      <span className="sr-only">{label} </span>
      {children}
    </div>
  );
}

function OwnerMeta({ children }: { children: ReactNode }) {
  return <div className="flex max-w-[85%] flex-col items-end gap-1.5 px-1 text-right sm:max-w-[75%]">{children}</div>;
}

// A centred chip for a status change or an AI message that was not sent: "Archived · 09:30".
function Chip({ at, timeZone, children }: { at: string; timeZone: string; children: ReactNode }) {
  return (
    <Badge
      variant="outline"
      className="h-auto max-w-full flex-wrap justify-center gap-x-1.5 py-1 text-center font-normal whitespace-normal text-muted-foreground [overflow-wrap:anywhere]"
    >
      <span>{children}</span>
      <span aria-hidden="true">·</span>
      <Time at={at} timeZone={timeZone} />
    </Badge>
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
