// Simulates a customer answering a Flowdesk reply by email (dev only, Tech.md §10.5). It builds a
// signed Resend `email.received` webhook event and POSTs it to the local inbound webhook, so the
// whole pipeline runs without a tunnel or a real email. Nothing is emailed by this script itself
// (the "customer replied" notification is still sent by the app, as in production).
//
//   npm run simulate:inbound -- --inquiry <id> --text "Thanks, Tuesday works."
//
// Options:
//   --from <address>     sender address (default: the inquiry's customer email)
//   --name <name>        sender display name (default: the inquiry's customer name)
//   --quoted             append a Gmail-style quote of the latest message
//   --auto-reply         mark it as an automatic reply (Auto-Submitted: auto-replied)
//   --attachments a,b    attachment filenames
//   --no-token           send to an address without the reply token, so only the threading headers
//                        can match it (an inquiry without a sent reply ends up "unmatched")
//   --twice              deliver the same event twice (the second must be a no-op)
//   --bad-signature      sign with the wrong key (the webhook must answer 400)
//
// Needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY, RESEND_WEBHOOK_SECRET and
// INBOUND_EMAIL_DOMAIN in .env.local. The dev server must be running (`npm run dev`).

import { createHmac, randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../lib/database.types";

const DEV_PROJECT_REF = "zbpimhaqjuabdzjruxjd";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;
const webhookSecret = process.env.RESEND_WEBHOOK_SECRET;
const inboundDomain = process.env.INBOUND_EMAIL_DOMAIN?.trim().toLowerCase();
const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

if (!url || !secretKey) fail("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local.");
if (!url.includes(DEV_PROJECT_REF)) fail(`Refusing to run: ${url} is not the dev project (${DEV_PROJECT_REF}).`);
if (!webhookSecret?.startsWith("whsec_")) fail("RESEND_WEBHOOK_SECRET must be set (whsec_…) in .env.local.");
if (!inboundDomain) fail("INBOUND_EMAIL_DOMAIN must be set in .env.local.");
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(appUrl)) {
  fail(`Refusing to run: simulations only go to a local dev server, not ${appUrl}.`);
}

const { values } = parseArgs({
  options: {
    inquiry: { type: "string" },
    text: { type: "string" },
    from: { type: "string" },
    name: { type: "string" },
    quoted: { type: "boolean", default: false },
    "auto-reply": { type: "boolean", default: false },
    attachments: { type: "string" },
    "no-token": { type: "boolean", default: false },
    twice: { type: "boolean", default: false },
    "bad-signature": { type: "boolean", default: false },
  },
});

if (!values.inquiry || values.text === undefined) {
  fail('Usage: npm run simulate:inbound -- --inquiry <id> --text "…" [--from a@b] [--name N] [--quoted] [--auto-reply] [--attachments a.jpg,b.pdf] [--no-token] [--twice] [--bad-signature]');
}

const supabase = createClient<Database>(url, secretKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: inquiry, error } = await supabase
  .from("inquiries")
  .select("id, reply_token, customer_name, customer_email, subject, message, created_at")
  .eq("id", values.inquiry)
  .maybeSingle();
if (error) fail(`Could not read the inquiry: ${error.message}`);
if (!inquiry) fail("No inquiry with that id.");

// The latest sent reply: what the customer is answering (for --quoted and the threading headers).
const { data: replies } = await supabase
  .from("messages")
  .select("rfc_message_id, content, from_name, sent_at")
  .eq("inquiry_id", inquiry.id)
  .eq("direction", "outbound")
  .eq("status", "sent")
  .order("created_at", { ascending: true });
const latestReply = replies?.at(-1) ?? null;

const fromEmail = values.from ?? inquiry.customer_email;
const fromName = values.name ?? inquiry.customer_name;
const now = new Date().toISOString();
const id = randomUUID();

let text = values.text;
if (values.quoted) {
  const quoted = latestReply?.content ?? inquiry.message;
  const author = latestReply?.from_name ?? "Flowdesk";
  const date = new Date(latestReply?.sent_at ?? inquiry.created_at).toUTCString();
  text += `\n\nOn ${date}, ${author} <onboarding@resend.dev> wrote:\n${quoted
    .split("\n")
    .map((line) => (line ? `> ${line}` : ">"))
    .join("\n")}`;
}

const headers: Record<string, string> = { "Content-Type": "text/plain; charset=UTF-8" };
if (latestReply?.rfc_message_id) {
  headers["In-Reply-To"] = latestReply.rfc_message_id;
  headers["References"] = (replies ?? []).map((r) => r.rfc_message_id).join(" ");
}
if (values["auto-reply"]) headers["Auto-Submitted"] = "auto-replied";

const attachments = (values.attachments ?? "")
  .split(",")
  .map((name) => name.trim())
  .filter(Boolean)
  .map((filename) => ({
    id: randomUUID(),
    filename,
    content_type: "application/octet-stream",
    content_disposition: "attachment",
    content_id: null,
    size: 1024,
  }));

const to = values["no-token"] ? `support@${inboundDomain}` : `reply+${inquiry.reply_token}@${inboundDomain}`;
const subject = /^re:/i.test(inquiry.subject) ? inquiry.subject : `Re: ${inquiry.subject}`;

const event = {
  type: "email.received",
  created_at: now,
  data: {
    email_id: `sim_${id}`,
    created_at: now,
    from: `${fromName} <${fromEmail}>`,
    to: [to],
    cc: [],
    bcc: [],
    received_for: [to],
    message_id: `<sim-${id}@simulated.invalid>`,
    subject,
    attachments,
    // Read by the pipeline instead of Resend's received-email API, in development only.
    simulated: { text, html: null, headers, attachments: attachments.map(({ filename }) => ({ filename })) },
  },
};

const body = JSON.stringify(event);

// Svix-style signature, as Resend sends it: v1,<base64 HMAC-SHA256 of "{id}.{timestamp}.{body}">.
function sign(secret: string) {
  const svixId = `msg_${randomUUID()}`;
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const key = Buffer.from(secret.slice("whsec_".length), "base64");
  const signature = createHmac("sha256", key).update(`${svixId}.${timestamp}.${body}`).digest("base64");
  return { "svix-id": svixId, "svix-timestamp": timestamp, "svix-signature": `v1,${signature}` };
}

const signingSecret = values["bad-signature"]
  ? `whsec_${Buffer.from(randomUUID()).toString("base64")}`
  : webhookSecret;

const endpoint = `${appUrl}/api/webhooks/resend/inbound`;
for (let attempt = 1; attempt <= (values.twice ? 2 : 1); attempt++) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", ...sign(signingSecret) },
    body,
  });
  console.log(`Delivery ${attempt}: ${response.status} ${response.statusText} (email_id sim_${id})`);
}

const { data: row } = await supabase
  .from("inbound_emails")
  .select("outcome, reason, message_id")
  .eq("provider_email_id", `sim_${id}`)
  .maybeSingle();
console.log(row ? `Outcome: ${row.outcome}${row.reason ? ` (${row.reason})` : ""}` : "No inbound_emails row was recorded.");
