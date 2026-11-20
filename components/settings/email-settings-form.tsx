"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { SubmitButton } from "@/components/auth/submit-button";
import { TextField } from "@/components/auth/text-field";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { updateEmailSettings } from "@/lib/actions/settings";
import { en } from "@/lib/strings/en";

const t = en.settings.email;

export type EmailSettingsDefaults = {
  senderName: string;
  signature: string;
  bccReplies: boolean;
  notifyNewInquiry: boolean;
  notifyCustomerReply: boolean;
};

type Props = {
  defaults: EmailSettingsDefaults;
  /** The address customers see as the sender (read-only; managed by the administrator). */
  senderAddress: string;
  /** The business email: the BCC address and where notifications go. */
  businessEmail: string;
  /** Used when the signature is left empty: owner name and business name. */
  defaultSignature: string;
};

// The Email settings tab (PRD §5.9). After a failed save the typed values are put back, because
// React resets an action form once the action finishes.
export function EmailSettingsForm({ defaults, senderAddress, businessEmail, defaultSignature }: Props) {
  const [state, formAction, pending] = useActionState(updateEmailSettings, null);
  const id = useId();
  const [bcc, setBcc] = useState(defaults.bccReplies);
  const [notifyNewInquiry, setNotifyNewInquiry] = useState(defaults.notifyNewInquiry);
  const [notifyCustomerReply, setNotifyCustomerReply] = useState(defaults.notifyCustomerReply);

  const values = {
    senderName: state?.values?.senderName ?? defaults.senderName,
    signature: state?.values?.signature ?? defaults.signature,
  };
  const signatureErrors = state?.fieldErrors?.signature;

  useEffect(() => {
    if (state?.ok && state.message) toast.success(state.message);
  }, [state]);

  return (
    <form action={formAction} noValidate className="flex flex-col gap-5">
      {state?.message && !state.ok ? (
        <Alert variant="destructive">
          <AlertDescription>{state.message}</AlertDescription>
        </Alert>
      ) : null}

      <FieldGroup>
        <TextField
          key={`sender-name-${values.senderName}`}
          name="senderName"
          label={t.senderName}
          description={t.senderNameHelp}
          autoComplete="organization"
          defaultValue={values.senderName}
          errors={state?.fieldErrors?.senderName}
        />

        <Field>
          <FieldLabel htmlFor={`${id}-sender-address`}>{t.senderAddress}</FieldLabel>
          <Input
            id={`${id}-sender-address`}
            value={senderAddress}
            readOnly
            aria-describedby={`${id}-sender-address-help`}
          />
          <FieldDescription id={`${id}-sender-address-help`}>
            {t.senderAddressHelp} {t.repliesNote}
          </FieldDescription>
        </Field>

        <Field data-invalid={!!signatureErrors?.length}>
          <FieldLabel htmlFor={`${id}-signature`}>{t.signature}</FieldLabel>
          <Textarea
            key={`signature-${values.signature}`}
            id={`${id}-signature`}
            name="signature"
            defaultValue={values.signature}
            placeholder={defaultSignature}
            aria-invalid={!!signatureErrors?.length}
            aria-describedby={`${id}-signature-help${signatureErrors?.length ? ` ${id}-signature-error` : ""}`}
            className="min-h-24"
          />
          <FieldDescription id={`${id}-signature-help`}>{t.signatureHelp}</FieldDescription>
          {signatureErrors?.length ? (
            <FieldError
              id={`${id}-signature-error`}
              errors={signatureErrors.map((message) => ({ message }))}
            />
          ) : null}
        </Field>

        <ToggleField
          id={`${id}-bcc`}
          name="bccReplies"
          label={t.bcc}
          help={t.bccHelp(businessEmail)}
          checked={bcc}
          onCheckedChange={setBcc}
        />
      </FieldGroup>

      <FieldSeparator />

      {/* PRD NOT-2, NOT-4: both notification emails go to the business email. */}
      <FieldSet>
        <FieldLegend>{t.notifications}</FieldLegend>
        <FieldGroup>
          <ToggleField
            id={`${id}-notify-new`}
            name="notifyNewInquiry"
            label={t.notifyNewInquiry}
            help={t.notifyHelp(businessEmail)}
            checked={notifyNewInquiry}
            onCheckedChange={setNotifyNewInquiry}
          />
          <ToggleField
            id={`${id}-notify-reply`}
            name="notifyCustomerReply"
            label={t.notifyCustomerReply}
            help={t.notifyHelp(businessEmail)}
            checked={notifyCustomerReply}
            onCheckedChange={setNotifyCustomerReply}
          />
        </FieldGroup>
      </FieldSet>

      <div>
        <SubmitButton pending={pending} fullWidth={false}>
          {t.submit}
        </SubmitButton>
      </div>
    </form>
  );
}

// A labelled switch whose value is posted through a hidden "on" / "off" input.
function ToggleField({
  id,
  name,
  label,
  help,
  checked,
  onCheckedChange,
}: {
  id: string;
  name: string;
  label: string;
  help: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <Field orientation="horizontal">
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} aria-describedby={`${id}-help`} />
      <FieldContent>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <FieldDescription id={`${id}-help`}>{help}</FieldDescription>
      </FieldContent>
      <input type="hidden" name={name} value={checked ? "on" : "off"} />
    </Field>
  );
}
