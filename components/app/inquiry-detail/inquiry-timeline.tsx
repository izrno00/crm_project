import { eventIcons } from "@/components/app/event-icons";
import { FullEmailToggle } from "@/components/app/inquiry-detail/full-email-toggle";
import { RetryButton } from "@/components/app/inquiry-detail/retry-button";
import { ThreadView, type ThreadEntry } from "@/components/app/inquiry-detail/thread-view";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { formatDateTime, initialsOf } from "@/lib/format";
import type {
  MessageState,
  TimelineInbound,
  TimelineItem,
  TimelineOutbound,
} from "@/lib/inquiry-timeline";
import type { InquiryDetail } from "@/lib/queries/inquiry-detail";
import { en } from "@/lib/strings/en";

const t = en.inquiries.detail.timeline;
const originalText = en.inquiries.detail.original;
const inboundText = t.inbound;

const stateVariant = {
  sent: "secondary",
  failed: "destructive",
  sending: "outline",
  unknown: "outline",
} as const satisfies Record<MessageState, "secondary" | "destructive" | "outline">;

// The conversation as a chat thread (PRD DET-4, agreed 2026-11-20), oldest first: the customer's
// messages on the left, the owner's replies on the right, status events as thin centred rows.
// Everything is rendered here on the server; ThreadView only collapses and scrolls. All text is
// plain and rendered as text nodes, never as HTML.
export function InquiryThread({
  inquiry,
  timeZone,
}: {
  inquiry: Pick<
    InquiryDetail,
    | "customerName"
    | "customerEmail"
    | "message"
    | "createdAt"
    | "sourceName"
    | "timeline"
    | "firstNewMessageId"
    | "ownerName"
    | "isArchived"
  >;
  timeZone: string;
}) {
  let messageNumber = 0;
  const entries: ThreadEntry[] = [
    {
      key: "original",
      message: messageNumber++,
      node: (
        <CustomerBubble
          name={inquiry.customerName || inquiry.customerEmail}
          at={inquiry.createdAt}
          timeZone={timeZone}
          text={inquiry.message}
          label={
            inquiry.sourceName
              ? `${originalText.heading} · ${originalText.via(inquiry.sourceName)}`
              : originalText.heading
          }
        />
      ),
    },
  ];
  for (const item of inquiry.timeline) {
    if (item.kind === "event") {
      entries.push({ key: `event-${item.id}`, message: null, node: <EventRow item={item} timeZone={timeZone} /> });
    } else if (item.direction === "inbound") {
      entries.push({
        key: messageKey(item.id),
        message: messageNumber++,
        node: <CustomerReplyBubble message={item} customerName={inquiry.customerName} timeZone={timeZone} />,
      });
    } else {
      entries.push({
        key: messageKey(item.id),
        message: messageNumber++,
        node: (
          <OwnerBubble
            message={item}
            ownerName={inquiry.ownerName}
            timeZone={timeZone}
            canRetry={!inquiry.isArchived}
          />
        ),
      });
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <h2 className="sr-only">{t.label}</h2>
      <ThreadView
        entries={entries}
        firstNewKey={inquiry.firstNewMessageId ? messageKey(inquiry.firstNewMessageId) : null}
      />
    </section>
  );
}

const messageKey = (id: string) => `message-${id}`;

// Left side: the customer. The original inquiry carries a small "Original message" label; an
// emailed reply can carry notes (another sender, attachments, shortened) and "Show full email".
function CustomerBubble({
  name,
  at,
  timeZone,
  text,
  label,
  emptyText,
  notes = [],
  fullEmail,
}: {
  name: string;
  at: string;
  timeZone: string;
  text: string;
  label?: string;
  /** Shown in muted text when `text` is empty. */
  emptyText?: string;
  notes?: string[];
  /** The full email as plain text, for "Show full email". */
  fullEmail?: string;
}) {
  return (
    <div className="flex max-w-[90%] items-start gap-3 sm:max-w-[85%]">
      <Avatar className="mt-0.5">
        <AvatarFallback>{initialsOf(name)}</AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-col gap-1.5">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="font-medium [overflow-wrap:anywhere]">{name}</span>
          <time dateTime={at} className="text-xs text-muted-foreground">
            {formatDateTime(at, timeZone)}
          </time>
        </p>
        <div className="flex flex-col gap-2 rounded-2xl rounded-tl-sm bg-muted px-4 py-3">
          {label ? <p className="text-xs font-medium text-muted-foreground">{label}</p> : null}
          {text.trim() || !emptyText ? (
            <p className="text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</p>
          ) : (
            <p className="text-sm text-muted-foreground italic">{emptyText}</p>
          )}
          {notes.map((note) => (
            <p key={note} className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
              {note}
            </p>
          ))}
          {fullEmail ? <FullEmailToggle bodyText={fullEmail} className="bg-background" /> : null}
        </div>
      </div>
    </div>
  );
}

// A customer reply imported from email (PRD IN-1 to IN-9): the new text only, with "Show full email"
// for the whole message. Plain text, never the customer's HTML.
function CustomerReplyBubble({
  message,
  customerName,
  timeZone,
}: {
  message: TimelineInbound;
  customerName: string;
  timeZone: string;
}) {
  const notes = [
    ...(message.differentSender ? [inboundText.sentFrom(message.fromEmail)] : []),
    ...(message.attachmentNames.length ? [inboundText.attachments(message.attachmentNames)] : []),
    ...(message.isTruncated ? [inboundText.truncated] : []),
  ];
  return (
    <CustomerBubble
      name={message.fromName?.trim() || customerName || message.fromEmail}
      at={message.createdAt}
      timeZone={timeZone}
      text={message.content}
      emptyText={inboundText.noText}
      notes={notes}
      fullEmail={message.bodyText.trim() && message.bodyText !== message.content ? message.bodyText : undefined}
    />
  );
}

// Right side: the owner's reply, with its status and time beneath the bubble. A failed one shows a
// plain-language reason and Retry (REP-9), except on an archived inquiry, which is read-only.
function OwnerBubble({
  message,
  ownerName,
  timeZone,
  canRetry,
}: {
  message: TimelineOutbound;
  ownerName: string;
  timeZone: string;
  canRetry: boolean;
}) {
  const when = message.sentAt ?? message.createdAt;

  return (
    <div className="ml-auto flex max-w-[90%] flex-row-reverse items-start gap-3 sm:max-w-[85%]">
      <Avatar className="mt-0.5">
        <AvatarFallback className="bg-primary text-primary-foreground">
          {initialsOf(ownerName) || t.you.charAt(0)}
        </AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-col items-end gap-1.5">
        <p className="text-sm font-medium">{t.you}</p>
        <div className="flex w-full flex-col gap-2 rounded-2xl rounded-tr-sm border border-primary/20 bg-primary/10 px-4 py-3">
          <p className="text-sm leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
            {message.content}
          </p>
          <FullEmailToggle bodyText={message.bodyText} />
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Badge variant={stateVariant[message.state]}>{t.states[message.state]}</Badge>
          <time dateTime={when} className="text-xs text-muted-foreground">
            {formatDateTime(when, timeZone)}
          </time>
        </div>

        {message.state === "failed" ? (
          <p className="text-right text-sm font-medium text-destructive [overflow-wrap:anywhere]">
            {message.errorMessage ? t.failedWith(message.errorMessage) : t.failedUnknownReason}
          </p>
        ) : null}
        {message.state === "unknown" ? (
          <p className="text-right text-sm font-medium text-muted-foreground">{t.unknownHelp}</p>
        ) : null}
        {canRetry && (message.state === "failed" || message.state === "unknown") ? (
          <div>
            <RetryButton messageId={message.id} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

// A status change between messages: archived, restored, marked answered or unanswered.
function EventRow({
  item,
  timeZone,
}: {
  item: Extract<TimelineItem, { kind: "event" }>;
  timeZone: string;
}) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 px-2 text-center text-sm text-muted-foreground">
      <span
        aria-hidden="true"
        className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted [&_svg]:size-3.5"
      >
        {eventIcons[item.type]}
      </span>
      <span className="font-medium text-foreground">
        {item.automatic ? t.restoredByCustomer : t.events[item.type]}
      </span>
      <span aria-hidden="true">·</span>
      <time dateTime={item.createdAt} className="text-xs">
        {formatDateTime(item.createdAt, timeZone)}
      </time>
    </div>
  );
}
