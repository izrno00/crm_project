"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cancelAiJob } from "@/lib/actions/ai";
import { en } from "@/lib/strings/en";

const t = en.inquiries.detail.timeline.ai;

/** The first refresh comes this long after the due time; the runner needs a moment to write and send. */
const REFRESH_DELAY_MS = 30_000;
/** Then every this often while the message is still pending… */
const REFRESH_EVERY_MS = 30_000;
/** …until this long after the due time. Then the owner reloads (no cron in dev, for example). */
const REFRESH_WINDOW_MS = 5 * 60_000;
/** setTimeout's limit (about 24 days); AI messages are due within days, this only guards. */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

// The AI message still to come, after the last entry of the conversation (PRD DET-4g, Tech.md
// §11.4): "AI reply scheduled for 14:30" with Cancel, "AI is writing the reply…" (still
// cancellable) or "AI is sending the reply…" (past the point of no return). The text is built on
// the server; this component adds the Cancel dialog and keeps the row current: the page never
// refreshes itself otherwise, so from 30 seconds after the due time it refreshes every 30 seconds
// for about 5 minutes, until the row is replaced by the sent message or a chip (agreed 2026-11-21).
export function PendingAiRow({
  jobId,
  dueAt,
  name,
  text,
  canCancel,
  busy,
}: {
  jobId: string;
  dueAt: string;
  /** "AI reply" / "AI follow-up 1", for the dialog and the toast. */
  name: string;
  text: string;
  /** `scheduled` or `running`; a job being sent can no longer be cancelled. */
  canCancel: boolean;
  /** Being written or sent: shows a spinner. */
  busy: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    const due = new Date(dueAt).getTime();
    if (Number.isNaN(due)) return;
    const deadline = due + REFRESH_WINDOW_MS + REFRESH_DELAY_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      const now = Date.now();
      const at = Math.max(due + REFRESH_DELAY_MS, now + REFRESH_EVERY_MS);
      if (at > deadline || at - now > MAX_TIMEOUT_MS) return;
      timer = setTimeout(() => {
        router.refresh();
        schedule();
      }, at - now);
    };
    schedule();
    return () => clearTimeout(timer);
  }, [dueAt, router]);

  function cancel() {
    startTransition(async () => {
      const result = await cancelAiJob(jobId);
      if (result.ok) toast.success(t.cancelled(name));
      else toast.error(result.error);
      setOpen(false);
    });
  }

  return (
    <div className="flex max-w-[85%] flex-wrap items-center justify-end gap-x-2 gap-y-1 px-1 text-right text-xs text-muted-foreground sm:max-w-[75%]">
      {busy ? <Spinner className="size-3" aria-hidden="true" /> : null}
      <p role="status">{text}</p>
      {canCancel ? (
        <Button type="button" variant="ghost" size="xs" disabled={pending} onClick={() => setOpen(true)}>
          {t.cancel}
        </Button>
      ) : null}

      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          if (!next && !pending) setOpen(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.cancelDialog.title(name)}</AlertDialogTitle>
            <AlertDialogDescription>{t.cancelDialog.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>{t.cancelDialog.keep}</AlertDialogCancel>
            <AlertDialogAction disabled={pending} onClick={cancel}>
              {pending ? <Spinner aria-label={en.inquiries.detail.actions.working} /> : null}
              {t.cancelDialog.confirm(name)}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
