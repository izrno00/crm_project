"use client";

import { useId, useState, useTransition } from "react";
import { RiSparkling2Line } from "@remixicon/react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { previewAiReply, type AiPreviewResult } from "@/lib/actions/ai";
import { missingRequiredFields, type AiBusinessInfo } from "@/lib/ai/settings";
import { en } from "@/lib/strings/en";

const t = en.automations.ai;
const p = t.preview;

// "Try it" (PRD AI-6, Tech.md §18.2). It sends the business information currently in the settings
// form (saved or not) and a sample inquiry, and shows what the AI would write. Nothing is sent to
// a customer or stored. The AI's text and skip reason are rendered as text nodes only (Tech.md §14).
export function AiPreviewCard({ info }: { info: AiBusinessInfo }) {
  const id = useId();
  const [subject, setSubject] = useState<string>(p.exampleSubject);
  const [message, setMessage] = useState<string>(p.exampleMessage);
  const [result, setResult] = useState<AiPreviewResult | null>(null);
  const [pending, startTransition] = useTransition();

  const missing = missingRequiredFields(info);
  const missingHint = missing.length ? p.missingHint(missing.map((field) => t.fields[field].label)) : null;

  const run = () =>
    startTransition(async () => {
      try {
        setResult(await previewAiReply({ settings: info, sample: { subject, message } }));
      } catch {
        setResult({ ok: false, error: t.errors.generic });
      }
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{p.title}</CardTitle>
        <CardDescription>{p.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <form
          noValidate
          className="flex flex-col gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            run();
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor={`${id}-subject`}>{p.subject}</FieldLabel>
              <Input
                id={`${id}-subject`}
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                maxLength={200}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${id}-message`}>{p.message}</FieldLabel>
              <Textarea
                id={`${id}-message`}
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                maxLength={5000}
                className="min-h-24"
              />
            </Field>
          </FieldGroup>

          <div className="flex flex-col gap-2">
            <div>
              <Button
                type="submit"
                size="lg"
                disabled={pending || missing.length > 0}
                aria-describedby={missingHint ? `${id}-missing` : undefined}
              >
                {pending ? <Spinner data-icon="inline-start" /> : <RiSparkling2Line data-icon="inline-start" />}
                {pending ? p.working : p.submit}
              </Button>
            </div>
            {missingHint ? <FieldDescription id={`${id}-missing`}>{missingHint}</FieldDescription> : null}
          </div>
        </form>

        <div aria-live="polite" className="flex flex-col gap-3">
          {result && !result.ok ? (
            <Alert variant="destructive">
              <AlertDescription>{result.error}</AlertDescription>
            </Alert>
          ) : null}
          {result?.ok && result.kind === "reply" ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm font-medium">{p.resultTitle}</p>
              <div className="rounded-2xl border border-border bg-muted/50 p-4 text-sm whitespace-pre-wrap break-words">
                {result.body}
              </div>
            </div>
          ) : null}
          {result?.ok && result.kind === "skip" ? (
            <p className="rounded-2xl border border-border bg-muted/50 p-4 text-sm whitespace-pre-wrap break-words">
              {p.skipped(result.reason)}
            </p>
          ) : null}
          <p className="text-xs text-muted-foreground">{p.note}</p>
        </div>
      </CardContent>
    </Card>
  );
}
