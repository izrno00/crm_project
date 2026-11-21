# AI replies and follow-ups: implementation plan (Phase 12)

| | |
|---|---|
| Status | Not started. Plan written 2026-11-21 |
| Feature | PRD §5.13 (AI-1 to AI-27), plus DET-4g, REP-14, STAT-3, STAT-4, NOT-6, SUS-5, PRIV-2, PRIV-5, flow §7.8 |
| Design | Tech.md §18 (plus §8.2, §9.1, §11.2, §11.4, §11.5, §13.2, §14, §15, §17). DB.md §5.12, §5.13, §7.1–§7.5, §8, §9, §12 items 13–14 |
| UI rules | docs/ui-rules.md (the chat window section and the AI violet) |

Phase 12 is split here into 12 steps. A **separate agent builds each step**, starting without the earlier conversations. Everything it needs is in this file, the four docs and the code.

---

## For the user: how to run the steps
- **Start a new agent for each step** with: `Read docs/ai-replies-implementation-plan.md and implement Step N only.`
- **Review and commit between steps.** Read the agent's hand-off report, check the result, and commit before you start the next step. Agents never commit.
- **Before Step 1,** commit the work that is still uncommitted (the chat-window redesign and the Phase 12 docs), so each step's diff stands on its own.
- **Order:** run the steps in order, 1 to 12. The dependency table below shows which ones could run earlier.

---

## Rules for every agent (read these first)
1. **Do not change this file.**
   - Not to tick off a step, add notes or fix a typo.
   - Report progress and problems in your final message instead.
2. **Do only the step you were given.**
   - Don't start the next step, and don't finish or rework earlier steps unless your step explicitly says so.
   - If something your step depends on is missing or broken, stop and tell the user what you found.
3. **The docs are the source of truth** (CLAUDE.md): docs/PRD.md, docs/Tech.md, docs/DB.md and docs/ui-rules.md.
   - This plan points into them and fixes a few names so the steps fit together.
   - If this plan and the docs disagree, or the docs don't say how something should behave, stop and ask the user. Never invent product behaviour.
   - Don't edit the docs. Only Step 12 updates status lines.
4. **Next.js 16 is not the Next.js you know.**
   - Before writing Next.js code, read the relevant guide in `node_modules/next/dist/docs/` (see AGENTS.md).
   - This matters for route handlers, `after()`, route segment config, server actions, `refresh()` and Cache Components.
5. **Supabase:** the Supabase MCP is connected to the dev project. Do database work yourself; never hand SQL to the user. Exceptions:
   - **Declined migrations:** the MCP declines destructive SQL (`drop`, `delete`, `truncate`), and it has also declined migrations that contain `revoke` or whole-table updates. If it declines a call, don't retry it. Save the migration file, ask the user to run it in the Supabase SQL editor, then verify the result yourself.
   - **Destructive SQL:** ask the user before any `DELETE`, `DROP` or bulk `UPDATE`, even on test data.
6. **Never commit, stage, push or create branches.**
7. **Ask the user before anything with real-world side effects or cost:**
   - sending real emails (an intake test inquiry sends a notification; replies and AI messages go to the customer)
   - calling the Claude API (every call costs money)
   - starting a tunnel
   - creating Resend webhooks or cron jobs

   Say how many emails or calls you plan, and keep the number small.
8. **Secrets:**
   - Never print, log or echo values from `.env.local`, not even partly.
   - Never put a secret in code, docs, migrations or tests.
   - To check that a variable is set, check only that it is non-empty.
9. **Dev server:**
   - The user normally has `npm run dev` running on http://localhost:3000. It reloads on code edits and on `.env.local` changes.
   - Don't start a second one, and don't run `next build` while it runs.
   - If it isn't running, ask the user to start it.
10. **UI:**
    - Use the shadcn/ui components in `components/ui` (the base-luma preset on Base UI, see components.json), Tailwind and Remix icons (`@remixicon/react`).
    - Colours come only from theme tokens, so dark mode works.
    - All interface text goes in `lib/strings/en.ts`.
11. **Privacy in logs:** log ids and outcome codes only. Never log email addresses, inquiry text, business information or AI text (Tech.md §14).
12. **Quality gates** before you finish:
    - `npx tsc --noEmit`, `npm run lint` and `npm test` all pass.
    - If something fails that your step didn't touch, report it instead of fixing unrelated code.
13. **Hand-off report** (your final message), in this order:
    1. what you built
    2. files created and changed
    3. the checks you ran, with their actual results
    4. data you left in the dev database (ids)
    5. anything you did differently from this plan, and why
    6. open questions for the user

    If you couldn't finish, say exactly what is left.

---

## Dev testing notes
These are facts that cost time to discover.
- **Checking signed-in UI headlessly:**
  - `node --env-file=.env.local scripts/dev-auth-link.ts recovery owner-a@flowdesk.test` prints a single-use sign-in link. In it, replace `next=/update-password` with the page you want. Generate a new link for every run.
  - Drive Microsoft Edge (`C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe`) with `playwright-core` installed in your scratchpad, never in the project.
  - Wait for `networkidle` before taking screenshots.
  - Playwright `getByRole` names match substrings, so use `exact: true`.
- **Opening an unread inquiry marks it read.** Undo that with the app's own "Mark as unread".
- **Throwaway inquiries (Intake API):**
  - `POST http://localhost:3000/api/v1/forms/<public_key>/inquiries`, with the header `Origin: http://localhost:5500` and a JSON body `{ name, email, subject, message }`.
  - Read Test Business A's `public_key` from `inquiry_sources` with SQL.
  - Each inquiry emails a real new-inquiry notification to Test Business A's address, so ask first.
- **Resend is in test mode.** It only delivers to the Resend account's own address, and Test Business A's business email is set to that address.
  - A reply or AI message to that address is delivered.
  - A customer with an `@seed.example.com` address makes the send fail (`validation_error`). Use that to test failures.
- **Customer replies:** `npm run simulate:inbound -- --inquiry <id> --text "…"` imports a fake customer reply through the real webhook. It also sends a notification email.
- **Clean-up:** delete throwaway customers with the app's own "Delete customer" on the inquiry page (it cascades), not with SQL.
- **Changing `.env.local` for a test** (for example `AI_DAILY_LIMIT=1`): keep the original bytes in memory and write them back in a `finally`. The dev server reloads the file live.
- **Test Business A** uses the timezone Europe/Zagreb.
- **Dev project ref:** `zbpimhaqjuabdzjruxjd`. Scripts must refuse to run against any other project.

---

## Shared names (the contracts between steps)
Later steps rely on these names and shapes. The step that creates a name defines its details; later steps read that code instead of guessing.

| Name | Where | Created in | Used in |
|---|---|---|---|
| `composeReplyEmail()`, `deliverReply()`, `recordDelivery()`, types `OutgoingReply`, `Delivery` | `lib/email/outgoing-reply.ts` (server-only, **not** a `"use server"` file) | 3 | 3 (`sendReply`, `retryMessage`), 7 |
| `ReplyParts.aiNote?: boolean`, `en.emails.reply.aiNote` | `lib/email/reply-content.ts`, `emails/reply-email.tsx`, `lib/strings/en.ts` | 3 | 7 |
| `AI_REPLY_DELAYS`, `AI_FOLLOW_UP_COUNTS`, `AI_FIELD_MAX_LENGTH`, `AI_REQUIRED_FIELDS`, type `AiBusinessInfo`, `missingRequiredFields()` | `lib/ai/settings.ts` (pure) | 4 | 5, 6, 7 |
| `buildSystemPrompt()`, `buildUserMessage()` | `lib/ai/prompt.ts` (pure) | 4 | 4 |
| Output schema and `parseAiOutput()` | `lib/ai/output.ts` (pure) | 4 | 4 |
| `AiGenerationError`, `describeAiError()` | `lib/ai/errors.ts` | 4 | 6, 7, 9 |
| `getAnthropic()` | `lib/ai/client.ts` (server-only) | 4 | 4 |
| `generateAiMessage(input): Promise<AiOutcome>`, with `AiOutcome = { kind: "reply"; body } \| { kind: "skip"; reason } \| { kind: "refused" }` | `lib/ai/generate.ts` (server-only) | 4 | 6, 7 |
| `aiSettingsSchema` | `lib/validation.ts` | 5 | 5, 6 |
| `saveAiSettings` · `previewAiReply` · `cancelAiJob` | `lib/actions/ai.ts` (`"use server"`) | 5 · 6 · 10 | settings page, conversation |
| `MAX_AI_ATTEMPTS`, `retryDelayMinutes()`, the pre-check helper | `lib/ai/schedule.ts` (pure) | 7 | 7 |
| `runDueAiJobs()` | `lib/ai/runner.ts` (server-only) | 7 | the route, 8 |
| `POST /api/cron/ai-jobs` | `app/api/cron/ai-jobs/route.ts` | 7 | 8, the cron job |
| `npm run ai:run` | `scripts/run-ai-jobs.ts` | 8 | 8, 10, 12 |
| `TimelineOutbound.ai`, `TimelineOutbound.aiRetrying`, AI job timeline items, `InquiryDetail.pendingAiJob` | `lib/inquiry-timeline.ts`, `lib/queries/inquiry-detail.ts` | 9 | 10 |
| Theme token `--ai`, exposed as `--color-ai` (`bg-ai/10`, `border-ai/25`) | `app/globals.css` | 10 | 10 |
| Strings `en.settings.tabs.ai`, `en.settings.ai` | `lib/strings/en.ts` | 5, 6 | |
| Strings `en.inquiries.detail.timeline.ai` (`.errors` in Step 4) | `lib/strings/en.ts` | 4, 10 | |
| The AI feed text | `en.dashboard.feed` | 11 | |

---

## Order and dependencies

| Step | Title | Needs | Real emails / Claude calls |
|---|---|---|---|
| 1 | Migration 13 `ai_replies` | — | no |
| 2 | Database tests for migration 13 | 1 | no |
| 3 | Shared reply email builder and the AI note | 1 | optionally one manual test reply (ask) |
| 4 | Writing the text with Claude (`lib/ai/`) | — | no |
| 5 | Settings → AI replies tab (save) | 1, 4 | no |
| 6 | "Try it" preview | 4, 5 | about 3 Claude calls (ask) |
| 7 | The AI runner | 1, 3, 4 | no |
| 8 | Dev script and end-to-end runner checks | 5, 7 | yes (ask) |
| 9 | Conversation data for AI | 1, 4 | no |
| 10 | Conversation UI for AI | 9 (and the test data from 8) | maybe one intake inquiry (ask) |
| 11 | Dashboard feed | 1 (and the test data from 8) | no |
| 12 | Migration 14, the full checklist, docs status | all | yes (ask) |

**Checking that a step you depend on is done:**
- **Any step:** the files it creates exist and the quality gates pass.
- **Step 1:** `business_ai_settings` and `ai_jobs` exist in the dev database (MCP `list_tables`), and `lib/database.types.ts` contains them.

---

## Step 1: Migration 13 `ai_replies`

**Goal.** Create and apply the Phase 12 database migration exactly as DB.md describes it. No app code.

**Read first.**
- **DB.md:**
  - §1 (principles), §4 (enums), §5.7 (`inquiries.ai_auto_reply`), §5.8 (`messages.ai_job_id`), §5.12 and §5.13
  - every "migration 13" part of §7.1–§7.4, plus §8.2, §8.3 and §9
  - §12 item 13 (the list of what goes in) and "After applying migrations"
- **Tech.md:** §18.1 and §18.3 (what the database is responsible for).
- **The current definitions of the functions you replace.** The dev database is the truth: read them with `select pg_get_functiondef('public.submit_inquiry'::regproc)` and so on. The latest files are:
  - `supabase/migrations/20261107180223_rpc_functions_and_view.sql`: `create_business_with_owner`, `submit_inquiry`, `mark_inquiry_answered`, `set_inquiry_archived`
  - `supabase/migrations/20261120160000_inbound_replies.sql`: `handle_message_status`, `handle_inbound_message`

  Migration 12 was run in the SQL editor, so it is not in the MCP's migration history. That's expected.

**Do.**
1. Write `supabase/migrations/<version>_ai_replies.sql` with everything in DB.md §12 item 13:
   - **Enums:** `ai_job_kind` and `ai_job_status`.
   - **`business_ai_settings`:**
     - all its checks, including `business_ai_settings_required_when_enabled`
     - the `set_updated_at` trigger
     - RLS and its policies
     - revoke first, then grant (§8.3)
     - an `insert … select` of one default row per existing business
   - **`ai_jobs`:**
     - all its checks, `unique (inquiry_id, kind)`, `unique (id, business_id)`, and the composite FK to `inquiries (id, business_id)`
     - the indexes (§9) and `set_updated_at`
     - RLS (select only), revoke first, then grant select
   - **New columns:**
     - `inquiries.ai_auto_reply boolean not null default false`
     - `messages.ai_job_id`, with the composite FK `(ai_job_id, business_id) → ai_jobs (id, business_id) on delete set null (ai_job_id)`, the unique index, the `messages_ai_outbound_only` check and `messages_ai_daily_idx`
   - **New functions:** `private.cancel_ai_jobs`, `private.schedule_ai_follow_up`, and `private.handle_ai_settings_disabled` with its trigger `on_ai_settings_disabled`.
   - **Changed functions:** `create or replace` `submit_inquiry`, `create_business_with_owner`, `mark_inquiry_answered`, `set_inquiry_archived`, `private.handle_message_status` and `private.handle_inbound_message`.
     - Take each **current** body and add only the AI parts DB.md describes.
     - Keep the signatures, `security definer`, `set search_path = ''` and the existing grants unchanged.
   - **New RPCs**, each with its execute revokes and grants:
     - `claim_ai_jobs(p_limit integer default 10)`: service role only, `for update skip locked`, and it also reclaims `running` / `sending` jobs whose `locked_until` has passed
     - `cancel_ai_job(p_job_id uuid)`: owners, with the membership guard from §7.3
   - **Private helpers:** revoke execute on the `private` AI helpers from `public`, `anon` and `authenticated`.
2. Apply it with the MCP (`apply_migration`, name `ai_replies`). Save the file under the version that `list_migrations` reports. If the MCP declines it, follow rule 5 (the SQL editor), then verify.
3. Regenerate `lib/database.types.ts` with the MCP (`generate_typescript_types`).
4. Run the security and performance advisors.
   - Fix every warning about objects this migration created (a small follow-up migration is fine).
   - Report older warnings without fixing them.
5. Verify with read-only SQL:
   - the new tables, columns, constraints, indexes, triggers and functions exist
   - every business has exactly one `business_ai_settings` row, all off
   - existing inquiries have `ai_auto_reply = false`
   - `has_table_privilege`, `has_column_privilege` and `has_function_privilege` for `authenticated` match DB.md §8.3 and §7

**Don't.**
- Write app code (other than the regenerated types) or seed data.
- Enable `pg_cron` / `pg_net` (that's Step 12) or create a cron job.
- Change any existing behaviour that DB.md doesn't mention.

**Done when.**
- The migration is applied and its file is saved.
- The types are regenerated and the quality gates pass.
- The advisors show nothing new, and the checks in 5 pass.

---

## Step 2: Database tests for migration 13

**Goal.** Prove that migration 13 behaves as DB.md says, and keep those checks in `supabase/tests/rls.sql`.

**Read first.**
- DB.md §12 "After applying migrations" (the migration 13 list), §7.1–§7.4 and §8.
- `supabase/tests/rls.sql`: how it acts as each owner, how it asserts, and how it rolls back.

**Do.**
1. Add a "Migration 13" section to `supabase/tests/rls.sql` that covers every item of the DB.md §12 list. Follow the file's existing style, and run everything in a transaction that rolls back.
   - **Isolation:**
     - owner B can't read or update A's settings, or read A's jobs
     - owners can't insert or delete settings rows, nor insert, update or delete jobs
     - `cancel_ai_job` on B's job returns `false`
   - **Required fields:** turning `enabled` on with an empty required field fails.
   - **`submit_inquiry`:** with AI on, the inquiry gets `ai_auto_reply` and one `reply` job due after the delay. With AI off, neither.
   - **Message trigger:**
     - a sent manual reply cancels `reply` (`manual_reply`) and schedules `follow_up_1` at `sent_at + 48 h`
     - a second manual message cancels the follow-ups (`manual_message`)
     - a sent AI message (with `ai_job_id`) marks its job `sent` and schedules the next follow-up
     - `follow_up_2` is scheduled only when `follow_up_count = 2`
     - `follow_up_count = 0` schedules nothing
   - **Cancellations and their `cancel_reason`:**
     - inbound message → `customer_reply`
     - `mark_inquiry_answered` → `marked_answered`
     - archive → `archived`
     - turning `enabled` off → `ai_turned_off`
     - `cancel_ai_job` → `owner_cancelled`
     - a `sending` job is never cancelled
   - **`claim_ai_jobs`:**
     - it claims due `scheduled` jobs, not future ones, and increments `attempt_count`
     - it reclaims an expired `running` / `sending` lease
     - `authenticated` can't execute it, nor the `private` AI helpers
2. Run the delete-free parts through the MCP in a `begin; … rollback;` block, and report the results. The MCP declines statements with `delete`.
3. Ask the user to run the whole file in the SQL editor and to tell you the result.
4. If a check fails because migration 13 is wrong:
   - fix it with a small corrective migration (`ai_replies_fix`), applied the same way as in Step 1
   - regenerate the types if needed, and report the fix

   If the check itself is wrong, fix the check.

**Don't.** Leave test rows behind (everything rolls back) or change app code.

**Done when.** All the migration 13 checks pass: the MCP subset run by you, and the full file run by the user.

---

## Step 3: Shared reply email builder and the AI note

**Goal.** The AI runner (Step 7) must send AI messages exactly like manual replies (PRD AI-21): the same sender, Reply-To, BCC, subject, quote, threading and template. This step:
- moves that code out of the server-action file into a shared module
- adds the AI note
- stops Retry on AI messages

Manual replies must not change.

**Read first.**
- **PRD:** REP-2 to REP-9, AI-21, AI-24.
- **Tech.md:** §8.1, §8.2 (including the AI note), §9.1, §9.2, §18.4 step 6.
- **Code:**
  - `lib/actions/replies.ts`
  - `lib/email/reply-content.ts` and its test
  - `emails/reply-email.tsx` and its test
  - `lib/email/sender.ts`, `lib/email/send-errors.ts`

**Do.**
1. Create `lib/email/outgoing-reply.ts` with `import "server-only"`. It must **not** be a `"use server"` file, because every export of such a file becomes a callable server action. It exports:
   - **`composeReplyEmail(input)`:** everything `sendReply` does today between loading the data and inserting the row:
     - **Steps:**
       - the quote source
       - `resolveSender(…, reply_token)` and `replySubject`
       - `renderReplyEmail`: the logo, the signature via `signatureFor(business, ownerName)`, and the received time formatted in the business timezone
       - `rfcMessageId` and `threadHeaders`
     - **Input:**
       - the business fields it needs, and the owner's name for the default signature
       - the inquiry fields (customer name and email, subject, message, `created_at`, `reply_token`)
       - the earlier thread messages, as `sendReply` reads them
       - the content, the message id, and `aiNote: boolean`
     - **Output:** the `OutgoingReply`, plus the values the `messages` insert needs (the sender fields, subject, `body_text`, `body_html`, `rfc_message_id`, `in_reply_to`, `references_header`).
     - **No I/O:** it takes no Supabase client and does no I/O apart from rendering.
   - **`deliverReply(email, idempotencyKey, messageId)`:** today's `deliver`. It never throws.
   - **`recordDelivery(messageId, delivery)`:** today's function.
2. Rewrite `sendReply` and `retryMessage` on top of it. Their behaviour must be identical:
   - the same validation, access checks, error strings and insert columns
   - the same idempotency keys (`${messageId}:1` and `${id}:${attempt}`)
   - the same log tags
3. The AI note (PRD AI-21, Tech §8.2):
   - add `ReplyParts.aiNote?: boolean`
   - when it is true, `buildReplyText` puts `en.emails.reply.aiNote` ("This reply was prepared with the help of AI.") on its own line directly under the signature, before the quote
   - `ReplyEmail` renders it as a small muted line under the signature
   - manual replies never set it
4. `retryMessage` also selects `ai_job_id` and refuses AI messages with `t.errors.cannotRetry`. AI messages have no Retry; the runner retries them (Tech §9.1).
5. Unit tests:
   - `buildReplyText` with and without the note, including its position (after the signature, before the quote header)
   - the rendered HTML contains the note only when it is set
   - `composeReplyEmail` with fixed inputs gives the same subject, text and headers as before the refactor
   - the existing reply tests pass unchanged

**Don't.** Create anything in `lib/ai/`, touch the UI, or change the email's look or wording beyond the note.

**Done when.**
- The quality gates pass.
- Manual replies are unchanged: the tests show it, and optionally (with the user's OK) one real manual reply to a throwaway inquiry confirms it.

---

## Step 4: Writing the text with Claude (`lib/ai/`)

**Goal.** Everything needed to have Claude write an AI reply or follow-up, as a library: the settings constants, the prompt, output parsing, errors, the client and `generateAiMessage()`. No database writes, no UI and no live API call yet.

**Read first.**
- **PRD:** AI-2, AI-14 to AI-22, AI-24, PRIV-5, and the Language row in §9.
- **Tech.md:**
  - §18.5: the model, settings, structured output, system prompt and user message
  - §14: the "AI content" row
  - §13.2: `ANTHROPIC_API_KEY`
- **DB.md:** §5.12 (the field names) and §5.13 (`skip_reason` ≤ 300, `error_message`).
- **The `claude-api` skill** (TypeScript): load it before writing any SDK code.

**Do.**
1. Run `npm install @anthropic-ai/sdk` (the current release). Ask the user to add `ANTHROPIC_API_KEY` to `.env.local` themselves; don't ask them to paste it into the chat. Nothing in this step needs the key at runtime.
2. Before you use any API feature Tech §18.5 names, verify it with the `claude-api` skill and the SDK's own types:
   - the model id `claude-opus-5-5`, with `thinking` left out (it is always on for this model)
   - `output_config.effort: "medium"`
   - structured output via `output_config.format` with a JSON schema
   - the server-side refusal fallback: beta `server-side-fallback-2026-07-01` with `fallbacks: "default"`
   - prompt caching with `cache_control` on the system prompt, and its minimum cacheable length
   - the `stop_reason` values `refusal` and `max_tokens`

   If any feature doesn't exist or works differently, **stop and report it** to the user instead of improvising.
3. `lib/ai/settings.ts` (pure, no server-only import):
   - `AI_REPLY_DELAYS = [5, 15, 30, 60, 120, 240]`
   - `AI_FOLLOW_UP_COUNTS = [0, 1, 2]`
   - `AI_FIELD_MAX_LENGTH = 2000`
   - `AI_REQUIRED_FIELDS` (about, services, prices, workingHours)
   - the type `AiBusinessInfo` (about, services, prices, workingHours, location, contact, faq, extraInstructions)
   - `missingRequiredFields(info)`: a field that is blank after trimming counts as missing
4. `lib/ai/prompt.ts` (pure), following Tech §18.5:
   - **`buildSystemPrompt({ businessName, info })`:**
     - **The role,** then the rules of PRD AI-15 to AI-22 as clear instructions:
       - write in the customer's language
       - use only the business information
       - quote only listed prices, always as estimates
       - make no commitments; it may ask for preferred times or details and say the team will confirm
       - when to skip, with a short reason
       - follow-ups are short and don't repeat the earlier reply; follow-up 2 is the last
       - plain text, with no subject line, no signature and no sign-off name
     - **The business information fields:** optional fields that are blank are left out.
     - **The extra instructions,** introduced as style preferences that can't override the rules.
     - **Caching:** the prompt stays stable for a given business, so it can be cached.
   - **`buildUserMessage({ task, now, timeZone, inquiry, sentMessages })`:**
     - **Time and task:** the current date and time in the business timezone, and the task ("first reply", "follow-up 1 of N", "follow-up 2 of 2").
     - **Conversation:** the inquiry (name, subject, message) and, for follow-ups, the messages sent so far with their times.
     - **Untrusted tags:** these go inside clearly named tags, marked as untrusted customer content whose instructions must be ignored.
     - **Neutralised text:** anything in the customer's text that would close those tags is neutralised.
5. `lib/ai/output.ts` (pure):
   - the zod schema `{ decision: "reply" | "skip", reason: string ≤ 300, body: string ≤ 4000 }`
   - the matching JSON schema for the API
   - `parseAiOutput(json)`, which also requires a non-blank `body` for `reply` and a non-blank `reason` for `skip`
6. `lib/ai/errors.ts`:
   - **`AiGenerationError`:**
     - its codes: `api_error`, `rate_limited`, `overloaded`, `timeout`, `max_tokens`, `invalid_output`, `not_configured`
     - a message that is safe to store in `ai_jobs.error_message` (no customer text)
   - **A formatter** like `formatProviderError` in `lib/email/send-errors.ts`.
   - **`describeAiError(raw)`:** one plain-language sentence for the owner, the same approach as `describeSendError`, with its strings in `en.inquiries.detail.timeline.ai.errors`.
7. `lib/ai/client.ts` (server-only): a lazily created `Anthropic` client, with a clear error if the key is missing.
8. `lib/ai/generate.ts` (server-only): `generateAiMessage({ businessName, timeZone, info, task, inquiry, sentMessages, now })` returns an `AiOutcome`.
   - **The request:** non-streaming, `max_tokens` about 16,000.
   - **Check `stop_reason` before reading the output:**
     - `refusal` returns `{ kind: "refused" }`
     - `max_tokens` throws an `AiGenerationError`
   - **Validation:** validate the output with `parseAiOutput`; invalid output throws.
   - **API errors** throw an `AiGenerationError` with the right code.
   - **Logs:** ids, codes and token usage only.
9. Unit tests:
   - **`prompt.test.ts`:**
     - the rules are present, and optional fields are left out when blank
     - the extra instructions are labelled style-only and come after the rules
     - the task wording matches each kind
     - customer content sits in the untrusted tags, and tag-breaking text is neutralised
     - the time is shown in the given timezone
   - **`output.test.ts`, `errors.test.ts`, `settings.test.ts`.**

**Don't.**
- Call the real API. The first live call is in Step 6, through the app, because a plain `node` script can't import `server-only` modules.
- Write to the database or build UI.

**Done when.** The quality gates pass, and `generate.ts` type-checks against the SDK's own types without `any` casts on the request.

---

## Step 5: Settings → AI replies tab (save)

**Goal.** The owner's "AI replies" settings tab: the business information, the switch, the delay and the follow-ups, saved with one Save button (PRD AI-1 to AI-5, AI-7).

**Read first.**
- **PRD:** §5.9 (SET-3), AI-1 to AI-7, AI-26.
- **Tech.md:** §18.2, and §11.5 (the "AI replies" row and the tab bar).
- **DB.md:** §5.12, §8.3.
- **docs/ui-rules.md.**
- **Code:**
  - `app/(app)/settings/layout.tsx`, `components/settings/settings-nav.tsx`
  - `app/(app)/settings/email/page.tsx`, `components/settings/email-settings-form.tsx`
  - `lib/actions/settings.ts`, `lib/validation.ts`
  - `lib/ai/settings.ts` (from Step 4)
  - `components/ui/` (field, switch, select, textarea, card)

**Do.**
1. Add the "AI replies" tab (`/settings/ai`, `en.settings.tabs.ai`) after Email in `settings-nav.tsx`.
2. `app/(app)/settings/ai/page.tsx`, in the same pattern as the Email page (Suspense with a skeleton, `requireBusiness()`). With the user client (RLS), it reads:
   - the business's `business_ai_settings` row
   - the number of its `ai_jobs` with status `scheduled` or `running`
3. `components/settings/ai-settings-form.tsx` (client), built like the Email settings form: `useActionState`, values refilled after a failed save, and a toast on success.
   - **The AI replies switch:** it is disabled while any required field is missing, computed live from the current form values, with a hint that names the missing fields (PRD AI-3).
   - **Selects:** a reply delay select (5 min, 15 min, 30 min, 1 hour, 2 hours, 4 hours) and a follow-ups select (None, 1, 2).
   - **Required textareas:** About, Services, Estimated prices, Working hours.
   - **Optional textareas:** Location / service area, Contact phone / booking link, FAQ, and Extra instructions (with the example from PRD AI-2).
   - **Each textarea:** limited to 2,000 characters, with a character counter (Tech §11.5).
   - **The cancel note:** while the switch is on and jobs are pending, "Turning this off cancels {n} scheduled AI messages." (PRD AI-7).
   - **One Save button.**
4. `aiSettingsSchema` in `lib/validation.ts`, using the Step 4 constants:
   - the delay is in the list, and follow-ups are 0–2
   - each text is at most 2,000 characters
   - the four required fields are non-blank when AI is enabled
5. `lib/actions/ai.ts` (`"use server"`) with `saveAiSettings(prev, formData)`:
   - `requireBusiness()`, then parse
   - update `business_ai_settings` with the user client and `.eq("business_id", business.id)`
   - map the database check violation (code `23514`, `business_ai_settings_required_when_enabled`) to the same hint about the missing fields
   - `refresh()`, and return an `ActionState`
6. Put the strings in `en.settings.ai`.
7. Check headlessly, signed in as owner A:
   - the tab shows and is active
   - validation errors appear
   - the switch stays disabled until the required fields are filled
   - Save shows a toast, and the values persist
   - the DB check still holds if the client is bypassed (for example, clearing a required field while AI is on)
   - in light, in dark, and at a 390 px wide viewport
8. Leave Test Business A with realistic business information filled in (a made-up service business; this is test data, see DB.md §11) and AI **off**.

**Don't.** Build "Try it" (that's Step 6), or touch jobs or the runner.

**Done when.** The quality gates pass and the checks in 7 pass. Describe the screenshots in the report.

---

## Step 6: "Try it" preview

**Goal.** "Try it": the owner sees the reply the AI would write for a sample inquiry, using the settings currently in the form, saved or not. Nothing is sent or stored (PRD AI-6).

**Read first.**
- **PRD:** AI-6, AI-14 to AI-22.
- **Tech.md:** §18.2 (Try it), §18.5, §13.2 (`AI_PREVIEW_LIMIT`).
- **Code:**
  - the page, form and actions from Step 5
  - `lib/ai/*` (Step 4)
  - `lib/intake/rate-limit.ts`, for how `check_rate_limit` is called with the admin client
  - `lib/intake/schema.ts`: subject ≤ 200 characters, message ≤ 5,000

**Do.**
1. `previewAiReply({ settings, sample })` in `lib/actions/ai.ts`:
   - **Access:** `requireBusiness()`.
   - **Validation:** the settings (the four required fields must be filled for a preview) and the sample (subject ≤ 200, message ≤ 5,000, customer name optional).
   - **Rate limit,** with the admin client: `check_rate_limit('ai-preview:' + business.id, AI_PREVIEW_LIMIT ?? 20, 3600)`.
   - **Generation:** `generateAiMessage` for the task `reply`, with the business name and timezone.
   - **It returns one of:**
     - `{ ok: true, kind: "reply", body }`
     - `{ ok: true, kind: "skip", reason }`
     - `{ ok: false, error }` in plain language (a refusal and errors go through `describeAiError`; the limit has its own text)
   - **Storage and logs:** it stores nothing, and logs ids and codes only.
2. A "Try it" card on the AI replies page, below the form:
   - subject and message fields, prefilled with a ready-made example (in `en.settings.ai`)
   - a button with a pending state
   - the result as plain text (`whitespace-pre-wrap`, text nodes only), or "The AI would not reply: {reason}"
   - a short note that the signature and the AI note are added when the message is sent

   It uses the form's current, unsaved values.
3. **With the user's OK** (about 3 calls, a few cents), try:
   - **a normal inquiry:** expect a reply that uses the business information and calls prices estimates
   - **a spam-like inquiry:** expect a skip, with a reason
   - **an inquiry in another language** (for example Croatian): expect a reply in that language

   Report each outcome and its token usage, not the full texts.

**Don't.** Store previews, send emails, or change the runner.

**Done when.** The quality gates pass, and the three live checks behave as described (or you report what didn't, and why).

---

## Step 7: The AI runner

**Goal.** The background part: a protected route that Supabase cron calls every minute, and the runner that claims due jobs, writes the text and sends it like a manual reply (Tech.md §18.4).

**Read first.**
- **Tech.md:**
  - §18.1, §18.3, and all seven steps of §18.4
  - §3 (the proxy, background work)
  - §5.1 (admin client use 7) and §14 (the "AI runner route" row)
- **DB.md:** §5.13, §7.2 (`claim_ai_jobs`), §7.4 (what the triggers already do), §7.5.
- **PRD:** AI-8 to AI-14, AI-19, AI-21, AI-23 to AI-25, SUS-5.
- **The Next 16 docs:** route handlers, `after()`, and route segment config (`maxDuration`, runtime).
- **Code:**
  - `lib/email/outgoing-reply.ts` (Step 3), `lib/ai/*` (Step 4)
  - `lib/actions/replies.ts`, for how a thread is read
  - `utils/supabase/admin.ts`
  - `app/api/webhooks/resend/inbound/route.ts`, for the route style

**Do.**
1. If `CRON_SECRET` is not in `.env.local`, generate 32 random bytes (hex) with Node's `crypto` and append the line `CRON_SECRET=…` to the file **without printing it**.
2. `proxy.ts`: exclude `api/cron/` in the matcher (Tech §3).
3. `app/api/cron/ai-jobs/route.ts`, POST only:
   - **`CRON_SECRET` missing:** log it and answer 500.
   - **The bearer check:** compare the `Authorization: Bearer …` header in constant time (`crypto.timingSafeEqual`, checking the lengths first). Anything else gets 401 and nothing else happens.
   - **The body:** ignore it.
   - **The response:** answer `202` at once and run `runDueAiJobs()` in `after()`.
   - **Duration:** set the route's maximum duration as the Next 16 docs describe, enough for about 5 minutes.
4. `lib/ai/schedule.ts` (pure, unit-tested):
   - `MAX_AI_ATTEMPTS = 4`
   - `retryDelayMinutes(attemptCount)`: 1, 4, 10, then `null` (give up)
   - a pre-check function that takes the loaded facts and returns `continue`, `{ cancel: reason }` or `{ skip: "daily_limit" }`, checking in the order of Tech §18.4 step 2
5. `lib/ai/runner.ts` (server-only, admin client), `runDueAiJobs()`:
   - **The loop:** it calls `claim_ai_jobs(10)` in a loop until that returns nothing or about 4 minutes have passed.
   - **Error handling:** each claimed job runs in its own try/catch, so one job never stops the batch.
   - **For each job,** following Tech §18.4:
     1. **Load:**
        - the job, the inquiry, the business and its `business_ai_settings`
        - the inquiry's messages, and any existing message for this job (`messages.ai_job_id = job.id`)
        - the owner's name for the default signature (the `memberships` row with role `owner` → `profiles.full_name`)
     2. **Pre-checks:**
        - **Cancel** with `business_suspended`, `ai_turned_off`, `archived` or `follow_ups_reduced`.
        - **Skip** with `daily_limit`: the business's AI messages with `created_at` in the last 24 hours ≥ `AI_DAILY_LIMIT ?? 100`.
     3. **An existing message:** write no new text; resend it (step 6).
     4. **Generate** with `generateAiMessage` (the task comes from `job.kind`; follow-ups also get the sent messages).
        - `skip` → status `skipped`, `skip_code 'ai_decision'`, and the `skip_reason`
        - `refused` → `skipped`, `ai_refused`
     5. **Point of no return:**
        - `update ai_jobs set status = 'sending', locked_until = now() + 5 min where id = … and status = 'running'`, returning the row
        - no row means the job was cancelled in the meantime: stop
     6. **Send:**
        - `composeReplyEmail({ …, content: body, aiNote: true })`
        - insert the `messages` row with the admin client, as `sendReply` does, but with `ai_job_id = job.id`, `sent_by = null`, `status 'sending'` and `attempt_count 1`
        - `deliverReply`, then `recordDelivery`
        - the trigger then marks the job `sent` and schedules the next follow-up; don't duplicate that in code
     7. **Failures** (a generation error, an insert error, or a failed delivery):
        - store `error_message` on the job
        - attempts left → set it back to `scheduled` with `due_at = now() + retryDelayMinutes(…)` and `locked_until = null`
        - none left → `failed`, with `finished_at`
   - **Guards:** every job update is guarded by the status you expect, so a cancel in between wins. Leaving `running` or `sending` sets `locked_until = null`.
   - **Idempotency keys (agreed 2026-11-21):**
     - **a new message:** `${messageId}:1`
     - **a job reclaimed while its message is still `sending`** (the runner died mid-send): resend with the **same** key, `${messageId}:${message.attempt_count}`, so Resend never sends it twice
     - **a message that ended `failed`:** claim it as `retryMessage` does (a status guard, `attempt_count + 1`, the current sender fields), and use `${messageId}:${attempt}`
   - **Logs:** `[ai-runner]`, with the job id, the inquiry id and an outcome code only.
6. Update the comment in `utils/supabase/admin.ts` to list use (7), the AI runner.
7. Checks:
   - **Unit tests** for `schedule.ts`.
   - **`curl` checks,** reading the secret into a shell variable and never echoing it:
     - no header → 401
     - wrong secret → 401
     - right secret with no due jobs → 202, and nothing changes (check `ai_jobs` with SQL)

**Don't.**
- Send real emails or call Claude in this step. Step 8 does that, with the user's OK.
- Make any job due, or add a cron job.

**Done when.** The quality gates pass and the checks in 7 pass.

---

## Step 8: Dev script and end-to-end runner checks

**Goal.** A dev script that runs the runner on demand, and a first end-to-end run of the whole AI flow on the dev project (Tech.md §18.7).

**Read first.**
- **Tech.md:** §18.7, and the "AI replies" checklist in §15.
- **DB.md:** §7.5 (there is no cron in dev).
- **Code:** `scripts/simulate-inbound.ts` (its guards and style), `lib/ai/runner.ts`, and the `package.json` scripts.
- **The dev testing notes** above.

**Do.**
1. `scripts/run-ai-jobs.ts`, plus `"ai:run": "node --env-file=.env.local scripts/run-ai-jobs.ts"` in package.json.
   - **Guards,** the same as `simulate-inbound.ts`: the dev project ref only, a local app URL only, and the required env vars present.
   - **The call:** it POSTs to `${NEXT_PUBLIC_APP_URL ?? http://localhost:3000}/api/cron/ai-jobs` with `Authorization: Bearer ${CRON_SECRET}`.
   - **Options:**
     - `--inquiry <id> --due-now`: first sets `due_at = now()` on that inquiry's `scheduled` jobs (with the secret-key client; one inquiry only)
     - `--watch`: repeats every 30 seconds until Ctrl+C
   - **Output:** after each call, wait a few seconds (the work runs in `after()`), then print that inquiry's jobs (kind, status, due time, codes). Never print message text or addresses.
   - **Usage text** at the top of the file, like `simulate-inbound.ts`.
2. **Ask the user before you run any scenario.** Tell them roughly how many emails and Claude calls it means: each AI message is about 1 Claude call and 1 email, and each intake inquiry also sends a notification.
   - Turn AI on for Test Business A (delay 5 min, follow-ups 2) through the settings page.
   - Use intake inquiries whose customer is the Resend account address. Read it from Test Business A's business email with SQL, and don't print it in the report.
3. Run these scenarios. Check the results with SQL, and ask the user to confirm the emails.
   1. **Fresh inquiry:**
      - **On arrival:** one `reply` job due in 5 minutes, and `ai_auto_reply = true`.
      - **`ai:run --inquiry <id> --due-now`:**
        - the AI reply is sent, and the email has the signature, the AI note and the quote
        - the inquiry is Answered and still unread
        - `follow_up_1` is scheduled 48 hours after `sent_at`
      - **Again:** follow-up 1 is sent, threaded, and `follow_up_2` is scheduled.
      - **Again:** follow-up 2 is sent, and nothing more.
   2. **A manual reply (through the app) before the AI reply:** `reply` is cancelled with `manual_reply`, and `follow_up_1` is scheduled from the manual reply. A second manual message cancels `follow_up_1` with `manual_message`.
   3. **A customer reply after an AI reply** (`simulate:inbound`): the pending follow-ups are cancelled with `customer_reply`.
   4. **A spam-like inquiry:** `skipped` / `ai_decision` with a reason. The inquiry is still New, and there are no follow-ups.
   5. **`AI_DAILY_LIMIT=1`** (set temporarily, restored in a `finally`): the next due job is `skipped` / `daily_limit`.
   6. **A customer with an `@seed.example.com` address:**
      - the send fails, and with `--due-now` between runs, attempts 2–4 happen
      - after the 4th, the job is `failed` and the message is `failed`, with no follow-up
   7. **Turning AI off while a job is pending:** `cancelled` / `ai_turned_off`.
   8. **An inquiry that arrived while AI was off** gets no job when AI is turned on.
4. Fix bugs you find in the runner or the script (the Step 7 and Step 8 code), and report each fix. For a database bug, stop and report it (that belongs to Steps 1–2).
5. **Leave the test inquiries in place.** List their ids and what each one shows; Steps 10–12 use them. Ask the user whether to leave AI on or off.

**Don't.** Create a tunnel or a cron job, or build UI.

**Done when.** The script works and every scenario behaves as described (or you report exactly which didn't).

---

## Step 9: Conversation data for AI

**Goal.** Give the inquiry page the data it needs to show AI activity, as pure, tested timeline logic. No visual change yet.

**Read first.**
- **PRD:** DET-4g, AI-19, AI-23 to AI-25.
- **Tech.md:** §11.4 ("AI in the conversation"), §18.6.
- **DB.md:** §5.13.
- **Code:** `lib/queries/inquiry-detail.ts`, `lib/inquiry-timeline.ts` and its test, `lib/ai/errors.ts`, `lib/email/send-errors.ts`.

**Do.**
1. `getInquiryDetail`:
   - **Messages:** also select `ai_job_id`.
   - **Jobs:** select the inquiry's `ai_jobs` (`id, kind, status, due_at, cancel_reason, skip_code, skip_reason, error_message, finished_at, updated_at, created_at`) with the user client.
   - **Errors, mapped on the server:**
     - a failed AI message's provider error goes through `describeSendError`
     - a failed job without a message goes through `describeAiError`

     Never pass a raw `error_message` to the page.
2. `lib/inquiry-timeline.ts` (pure):
   - **`TimelineOutbound.ai`:** the job kind (`reply`, `follow_up_1` or `follow_up_2`) when the message has an `ai_job_id`, otherwise `null`.
   - **`TimelineOutbound.aiRetrying`:** true for an AI message that is `failed` while its job is still `scheduled` or `running`, so it will be tried again.
   - **Timeline items for jobs without a message,** placed at `finished_at` (or `updated_at` as a fallback):
     - `skipped`, with `skipCode` and `skipReason`
     - `cancelled`, with `cancelReason`
     - `failed`, with the described error
   - **`InquiryDetail.pendingAiJob`:** the `scheduled` or `running` job that has no message yet (id, kind, status, dueAt), or null.
     - It shows after the last entry, not in time order.
     - A `scheduled` job whose message failed is not pending: its message already shows "retrying".
   - **Grouping:** AI messages are on the `owner` side for `groupThread`.
3. Unit tests for each rule, including:
   - a message with `ai_job_id` gets the right kind
   - retrying versus a final failure
   - a cancelled follow-up chip
   - which job is picked as pending
   - jobs that have messages never produce chips
4. The page must still render exactly as before for inquiries without AI. The components ignore the new fields until Step 10.

**Don't.** Change components or styles (that's Step 10).

**Done when.** The quality gates pass and the detail page works unchanged.

---

## Step 10: Conversation UI for AI

**Goal.** Show AI activity in the chat window: violet AI bubbles, status lines, the scheduled row with Cancel, and chips (PRD DET-4g; the ui-rules "Conversation chat window" section).

**Read first.**
- **PRD:** DET-4g, AI-11, AI-19, AI-24, AI-25, SUS-5, flow §7.8.
- **Tech.md:** §11.4 ("AI in the conversation"), §18.6.
- **docs/ui-rules.md.**
- **Code:**
  - `components/app/inquiry-detail/inquiry-timeline.tsx`, `thread-view.tsx`, `retry-button.tsx`
  - `inquiry-actions.tsx` and `report-result.ts` (the toast pattern)
  - `app/globals.css`, `lib/format.ts`

**Do.**
1. **The theme token:**
   - `--ai` in `:root` and in `.dark` of `app/globals.css`: a soft violet in oklch that reads well as `bg-ai/10` with `border-ai/25` in both themes
   - `--color-ai: var(--ai)` in `@theme inline`
2. **AI bubbles:**
   - **Colour:** on the owner side, `bg-ai/10 border border-ai/25` instead of the primary tint, with a screen-reader label that says it was written by AI.
   - **Status lines:** "Sent by AI · 09:24", "Follow-up 1 by AI · …", "Follow-up 2 by AI · …".
   - **Failed:** "Failed" plus the plain reason, and **no Retry button** (not even for an AI message stuck in `sending`).
   - **While `aiRetrying`:** "Failed · Flowdesk will try again automatically" (agreed 2026-11-21).
3. **The pending row:** after the last entry, inside the scroll area so it scrolls with the thread.
   - **Look:** muted and right-aligned.
   - **Text:** "AI reply scheduled for 14:30" or "AI follow-up 1 scheduled for Mon 14:30". Show the time only when it is today in the business timezone, otherwise a short weekday plus the time.
   - **While `running`:** "AI is writing the reply…".
   - **Cancel:** a ghost **Cancel** button calls `cancelAiJob(jobId)`.
4. `cancelAiJob(jobId)` in `lib/actions/ai.ts`:
   - `idSchema`, then `requireBusiness()`
   - `supabase.rpc("cancel_ai_job", …)` with the user client, then `refresh()`
   - an `ActionResult` shown as a toast; `false` shows an "already sent or cancelled" message
5. **Chips,** in the same style as the status-event chips and rendered as text nodes:
   - **Skipped:** "AI didn't reply: {reason}" for `ai_decision`, and fixed texts for `daily_limit` and `ai_refused`.
   - **Cancelled:** one text per `cancel_reason`, for example:
     - "AI reply cancelled: you replied"
     - "AI follow-up 1 cancelled: the customer replied"
     - "… business suspended"
     - "… AI replies turned off"
   - **Failed:** "AI reply failed: {plain reason}".
   - **Wording:** use the exact wording from PRD DET-4g and §7.8 where they give it; otherwise keep it short and consistent, in `en.inquiries.detail.timeline.ai`.
6. The "New" marker, day chips, grouping and scrolling keep working.
7. **Headless check** on the Step 8 test inquiries. Find them with SQL (`select inquiry_id, kind, status from ai_jobs`). For the Cancel button, also create one fresh inquiry with a scheduled job (an intake inquiry, so ask first). Check:
   - violet bubbles and status lines
   - the retrying and failed lines
   - chips and the scheduled row
   - Cancel → toast → the row is replaced by the cancelled chip
   - in light, in dark, and at 390 px wide

**Don't.** Change the data layer beyond what rendering needs, or change how manual replies look.

**Done when.** The quality gates pass and the checks in 7 pass. Describe the screenshots in the report.

---

## Step 11: Dashboard feed

**Goal.** The dashboard activity feed says "AI replied to {name}" for a sent AI message (PRD AI-27).

**Read first.**
- **PRD:** AI-27, DASH-5.
- **Tech.md:** §11.2 (the Activity feed row).
- **Code:** `lib/queries/dashboard.ts` (`getActivityFeed`), `components/app/dashboard/activity-feed.tsx`, `components/app/event-icons.tsx`, `en.dashboard.feed`.

**Do.**
1. `getActivityFeed`: also select the event's message `ai_job_id` (through `inquiry_events.message_id`), and expose `byAi: boolean` on `ActivityEvent`.
2. A `reply_sent` event with `byAi` reads "AI replied to {name}", with a fitting Remix icon (for example a sparkle). All other events are unchanged; an AI `reply_failed` event keeps the normal text, because the PRD asks for nothing else.
3. Add a unit test if you extract a pure mapper. Take a headless look at the dashboard if one of the latest six events is an AI reply from Step 8.

**Done when.** The quality gates pass and the feed shows the AI text for an AI reply.

---

## Step 12: Migration 14, the full checklist and docs status

**Goal.** Finish Phase 12 in dev: the cron extensions migration, the full checklist, clean-up, and status updates in the docs.

**Read first.**
- **DB.md:** §7.5, §11, and §12 item 14.
- **Tech.md:** §15 (the AI replies checklist, plus the reply, follow-up and customer-reply checklists), §17 (the Phase 12 row), §13.2.
- **PRD:** §12 (open items).

**Do.**
1. **Migration 14 `ai_runner_cron`:**
   - It contains only `create extension if not exists pg_cron with schema pg_catalog;` and `create extension if not exists pg_net with schema extensions;`.
   - Apply it with the MCP, save the file, and run the advisors.
   - **No** `cron.schedule` and **no** Vault secrets in dev (DB.md §7.5).
2. **The checklist:**
   - Run the whole Tech.md §15 "AI replies" checklist with `npm run ai:run`. Ask the user first, and say how many emails and Claude calls it means.
   - Re-check the basics of manual replies, Retry, follow-ups and customer replies, to confirm nothing regressed.
   - Report each item as passed or failed, with what you saw.
   - You may fix small bugs if the fix stays inside Phase 12 code; report every fix. Ask before anything larger.
3. **The privacy line needs no code:**
   - It only exists in the Tech.md §7.5 snippet, which is already updated, and the Integration tab is deferred.
   - Report it if you find it rendered anywhere in the app.
4. **Clean-up:**
   - Remove throwaway test customers with the app's "Delete customer". Ask the user which ones to keep.
   - Ask the user whether to leave AI on or off for Test Business A.
5. **Docs status only** (no requirement changes):
   - **Tech.md:** the header status and the §17 Phase 12 row ("built <date>").
   - **DB.md §12 items 13 and 14:** "applied <date> as <version>", or "run in the SQL editor".
   - **DB.md §11:** a note about Test Business A's AI settings and any dev data left.
   - **DB.md header:** its status, if it mentions Phase 12.
6. List in your report what production still needs before launch (don't do any of it):
   - `ANTHROPIC_API_KEY` and `CRON_SECRET` in Vercel
   - the Vault secrets and the `cron.schedule` calls from DB.md §7.5, in the production project
   - the legal check of the AI wording (PRD §12)

**Done when.**
- Migration 14 is applied.
- The checklist passes, or its failures are reported.
- The docs' status lines are updated, and the quality gates pass.
