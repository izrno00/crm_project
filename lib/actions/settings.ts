"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireBusiness } from "@/lib/dal";
import { emailSettingsSchema } from "@/lib/validation";
import { en } from "@/lib/strings/en";
import type { ActionState } from "@/lib/actions/types";

// Settings actions (PRD §5.9, Tech.md §11.5). Each one calls the DAL itself and writes with the
// owner's own client: Row Level Security limits it to their business, and the column grants
// (DB.md §8.3) to the fields an owner may change.

const t = en.settings.email;

const text = (formData: FormData, key: string) => {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
};

export async function updateEmailSettings(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const { supabase, business } = await requireBusiness();

  const toggle = (key: string) => (text(formData, key) === "on" ? "on" : "off");
  const values = {
    senderName: text(formData, "senderName"),
    signature: text(formData, "signature"),
    bccReplies: toggle("bccReplies"),
    notifyNewInquiry: toggle("notifyNewInquiry"),
    notifyCustomerReply: toggle("notifyCustomerReply"),
  };
  const parsed = emailSettingsSchema.safeParse({
    ...values,
    bccReplies: values.bccReplies === "on",
    notifyNewInquiry: values.notifyNewInquiry === "on",
    notifyCustomerReply: values.notifyCustomerReply === "on",
  });
  if (!parsed.success) {
    return { ok: false, fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  }

  const { data, error } = await supabase
    .from("businesses")
    .update({
      sender_name: parsed.data.senderName,
      signature: parsed.data.signature,
      bcc_replies: parsed.data.bccReplies,
      notify_new_inquiry: parsed.data.notifyNewInquiry,
      notify_customer_reply: parsed.data.notifyCustomerReply,
    })
    .eq("id", business.id)
    .select("id");
  if (error || !data?.length) return { ok: false, message: t.errors.generic, values };

  refresh();
  return {
    ok: true,
    message: t.saved,
    values: {
      senderName: parsed.data.senderName,
      signature: parsed.data.signature ?? "",
      bccReplies: parsed.data.bccReplies ? "on" : "off",
      notifyNewInquiry: parsed.data.notifyNewInquiry ? "on" : "off",
      notifyCustomerReply: parsed.data.notifyCustomerReply ? "on" : "off",
    },
  };
}
