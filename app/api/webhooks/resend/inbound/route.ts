import { readCapped } from "@/lib/intake/body";
import { handleReceivedEmail, type ReceivedEmailEvent } from "@/lib/inbound/process";
import { getResend } from "@/utils/resend/client";

// Resend inbound webhook (Tech.md §10.2): customer replies to a reply address arrive here as
// `email.received` events. There is no user session; the signature is the authorisation.
//
//   POST /api/webhooks/resend/inbound

const MAX_BODY_BYTES = 1024 * 1024;

const status = (code: number) => new Response(null, { status: code });

export async function POST(request: Request) {
  // 1. Size cap: the declared length first, then a capped read for bodies without one.
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return status(413);
  const bytes = await readCapped(request, MAX_BODY_BYTES);
  if (!bytes) return status(413);
  const payload = new TextDecoder().decode(bytes);

  // 2. Signature (svix headers), with the webhook's signing secret.
  const webhookSecret = process.env.RESEND_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error("[inbound] RESEND_WEBHOOK_SECRET is not set");
    return status(500);
  }
  let event: { type: string; data?: unknown };
  try {
    event = getResend().webhooks.verify({
      payload,
      headers: {
        id: request.headers.get("svix-id") ?? "",
        timestamp: request.headers.get("svix-timestamp") ?? "",
        signature: request.headers.get("svix-signature") ?? "",
      },
      webhookSecret,
    });
  } catch {
    return status(400);
  }

  // 3. Only received emails are handled; other event types are acknowledged and ignored.
  if (event.type !== "email.received") return status(200);
  const data = (event as ReceivedEmailEvent).data;
  if (!data || typeof data.email_id !== "string" || !data.email_id) return status(400);

  // 4. Process. A thrown error answers 500, so Resend retries.
  try {
    await handleReceivedEmail(event as ReceivedEmailEvent);
    return status(200);
  } catch (error) {
    console.error("[inbound] processing failed", {
      emailId: data.email_id,
      error: error instanceof Error ? error.message : "unknown",
    });
    return status(500);
  }
}
