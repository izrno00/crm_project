// Runs the AI runner on demand (dev only, Tech.md §18.7). There is no cron job in development (the
// database can't reach localhost, DB.md §7.5), so this script does what Supabase cron does in
// production: it POSTs to the local runner route with CRON_SECRET. The runner then writes every due
// AI reply or follow-up with Claude and emails it, so EVERY RUN THAT FINDS A DUE JOB COSTS MONEY
// AND SENDS A REAL EMAIL.
//
//   npm run ai:run                                   run whatever is due now
//   npm run ai:run -- --inquiry <id>                 the same, then show that inquiry's AI jobs
//   npm run ai:run -- --inquiry <id> --due-now       first make that inquiry's scheduled jobs due now
//   npm run ai:run -- --watch                        repeat every 30 seconds until Ctrl+C
//
// Options:
//   --inquiry <id>   show this inquiry's AI jobs and messages after each run (otherwise the jobs that
//                    changed in the last 15 minutes are shown)
//   --due-now        needs --inquiry: sets due_at = now on that inquiry's `scheduled` jobs, once,
//                    before the first run (skips the delay, the 48-hour wait or a retry wait)
//   --watch          call the runner every 30 seconds until Ctrl+C
//
// The output shows kinds, statuses, times and codes only, never message text, AI text or
// addresses. Needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY and CRON_SECRET in .env.local. The
// dev server must be running (`npm run dev`).

import { parseArgs } from "node:util";
import { setTimeout as sleep } from "node:timers/promises";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../lib/database.types";

const DEV_PROJECT_REF = "zbpimhaqjuabdzjruxjd";
const WATCH_INTERVAL_MS = 30_000;
/** How long to wait for the runner's work (it runs after the 202 answer) before giving up. */
const SETTLE_TIMEOUT_MS = 150_000;
const POLL_MS = 2_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secretKey = process.env.SUPABASE_SECRET_KEY;
const cronSecret = process.env.CRON_SECRET;
const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

if (!url || !secretKey) fail("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY in .env.local.");
if (!url.includes(DEV_PROJECT_REF)) fail(`Refusing to run: ${url} is not the dev project (${DEV_PROJECT_REF}).`);
if (!cronSecret?.trim()) fail("CRON_SECRET must be set in .env.local.");
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(appUrl)) {
  fail(`Refusing to run: the runner is only called on a local dev server, not ${appUrl}.`);
}

const { values } = parseArgs({
  options: {
    inquiry: { type: "string" },
    "due-now": { type: "boolean", default: false },
    watch: { type: "boolean", default: false },
  },
});

const inquiryId = values.inquiry;
if (inquiryId !== undefined && !UUID.test(inquiryId)) fail("--inquiry must be an inquiry id (a uuid).");
if (values["due-now"] && !inquiryId) {
  fail("Usage: npm run ai:run -- [--inquiry <id> [--due-now]] [--watch]  (--due-now needs --inquiry)");
}

const supabase = createClient<Database>(url, secretKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

type JobRow = Pick<
  Database["public"]["Tables"]["ai_jobs"]["Row"],
  | "id"
  | "inquiry_id"
  | "kind"
  | "status"
  | "due_at"
  | "attempt_count"
  | "cancel_reason"
  | "skip_code"
  | "skip_reason"
  | "error_message"
  | "updated_at"
>;

const JOB_COLUMNS =
  "id, inquiry_id, kind, status, due_at, attempt_count, cancel_reason, skip_code, skip_reason, error_message, updated_at";

if (inquiryId) {
  const { data: inquiry, error } = await supabase.from("inquiries").select("id").eq("id", inquiryId).maybeSingle();
  if (error) fail(`Could not read the inquiry: ${error.message}`);
  if (!inquiry) fail("No inquiry with that id.");
}

if (values["due-now"]) {
  const { data: moved, error } = await supabase
    .from("ai_jobs")
    .update({ due_at: new Date().toISOString() })
    .eq("inquiry_id", inquiryId!)
    .eq("status", "scheduled")
    .select("kind");
  if (error) fail(`Could not make the jobs due: ${error.message}`);
  console.log(
    moved.length
      ? `Made due now: ${moved.map((job) => job.kind).join(", ")}`
      : "No scheduled jobs on this inquiry to make due.",
  );
}

/** Jobs in scope: the inquiry's, or every job (all businesses) for the settle check. */
async function loadJobs(): Promise<JobRow[]> {
  let query = supabase.from("ai_jobs").select(JOB_COLUMNS).order("created_at", { ascending: true });
  if (inquiryId) query = query.eq("inquiry_id", inquiryId);
  else query = query.or(`status.in.(running,sending),and(status.eq.scheduled,due_at.lte.${new Date().toISOString()})`);
  const { data, error } = await query;
  if (error) fail(`Could not read the jobs: ${error.message}`);
  return data;
}

/** True once nothing that was due at `calledAt` is still waiting or being worked on. */
function settled(jobs: JobRow[], calledAt: number): boolean {
  return jobs.every(
    (job) =>
      job.status !== "running" &&
      job.status !== "sending" &&
      !(job.status === "scheduled" && Date.parse(job.due_at) <= calledAt),
  );
}

/** Only the code of a stored error, e.g. "validation_error (403)": the rest can contain an address. */
function errorCode(raw: string | null): string | null {
  if (!raw) return null;
  return raw.match(/^([a-z_]+(?: \(\d+\))?):/)?.[1] ?? "error";
}

const time = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "medium" }) : "-";

async function report() {
  if (inquiryId) {
    const [inquiryRes, jobsRes, messagesRes] = await Promise.all([
      supabase
        .from("inquiries")
        .select("ai_auto_reply, answered_at, read_at, archived_at")
        .eq("id", inquiryId)
        .maybeSingle(),
      supabase.from("ai_jobs").select(JOB_COLUMNS).eq("inquiry_id", inquiryId).order("created_at", { ascending: true }),
      supabase
        .from("messages")
        .select("id, ai_job_id, direction, status, attempt_count, sent_at, created_at, error_message")
        .eq("inquiry_id", inquiryId)
        .order("created_at", { ascending: true }),
    ]);
    const inquiry = inquiryRes.data;
    if (!inquiry) {
      console.log("The inquiry no longer exists.");
      return;
    }
    console.log(
      `Inquiry ${inquiryId}: ai_auto_reply=${inquiry.ai_auto_reply}, ${inquiry.answered_at ? "answered" : "unanswered"}, ` +
        `${inquiry.read_at ? "read" : "unread"}${inquiry.archived_at ? ", archived" : ""}`,
    );
    const jobs = jobsRes.data ?? [];
    const messages = messagesRes.data ?? [];
    if (!jobs.length) console.log("  no AI jobs");
    for (const job of jobs) {
      const message = messages.find((m) => m.ai_job_id === job.id);
      console.log(`  ${describeJob(job)}${message ? `  | message ${message.status}, attempt ${message.attempt_count}${errorCode(message.error_message) ? `, ${errorCode(message.error_message)}` : ""}` : ""}`);
    }
    const others = messages.filter((m) => !m.ai_job_id);
    if (others.length) {
      console.log(
        `  other messages: ${others.map((m) => `${m.direction === "inbound" ? "customer" : "manual"} ${m.status ?? ""}`.trim()).join(", ")}`,
      );
    }
    return;
  }

  const since = new Date(Date.now() - 15 * 60_000).toISOString();
  const { data: jobs } = await supabase
    .from("ai_jobs")
    .select(JOB_COLUMNS)
    .gte("updated_at", since)
    .order("updated_at", { ascending: true });
  if (!jobs?.length) {
    console.log("No AI jobs changed in the last 15 minutes.");
    return;
  }
  console.log("AI jobs changed in the last 15 minutes:");
  for (const job of jobs) console.log(`  inquiry ${job.inquiry_id.slice(0, 8)}  ${describeJob(job)}`);
}

function describeJob(job: JobRow): string {
  const parts = [`${job.kind.padEnd(11)} ${job.status.padEnd(9)}`, `due ${time(job.due_at)}`, `attempts ${job.attempt_count}`];
  if (job.cancel_reason) parts.push(`cancel_reason ${job.cancel_reason}`);
  if (job.skip_code) parts.push(`skip_code ${job.skip_code}`);
  if (job.skip_reason) parts.push(`skip_reason given (${job.skip_reason.length} chars)`);
  const code = errorCode(job.error_message);
  if (code) parts.push(`error ${code}`);
  return parts.join(", ");
}

async function runOnce() {
  const calledAt = Date.now();
  let response: Response;
  try {
    response = await fetch(`${appUrl}/api/cron/ai-jobs`, {
      method: "POST",
      headers: { authorization: `Bearer ${cronSecret}` },
    });
  } catch {
    fail(`Could not reach ${appUrl}. Is the dev server running (npm run dev)?`);
  }
  console.log(`\n[${time(new Date(calledAt).toISOString())}] Runner: ${response.status} ${response.statusText}`);
  if (response.status !== 202) return;

  // The work runs after the 202 answer (`after()`), so wait until nothing due is left in flight.
  await sleep(POLL_MS);
  const deadline = calledAt + SETTLE_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (settled(await loadJobs(), calledAt)) break;
    await sleep(POLL_MS);
  }
  if (Date.now() >= deadline) console.log("The runner is still working; showing the state so far.");
  await report();
}

await runOnce();
while (values.watch) {
  await sleep(WATCH_INTERVAL_MS);
  await runOnce();
}
