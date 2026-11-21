"use client";

import { startTransition, useActionState, useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { SubmitButton } from "@/components/auth/submit-button";
import { AiPreviewCard } from "@/components/settings/ai-preview-card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSeparator,
  FieldSet,
} from "@/components/ui/field";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { saveAiSettings } from "@/lib/actions/ai";
import {
  AI_FIELD_MAX_LENGTH,
  AI_FOLLOW_UP_COUNTS,
  AI_OPTIONAL_FIELDS,
  AI_REPLY_DELAYS,
  AI_REQUIRED_FIELDS,
  missingRequiredFields,
  type AiBusinessInfo,
  type AiField,
} from "@/lib/ai/settings";
import { en } from "@/lib/strings/en";

const t = en.settings.ai;

export type AiSettingsValues = AiBusinessInfo & {
  enabled: boolean;
  replyDelayMinutes: number;
  followUpCount: number;
};

type FormValues = AiBusinessInfo & {
  enabled: boolean;
  replyDelayMinutes: string;
  followUpCount: string;
};

const TEXT_FIELDS: readonly AiField[] = [...AI_REQUIRED_FIELDS, ...AI_OPTIONAL_FIELDS];

const delayItems = AI_REPLY_DELAYS.map((minutes) => ({
  value: String(minutes),
  label: t.delayOptions[minutes],
}));
const followUpItems = AI_FOLLOW_UP_COUNTS.map((count) => ({
  value: String(count),
  label: t.followUpOptions[count],
}));

function toFormValues(values: AiSettingsValues): FormValues {
  return {
    ...values,
    replyDelayMinutes: String(values.replyDelayMinutes),
    followUpCount: String(values.followUpCount),
  };
}

// The values the action echoes back (strings, "on" / "off" for the switch).
function fromEchoed(echoed: Record<string, string>, fallback: FormValues): FormValues {
  const next: FormValues = {
    ...fallback,
    enabled: echoed.enabled === "on",
    replyDelayMinutes: echoed.replyDelayMinutes ?? fallback.replyDelayMinutes,
    followUpCount: echoed.followUpCount ?? fallback.followUpCount,
  };
  for (const field of TEXT_FIELDS) next[field] = echoed[field] ?? fallback[field];
  return next;
}

type Props = {
  defaults: AiSettingsValues;
  /** The business's AI messages still scheduled or being written (PRD AI-7). */
  pendingJobs: number;
};

// Settings → AI replies (PRD AI-1 to AI-7, Tech.md §11.5 and §18.2). Every field is controlled,
// because the switch's enabled state and the character counters follow what is typed. One Save
// button posts everything; after a save the stored (trimmed) values come back and replace the
// typed ones, and after a failed save the typed values simply stay.
export function AiSettingsForm({ defaults, pendingJobs }: Props) {
  const [state, formAction, pending] = useActionState(saveAiSettings, null);
  const id = useId();
  const [values, setValues] = useState<FormValues>(() => toFormValues(defaults));

  // Adopt what the server stored after each successful save (React's "adjust state when a value
  // changes" pattern, so no effect is needed).
  const [handledState, setHandledState] = useState(state);
  if (state !== handledState) {
    setHandledState(state);
    if (state?.ok && state.values) setValues(fromEchoed(state.values, values));
  }

  useEffect(() => {
    if (state?.ok && state.message) toast.success(state.message);
  }, [state]);

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) =>
    setValues((current) => ({ ...current, [key]: value }));

  // PRD AI-3: the switch can't be turned on while a required field is empty. If AI is already on,
  // the switch stays usable so the owner can always turn it off.
  const missing = missingRequiredFields(values);
  const missingHint = missing.length ? t.missingHint(missing.map((field) => t.fields[field].label)) : null;
  const switchDisabled = !values.enabled && missing.length > 0;
  const fieldErrors = state?.ok === false ? state.fieldErrors : undefined;

  const info: AiBusinessInfo = {
    about: values.about,
    services: values.services,
    prices: values.prices,
    workingHours: values.workingHours,
    location: values.location,
    contact: values.contact,
    faq: values.faq,
    extraInstructions: values.extraInstructions,
  };

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{t.cardTitle}</CardTitle>
          <CardDescription>{t.cardDescription}</CardDescription>
        </CardHeader>
        <CardContent>
          {/* Submitted from onSubmit inside a transition rather than with `action`, so React doesn't
              reset the form afterwards. A reset unchecks the Switch's hidden native checkbox while the
              state still says "on", and the next click on the switch would then be swallowed. Every
              field here is controlled, so there is nothing for a reset to do anyway. */}
          <form
            noValidate
            className="flex flex-col gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              const formData = new FormData(event.currentTarget);
              startTransition(() => formAction(formData));
            }}
          >
            {state?.message && !state.ok ? (
              <Alert variant="destructive">
                <AlertDescription>{state.message}</AlertDescription>
              </Alert>
            ) : null}

            <FieldGroup>
              <Field orientation="horizontal" data-disabled={switchDisabled || undefined}>
                <Switch
                  id={`${id}-enabled`}
                  checked={values.enabled}
                  onCheckedChange={(checked) => set("enabled", checked)}
                  disabled={switchDisabled}
                  aria-describedby={`${id}-enabled-help${missingHint ? ` ${id}-enabled-missing` : ""}`}
                />
                <FieldContent>
                  <FieldLabel htmlFor={`${id}-enabled`}>{t.enabled}</FieldLabel>
                  <FieldDescription id={`${id}-enabled-help`}>{t.enabledHelp}</FieldDescription>
                  {missingHint ? (
                    <FieldDescription id={`${id}-enabled-missing`} className="text-foreground">
                      {missingHint}
                    </FieldDescription>
                  ) : null}
                  {values.enabled && pendingJobs > 0 ? (
                    <FieldDescription className="text-foreground">{t.cancelNote(pendingJobs)}</FieldDescription>
                  ) : null}
                </FieldContent>
                <input type="hidden" name="enabled" value={values.enabled ? "on" : "off"} />
              </Field>

              <div className="grid gap-5 sm:grid-cols-2">
                <ChoiceField
                  id={`${id}-delay`}
                  name="replyDelayMinutes"
                  label={t.delay}
                  help={t.delayHelp}
                  items={delayItems}
                  value={values.replyDelayMinutes}
                  onValueChange={(value) => set("replyDelayMinutes", value)}
                  errors={fieldErrors?.replyDelayMinutes}
                />
                <ChoiceField
                  id={`${id}-follow-ups`}
                  name="followUpCount"
                  label={t.followUps}
                  help={t.followUpsHelp}
                  items={followUpItems}
                  value={values.followUpCount}
                  onValueChange={(value) => set("followUpCount", value)}
                  errors={fieldErrors?.followUpCount}
                />
              </div>
            </FieldGroup>

            <FieldSeparator />

            {/* PRD AI-2: the business information the AI writes from. */}
            <FieldSet>
              <FieldLegend>{t.businessInfo}</FieldLegend>
              <FieldDescription>{t.businessInfoHelp}</FieldDescription>
              <FieldGroup>
                {TEXT_FIELDS.map((field) => (
                  <TextAreaField
                    key={field}
                    id={`${id}-${field}`}
                    name={field}
                    label={t.fields[field].label}
                    help={t.fields[field].help}
                    optional={!(AI_REQUIRED_FIELDS as readonly string[]).includes(field)}
                    value={values[field]}
                    onChange={(value) => set(field, value)}
                    errors={fieldErrors?.[field]}
                  />
                ))}
              </FieldGroup>
            </FieldSet>

            <div>
              <SubmitButton pending={pending} fullWidth={false}>
                {t.submit}
              </SubmitButton>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* PRD AI-6: uses the values currently in the form, saved or not. */}
      <AiPreviewCard info={info} />
    </>
  );
}

// A labelled select whose value is posted through a hidden input.
function ChoiceField({
  id,
  name,
  label,
  help,
  items,
  value,
  onValueChange,
  errors,
}: {
  id: string;
  name: string;
  label: string;
  help: string;
  items: { value: string; label: string }[];
  value: string;
  onValueChange: (value: string) => void;
  errors?: string[];
}) {
  const invalid = !!errors?.length;
  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select items={items} value={value} onValueChange={(next) => next !== null && onValueChange(next)}>
        <SelectTrigger
          id={id}
          className="w-full"
          aria-invalid={invalid}
          aria-describedby={`${id}-help${invalid ? ` ${id}-error` : ""}`}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.value} value={item.value}>
              {item.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FieldDescription id={`${id}-help`}>{help}</FieldDescription>
      {invalid ? <FieldError id={`${id}-error`} errors={errors!.map((message) => ({ message }))} /> : null}
      <input type="hidden" name={name} value={value} />
    </Field>
  );
}

// A business information textarea with its 2,000-character counter (Tech.md §11.5).
function TextAreaField({
  id,
  name,
  label,
  help,
  optional,
  value,
  onChange,
  errors,
}: {
  id: string;
  name: string;
  label: string;
  help: string;
  optional: boolean;
  value: string;
  onChange: (value: string) => void;
  errors?: string[];
}) {
  const invalid = !!errors?.length;
  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor={id}>
        {label}
        {/* The leading space keeps the accessible name readable: "FAQ (optional)". */}
        {optional ? <span className="font-normal text-muted-foreground"> ({t.optional})</span> : null}
      </FieldLabel>
      <Textarea
        id={id}
        name={name}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={AI_FIELD_MAX_LENGTH}
        aria-invalid={invalid}
        aria-describedby={`${id}-help ${id}-count${invalid ? ` ${id}-error` : ""}`}
        className="min-h-24"
      />
      <div className="flex items-start justify-between gap-3">
        <FieldDescription id={`${id}-help`}>{help}</FieldDescription>
        <span id={`${id}-count`} className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {t.counter(value.length, AI_FIELD_MAX_LENGTH)}
        </span>
      </div>
      {invalid ? <FieldError id={`${id}-error`} errors={errors!.map((message) => ({ message }))} /> : null}
    </Field>
  );
}
