"use client";

import { useId, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { RiSendPlaneLine } from "@remixicon/react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { sendReply } from "@/lib/actions/replies";
import { MAX_REPLY_LENGTH, normalizeNewlines } from "@/lib/email/reply-content";
import { en } from "@/lib/strings/en";
import { cn } from "@/lib/utils";

const t = en.inquiries.detail.composer;

// The reply composer (PRD REP-1, REP-11, REP-13; Tech.md §11.4): a messenger-style input bar docked at
// the bottom of the chat window. Plain text, for any number of replies. The signature and the quoted
// message are added to the email on the server and are not shown here. Once a reply is saved (sent, or failed with Retry in the thread) the text,
// the draft and the reply's id are cleared, so the next follow-up starts fresh. The draft is kept in
// this browser until the reply is saved.

/** From this many characters the counter shows (the limit is MAX_REPLY_LENGTH, 10,000). */
const COUNTER_FROM = 9_000;

const draftKey = (inquiryId: string) => `flowdesk:reply-draft:${inquiryId}`;

// Browser storage can be unavailable (private mode, blocked site data), so every access is guarded.
function readDraft(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function writeDraft(key: string, value: string) {
  try {
    if (value.trim()) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch {
    // The draft is a convenience only.
  }
}

function subscribeToStorage(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

export function ReplyComposer({
  inquiryId,
  customerName,
}: {
  inquiryId: string;
  customerName: string;
}) {
  const id = useId();
  const key = draftKey(inquiryId);
  // The saved draft is read after hydration (the server renders an empty composer).
  const savedDraft = useSyncExternalStore(subscribeToStorage, () => readDraft(key), () => "");
  // null until the owner types: until then the composer shows the saved draft.
  const [typed, setTyped] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // One id per reply, reused if the owner submits the same reply again, so a repeat can never send
  // twice. It is reset once the reply is saved; otherwise the next follow-up would reuse it and be
  // refused as a duplicate.
  const messageId = useRef<string | null>(null);

  const content = typed ?? savedDraft;
  const length = normalizeNewlines(content).trim().length;
  const tooLong = length > MAX_REPLY_LENGTH;
  const canSend = length > 0 && !tooLong && !pending;
  // The counter only shows close to the limit (Tech.md §11.4).
  const showCounter = length >= COUNTER_FROM;

  function change(value: string) {
    setTyped(value);
    writeDraft(key, value);
  }

  function send() {
    if (!canSend) return;
    messageId.current ??= crypto.randomUUID();
    const reply = { inquiryId, messageId: messageId.current, content };

    startTransition(async () => {
      const result = await sendReply(reply);
      // Saved (sent, or failed with Retry in the thread): the text now lives in the thread.
      if (result.ok || result.saved) {
        messageId.current = null;
        setTyped("");
        writeDraft(key, "");
      }
      if (result.ok) toast.success(result.message);
      else toast.error(result.error);
    });
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
      className="flex items-end gap-2 p-3 sm:px-4"
    >
      <Field data-invalid={tooLong} className="min-w-0 flex-1 gap-1">
        <FieldLabel htmlFor={`${id}-reply`} className="sr-only">
          {t.label}
        </FieldLabel>
        <Textarea
          id={`${id}-reply`}
          name="content"
          rows={1}
          value={content}
          onChange={(event) => change(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              send();
            }
          }}
          readOnly={pending}
          aria-busy={pending}
          aria-invalid={tooLong}
          aria-describedby={showCounter ? `${id}-counter` : undefined}
          aria-keyshortcuts="Control+Enter Meta+Enter"
          placeholder={t.placeholder(customerName)}
          className="max-h-48 min-h-10 overflow-y-auto py-2.5"
        />
        {showCounter ? (
          <span
            id={`${id}-counter`}
            className={cn("px-3 text-xs text-muted-foreground tabular-nums", tooLong && "text-destructive")}
          >
            {t.counter(length, MAX_REPLY_LENGTH)}
          </span>
        ) : null}
      </Field>

      <Tooltip>
        <TooltipTrigger
          render={
            <Button type="submit" size="icon" className="mb-0.5 shrink-0" disabled={!canSend} aria-label={t.send} />
          }
        >
          {pending ? <Spinner aria-label={t.sending} /> : <RiSendPlaneLine />}
        </TooltipTrigger>
        <TooltipContent>{t.sendHint}</TooltipContent>
      </Tooltip>
    </form>
  );
}
