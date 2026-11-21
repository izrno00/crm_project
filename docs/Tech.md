# Flowdesk: Architecture and Technical Implementation

| | |
|---|---|
| Audience | Developers working on Flowdesk |
| Related | [PRD.md](PRD.md) (what and why), [DB.md](DB.md) (database schema, RLS, functions) |
| Status | MVP Phases 0–7 built. Phases 10–11 (ongoing conversations: follow-ups and customer replies) built 2026-11-20, including Phase 11's real end-to-end test through a tunnel (§10.5). Phase 12 (AI replies and follow-ups, §18) agreed 2026-11-20 and built in dev 2026-11-21 (migrations 13–14 applied, AI checklist passed); its production setup (env vars, the cron job and Vault secrets) is done before launch. Phase 13 (public landing page, §19) agreed and built 2026-11-21 |
| Last updated | 2026-11-21 |

> **Before writing code:** this project uses **Next.js 16**, which differs from older versions. Read the relevant guide in `node_modules/next/dist/docs/` first (see `AGENTS.md`). The guides most relevant here:
> - `01-app/02-guides/authentication-with-cache-components.md`
> - `01-app/01-getting-started/16-proxy.md`
> - `01-app/01-getting-started/15-route-handlers.md`
> - `01-app/01-getting-started/07-mutating-data.md`
> - `01-app/03-api-reference/04-functions/after.md`
> - `01-app/03-api-reference/04-functions/refresh.md`

---

## 1. System overview

Flowdesk is **one Next.js application** on Vercel, backed by **one Supabase project per environment**. All businesses share the same application, database and deployment. Isolation comes from Postgres Row Level Security.

```mermaid
flowchart LR
    subgraph Sites["Business websites (any technology)"]
        F[Contact form]
    end
    subgraph App["Flowdesk (Next.js 16 on Vercel)"]
        API["Intake API<br/>/api/v1/forms/:formKey/inquiries"]
        UI["CRM app<br/>dashboard · inquiries · settings · admin"]
        WH["Inbound webhook<br/>/api/webhooks/resend/inbound"]
    end
    DB[("Supabase<br/>Postgres + Auth + Storage")]
    RS[Resend]
    Owner((Business owner))
    Cust((Customer))

    F -- "POST inquiry" --> API
    API -- "submit_inquiry (service role)" --> DB
    API -- "new-inquiry notification" --> RS
    Owner -- "browser" --> UI
    UI -- "queries under RLS" --> DB
    UI -- "send reply / follow-up" --> RS
    RS -- "reply email (Reply-To: reply+token@…)" --> Cust
    Cust -- "answers by email" --> RS
    RS -- "email.received (signed)" --> WH
    WH -- "fetch body (full-access key)" --> RS
    WH -- "import as inbound message (service role)" --> DB
    WH -- "customer-replied notification" --> RS
    RS -- "notification emails" --> Owner
    CRON["pg_cron (every minute)"] -. "POST /api/cron/ai-jobs (Phase 12)" .-> AIR
    AIR["AI runner<br/>/api/cron/ai-jobs"] -- "claim due jobs, write messages (service role)" --> DB
    AIR -- "write reply text" --> AN[Anthropic API]
    AIR -- "send AI reply / follow-up" --> RS
```

Phase 12 adds the dotted path: a Supabase cron job pokes the AI runner once a minute; the runner writes due AI replies and follow-ups with Claude and sends them like manual replies (§18).

The system has two independent parts:
- **Business websites.** Their own design, technology and hosting. They only need to send an HTTP POST to the intake API with a form key.
- **Flowdesk.** It receives the inquiry, finds the source and business from the form key, stores the inquiry, and makes it available in that business's dashboard. Replies go out through Resend with the inquiry's reply address as Reply-To. Customer answers to that address come back through Resend's receiving webhook and are imported into the inquiry (§10).

---

## 2. Technology stack

### 2.1 Already installed and configured

| Area | Package / tool | Version | Notes |
|---|---|---|---|
| Framework | `next` | 16.4.5 | App Router. `next.config.ts` enables `cacheComponents: true`, `partialPrefetching: true`, `experimental.agentFeedback`, and the Tailwind Turbopack loader for `*.css` |
| UI runtime | `react`, `react-dom` | 19.3.0 | |
| Language | TypeScript | ^5 | `strict: true`, path alias `@/*` → project root |
| Styling | `tailwindcss` v4, `@tailwindcss/turbopack`, `tw-animate-css` | ^4 | Config lives in CSS (`app/globals.css`); there is no `tailwind.config` file |
| Components | `shadcn` (CLI, dev dep) | ^4.23 | `components.json`: style **`base-luma`**, base color **`mist`**, CSS variables, RSC, icon library **Remix Icon**, menu color inverted, menu accent bold |
| Primitives | `@base-ui/react` | ^1.9 | The shadcn preset builds on Base UI (not Radix). Example: `components/ui/button.tsx` |
| Icons | `@remixicon/react` | ^4.9 | |
| Class utilities | `class-variance-authority`, `cn` | | `cn` is shadcn's compiled replacement for clsx + tailwind-merge (`lib/utils.ts` re-exports it) |
| Fonts | `next/font/google` | | Noto Sans only → `--font-sans` (set in `app/layout.tsx`). `--font-heading` and `--font-mono` both point to it in `app/globals.css`, so every `font-heading` / `font-mono` utility renders Noto Sans |
| Supabase | `@supabase/ssr` ^0.12, `@supabase/supabase-js` ^2.119 | | Browser, server and proxy clients in `utils/supabase/` |
| Email | `resend` | ^6.37 | `utils/resend/client.ts`: lazy client plus a `sendEmail()` wrapper. The SDK supports `headers`, `bcc`, `replyTo`, `react` templates, `idempotencyKey`, and receiving (inbound) emails |
| Safety | `server-only` | | Marks server-only modules |
| Lint | ESLint 9 flat config | | `eslint-config-next` core-web-vitals + TypeScript |

**Developer tooling already set up:**
- `.mcp.json`:
  - **Supabase MCP**, bound to the dev project `zbpimhaqjuabdzjruxjd`
  - **shadcn MCP**, used to look up and add components (see `docs/ui-rules.md`)
- Agent skills in `.agents/skills/`: `supabase` and `supabase-postgres-best-practices`.

### 2.2 To add

| Package / tool | Type | Why |
|---|---|---|
| `supabase` (CLI) | dev dep | Migrations in `supabase/migrations`, `db push`, type generation |
| `zod` (v4) | dep | Validation for the intake API, server actions and search params. Schemas are shared by client and server |
| `@react-email/components` | dep | Reply and notification email templates as React components |
| `next-themes` | dep | Light/dark toggle (class strategy, matching `@custom-variant dark` in `globals.css`) |
| `vitest` | dev dep | Unit tests for pure logic (validation, origin matching, reply content, formatting) |
| `html-to-text`, `@types/html-to-text` | dep, dev dep | Phase 11: converts HTML-only customer replies to plain text on the server (§10.4). Today it is only a transitive dependency of React Email, so it is added directly |
| `@anthropic-ai/sdk` | dep | Phase 12: the official Anthropic TypeScript SDK, used only in `lib/ai/` (server-only) to write AI replies and follow-ups (§18.5) |
| shadcn components | via CLI/MCP | `sidebar`, `card`, `table`, `badge`, `input`, `textarea`, `label`, `field`, `select`, `tabs`, `dialog`, `alert-dialog`, `dropdown-menu`, `avatar`, `separator`, `skeleton`, `sonner`, `chart` (brings Recharts), `pagination`, `tooltip`, `breadcrumb`, `empty`, `spinner`. Check availability with the shadcn MCP first |

### 2.3 External services

| Service | Used for | Environments |
|---|---|---|
| **Vercel** | Hosting, preview deployments, logs | Preview → dev DB; Production → prod DB |
| **Supabase** | Postgres, Auth (email/password, invites), Storage (logos) | Dev: `zbpimhaqjuabdzjruxjd`. Prod: new project before launch |
| **Resend** | Reply emails, notifications, Supabase Auth emails via SMTP, and **receiving** customer replies (inbound address + `email.received` webhook) | One account. Per environment: a send-only API key, and a full-access key used only to read received emails |
| **Anthropic** (Phase 12) | Writing AI replies and follow-ups with **Claude Opus 5.5** (`claude-opus-5-5`) | One Flowdesk account; one API key per environment (`ANTHROPIC_API_KEY`). Flowdesk pays for every business's AI messages |
| **Supabase `pg_cron` + `pg_net`** (Phase 12) | Calls the AI runner route every minute (DB.md §7.5) | Production (and a tunnel test in dev); dev otherwise uses a script (§18.7) |

---

## 3. Next.js 16 conventions used in this project

| Topic | Rule |
|---|---|
| **Proxy** | `proxy.ts` (the Next 16 name for middleware) only **refreshes the Supabase session** and does **optimistic redirects** (no session → `/login`). It never does database lookups or real authorization. Its matcher excludes static assets, **`/api/v1/`**, **`/api/webhooks/`** and (Phase 12) **`/api/cron/`**, so the public intake, the Resend webhook and the AI runner stay fast and are never redirected to `/login`. |
| **Cache Components** | With `cacheComponents: true`, reading `cookies()`/`headers()` outside `<Suspense>` is a build error. Any component that reads the session sits **inside a `<Suspense>` boundary**. Static chrome (sidebar frame, headings) renders into the static shell; user data streams in. Never `await` the session at the top level of a layout. Push it into a child component behind a boundary. |
| **Escape hatch** | While building a route, `export const instant = false` may be used temporarily to let it block on the server. Remove it once the route follows the Suspense pattern. |
| **Data Access Layer (DAL)** | All session and membership reads go through `lib/dal.ts` (`server-only`). Pages, server actions and route handlers call the DAL; they never read cookies or query memberships directly. |
| **Caching tenant data** | **No server-side caching of tenant data** in the MVP (no `use cache` on inquiry, customer or message queries). This avoids cross-tenant cache mistakes; RLS queries are fast enough. The DAL uses React `cache()` for per-request de-duplication. `use cache: private` may later wrap the identity lookup only, to make navigations instant, but never the suspension check. |
| **Cache keys** | If `use cache` is ever used, keys and tags contain only stable ids, never emails or other personal data (keys are stored in plain text). |
| **Mutations** | Server Actions (`'use server'`) in `lib/actions/*`. Each one: (1) calls the DAL, (2) validates input with zod, (3) performs the write, (4) calls `refresh()` from `next/cache` so the client router shows fresh data, (5) returns `{ ok: true } \| { ok: false, error }`. Forms use `useActionState` for pending and error states. |
| **Background work** | `after()` from `next/server` for work that must not delay the response: the new-inquiry, customer-replied and misdirected-reply notification emails, and (Phase 12) the AI runner's work after it has answered the cron call. Work that must happen **at a set time** (AI replies and follow-ups) is triggered by Supabase `pg_cron` calling a route every minute (§18), not by timers in the app. |
| **Route props** | Use the global `PageProps<'/route'>` / `LayoutProps<'/route'>` helpers (already used in `app/layout.tsx`). `params` and `searchParams` are Promises. |
| **Prefetching** | `partialPrefetching` is on. Links to `/inquiries/[id]` from lists may use `prefetch={true}` where instant opening is worth one server call per link. |

---

## 4. Project structure (target)

```
app/
  layout.tsx                         Root: fonts, ThemeProvider, Toaster, metadata ("Flowdesk")
  page.tsx                           Landing page (static, Phase 13, §19)
  privacy/page.tsx, terms/page.tsx   Placeholder legal pages (§19)
  (auth)/
    login/page.tsx
    forgot-password/page.tsx
    update-password/page.tsx         After a recovery link
    accept-invite/page.tsx           After an invite link: set name + password
  auth/confirm/route.ts              Exchanges token_hash (invite, recovery, email_change), then redirects
  suspended/page.tsx
  (app)/                             Owner area (sidebar shell)
    layout.tsx
    dashboard/page.tsx
    inquiries/page.tsx
    inquiries/[id]/page.tsx
    automations/page.tsx             AI replies (Phase 12, §18.2)
    settings/layout.tsx              Tab navigation
    settings/page.tsx                Redirects to /settings/business
    settings/business/page.tsx
    settings/email/page.tsx
    settings/integration/page.tsx
    settings/account/page.tsx
  admin/
    layout.tsx                       Guard: requirePlatformAdmin()
    page.tsx                         Business list
    businesses/new/page.tsx
    businesses/[id]/page.tsx
  api/v1/forms/[formKey]/inquiries/route.ts   Public intake (POST, OPTIONS)
  api/webhooks/resend/inbound/route.ts       Resend email.received webhook (POST), Phase 11 (§10.2)
  api/cron/ai-jobs/route.ts          AI runner trigger (POST, bearer CRON_SECRET), Phase 12 (§18.4)
  form-result/page.tsx               Public fallback result page for plain HTML forms (§7.3)
components/
  ui/                                shadcn components (generated, do not hand-edit beyond variants)
  app/                               Owner-area components: app-sidebar, stat-card, inquiry-table,
                                     status-badge, timeline, reply-composer, code-snippet, …
  app/automations/                   AI replies settings form and the "Try it" card (§18.2)
  app/inquiry-detail/thread-view.tsx Client scroll region of the chat window: "New" marker, scroll (Phase 10, redesigned 2026-11-20)
  admin/                             Admin components
  brand/logo.tsx                     Flowdesk logo: SVG mark + wordmark (§19)
  landing/                           Landing page shell, header, sections and footer (§19)
emails/
  reply-email.tsx                    Customer reply template
  new-inquiry-email.tsx              Owner notification template
  customer-reply-email.tsx           "Customer replied" notification (Phase 11)
  misdirected-reply-email.tsx        "Your email didn't reach the customer" notice (Phase 11)
  components/                        Shared email layout
lib/
  dal.ts                             getSession, requireUser, requireBusiness, requirePlatformAdmin
  actions/                           Server actions: auth.ts, inquiries.ts, replies.ts, settings.ts, admin.ts
  intake/                            schema.ts, origin.ts, rate-limit.ts, config.ts, respond.ts
  email/                             sender.ts, reply-content.ts, send-errors.ts, notify.ts, render.ts
  inbound/                           parse.ts (pure: addresses, headers, auto-reply check, plain text,
                                     quote stripping), process.ts (the import pipeline), Phase 11
  ai/                                Phase 12 (§18): client.ts (lazy Anthropic client, server-only),
                                     prompt.ts (pure: system prompt and inputs), generate.ts (the Claude
                                     call), runner.ts (claim, check, write, send, retry), errors.ts
  inquiry-list.ts, inquiry-timeline.ts  Pure list and thread helpers (sort orders, message grouping)
  format.ts                          Date and time formatting in the business timezone
  queries/dashboard.ts               Dashboard reads (stats, chart, recent, needs attention, feed)
  time.ts                            requestTime(): the clock for server components, read only after a request-time API (§3)
  strings/en.ts                      All UI copy (English); ready for i18n later
  validation.ts                      Shared zod schemas (search params, settings forms)
  database.types.ts                  Generated by the Supabase CLI
  utils.ts                           (existing) cn
utils/
  supabase/client.ts                 (existing) browser client
  supabase/server.ts                 (existing) server client (cookies)
  supabase/middleware.ts             (existing, to fix) session refresh for proxy.ts
  supabase/admin.ts                  (new) secret-key client, server-only
  resend/client.ts                   Resend client + sendEmail; getResendFullAccess() for inbound reads (Phase 11)
supabase/
  config.toml
  migrations/                        See DB.md §12
  seed.sql
  seed-conversations.sql             Insert-only demo conversations (Phase 11, DB.md §11)
  seed-demo.sql                      Insert/update-only data for the demo business (Phase 13, DB.md §11)
  tests/rls.sql                      RLS isolation checks
scripts/
  seed-dev-users.ts                  Creates dev auth users through the Admin API
  dev-auth-link.ts                   Prints invite / recovery links without sending email (dev only)
  test-site/serve.ts                 Local test website on port 5500 (HTML + JavaScript forms), `npm run test-site`
  simulate-inbound.ts                Posts a signed, simulated customer reply to the local webhook, `npm run simulate:inbound` (§10.5)
  run-ai-jobs.ts                     Runs due AI jobs against the local server, `npm run ai:run` (Phase 12, §18.7)
  seed-demo-business.ts              Creates the demo business "Sparkle Home Cleaning" and its owner, `npm run seed:demo` (Phase 13, §19.4)
proxy.ts                             (existing) calls the session refresh
docs/                                PRD.md, Tech.md, DB.md, ui-rules.md
```

---

## 5. Data access: Supabase clients and authorization

### 5.1 Clients

| Client | File | Key | RLS | Use for |
|---|---|---|---|---|
| Browser | `utils/supabase/client.ts` | Publishable | Yes | Logo upload to Storage only (direct upload). Everything else goes through the server |
| Server (user) | `utils/supabase/server.ts` | Publishable + user cookies | **Yes** | All owner reads, and owner writes allowed by RLS and grants (settings, `read_at`, deletes, status RPCs) |
| Proxy | `utils/supabase/middleware.ts` | Publishable + request cookies | Yes | Session refresh only |
| **Admin (new)** | `utils/supabase/admin.ts` | **`SUPABASE_SECRET_KEY`** | **Bypassed** | Only: (1) the intake route, (2) the `/admin` area, (3) **message writes** for replies (§9.2), (4) the notification jobs, (5) dev seeding, (6) the **inbound webhook pipeline** (§10.3), which has no signed-in user and is authorised by the webhook signature instead, (7) the **AI runner** (§18.4), authorised by `CRON_SECRET` |

```ts
// utils/supabase/admin.ts
import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

export const createAdminClient = () =>
  createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SECRET_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
```

**Rules for the admin client:**
- Import it only from server-only modules.
- Never pass its results to the client unfiltered.
- Before every admin-client write on behalf of an owner, first **read the target row with the user client**. If RLS hides it, stop.
- Owner-facing values (recipient, sender, business) are derived **on the server** from database rows, never taken from client input.
- Code in `/admin` must never select from `customers`, `inquiries`, `messages` or `inquiry_events` (PRD ADM-7).

### 5.2 Why message writes use the admin client
Owners have no INSERT/UPDATE rights on `messages` (DB.md §8). If they could insert message rows through the public Data API, they could create rows with arbitrary recipients and then trigger a "retry" that sends platform email to anyone. Instead, the reply action:
1. verifies access with an RLS read of the inquiry
2. builds the message entirely on the server
3. writes it with the admin client

The `on_message_status` and `on_inbound_message` triggers keep `answered_at`, `last_activity_at`, `message_count`, read state and the events consistent (DB.md §7.4).

### 5.3 Data Access Layer (`lib/dal.ts`)

```ts
import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect, notFound } from "next/navigation";
import { createClient } from "@/utils/supabase/server";

export const getSession = cache(async () => {
  const supabase = createClient(await cookies());
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return null;
  return { supabase, userId: data.claims.sub, email: data.claims.email as string };
});

export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

// The owner's single business (MVP). Redirects if none or suspended.
export const requireBusiness = cache(async () => {
  const session = await requireUser();
  const { data: m } = await session.supabase
    .from("memberships")
    .select("role, business:businesses(*)")
    .limit(1)
    .maybeSingle();
  if (!m?.business) redirect((await isPlatformAdmin(session)) ? "/admin" : "/login?error=no_business");
  if (m.business.status === "suspended") redirect("/suspended");
  return { ...session, business: m.business, role: m.role };
});

export async function requirePlatformAdmin() {
  const session = await requireUser();
  if (!(await isPlatformAdmin(session))) notFound();
  return session;
}
```

`isPlatformAdmin` reads the caller's own row in `platform_admins` (an RLS policy allows `user_id = auth.uid()`).

**Every server action and route handler calls the DAL itself**, even if the page already did. Never rely on the UI having hidden a button.

### 5.4 Data isolation summary
- Postgres RLS on every table, using `private.active_business_ids()` (DB.md §7.1, §8).
- Column grants stop owners from changing protected fields: sender address, status, everything on inquiries except `read_at` (DB.md §8.3).
- Composite foreign keys make cross-tenant references impossible (DB.md §1).
- Suspended businesses: their tenant data is hidden at the RLS level, and the DAL redirects their owners to `/suspended`.

---

## 6. Authentication and onboarding

### 6.1 Supabase Auth configuration (dashboard, per environment)

| Setting | Value |
|---|---|
| Providers | Email only (password). No OAuth, no magic link |
| **Allow new users to sign up** | **Off**. Accounts are created only by admin invite. The Admin API still works |
| Confirm email | On |
| Password rules | Minimum length **8**, requirements **letters and digits** (zod enforces the same rule in the app) |
| Secure email change | **On**: the old and the new address must both confirm |
| Secure password change | **Off**: the app asks for the current password itself (§6.2) |
| Email link expiry (OTP expiration) | **86400 s (24 hours)**, shared by invite, reset and email change links. The admin can resend an invite |
| Sessions | No timebox or inactivity timeout. A session lasts until the user signs out |
| Bot protection | Supabase built-in rate limits only (no CAPTCHA) |
| Site URL | `NEXT_PUBLIC_APP_URL` |
| Redirect URLs | `http://localhost:3000/**`, `https://*-<team>.vercel.app/**` (dev project), `https://app.<domain>/**` (prod project) |
| SMTP | Resend: host `smtp.resend.com`, port 465, user `resend`, password = a Resend API key limited to sending. Sender `Flowdesk <auth@mail.<domain>>`. Before the domain exists, use Supabase's default mailer, which only delivers to the project team's addresses and is heavily rate-limited |
| Email templates | Flowdesk-branded. Links use the token-hash format below |

Email template links (hosted templates, set per environment):

| Template | Link |
|---|---|
| Invite user | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/accept-invite` |
| Reset password | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/update-password` |
| Change email | `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email_change&next=/settings/account` |

### 6.2 Flows

| Flow | Implementation |
|---|---|
| **Sign in** | Server action → `supabase.auth.signInWithPassword`. Redirect to a validated `next` param (relative paths only) or `/dashboard`. Admins without a business go to `/admin` |
| **Sign out** | Server action → `supabase.auth.signOut({ scope: 'local' })` (this device only) → redirect `/login` |
| **Confirm link** | `app/auth/confirm/route.ts`: `supabase.auth.verifyOtp({ type, token_hash })`, then redirect to `next` (validated as a relative path). If only `?code=` is present (Supabase's default PKCE templates), it uses `exchangeCodeForSession(code)` instead. On error, redirect `/login?error=link_invalid`. After an `email_change` verification, if the change is still waiting for the other address, it redirects with `notice=email_change_partial` |
| **Accept invite** | `/accept-invite` (session already set by the confirm step): form for full name + password → `auth.updateUser({ password, data: { full_name } })` and update `profiles.full_name` → `/dashboard` |
| **Forgot password** | `auth.resetPasswordForEmail(email)`. Always shows "If an account exists, we sent a link" (no account enumeration) |
| **Update password** | `/update-password` → `auth.updateUser({ password })` |
| **Change login email** | Settings → Account → `auth.updateUser({ email })`. With Secure email change on, Supabase sends a link to each address; the change applies after both are confirmed |
| **Change password** | Settings → Account → current password + new password twice. The current password is verified with `signInWithPassword` on a throwaway supabase-js client (`persistSession: false`) so the user's cookies are untouched, then `auth.updateUser({ password })` on the user client |
| **Session refresh** | `proxy.ts` → `utils/supabase/middleware.ts` calls `supabase.auth.getClaims()` on every matched request and writes refreshed cookies |
| **Route protection** | Optimistic: the proxy redirects requests with no session on `/dashboard`, `/inquiries`, `/automations`, `/settings` and `/admin` to `/login?next=…`. Authoritative: the DAL in every page, action and route |

### 6.3 Admin onboarding (`lib/actions/admin.ts` → `createBusiness`)
1. Run `requirePlatformAdmin()` and validate the input with zod (business name, email, website, timezone, owner name, owner email).
2. Generate a unique `slug` from the name. Compute `sender_email = <slug>@<PLATFORM_SENDING_DOMAIN>` (see §9.1 for dev).
3. Call `admin.auth.admin.inviteUserByEmail(ownerEmail, { data: { full_name } })` to get the new user id.
4. Call `admin.rpc('create_business_with_owner', { p_owner_id, …, p_allowed_origins: [origin of website] })` (DB.md §7.2).
5. If step 4 fails, run `admin.auth.admin.deleteUser(userId)` to roll back the invite.
6. If the email already belongs to a user, show an error. Linking an existing user to a second business is a later feature.

**Resend invite:**
- Call `inviteUserByEmail` again for a user who hasn't accepted yet.
- If Supabase refuses, use `auth.admin.generateLink({ type: 'invite', email })` and send that link with Resend.
- Verify this during implementation.

**Future self-registration:** a `/register` page calls `auth.signUp` (with sign-ups enabled), then a server action calls `create_business_with_owner(…, p_status => 'pending')`. The DAL sends `pending` businesses to an "awaiting approval" page. No schema change is needed.

---

## 7. Public intake API

### 7.1 Endpoint

```
POST    {NEXT_PUBLIC_APP_URL}/api/v1/forms/{formKey}/inquiries
OPTIONS {NEXT_PUBLIC_APP_URL}/api/v1/forms/{formKey}/inquiries
```

The form key is in the **path**, so CORS preflight (`OPTIONS`) can check the request origin against that source's `allowed_origins`, and plain HTML forms need only an `action` URL. The route is versioned (`v1`) so the contract can change later without breaking connected websites.

### 7.2 Request

Accepted content types: `application/json`, `application/x-www-form-urlencoded`, `multipart/form-data`. Anything else returns 415.

| Field | Required | Rules |
|---|---|---|
| `name` | yes | Trimmed, 1–200 chars, no control characters |
| `email` | yes | Trimmed, valid email, ≤ 254 chars |
| `subject` | yes | Trimmed, 1–200 chars, **no line breaks** (prevents header injection) |
| `message` | yes | Trimmed, 1–5000 chars |
| `_hp` | no | Honeypot. Must be empty or absent. If filled, the submission is discarded silently |
| `_redirect` | no | Form posts only. An absolute URL whose origin is in `allowed_origins`. Success → `303` to this URL |
| `_error_redirect` | no | Same rule. Error → `303` to this URL with `?error=<code>` |

Unknown fields are ignored. Total body size is limited to **16 KB**.

### 7.3 Processing order (`app/api/v1/forms/[formKey]/inquiries/route.ts`)

| # | Step | Failure |
|---|---|---|
| 1 | Reject if `Content-Length` > 16 KB. Read the body with a 16 KB cap (covers a missing `Content-Length`) | `413 payload_too_large` |
| 2 | Parse the body by content type | `415 unsupported_media_type` / `400 invalid_body` |
| 3 | Look up the source by `formKey` (admin client), joined to the business. Requires `is_active` and business `status = 'active'` | `403 invalid_form_key` (the same code for unknown, inactive and suspended, so nothing is revealed) |
| 4 | Origin check: the `Origin` header, or the origin of `Referer` if `Origin` is missing, must exactly match one of `allowed_origins` | `403 origin_not_allowed` |
| 5 | Rate limit with `check_rate_limit` (DB.md §7.2): per source + IP hash, then per source | `429 rate_limited` + `Retry-After` |
| 6 | Honeypot: if `_hp` is non-empty, return the normal success response and store nothing | — |
| 7 | Validate the fields (zod, `lib/intake/schema.ts`) | `400 validation_failed` + `fields` |
| 8 | `admin.rpc('submit_inquiry', …)`, which creates or updates the customer, inserts the inquiry and logs the `received` event in one transaction | `500 server_error` (logged) |
| 9 | `after(() => notifyNewInquiry(inquiryId))` | Never affects the response |
| 10 | Respond `201` (or `303` in redirect mode, see below) | — |

**Redirect mode** is for plain HTML forms, where the browser expects a page and not JSON. A request is in redirect mode when it carries `_redirect` or `_error_redirect`, or when the browser says it is navigating (`Sec-Fetch-Mode: navigate`), or, if that header is missing, when `Accept` includes `text/html`. A JavaScript `fetch` is never in redirect mode unless it sends one of the two fields.
- **Success:** `303` to `_redirect` if it is valid, otherwise to Flowdesk's own `/form-result?status=success`.
- **Error:** `303` to `_error_redirect?error=<code>` if it is valid, otherwise to `/form-result?status=error&code=<code>` (plus `&fields=email,subject` for validation errors).
- `/form-result` is public. It shows messages chosen by code from `lib/strings/en.ts`, lists field names from a fixed list, never repeats submitted values, and offers a **Go back** button (`history.back()`, so the visitor's text is kept).

Defaults in `lib/intake/config.ts`. The two submission limits can be overridden with environment variables, so development can use looser values:

| Limit | Default (production) | Environment variable |
|---|---|---|
| Per source + IP hash | 5 submissions / 10 minutes | `INTAKE_LIMIT_PER_VISITOR` |
| Per source (all visitors) | 100 submissions / hour | `INTAKE_LIMIT_PER_SITE` |
| Body size | 16 KB | (fixed) |

The **IP hash** is `sha256(IP_HASH_SALT + ip)`. The IP is taken from the first value of `x-forwarded-for` (set by Vercel). The raw IP is never stored.

**About the origin check:**
- Browsers set `Origin` and scripts cannot fake it, so other websites cannot use a business's key from a browser.
- Non-browser clients (curl, servers) can set any `Origin`. Rate limits, validation and the honeypot are the controls for that case.
- Server-side integrations (e.g. a Next.js site posting from its own server) must send an `Origin` header equal to one of their allowed origins.

### 7.4 Responses

```jsonc
// 201 Created (also returned for honeypot hits, so bots can't tell the difference)
{ "ok": true }

// 4xx / 5xx
{
  "ok": false,
  "error": {
    "code": "validation_failed",
    "message": "Some fields are invalid.",
    "fields": { "email": "Enter a valid email address." }
  }
}
```

| Code | HTTP | Meaning |
|---|---|---|
| `invalid_body` | 400 | Body could not be parsed |
| `validation_failed` | 400 | Field errors in `fields` |
| `invalid_form_key` | 403 | Unknown or inactive key, or the business is not active |
| `origin_not_allowed` | 403 | Origin not in the source's allowed list |
| `payload_too_large` | 413 | Body over 16 KB |
| `unsupported_media_type` | 415 | Unsupported content type |
| `rate_limited` | 429 | Too many submissions; see `Retry-After` |
| `server_error` | 500 | Unexpected error (logged) |

**CORS:**
- When the origin is allowed, both `OPTIONS` and `POST` responses include:
  - `Access-Control-Allow-Origin: <origin>`
  - `Vary: Origin`
  - `Access-Control-Allow-Methods: POST, OPTIONS`
  - `Access-Control-Allow-Headers: Content-Type`
  - `Access-Control-Max-Age: 86400`
- When the origin is not allowed, there are no CORS headers, so the browser blocks the response.

### 7.5 Integration snippets (rendered in Settings → Integration, with the real key and URL)

Plain HTML:
```html
<form action="https://APP_URL/api/v1/forms/pk_XXXXXXXX/inquiries" method="POST">
  <label>Name <input name="name" required maxlength="200"></label>
  <label>Email <input name="email" type="email" required maxlength="254"></label>
  <label>Subject <input name="subject" required maxlength="200"></label>
  <label>Message <textarea name="message" required maxlength="5000"></textarea></label>

  <!-- Optional spam trap: leave it hidden and empty -->
  <input name="_hp" tabindex="-1" autocomplete="off" aria-hidden="true"
         style="position:absolute;left:-10000px">

  <input type="hidden" name="_redirect" value="https://YOUR-SITE/thank-you">
  <input type="hidden" name="_error_redirect" value="https://YOUR-SITE/contact-error">

  <p><small>We use your details only to respond to your inquiry. Replies may be
     prepared with the help of AI. See our <a href="https://YOUR-SITE/privacy">privacy policy</a>.</small></p>
  <button type="submit">Send</button>
</form>
```

JavaScript (`fetch`):
```js
const res = await fetch("https://APP_URL/api/v1/forms/pk_XXXXXXXX/inquiries", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ name, email, subject, message, _hp: honeypotValue }),
});
const data = await res.json();
if (!res.ok) {
  // data.error.code, data.error.fields
}
```

---

## 8. Email: sender identity and templates

### 8.1 Sender resolution (`lib/email/sender.ts`)

| Field | Production | Development (no `PLATFORM_SENDING_DOMAIN`) |
|---|---|---|
| From | `"{sender_name}" <{sender_email}>`. `sender_email` defaults to `{slug}@{PLATFORM_SENDING_DOMAIN}`, or an address on the business's `custom_sending_domain` once the admin verifies it in Resend | `"{sender_name}" <{RESEND_FROM_EMAIL}>` (`onboarding@resend.dev`, which only delivers to the Resend account owner's email) |
| Reply-To | The inquiry's **reply address** `reply+{inquiries.reply_token}@{INBOUND_EMAIL_DOMAIN}` (agreed 2026-11-20, PRD REP-4). Fallback when `INBOUND_EMAIL_DOMAIN` is empty: `reply_to_email ?? email` | same. Dev uses Resend's managed `*.resend.app` receiving domain |
| BCC | `email` if `bcc_replies` | same |

`resolveSender(business, env, replyToken?)` returns the reply address when both a token and `env.inboundDomain` are set (`senderEnvFromProcess()` reads `INBOUND_EMAIL_DOMAIN`), and the fallback otherwise. The pure helpers `replyAddress(token, domain)` and `parseReplyToken(address, domain)` build and read the address. `parseReplyToken` accepts only `reply+<32 hex>@<domain>`, case-insensitive, and returns null for anything else. The composer shows no address lines (messenger-style chat window, agreed 2026-11-20), so the Reply-To is never shown. `reply_token` is read on the server only and never sent to the browser.

Until the domain exists, `create_business_with_owner` stores a placeholder `sender_email` (`{slug}@mail.flowdesk.invalid`). After the domain is verified, a one-off SQL update rewrites placeholder addresses.

Platform emails (new-inquiry, customer-replied and misdirected-reply notifications) are sent from `"Flowdesk" <notifications@{PLATFORM_SENDING_DOMAIN}>`, or from `RESEND_FROM_EMAIL` in dev. They have **no** Reply-To pointing at an inbound address, so answering one can never loop back into an inquiry.

### 8.2 Templates (`emails/`)
- **`reply-email.tsx`.** Business logo header (public URL of `logo_path`), or the business name when there is no logo, then the owner's text (line breaks kept), the signature, a divider, and "On {date}, {author} wrote:" with the quoted message. The quote is the customer's **latest message**: their latest imported reply (its `content`, `from_name` or the customer's name, and `received_at`), or the original inquiry when they have not replied (PRD REP-6). The `ReplyParts` shape (`customerName`, `receivedAt`, `original`) is unchanged; `sendReply` passes different values in. No Flowdesk footer: the email carries the business's identity. The plain-text version is built by `buildReplyText()` in `lib/email/reply-content.ts`, not by React Email's converter, so it is exactly what `messages.body_text` stores (kept for support; the app no longer displays it since the chat-window redesign of 2026-11-20). User text is rendered as text nodes and is never injected as raw HTML.
  - **AI messages (Phase 12):** the same template and `buildReplyText()`, with an optional `aiNote` part: one small muted line under the signature, `en.emails.reply.aiNote` = "This reply was prepared with the help of AI." (PRD AI-21). It is always set for AI messages and never for manual ones, in both the HTML and the plain text.
- **`new-inquiry-email.tsx`.** Flowdesk-branded. Customer name, subject, the first 300 characters of the message, the source name, the received time (business timezone) and an "Open in Flowdesk" button linking to `{APP_URL}/inquiries/{id}`.
- **`customer-reply-email.tsx`** (Phase 11). Flowdesk-branded, like the new-inquiry email. The customer's name, the inquiry subject, the first 300 characters of the reply's `content`, the received time (business timezone), an "Open in Flowdesk" button, and a footer saying it can be turned off in Settings → Email. Subject: `{name} replied: {subject}`. Copy under `en.emails.customerReply`.
- **`misdirected-reply-email.tsx`** (Phase 11). Flowdesk-branded. "Your email didn't reach {customer name}": it explains that emails sent from the owner's own inbox to a reply address go to Flowdesk, not to the customer, and asks them to reply in Flowdesk. An "Open in Flowdesk" button. It does not repeat the owner's text. Subject: `Not delivered to {name}: {subject}`. Copy under `en.emails.misdirectedReply`.
- The default signature is `{owner full_name}\n{business name}`, used when `signature` is null.
- Dates come from `lib/format.ts` (`Intl.DateTimeFormat` with the business `timezone`).

### 8.3 `utils/resend/client.ts` changes
The existing `sendEmail()` wrapper should be extended:
- Add `bcc` and `headers` to `SendEmailOptions`. (Templates are rendered to HTML and plain text by `lib/email/render.ts` with `render()` from `@react-email/components`, so no `react` option is needed.)
- Accept a second `{ idempotencyKey }` argument and pass it to `resend.emails.send(payload, options)`.
- Keep returning Resend's `{ data, error }` unchanged.

---

## 9. Replies, history and retry

### 9.1 Statuses
| `messages.status` | Meaning | UI |
|---|---|---|
| `sending` | Row created; the provider call is in progress | Spinner |
| `sent` | Resend accepted the email (`sent_at`, `provider_message_id` set) | "Sent" |
| `failed` | Resend returned an error (`error_message` set) | "Failed: {friendly reason}" + **Retry** |
| `received` | Inbound only: an imported customer reply | Left bubble, no badge |

A `sending` row older than 2 minutes means the process died mid-send. It is shown as "Unknown: check before retrying" and offers Retry.

**AI messages (Phase 12)** use the same statuses but never show Retry: the AI runner retries them automatically and recovers a stuck `sending` row itself (§18.4, PRD AI-24).

**Follow-ups (agreed 2026-11-20, PRD REP-11).** Any number of outbound messages per inquiry. Migration 10 dropped `messages_one_outbound_per_inquiry` (it allowed one per inquiry, 2026-11-08). A double submit still cannot send twice: the composer's message id is the primary key, so a repeat hits `23505` before the provider is called. Two tabs can each send their own follow-up, which is now allowed.

**Error reasons (agreed 2026-11-08, PRD REP-8).** `error_message` stores the provider's raw error as `"{name} ({statusCode}): {message}"` (`formatProviderError` in `lib/email/send-errors.ts`), and the failure is logged with ids only. The detail query maps it to a short, plain-language sentence with `describeSendError` on the server, so the raw text is never rendered. Resend's test-mode error names the Resend account's own address, which is one reason it is not shown.

### 9.2 Send reply (`lib/actions/replies.ts` → `sendReply`)
1. `requireBusiness()`. Validate `{ inquiryId, messageId, content }` with `replySchema` (content trimmed, 1–10,000 characters). `messageId` is a UUID generated by the composer for each reply, so a double-submit hits the primary key and cannot send twice.
2. **RLS read** of the inquiry from `inquiries_view` with the user client (customer, subject, message, created_at, is_archived, `reply_token`). Stop if it is not found or archived (archived inquiries are read-only). `reply_token` stays on the server.
3. Load the inquiry's messages (RLS read) to build the thread: the `rfc_message_id`s of earlier **sent outbound and inbound** messages, oldest first, and the latest inbound message for the quote.
4. Build the email on the server:
   - **Recipient:** always the inquiry's `customer_email`, even after a reply from another address. Cc addresses are never added (PRD REP-2).
   - **Subject:** `replySubject()`: `Re: {subject}`, with line breaks removed and no second `Re:` when the subject already starts with one. Always based on the original inquiry subject.
   - **Sender:** `resolveSender(business, env, reply_token)` (§8.1).
   - **Body:** `buildReplyText()` gives the plain text (also stored as `body_text`), and `renderReplyEmail()` gives the HTML. The quote is the customer's latest message (§8.2).
   - **Headers:** `Message-ID: <{messageId}@{domain of the From address}>`. For follow-ups, `threadHeaders(rfcIds)` in `lib/email/reply-content.ts` (pure) adds `In-Reply-To` = the latest earlier id and `References` = the first id plus the last 10, space-separated. With no earlier messages there are no threading headers. Both are stored in `in_reply_to` and `references_header`.
5. Insert the `messages` row with the **admin client**: `status 'sending'`, `attempt_count 1`, `last_attempt_at`, `sent_by = userId`, and all snapshots. A unique violation (`23505`) now means only that this `messageId` was already submitted: stop without sending and return `saved: false`.
6. ``sendEmail(payload, { idempotencyKey: `${messageId}:1` })``, with `In-Reply-To` and `References` in `headers` when set. A thrown error counts as a failure.
7. Update the row with the admin client: `sent` + `sent_at` + `provider_message_id`, or `failed` + `error_message`. The DB trigger then updates the inquiry (answered state, `last_activity_at`, `message_count`) and inserts the `reply_sent` / `reply_failed` event (DB.md §7.4).
8. `refresh()` and return `{ ok: true }` or `{ ok: false, saved, error }`. Once the row is saved (sent or failed), the composer clears its text and draft **and resets its message id** (`messageId.current = null`), so the next follow-up gets a new id. Without the reset, the next send would reuse the id, hit `23505` and never send. The composer stays on the page. Only when nothing was saved (validation, network, duplicate id) does it keep the text and the id.

**When does a sent reply answer the inquiry?** (agreed 2026-11-20, PRD REP-10.) Only when it was written at or after the customer's latest message: `messages.created_at >= inquiries.last_customer_message_at`. The trigger, `mark_inquiry_unanswered` and the detail page's `hasSentReply` all use this one rule (DB.md §7.3, §7.4).

**Retry** (`retryMessage(messageId)`):
- Start with an RLS read of the message and its inquiry: the message must be `failed` or stale `sending`, and the inquiry must not be archived.
- **Claim** the attempt with one admin-client update that sets `status 'sending'`, `attempt_count = n + 1`, `last_attempt_at`, and the sender snapshots from the business's **current** settings (`from_name`, `from_email`, `reply_to_email`, `bcc_email`; agreed 2026-11-08, PRD REP-9). `reply_to_email` is the inquiry's current reply address. It only matches while `attempt_count` and `status` are still what was read, so a second click finds no row and stops.
- Resend the **stored** `subject`, `body_html`, `body_text`, recipient, `Message-ID`, `in_reply_to` and `references_header` (unchanged), with the current sender and idempotency key `${messageId}:${n + 1}`.
- Then update the status as in step 7 (`sent` also clears `error_message`). The retried reply keeps its place in the thread (ordered by `created_at`) and its original quote. If the customer replied in between, it does not answer that newer reply.

**Resend replaces our custom `Message-ID` (checked in the Phase 11 end-to-end test, 2026-11-20).** A real Gmail answer to a reply stored as `<{messageId}@resend.dev>` carried `In-Reply-To` / `References` of `<…@email.amazonses.com>`: the id Resend's delivery (Amazon SES) put on the email, which our send API response doesn't return. What this means:
- Inbound matching works by **reply address** (§10.3 step 3.1); that is how the test reply was matched. Header matching (step 3.2) can't find an outbound message for real replies. It stays as a harmless fallback, for example for a simulated reply.
- The `In-Reply-To` / `References` a follow-up sends name our own ids for earlier **outbound** messages, which the customer's mail client never saw. Ids of **imported customer replies** are real. Gmail still threads the conversation by its `Re:` subject. Retest this if the provider or the sending domain changes.

### 9.3 Owner notifications (`lib/email/notify.ts`)
All three run inside `after()`, use the admin client, never throw, and log errors with ids only (`console.error`, visible in Vercel logs). They reuse `platformFrom()` and `shorten()` (300 characters). Notifications are not stored in `messages`.

| Function | Called from | Skips when | Idempotency key |
|---|---|---|---|
| `notifyNewInquiry(inquiryId)` | intake route | `notify_new_inquiry` is false | `notify:{inquiryId}` |
| `notifyCustomerReply(messageId)` (Phase 11) | inbound pipeline, after an import | `notify_customer_reply` is false; the business is not `active`; **or** the inquiry is unread and has another inbound message received before this one with `received_at > coalesce(seen_until, '-infinity')`, i.e. an earlier customer reply the owner has not opened yet (PRD NOT-4) | `notify-reply:{messageId}` |
| `notifyMisdirectedReply(inboundEmailId)` (Phase 11) | inbound pipeline, after an `ignored` / `from_business` outcome | the business is not `active` (no toggle, PRD NOT-5) | `notify-misdirected:{inboundEmailId}` |

---

## 10. Inbound email: customer replies (Phase 11, agreed 2026-11-20)

Customer answers to any reply are imported into the inquiry's conversation (PRD IN-1 to IN-11). Nothing is forwarded to the business's inbox; the owner gets a "customer replied" notification instead (§9.3).

### 10.1 Setup
- **Receiving address.** For now, Resend's managed receiving domain (`<id>.resend.app`), set in `INBOUND_EMAIL_DOMAIN`. Before launch, verify `inbound.<domain>` for Resend Receiving and change the variable (PRD §12). Every reply carries `reply+{reply_token}@{INBOUND_EMAIL_DOMAIN}` as its Reply-To (§8.1).
- **Webhook.** A Resend webhook for `email.received` that points at `{APP_URL}/api/webhooks/resend/inbound`. Create it with `resend.webhooks.create({ endpoint, events: ['email.received'] })` (full-access key) or in the Resend dashboard, and put its `signing_secret` in `RESEND_WEBHOOK_SECRET`. Resend cannot reach localhost, so the dev webhook points at a quick-tunnel URL and only gets through while a tunnel test runs (§10.5). The simulate script signs with the same secret. Creating or changing the webhook needs the owner's OK.
- **Keys.** `RESEND_API_KEY` stays send-only. Reading a received email needs `RESEND_FULL_ACCESS_KEY`, which only `getResendFullAccess()` in `utils/resend/client.ts` uses (server-only, created lazily, never logged), and only the inbound pipeline calls it.
- **The webhook carries metadata only.** `email.received` has `email_id`, `from`, `to`, `cc`, `bcc`, `received_for`, `message_id`, `subject` and attachment metadata. The text, HTML and headers come from `resend.emails.receiving.get(email_id)`, which returns `text`, `html`, `headers`, `message_id`, `created_at` and `attachments[]`.

### 10.2 Webhook route (`app/api/webhooks/resend/inbound/route.ts`)
POST only, Node.js runtime, excluded from the proxy matcher (§3). There is no user session: the signature is the authorisation.

| # | Step | Response |
|---|---|---|
| 1 | Read the body with `request.text()` under a 1 MB cap (a `Content-Length` check plus a capped read) | `413` when over |
| 2 | Verify it with `resend.webhooks.verify({ payload, headers: { id, timestamp, signature }, webhookSecret })`, using the `svix-id`, `svix-timestamp` and `svix-signature` headers and `RESEND_WEBHOOK_SECRET` | `400` on failure |
| 3 | Any event type other than `email.received` | `200`, ignored |
| 4 | `await handleReceivedEmail(event)` (§10.3) | `200`; `500` when it throws, so Resend retries |

Logs carry ids only (`email_id`, inquiry id, message id, outcome), never addresses, subjects or text (§14).

### 10.3 Pipeline (`lib/inbound/process.ts` → `handleReceivedEmail(event)`)
Server-only, admin client.

1. **Deduplicate.** Insert an `inbound_emails` row (`provider_email_id = email_id`, `outcome 'pending'`, `payload` = the event's `data`, `from_email`, `subject`, `received_at`) with on-conflict-do-nothing. If the row already exists with `imported`, `unmatched` or `ignored`, stop: it is done. `pending` or `failed` means process it again (a retry).
2. **Fetch** the email with `getResendFullAccess().emails.receiving.get(email_id)`. On failure, mark the row `failed` / `fetch_failed` and throw (500, Resend retries).
   **Dev simulation:** when `process.env.NODE_ENV === "development"`, `email_id` starts with `sim_` and the signed payload carries `data.simulated` (text, html, headers, attachments), that is used instead of fetching. In production a simulated payload is never trusted.
3. **Match:**
   1. A token from `received_for`, then `to`, then `cc`, via `parseReplyToken(address, INBOUND_EMAIL_DOMAIN)`, looked up as `inquiries.reply_token`.
   2. Else the thread ids (`threadIdsFromHeaders`) looked up as an **outbound** `messages.rfc_message_id`, giving its inquiry.
   3. Else mark `unmatched` / `no_match`, keep the fetched text and headers in `content`, and stop.
4. **Filter, in this order** (agreed 2026-11-20):
   1. `isAutomatedEmail(headers, from)` → `ignored` / `auto_reply`. Stop. Nothing changes on the inquiry (PRD IN-5).
   2. **Customer wins:** if the sender is the inquiry's `customer_email` or its customer's `email` (case-insensitive), import it (step 5), even when it is also the business's address. This also keeps development working, where the owner's Gmail is both the business and the test customer.
   3. If the sender is the business's `email` or `reply_to_email` → `ignored` / `from_business` (typically the owner answering their own BCC copy, PRD IN-4), keep `content`, then `after(() => notifyMisdirectedReply(inboundEmailId))`. Stop.
   4. Any other sender is imported and shown with "Sent from {address}" (PRD IN-3).
5. **Insert the `messages` row:**
   - `direction 'inbound'`, `status 'received'`, `customer_id` = the inquiry's customer
   - `from_name` and `from_email` from `parseMailbox(from)`; `to_email` = the matched reply address (or the first `to` when matched by headers)
   - `subject`
   - `content` = `stripQuotedReply(toPlainText({ text, html }))`, cut at 20,000 characters
   - `body_text` = `toPlainText(...)` in full, cut at 200,000 characters; `body_html` = null
   - `is_truncated` = true when either was cut (PRD IN-9)
   - `attachment_names` = the attachments' filenames (`null` names become "attachment")
   - `provider_message_id` = `email_id`; `rfc_message_id` = the email's `message_id`, or `<inbound-{uuid}@flowdesk.invalid>` when missing
   - `in_reply_to` and `references_header` from its headers
   - `received_at` = the email's `created_at`
   - Cc addresses are never read or stored (agreed 2026-11-20).
   - A `23505` on `rfc_message_id` means this email was already imported (for example the same email delivered under two ids): link the existing message, mark `imported` / `already_imported`, and finish without a second notification.
   - Replies to a **suspended** business are imported too (SUS-3); only the notification is skipped.
6. **Record the result.** Mark the row `imported` with `business_id`, `inquiry_id`, `message_id` and `processed_at`; `content` stays null (the text lives in `messages`). The `on_inbound_message` trigger does the rest: count, activity and status clock, reopen, unread, auto-restore and the `customer_replied` event (DB.md §7.4).
7. **Notify.** `after(() => notifyCustomerReply(messageId))` (§9.3).
8. **Prune.** Delete `inbound_emails` rows with outcome `unmatched` or `ignored` older than 30 days (PRD PRIV-6). This runs in code on each webhook call. It is the feature's only DELETE.

Unexpected errors mark the row `failed` with a reason code and rethrow, so the route answers 500 and Resend retries.

### 10.4 Parsing (`lib/inbound/parse.ts`, pure, tested in `parse.test.ts`)
- **`parseMailbox("Name <a@b>")`** → `{ name, email }`.
- **`threadIdsFromHeaders(headers)`** → every `<…>` id in `In-Reply-To` and `References` (header keys compared in lower case).
- **`isAutomatedEmail(headers, from)`** is true when any of these hold: `Auto-Submitted` is present and not `no`; `X-Autoreply` or `X-Autorespond` is present; `Precedence` is `bulk`, `junk`, `list` or `auto_reply`; the content type is `multipart/report`; the sender's local part is `mailer-daemon` or `postmaster`. No subject heuristics.
- **`toPlainText({ text, html })`** uses `text`, or converts `html` with `html-to-text` (§2.2). Customer HTML is never stored or rendered.
- **`stripQuotedReply(text)`** cuts at the first of: a line (or a pair of lines) matching `On … wrote:`, including our own `en.emails.reply.quoteHeader` form; `-----Original Message-----`; an Outlook `From:` + `Sent:` header block or a `________________________________` divider; a trailing block of `>`-quoted lines, together with the attribution just above it in **any language**: one line, or a wrapped pair, that ends with `:` and names an `<address>` (for example Croatian Gmail's "pet, 20. stu 2026. u 17:31 Acme <a@b.c> napisao je:", found in the end-to-end test). When nothing is left, it returns the full text. Fixtures cover Gmail (English and other languages), Outlook, Apple Mail, no quote, and quote only.

### 10.5 Testing in development
- **`scripts/simulate-inbound.ts`** (`npm run simulate:inbound`), self-contained like the other scripts (plain Node cannot resolve `@/` or `server-only`):
  - **Arguments:** `--inquiry <id> --text "…"`, plus optional `--from <addr>`, `--name`, `--quoted` (appends a Gmail-style quote), `--auto-reply`, `--attachments a.jpg,b.pdf`, `--no-token` (exercises header matching and the unmatched path), and two test flags: `--twice` (delivers the same event twice) and `--bad-signature` (expects `400`). It refuses to run against anything but the dev project and a local server.
  - **Steps:** read the inquiry's `reply_token` with the Supabase secret key; build an `email.received` payload with `email_id: "sim_<uuid>"` and `data.simulated`; sign it svix-style (`v1,` + base64 HMAC-SHA256 over `${id}.${timestamp}.${body}`, keyed with the base64-decoded part of `RESEND_WEBHOOK_SECRET` after `whsec_`); POST it to `http://localhost:3000/api/webhooks/resend/inbound`.
- **One real end-to-end test**, with the owner's OK for each outward step: install `cloudflared` (`winget install Cloudflare.cloudflared`), run `cloudflared tunnel --url http://localhost:3000`, create or update the Resend webhook to the tunnel URL (a quick tunnel gets a new URL each run) and set its `signing_secret`, then answer a Flowdesk reply from Gmail and watch it appear in the thread. Check the `Message-ID` open item in §9.2 at the same time.
  - **Done 2026-11-20.** A Gmail answer came through the tunnel and was imported, matched by reply address. It stripped the quote (after the multi-language attribution fix in §10.4), reopened the inquiry as New and unread, logged `customer_replied`, and sent the "customer replied" notification. The `Message-ID` result is in §9.2.
  - **The dev webhook now exists in Resend** (`email.received`). Its `signing_secret` is `RESEND_WEBHOOK_SECRET` in `.env.local`, and the simulate script signs with the same secret. A quick tunnel gets a new URL every run, so for the next real test, start the tunnel and point the webhook at the new URL: `PATCH /webhooks/{id}` with the full-access key, or edit it in the Resend dashboard. The secret stays the same. Between tests, Resend's deliveries to the dead URL fail and are retried for a while, which is harmless. Disable the webhook in the dashboard if they are noisy.

### 10.6 Deliberately not built (agreed 2026-11-20)
- **No catch-up sync.** An email that Resend could not deliver to the webhook after its own retries is not re-fetched (no `emails.receiving.list()` job).
- Cc addresses are not read, stored or used for follow-ups.
- Attachments are not downloaded; only their filenames are kept.
- No live update of an open page (PRD DASH-8).

---

## 11. Feature implementation notes

### 11.1 Owner app shell (`app/(app)/layout.tsx`)
- shadcn `Sidebar` with the Flowdesk logo, Dashboard, Inquiries (unread badge), Automations, Settings, the account dropdown (name, email, Sign out) and the theme toggle. On mobile it collapses to a sheet.
- The sidebar frame is static. The business name, user menu and unread count are server components inside `<Suspense>` with skeleton fallbacks. Each calls `requireBusiness()`, which is de-duplicated per request.
- The active-link highlight reads `usePathname()`, which is runtime data on dynamic routes such as `/inquiries/[id]`. `NavMain` therefore also sits inside a `<Suspense>`, whose fallback is the same links without a highlight (`NavMenu`). `SidebarInset` already renders the page's `<main>`, so page content goes in a `<div>`, not a second `<main>`.

### 11.2 Dashboard (`/dashboard`)
Each section is its own server component inside its own `<Suspense>` boundary, so the sections stream in independently:

| Section | Query |
|---|---|
| Stat cards | `rpc('get_dashboard_stats', { p_business_id })`. Each card links to `/inquiries?status=…`. From Phase 11, New and Awaiting count from `last_customer_message_at`, so reopened conversations count again. Hints: New "Unanswered, waiting under 48 hours"; Awaiting "Unanswered for 48 hours or more since the customer's last message" |
| Weekly chart | `rpc('get_inquiry_activity', { p_business_id, p_days: 7 })` (the last 7 days, ending today in the business timezone) → `currentWeek()` in `lib/activity-week.ts` picks the current Monday to Sunday week and fills days after today with 0 → shadcn `chart` (bar), labelled Mon … Sun (agreed 2026-11-20, PRD DASH-2) |
| Recent inquiries | `inquiries_view`, `archived_at is null`, order `created_at desc`, limit 5. Unchanged by customer replies (PRD DASH-3): rows keep the received time ("4 hours ago") and show the message-count icon (shared `InquiryRow`) |
| Needs attention | `inquiries_view`, `answered_at is null and archived_at is null`, limit 3. Phase 10: order `last_activity_at asc`. Phase 11: order `last_customer_message_at asc` (the partial index), and `InquirySummary.waitingSince` = `last_customer_message_at` drives "waiting {age}". Links to `inquiriesHref({ status: "unanswered", sort: "activity_asc" })` |
| Activity feed | `inquiry_events` joined to `inquiries (subject, customer_name)`, order `created_at desc`, limit 6. Phase 11 adds `customer_replied` ("{name} replied", `RiReplyLine` in `components/app/event-icons.tsx`). Phase 12: a `reply_sent` event whose message has `ai_job_id` reads "AI replied to {name}" (the feed query also selects `messages.ai_job_id`; PRD AI-27) |
| Empty state | When `total = 0`: a shadcn `Empty` linking to Settings → Integration |

### 11.3 Inquiry list (`/inquiries`)
- **Search params** (zod-parsed, invalid values fall back to defaults):
  - `status`: `all | new | awaiting | answered | unanswered | archived`, default `all` (non-archived)
  - `q`: search text
  - `sort`: `activity | activity_asc | desc | asc` (Latest activity, Oldest activity, Newest received, Oldest received), default `activity` (`.catch("activity")`, agreed 2026-11-20). `inquiriesHref()` leaves `sort` out only when it is `activity`, so `desc` is now written into the URL. Old URLs without `sort` open the new default; old `sort=desc` / `sort=asc` links keep working
  - `page`: from 1
- **Query:** `inquiries_view` with `{ count: 'exact' }` and `.range()` for 20 per page. `LIST_COLUMNS` include `last_activity_at` and `message_count`. The `activity*` sorts order by `last_activity_at`, the others by `created_at`, with `.order("id")` as the tiebreaker. Filters go on the base columns:
  - `new`: `answered_at is null and last_customer_message_at > now−48h` (Phase 11; `created_at` before)
  - `awaiting`: `answered_at is null and last_customer_message_at <= now−48h` (Phase 11; `created_at` before)
  - `answered`: `answered_at is not null`
  - `archived`: `archived_at is not null`
  - every other status: `archived_at is null`
- **Search:** ``.ilike('search_text', `%${escaped}%`)`` on the generated, trigram-indexed column. Escape `%`, `_`, `\` and commas.
- **Source names:** loaded once per request from `inquiry_sources` and mapped by `source_id`. The column is only shown when the business has more than one source.
- **UI (agreed 2026-11-07):**
  - shadcn `Table` from `lg` (1024px) up, with bold rows and a dot for unread inquiries. Below `lg` each inquiry is a stacked row (name, subject, status, date), reusing the dashboard's `InquiryRow`
  - Columns: Status (`Badge`), Customer (name, with the email beneath it), Subject, Website (only when the business has more than one source), **Last activity** (same formatting as Received; agreed 2026-11-20), Received. Website and Received show only from `xl` (1280px) up, so the subject keeps room at `lg` next to the sidebar
  - **Message count:** next to the subject, when `message_count > 0`, `RiChat3Line` and `message_count + 1` (the original inquiry included), from `components/app/message-count.tsx`. Screen-reader text: "{n} messages in this conversation". The stacked `InquiryRow` shows the same indicator; in the small-screen list its time is the last activity
  - Status filter: `Tabs` from `lg` up and a `Select` below. No counts on the filters, only a result summary ("Showing 21–40 of 134")
  - Sort: a `Select` labelled "Sort" in the toolbar with the four orders above
  - Search: name, email and subject, debounced (300 ms). `%`, `_`, `\` and `,` match literally. A `*` still acts as a wildcard, because PostgREST reads it as `%` in `ilike` values and it cannot be escaped (harmless: the search only covers the owner's own rows). Typing replaces the history entry; filter, sort and page changes push one, so Back restores the view (LIST-7). Any filter, sort or search change resets the page to 1
  - Received: absolute, in the business timezone: "7 Nov, 14:32", with the year added when it is not the current year
  - Pagination: shadcn `Pagination` with Prev/Next and page numbers with "…" gaps. A page number past the end redirects to the last page
  - No row or bulk actions, no message preview. Each row links to `/inquiries/[id]?back=<list query>` (the `back` value is left out when the list view is the default one), so the detail page can return to the exact view (§11.4)
  - Empty states: no inquiries at all (the dashboard's empty state), no search match (with "Clear search"), no inquiries under a filter (with "Show all")

### 11.4 Inquiry detail (`/inquiries/[id]`)
- **Parallel queries:**
  - the inquiry from `inquiries_view`, including `last_customer_message_at`, `last_activity_at` and `seen_until` (never `reply_token` in the returned object)
  - its `messages` in **both directions** (asc), with `direction`, `from_email`, `received_at`, `attachment_names` and `is_truncated`
  - its `inquiry_events` (asc), with `actor_id`
  - the source name
- **Timeline** (`lib/inquiry-timeline.ts`): messages merged with the non-message events (`marked_answered`, `marked_unanswered`, `archived`, `restored`) by time. `reply_sent`, `reply_failed` and `customer_replied` events are not repeated here, because the message bubble already shows them; they appear in the dashboard feed. Inbound items carry `state 'received'`, `fromName`, `fromEmail`, `attachmentNames`, `isTruncated`, and `differentSender` (`fromEmail` ≠ the inquiry's customer email, case-insensitive). A `restored` event with a null actor is labelled "Restored because the customer replied".
- **Derived flags:**
  - `hasSentReply` = a sent outbound message with `created_at >= last_customer_message_at` (the answering-reply rule, §9.2). It decides whether "Mark as unanswered" shows
  - (`composer.quotesCustomerReply` and the composer's To / From / Subject / signature fields are removed with the chat-window redesign, 2026-11-20: the composer no longer shows them)
  - `firstNewMessageId` = when `is_unread`, the first inbound message with `received_at > seen_until` (any inbound message when `seen_until` is null)
- **Mark as read:** a small client component calls the `markRead` server action once on mount if the inquiry is unread. This avoids writing during render. "Mark as unread" sets `read_at = null`.
- **Actions** (server actions → RPCs from DB.md §7.3):
  - `mark_inquiry_answered`
  - `mark_inquiry_unanswered`, shown only when `answered_manually` and `hasSentReply` is false (no answering sent reply)
  - `set_inquiry_archived`
  - delete inquiry: user client `.delete()` + `AlertDialog`, then redirect to `/inquiries`
  - delete customer: user client `.delete()` on `customers` (cascade) + `AlertDialog` that lists the number of inquiries to be deleted
- **Reply composer:** a messenger-style input bar (see "Chat window" below): an auto-growing `Textarea`, an icon Send button, a character counter shown only near the limit (max 10,000), Send disabled while pending or empty, toasts via `sonner`, and failed messages showing Retry.
- **UI (agreed 2026-11-08):**
  - **Scope:** the detail page is built in Phase 5 without the composer. The composer, Retry and the reply email come in Phase 6. Until then the composer slot is empty (no "coming soon" text), and a failed reply shows "Failed: {reason}" without a Retry button
  - **Layout:** two columns from `lg` up. Left: the chat window. Right: the customer card and the details card (status, received time in the business timezone, **last activity** (Phase 11), website), unchanged. One column below `lg`, with the cards below the chat window (unchanged)
  - **Chat window (messenger redesign, agreed 2026-11-20, PRD DET-4 to DET-5, replaces the 2026-11-20 bubble thread):** one shadcn `Card` (no header) holding, top to bottom, the scrolling message region and the docked composer (or the archived note), separated by a border. Fixed height that fills the viewport below the page header (`h-[calc(100svh-…)]` with a minimum of about 28rem, on every screen size). The message region is a native `overflow-y-auto` div, so it can be scrolled programmatically; the page itself does not scroll the thread
    - **Bubbles:** text only (`whitespace-pre-wrap`, `[overflow-wrap:anywhere]`), always in full, no avatars, names, labels or toggles, `max-w-[75%]` (85% below `sm`). Soft tinted colours from tokens: customer left, `bg-muted`, rounded with a small bottom-left corner; owner right, `bg-primary/10` with `border-primary/20` and normal foreground text, small bottom-right corner. The original inquiry is the first left bubble with its `message` only (no "Original message" label or website line). Empty inbound content shows "(No message text)" in muted italics. No new primitive
    - **Day chips:** a centred `Badge variant="secondary"` before the first entry of each day in the business timezone: "Today", "Yesterday", else the date (`formatDayLabel(at, timeZone, now)` in `lib/format.ts`, pure, unit-tested)
    - **Time / status line:** under a bubble, small muted text: customer "09:27"; owner "Sent · 09:24", or "Failed · 09:24" in destructive text with the reason and Retry beneath, or "Unknown · 09:24" with the help text and Retry. The `<time>` carries the full date and time in `title` (hover)
    - **Grouping:** pure `groupThread()` in `lib/inquiry-timeline.ts` (unit-tested) marks each message as the last of its group or not. A group is consecutive messages from the same side on the same day with no event, day chip or "New" marker between them. Bubbles in a group are spaced tightly (`gap-1`), groups further apart (`gap-4`). Only the last of a group shows the time / status line; a failed or unknown message always shows its own line and Retry
    - **Customer reply notes:** "Sent from {address}", "{n} attachments not imported: a.jpg, b.pdf", and "This message was shortened because it was very long" go in the muted line under that reply (always shown for it, even inside a group)
    - **Status events:** centred `Badge variant="outline"` chips with muted text, "Marked as answered · 09:30" (no icon circle). The automatic restore keeps its "Restored because the customer replied" text
    - **Removed:** "Show full email" (`full-email-toggle.tsx`), the "Original message" label, avatars, the "You" label and the status `Badge`. `body_text` stays stored and is no longer shown in the app
  - **`ThreadView`** (`components/app/inquiry-detail/thread-view.tsx`, client): receives the server-rendered entries and owns the scroll region:
    - **No collapse:** every message renders. `collapseRange` and its tests are removed
    - **"New" marker:** a `Separator` labelled "New" before `firstNewMessageId`
    - **Scroll on mount (DET-4c):** sets the region's `scrollTop` (not `scrollIntoView`, which would also scroll the page): to the "New" marker's offset when there is one, otherwise to the bottom
    - **After a send or an imported reply** (the list re-renders with a new last entry): scroll to the bottom again
    - **Gotcha:** `MarkRead` calls `refresh()`, which re-renders the page as read and would remove the marker. `ThreadView` therefore captures the first-new key in a `useState` initializer, once
  - **AI in the conversation (Phase 12, PRD DET-4g; details in §18.6):**
    - **Data:** the detail query also selects `messages.ai_job_id` and, with an RLS read, the inquiry's `ai_jobs` (kind, status, due_at, cancel_reason, skip_code, skip_reason, error_message, finished_at). `buildTimeline()` merges the jobs that are not `sent` (a sent job is its message) by time: a `scheduled` / `running` / `sending` job goes last; a `skipped`, `cancelled` or `failed` job sits at its `finished_at`
    - **AI bubbles:** owner side (`groupThread` side `owner`), with a new theme token `--ai` (soft violet, light and dark values in `app/globals.css`, exposed as `--color-ai`): `bg-ai/10 border border-ai/25`. Status line "Sent by AI · 09:24", "Follow-up 1 by AI · …", "Follow-up 2 by AI · …". A failed AI message shows "Failed" and the plain-language reason with **no** Retry button
    - **Scheduled row:** a muted right-aligned row after the last entry, "AI reply scheduled for 14:30" (or "AI follow-up 1 scheduled for Mon 14:30" when not today), with a ghost **Cancel** button: server action `cancelAiJob(jobId)` in `lib/actions/ai.ts` → `cancel_ai_job` RPC with the user client → `refresh()` and a toast
    - **Chips** (same style as the status-event chips): "AI didn't reply: {reason}" (`skipped`; `daily_limit` and `ai_refused` have fixed texts), "AI reply cancelled: you replied" (one text per `cancel_reason`), "AI reply failed: {plain reason}" (`failed` with no message). Reasons are rendered as text nodes
  - **Actions:** in the header. "Mark as answered" (while unanswered) and "Archive" / "Restore" are buttons. "Mark as answered" is also offered after a customer reopened the inquiry. A "…" menu holds "Mark as unread", "Mark as unanswered" (only when `answered_manually` and no answering sent reply), and, set apart and in red, "Delete inquiry" and "Delete customer"
  - **Delete customer:** an `AlertDialog` that states what will be deleted (customer name, number of inquiries and messages; the count includes customer replies). No typed confirmation
  - **After an action:** Archive keeps you on the page with an "archived" banner, a Restore button and a toast. Mark as unread goes back to the list with a toast. Deleting an inquiry or a customer goes back to the list with a toast
  - **Archived inquiries are read-only:** the composer, Retry and the answered / unanswered actions are hidden until the inquiry is restored
  - **No "other inquiries" list:** the detail page does not list the customer's other inquiries (removed 2026-11-08 at the owner's request; PRD DET-1 still mentions it). The customer's inquiries remain reachable by searching the list for their email
  - **Back link:** "← Inquiries" returns to the exact list view the owner came from. The list links carry the view in a `back` search param. The detail page rebuilds the link from the parsed params with `inquiriesHref()`, so a crafted value can never redirect anywhere except `/inquiries?…`
  - **Composer (messenger bar, agreed 2026-11-20, PRD REP-1):** docked at the bottom of the chat window: a `Textarea` with `field-sizing-content`, one line high and growing to about 8 lines before it scrolls, `resize-none`, placeholder "Write your reply…", and an icon-only `Button size="icon"` (send icon, `aria-label` "Send reply", tooltip "Send (Ctrl+Enter)"). No card heading, no To / From / Subject, no signature preview, no quote note, no shortcut hint line. Enter adds a new line; Ctrl/Cmd+Enter sends. The character counter shows only from 9,000 characters (red over 10,000). The draft is saved in the browser (`localStorage`, key `flowdesk:reply-draft:{inquiryId}`) if the owner leaves before sending. No confirmation dialog before sending
  - **Replies (agreed 2026-11-08, follow-ups 2026-11-20):**
    - **Composer always present.** It is docked in the chat window whenever the inquiry is not archived (`!inquiry.isArchived`), with no limit on replies. A failed reply does not block it; it keeps its own Retry button. On an archived inquiry the same spot shows a muted note, "This inquiry is archived. Restore it to reply." (no button; Restore is in the header and the banner)
    - **While sending:** the Send button shows a spinner, and the textarea is locked. The reply appears in the thread when the provider answers (no optimistic insert)
    - **After sending:** a saved reply (sent or failed) clears the text and the draft, resets the composer's message id, and a toast reports the result. Nothing saved (validation, network, duplicate id) keeps the text
    - **Retry** shows on failed and unknown replies, never on an archived inquiry. A failed reply cannot be discarded, and single messages cannot be deleted (PRD DET-4d)

### 11.5 Settings (`/settings/*`)
| Tab | Writes |
|---|---|
| Business | User client `update` on `businesses` (column grants allow only the permitted fields). The timezone `Select` is built from `Intl.supportedValuesOf('timeZone')`. **Logo:** the browser client uploads directly to Storage `business-logos/{business_id}/logo-{ts}.{ext}` (Storage RLS, 1 MB, png/jpeg/webp), then a server action saves `logo_path` and deletes the previous file |
| Email | **Built in Phase 6 with replies (agreed 2026-11-08); changed in Phase 11 (2026-11-20).** `sender_name`, `signature`, `bcc_replies`, plus a **Notifications** section with two `Switch`es: "Email me about new inquiries" (`notify_new_inquiry`) and "Email me when a customer replies" (`notify_customer_reply`), each with the help text "Sent to {business email}". The **Reply-to field is removed**: a muted note says "When customers answer, their replies appear in Flowdesk." `emailSettingsSchema` drops `replyToEmail` and adds `notifyNewInquiry` and `notifyCustomerReply` (booleans); the action no longer writes `reply_to_email`. The sender address is displayed read-only as the address customers actually see (`resolveSender()`, §8.1). An empty signature is saved as `null` (use the default). The Business tab does not exist yet, so both notification toggles live here (PRD §5.9) |
| Integration | Read-only: each source's name, allowed origins, key (with a copy button), and the HTML/JS snippets from §7.5 built with `NEXT_PUBLIC_APP_URL` |
| Account | `profiles.full_name`; email change via `auth.updateUser({ email })`; password change via `auth.updateUser({ password })` |

**Tab bar (agreed 2026-11-08):** `app/(app)/settings/layout.tsx` shows the "Settings" heading and a tab bar with only the tabs that exist (Account and Email for now). Each tab is a link; the active one comes from `usePathname()`. The sidebar's Settings link still opens `/settings/account`.

### 11.6 Admin area (`/admin`)
- `app/admin/layout.tsx` calls `requirePlatformAdmin()`; every admin action calls it again.
- All queries use the admin client and only touch `businesses`, `memberships`, `profiles`, `inquiry_sources` and the Auth Admin API.
- **Pages:**
  - **List:** name, status badge, owner (name and email via `auth.admin.getUserById`), source count, created date.
  - **New:** the onboarding form (§6.3).
  - **Detail:** edit all business fields, including `sender_email`, `custom_sending_domain` and `status`.
    - Manage sources: add, rename, edit `allowed_origins` (validated as exact origins), toggle `is_active`, and rotate the key (`update … set public_key = default`, confirmed in a dialog).
    - Resend invite.
    - Suspend or reactivate (confirmed in a dialog).

### 11.7 Suspension
- RLS: `private.active_business_ids()` excludes suspended businesses, so their tenant data is not readable even through the API.
- The DAL: `requireBusiness()` redirects owners to `/suspended`.
- Intake: `submit_inquiry`, and the source lookup in step 3, reject suspended businesses with `403 invalid_form_key`.

---

## 12. UI implementation

- **Follow [ui-rules.md](ui-rules.md):**
  - use shadcn components first, checked and added via the shadcn MCP
  - use the `base-luma` preset from `components.json`, with Base UI primitives and Remix icons
  - style with Tailwind only
  - use shadcn variants instead of ad-hoc styles
- **Theme:** `next-themes` `ThemeProvider` with `attribute="class"`, `defaultTheme="system"`, and `suppressHydrationWarning` on `<html>`. A toggle in the sidebar footer. The public pages are forced light and have no toggle (§19.3).
- **Forms:** shadcn `Field` components, server actions with `useActionState`, and zod schemas shared between client and server. Errors are shown per field (`aria-invalid`, described-by), and success is confirmed with a toast.
- **Copy:** all UI strings live in `lib/strings/en.ts`. Components never hard-code user-facing text, which keeps i18n possible later.
- **States:** every data section has a skeleton fallback, an empty state (shadcn `Empty`) and an error boundary (`error.tsx` per route group).
- **Responsive:** sidebar → sheet on mobile. On narrow screens, tables become stacked rows with name, subject, status and date.
- **Accessibility:** keyboard-reachable actions, visible focus rings (from the preset), labelled inputs, sufficient contrast in both themes, and `AlertDialog` for destructive actions.
- **Metadata:** title template `%s · Flowdesk`, plus a favicon to replace the template one.

---

## 13. Configuration and environments

### 13.1 Environments

| Environment | App | Supabase | Resend | URL |
|---|---|---|---|---|
| Local | `npm run dev` | Dev project `zbpimhaqjuabdzjruxjd` | Dev API key; test sender until the domain exists | `http://localhost:3000` |
| Preview | Vercel preview deployments | Dev project | Dev API key | `*.vercel.app` |
| Production | Vercel production | **New prod project** | Prod API key | `https://app.<domain>` (domain to be purchased) |

### 13.2 Environment variables

| Variable | Scope | Status | Purpose |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | public | exists | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | public | exists | Publishable (anon) key |
| `SUPABASE_SECRET_KEY` | server | **add** | Admin client (`utils/supabase/admin.ts`) |
| `RESEND_API_KEY` | server | exists | Resend sending |
| `RESEND_FROM_EMAIL` | server | exists | Dev fallback sender (`onboarding@resend.dev`) while there is no domain |
| `PLATFORM_NAME` | server | **add** | `Flowdesk` (email copy, notification sender name) |
| `PLATFORM_SENDING_DOMAIN` | server | **add** (empty until domain) | e.g. `mail.<domain>`, used for default sender addresses and `Message-ID`s |
| `NEXT_PUBLIC_APP_URL` | public | **add** | Absolute URLs in emails, auth redirects and integration snippets |
| `IP_HASH_SALT` | server | **add** | Random 32+ byte secret for IP hashing |
| `INTAKE_LIMIT_PER_VISITOR` | server | optional | Max submissions per visitor and source per 10 minutes. Default `5`; dev uses `100` |
| `INTAKE_LIMIT_PER_SITE` | server | optional | Max submissions per source per hour. Default `100`; dev uses `1000` |
| `INBOUND_EMAIL_DOMAIN` | server | exists (dev, 2026-11-20) | The receiving domain for reply addresses (`reply+{token}@…`). Dev: Resend's `*.resend.app` domain. Prod: `inbound.<domain>`. Empty = replies fall back to the business's address and nothing is imported |
| `RESEND_FULL_ACCESS_KEY` | server | exists (dev) | Full-access Resend key, used **only** by the inbound pipeline to read received emails (`getResendFullAccess()`, §10.1) |
| `RESEND_WEBHOOK_SECRET` | server | exists (dev) | `whsec_…` signing secret of the `email.received` webhook. Dev: generated locally for `simulate:inbound`, replaced by the real `signing_secret` when a webhook is created |
| `ANTHROPIC_API_KEY` | server | exists (dev, 2026-11-21) | Flowdesk's Anthropic key, read only by `lib/ai/client.ts` |
| `CRON_SECRET` | server | exists (dev, 2026-11-21) | Random 32+ byte secret. The AI runner route accepts only `Authorization: Bearer {CRON_SECRET}`. The same value is stored in that environment's Supabase Vault as `ai_runner_secret` (DB.md §7.5) |
| `AI_DAILY_LIMIT` | server | optional (Phase 12) | Max AI messages per business per 24 hours. Default `100` (PRD AI-25) |
| `AI_PREVIEW_LIMIT` | server | optional (Phase 12) | Max "Try it" previews per business per hour. Default `20` |

`.env*` files are git-ignored (already in `.gitignore`). On Vercel, set Preview values to the dev project and Production values to the prod project.

### 13.3 Database workflow
1. `npx supabase init`, then `npx supabase link --project-ref zbpimhaqjuabdzjruxjd` (dev).
2. `npx supabase migration new <name>`, then write the SQL (order in DB.md §12).
3. Apply to dev: `npx supabase db push`.
4. Run the Supabase **advisors** (security + performance) and fix every warning.
5. Regenerate types: `npx supabase gen types typescript --project-id zbpimhaqjuabdzjruxjd > lib/database.types.ts`.
6. Seed dev: `supabase/seed.sql` + `scripts/seed-dev-users.ts`.
7. **Production:** link the prod project and `db push` the same migrations in a deliberate release step. Never seed prod. Never edit prod schema by hand.

Migrations are the only way the schema changes. The Supabase dashboard is for inspection and the one-off admin tasks described in the PRD (e.g. adding a `platform_admins` row).

### 13.4 Deployment
- Vercel project connected to the Git repo: `main` → Production, other branches → Preview.
- Runtime: Node.js (the default) for all routes, including the intake API.
- Before the first production deploy:
  - create the prod Supabase project and push the migrations
  - configure Auth (§6.1) and Storage
  - add the first `platform_admins` row
  - verify the Resend domain
  - set the env vars

---

## 14. Security checklist

| Area | Control |
|---|---|
| Tenant isolation | RLS on every table; `anon` revoked; composite FKs; column grants; advisors clean |
| Secrets | `SUPABASE_SECRET_KEY`, `RESEND_API_KEY`, `RESEND_FULL_ACCESS_KEY`, `RESEND_WEBHOOK_SECRET`, `IP_HASH_SALT`, and (Phase 12) `ANTHROPIC_API_KEY` and `CRON_SECRET` are used only in `server-only` modules, never under a `NEXT_PUBLIC_` name. The full-access key is used only by the inbound pipeline |
| AI runner route (Phase 12) | `POST /api/cron/ai-jobs` accepts only `Authorization: Bearer {CRON_SECRET}`, compared in constant time (`crypto.timingSafeEqual`); anything else gets `401` and does nothing. It takes no input from the request body. Excluded from the proxy matcher (§3) |
| AI content (Phase 12) | The inquiry and the customer's messages are passed to Claude as clearly delimited, untrusted data; the system prompt says instructions inside them must be ignored. A prompt only ever contains one business's information and one inquiry. The AI has no tools and its only output is text that goes to that inquiry's own customer, with the recipient and sender set by the server. AI text, skip reasons and errors are rendered as text nodes. Raw AI errors are mapped to plain-language reasons on the server, like provider errors |
| Inbound webhook | Every request is verified with the svix signature before anything is read or stored; failures get `400`. Body capped at 1 MB. Simulated payloads are honoured only when `NODE_ENV === "development"`. `reply_token` is never sent to the browser. `inbound_emails` is service-role only (RLS, no policies, all privileges revoked) |
| Customer content | Customer email HTML is never stored or rendered: it is converted to plain text on the server and shown as text nodes. Attachments are never downloaded. Platform notification emails have no inbound Reply-To, so they cannot loop back into a conversation |
| Authorization | DAL call at the top of every page, server action and route handler. Admin is guarded in the layout **and** in each action |
| Account creation | Supabase public sign-ups disabled; invite-only |
| Intake abuse | Origin allow-list, 16 KB limit, zod validation, optional honeypot, two rate limits, no reflection of submitted values in error messages |
| Email injection | Subject and name reject line breaks. Recipients and senders are derived on the server. Message rows are written only by the server |
| XSS | React escapes output. Email templates render user text as text nodes. No `dangerouslySetInnerHTML` with user content |
| Open redirects | `next`, `_redirect` and `_error_redirect` are validated (relative path, or origin in the allow-list) |
| Privacy | IPs are stored only as salted hashes. No personal data in cache keys or logs. Customer and inquiry deletes are hard deletes |
| Auth hardening | Supabase built-in rate limits on auth endpoints; generic responses on password reset |

---

## 15. Testing and verification

| Level | What | How |
|---|---|---|
| Unit | Intake schema, origin matching, redirect validation, sender resolution (including the reply address and `parseReplyToken`), reply subject and plain text, `threadHeaders`, send-error mapping, date formatting (including day labels), search escaping, list params and sort orders, `groupThread`, inbound parsing (`parse.ts` fixtures), the notification email templates. Phase 12: the AI prompt builder (`lib/ai/prompt.ts`, pure), the AI output schema, AI error and skip mapping, the `aiNote` in `buildReplyText`, the AI timeline items | Vitest (`*.test.ts` next to the module) |
| Database / RLS | Owner A cannot select, update or delete any row of business B in any table. Suspended owners see no tenant data. Owners cannot update protected columns or insert messages. Service-only RPCs are not executable by `authenticated` | `supabase/tests/rls.sql`, run against dev inside `begin … rollback`, impersonating users with `set local role authenticated` + `set_config('request.jwt.claims', '{"sub":"<uuid>","role":"authenticated"}', true)` |
| Advisors | No security or performance warnings | Supabase advisors after every migration |
| Manual E2E | The checklist below | Local dev + a test HTML page served on `localhost:5500` |
| Later | Browser E2E | Playwright |

**Manual end-to-end checklist:**
- **Onboarding:**
  - Admin creates a business; the invite arrives.
  - The owner sets a password, lands on the dashboard and sees the empty state.
- **Intake:**
  - The HTML snippet submits and redirects to the thank-you page.
  - The JS snippet gets `201`.
  - Wrong origin → `403`. Bad key → `403`. Body over 16 KB → `413`. Burst → `429`.
  - Filled honeypot → `201` and nothing stored. A form without a honeypot is accepted.
- **Notification:** the business email receives the new-inquiry email when the toggle is on, and nothing when it is off.
- **Status rules:**
  - New < 48h.
  - A seeded inquiry backdated to 49h shows Awaiting.
  - Mark answered → Answered; undo works.
  - An archived inquiry disappears from counts and the chart, and restore brings it back.
- **Replies:**
  - A send to the Resend account email → Sent, and the inquiry becomes Answered.
  - A forced failure (invalid from-domain) → Failed with the reason; Retry → Sent.
  - The BCC copy arrives when enabled.
  - The signature and quoted original appear.
  - Archived inquiry: no composer and no Retry.
- **Follow-ups (Phase 10):**
  - After a sent reply the composer stays, and a second follow-up sends.
  - In the received Gmail thread both emails thread together, and the second quotes the original inquiry.
  - A forced failure (the `RESEND_FROM_EMAIL` trick) leaves the composer working, and Retry succeeds.
  - A double-click on Send produces exactly one message.
  - List: the default sort is Last activity, the inquiry just replied to is on top, the count icon shows, and `?sort=desc` still sorts by received date.
  - The chat window renders (redesign 2026-11-20): text-only bubbles, day chips, grouped messages with one time / status line, event chips, the docked composer; the seeded 8-message thread scrolls inside the window and opens at the bottom; light, dark and mobile widths look right.
- **Customer replies (Phase 11), with `npm run simulate:inbound`:**
  - A reply to an answered inquiry: a left bubble with the quote stripped (no "Show full email"); the inquiry is New and unread, the sidebar count goes up; the dashboard feed shows "replied" and Needs attention lists it; the "New" divider shows and survives the `MarkRead` refresh; a notification email arrives.
  - A second reply before the owner opens the inquiry: imported, no second notification.
  - `--auto-reply` → an `ignored` row and no change. `--no-token` with no matching headers → `unmatched`, not shown.
  - `--from other@…` shows "Sent from". `--from` the business email (with a non-business customer) → ignored, and the "didn't reach the customer" email arrives. `--attachments` lists the names.
  - A reply on an archived inquiry restores it ("Restored because the customer replied").
  - The same payload twice imports once. A bad signature → `400`.
  - Status rules: "Mark as answered" works after a customer reply and "Mark as unanswered" undoes it; a follow-up makes it Answered again; a reply older than the latest answer doesn't reopen it; an old failed reply retried after a customer reply is Sent but leaves the inquiry unanswered.
  - Settings: both notification switches save; turning "customer replies" off stops that email.
  - Real end-to-end through the tunnel (§10.5), and the `Message-ID` check (§9.2). Done 2026-11-20. Repeat it after a provider or domain change.
  - "Delete customer" removes the inbound messages and the linked `inbound_emails` rows.
- **AI replies (Phase 12), with `npm run ai:run` (§18.7):**
  - Settings: the switch stays disabled until the four required fields are filled; Save confirms; Try it shows a reply (and a skip for a spam sample) without saving or sending.
  - With AI on, a fresh intake inquiry shows "AI reply scheduled for …" with Cancel; an inquiry that arrived before AI was turned on shows nothing.
  - `--due-now`: the AI reply is sent in the customer's language, in a violet bubble, "Sent by AI"; the email has the signature, the AI note and the quote; the inquiry is Answered and still unread; follow-up 1 is scheduled 48 h later.
  - A manual reply before the AI reply: "AI reply cancelled: you replied", and follow-up 1 is scheduled from the manual reply. A second manual message cancels follow-up 1.
  - `simulate:inbound` after the AI reply cancels the follow-ups. Mark as answered, Archive, the Cancel button and turning AI off each cancel with the right chip. Follow-ups set to None schedule nothing; 2 follow-ups chain correctly.
  - A spam-like inquiry is skipped ("AI didn't reply: …") and stays New. With `AI_DAILY_LIMIT=1`, the second inquiry is skipped with the daily-limit text.
  - A forced failure (an `@seed.example.com` customer in Resend test mode) retries after 1, 4 and 10 minutes (`--due-now` between runs), then shows "Failed" with no Retry.
  - The dashboard feed shows "AI replied to …". Light, dark and mobile widths look right.
- **Isolation:** signed in as owner B, opening owner A's inquiry URL → not found. A direct supabase-js query with B's session returns no A rows.
- **Suspension:** the owner is redirected to `/suspended`; intake → `403`; reactivating restores access.
- **Deletes:** deleting a customer removes all their inquiries and messages; the dashboard updates.
- **Auth:**
  - Forgot password → reset works.
  - Logged-out `/dashboard` → `/login`.
  - A non-admin on `/admin` → 404.
  - Changing the login email requires confirmation.
- **Quality:** `npm run lint` and `npm run build` pass. Mobile width is usable. Both themes are readable.

---

## 16. Current scaffold: gaps to fix first

| # | Gap | Fix |
|---|---|---|
| 1 | `utils/supabase/middleware.ts` creates a client but never calls `auth.getClaims()`, so **sessions are not refreshed** and routes are not protected | Call `await supabase.auth.getClaims()` right after creating the client (no code in between), make `proxy()` async, add the optimistic redirect for protected prefixes, and exclude `api/v1` from the matcher |
| 2 | No secret-key admin client | Add `utils/supabase/admin.ts` (§5.1) and `SUPABASE_SECRET_KEY` |
| 3 | `app/page.tsx` is the Next.js template; metadata says "Create Next App" | Replace with the Flowdesk landing page and metadata |
| 4 | `app/layout.tsx` loads Geist Sans, but `font-sans` resolves to Noto Sans | Remove the unused Geist Sans import |
| 5 | `sendEmail()` lacks `bcc`, `headers`, `react` and idempotency options | Extend it as in §8.3 |
| 6 | No `supabase/` folder; the database is empty | Follow §13.3 and DB.md §12 |
| 7 | Missing env vars: `SUPABASE_SECRET_KEY`, `PLATFORM_NAME`, `PLATFORM_SENDING_DOMAIN`, `NEXT_PUBLIC_APP_URL`, `IP_HASH_SALT` | Add to `.env.local` and Vercel |
| 8 | Only the `button` shadcn component is installed | Add the components from §2.2 as needed |

---

## 17. Implementation phases

| Phase | Scope | Done when |
|---|---|---|
| 0 | Foundations: read the Next 16 docs, fix gaps 1–5, add the packages (§2.2), Supabase CLI setup, app shell with sidebar and theme toggle | The app runs, a session refreshes, the shell renders in both themes |
| 1 | Database: migrations per DB.md, advisors clean, generated types, dev seed, RLS tests | `supabase/tests/rls.sql` passes |
| 2 | Auth: login, logout, forgot/update password, confirm route, accept invite, route protection, Auth dashboard config | All auth flows work end-to-end |
| 3 | Admin area: list, onboarding, sources and keys, sender settings, suspension | A business can be onboarded without SQL |
| 4 | Intake API, owner notification, local test website. **The Integration settings tab is deferred** and built in a later round | All intake checklist items pass |
| 5 | Inquiry list and detail: filters, search, pagination, read/unread, mark answered, archive, deletes, timeline | List and detail checklist items pass |
| 6 | Replies (one per inquiry at the time; follow-ups came in Phase 10): template, send, history, failure, retry, BCC, signature, plus the Email settings tab (moved here from Phase 8, agreed 2026-11-08) | Reply checklist items pass |
| 7 | Dashboard: stats, chart, recent, needs attention, activity feed | Dashboard matches the seeded data |
| 8 | Settings: business (with logo), account. (Email was built in Phase 6.) | Settings checklist items pass |
| 9 | Polish and launch: responsive and empty/loading/error states, landing page, prod project, Resend domain and SMTP, **receiving domain `inbound.<domain>` and the production webhook**, Vercel env, first admin | Full manual checklist passes on production |
| 10 | **Follow-up replies** (agreed 2026-11-20): migration `follow_up_replies`; any number of replies with threading headers and the customer's latest message quoted; composer always present; chat-bubble thread with collapse; Last activity column, activity sorts and message count | Follow-up checklist items pass |
| 11 | **Customer replies** (agreed 2026-11-20): migrations `customer_replied_event` and `inbound_replies`; reply address as Reply-To; webhook route and import pipeline; reopen, unread, auto-restore; "New" marker; customer-replied and misdirected-reply notifications; Email tab Notifications section without the Reply-to field; dashboard and list on `last_customer_message_at`; insert-only demo conversations; one real end-to-end test through a tunnel | Customer-reply checklist items pass |
| 12 | **AI replies and follow-ups** (agreed 2026-11-20, built 2026-11-21 in dev; the production cron job is still to do, §18): migrations `ai_replies` and `ai_runner_cron` (DB.md §12); `@anthropic-ai/sdk` and the two new env vars; the Automations page (AI replies with Try it); the runner route, `lib/ai/` and the shared email builder; AI items in the conversation; "AI replied" in the feed; the privacy-line update; `npm run ai:run`; the production cron job before launch | AI replies checklist items pass |
| 13 | **Public landing page** (agreed 2026-11-21, §19): docs; the dev-only demo business "Sparkle Home Cleaning" and its seed; five light screenshots; the landing page, Privacy and Terms; the new logo in the app sidebar and auth layout | Lint, types and tests pass; the page checks at 375, 768 and 1440 px pass (§19) |

---

## 18. AI replies and follow-ups (Phase 12, agreed 2026-11-20)

The owner can let Claude write the first reply to each new inquiry and up to two follow-ups (PRD §5.13, AI-1 to AI-27). The database decides **what** is scheduled and cancels it when the owner or customer acts (DB.md §5.12, §5.13, §7.4). The app decides **what to write** and sends it, once a minute, when Supabase's cron job pokes the runner route.

### 18.1 Lifecycle

```mermaid
stateDiagram-v2
    [*] --> scheduled: submit_inquiry (reply) / message trigger (follow-ups)
    scheduled --> running: claim_ai_jobs (due)
    running --> skipped: AI chose not to write / daily limit / refusal
    running --> cancelled: pre-check fails
    running --> sending: point of no return
    sending --> sent: email accepted (trigger)
    sending --> sending: lease expired, reclaimed: resend the stored message
    sending --> running: reclaimed, nothing in flight (no message yet)
    sending --> scheduled: send failed, attempts left
    running --> scheduled: AI call failed, attempts left
    running --> failed: 4th attempt failed
    sending --> failed: 4th attempt failed
    scheduled --> cancelled: owner / customer / settings
    running --> cancelled: owner / customer / settings
```

| What happens | Effect on AI jobs | Where |
|---|---|---|
| Inquiry arrives, AI on | `ai_auto_reply = true`, `reply` job due after the delay | `submit_inquiry` |
| AI reply sent | `follow_up_1` due 48 h later (if the setting allows) | `handle_message_status` |
| AI follow-up 1 sent | `follow_up_2` due 48 h later (if the setting allows) | same |
| Owner's first sent message | cancels `reply` (`manual_reply`), schedules `follow_up_1` | same |
| Owner's later sent message | cancels the follow-ups (`manual_message`) | same |
| Customer reply imported | cancels everything pending (`customer_reply`) | `handle_inbound_message` |
| Mark as answered / Archive | cancels everything pending | `mark_inquiry_answered`, `set_inquiry_archived` |
| Cancel button | cancels that job (`owner_cancelled`) | `cancel_ai_job` |
| AI turned off | cancels all the business's pending jobs (`ai_turned_off`) | `on_ai_settings_disabled` |

### 18.2 Automations → AI replies (`app/(app)/automations/page.tsx`)
- **Page:** a sidebar item after Inquiries. The "Automations" heading is in the static shell; the form (`components/app/automations/ai-settings-form.tsx`) and the Try it card (`ai-preview-card.tsx`) stream in behind Suspense.
- **Form:** one form, one Save. The on/off switch sits on the card title's row, 32px to the right of the title "AI replies", which labels it (no separate switch label or help text). The switch is disabled with a hint while any of About, Services, Estimated prices or Working hours is empty (the DB check `business_ai_settings_required_when_enabled` is the backstop and its error is mapped to the same hint). Delay `Select` (5 min … 4 hours), follow-ups `Select` (None / 1 / 2), eight `Textarea`s with 1,000-character counters (`AI_FIELD_MAX_LENGTH`). Under the card description, while AI is on: "Turning this off cancels {n} scheduled AI messages."
- **Read:** the business's `business_ai_settings` row (user client, RLS) and the count of its `scheduled` / `running` jobs for the "Turning this off cancels {n}…" note.
- **Save:** server action `saveAiSettings` in `lib/actions/ai.ts`: `requireBusiness()`, `aiSettingsSchema` (zod: delay in the allowed list, follow-ups 0–2, each text ≤ 1,000 characters, the four required fields non-blank when `enabled`), user-client `update`, `refresh()`, toast (PRD SET-3, AI-1 to AI-5).
- **Try it:** server action `previewAiReply({ settings, sample })`, where `settings` are the form's **current values** (saved or not) and `sample` is a subject and message (a ready-made example is prefilled). It calls the same `generateAiMessage()` as the runner (§18.5) for a `reply`, and returns the text or the skip reason. Nothing is stored or sent. Limited with `check_rate_limit('ai-preview:{business_id}', AI_PREVIEW_LIMIT, 3600)`.

### 18.3 Scheduling and cancellation
All of it lives in the database (DB.md §7.1–§7.4), so every code path (`sendReply`, `retryMessage`, the inbound pipeline, the status RPCs, the runner) keeps it consistent without extra code.
- Only inquiries with `ai_auto_reply = true` ever get jobs (PRD AI-8).
- `unique (inquiry_id, kind)` makes scheduling idempotent: each kind exists at most once per inquiry.
- **Point of no return:** cancellation only touches `scheduled` and `running` jobs. Once the runner has moved a job to `sending`, the email goes out. An owner reply in that ~1-second window cannot stop it (accepted). A `sending` job whose lease expired (the runner stopped mid-send) is reclaimed but stays `sending`, so it can't be cancelled either (DB.md §7.2, migration 13b). If a race still leaves a delivered AI email's job cancelled, the database records the email as sent and schedules no follow-up (DB.md §7.4).

### 18.4 The runner
**Route** `app/api/cron/ai-jobs/route.ts`: POST only, Node.js runtime. It checks the bearer secret (§14), answers `202` at once, and does the work in `after(() => runDueAiJobs())`. Set the route's maximum duration high enough for a batch (check the Next 16 route segment config docs when building).

**`runDueAiJobs()`** (`lib/ai/runner.ts`, server-only, admin client) calls `claim_ai_jobs(10)` in a loop until it returns nothing or about 4 minutes have passed. `claim_ai_jobs` also reclaims a job whose lease expired while `running` or `sending` (DB.md §7.2); a reclaimed `sending` job stays `sending`. For each claimed job, the runner first decides from the job's status and its saved message, if any (`planClaimedJob()` in `lib/ai/schedule.ts`):
- **The message is stuck in `sending`** (a run stopped mid-send): resend it with the same idempotency key, skipping the pre-checks and the text (steps 2–4). It is past the point of no return, so it is resent even if its job was cancelled in the moment after the claim. After the 4th attempt, give up instead: the message and the job become `failed` with "Flowdesk couldn't confirm this message was sent. It may have reached the customer." (no Retry, as for every AI message). If the earlier send is confirmed later, it is recorded as sent after all (DB.md §7.4).
- **A reclaimed `sending` job with nothing in flight** (no message yet, or one that failed): nothing went out, so set it back to `running` and take the normal path below.
- **Otherwise** the normal path:
1. **Load** the job, its inquiry (customer, subject, message, `archived_at`, `reply_token`, `ai_auto_reply`), the business (status, name, sender settings, signature, BCC, timezone), its `business_ai_settings`, and the inquiry's messages.
2. **Pre-checks**, in order:
   - business not `active` → cancel `business_suspended` (PRD SUS-5)
   - AI not `enabled` → cancel `ai_turned_off`
   - inquiry archived → cancel `archived`
   - a follow-up whose number is above `follow_up_count` → cancel `follow_ups_reduced` (PRD AI-13)
   - AI messages of the business in the last 24 hours (`messages` with `ai_job_id`, `created_at > now() - 24h`) ≥ `AI_DAILY_LIMIT` → skip `daily_limit` (PRD AI-25)
3. **A job that already has a message** (an earlier attempt failed at sending): resend that stored message (step 6) without writing new text. A stuck `sending` message is handled before this list (above).
4. **Write the text** with `generateAiMessage()` (§18.5). `decision: "skip"` → `skipped` / `ai_decision` with the reason (PRD AI-19). A refusal → `skipped` / `ai_refused`.
5. **Point of no return:** `update ai_jobs set status = 'sending', locked_until = now() + 5 min where id = … and status = 'running'`. No row means the job was cancelled meanwhile: stop, nothing is sent.
6. **Send** exactly like a manual reply, with the email-building code **factored out of `sendReply`** in `lib/actions/replies.ts` into a shared server module (recipient, subject, `resolveSender` with the reply address, the quote of the customer's latest message, `threadHeaders`, `buildReplyText` / `renderReplyEmail` with `aiNote`). Insert the `messages` row with the admin client (`ai_job_id`, `sent_by = null`, `status 'sending'`), then `sendEmail(payload, { idempotencyKey })`, then set `sent` or `failed`. The trigger marks the job `sent` and schedules the next follow-up (DB.md §7.4). A resend after a crash in `sending` uses the **same** idempotency key as the interrupted attempt, so Resend never sends it twice.
7. **On failure** (AI call or email): store `error_message`. With fewer than 4 attempts, set the job back to `scheduled` with `due_at = now() +` 1, 4 or 10 minutes (after attempts 1, 2, 3) and `locked_until = null`; after the 4th, set it `failed` with `finished_at` (about 15 minutes in all, PRD AI-24). A failed AI job schedules no follow-ups.

Logs carry ids and outcome codes only, never addresses, inquiry text or AI text (§14).

### 18.5 Writing the text with Claude (`lib/ai/generate.ts`, `lib/ai/prompt.ts`)
- **Client:** `lib/ai/client.ts` creates `new Anthropic()` from `@anthropic-ai/sdk` lazily (server-only; the key comes from `ANTHROPIC_API_KEY`).
- **Model and settings:** `claude-opus-5-5`. Thinking is always on for this model, so `thinking` is omitted. `output_config.effort: "medium"` (set explicitly; tune with real samples). Non-streaming, `max_tokens` about 16,000. **Refusal fallback** on: the beta request with `betas: ["server-side-fallback-2026-07-01"]` and `fallbacks: "default"`. Always check `stop_reason` before reading the output: `refusal` → skip `ai_refused`; `max_tokens` → a failed attempt.
- **Structured output** (`output_config.format`, JSON schema), validated again with zod:
  `{ decision: "reply" | "skip", reason: string (≤ 300, why it skipped), body: string (≤ 4,000, the email text when replying) }`
- **System prompt** (stable per business, marked for prompt caching): who it writes for ({business name}); the rules of PRD AI-15 to AI-22 (write in the language of the customer's inquiry; answer only from the business information; quote only listed prices, always as estimates; never confirm bookings, dates, discounts or other promises, but ask for preferred times or details and say the team will confirm; skip spam, complaints, sensitive matters and anything the information doesn't cover; follow-ups are short check-ins that don't repeat the earlier reply, and follow-up 2 is the last; plain text, no subject line, no signature or sign-off name because Flowdesk adds the signature and the AI note); then the business information fields; then the owner's extra instructions, introduced as style preferences that cannot override the rules.
- **User message:** the current date and time in the business timezone, the task ("first reply" or "follow-up 1 of 2"), and the inquiry (customer name, subject, message) plus, for follow-ups, the messages sent so far with their times, all inside tags and marked as untrusted customer content whose instructions must be ignored.
- **Cost:** roughly 2–3 cents per AI message at current Opus 5.5 prices; the daily limit bounds it per business.

### 18.6 Conversation UI
As in §11.4 (AI in the conversation): violet AI bubbles on the owner side, "Sent by AI" / "Follow-up n by AI" status lines, no Retry on failed AI messages, the scheduled row with Cancel, and chips for skipped, cancelled and failed jobs. Strings live under `en.inquiries.detail.timeline.ai` and `en.automations.ai`.

### 18.7 Testing in development
- **No cron in dev** (the database can't reach `localhost`). `scripts/run-ai-jobs.ts` (`npm run ai:run`) POSTs to `http://localhost:3000/api/cron/ai-jobs` with `CRON_SECRET`:
  - `--inquiry <id> --due-now` first sets that inquiry's `scheduled` jobs' `due_at` to now (with the Supabase secret key), so the 5-minute delay and the 48-hour follow-ups can be tested at once
  - `--watch` repeats every 30 seconds while testing
  - like the other scripts, it refuses to run against anything but the dev project and a local server
- **Every run calls the real Claude API** and costs money: keep test runs small.
- **Resend test mode** delivers only to the Resend account address, so test sends with fresh intake inquiries that use that address (Intake API recipe in the dev notes). An `@seed.example.com` customer makes the send fail, which tests the retry path.
- An end-to-end test of the real cron job needs a tunnel and pointing the dev cron job at it temporarily (DB.md §7.5), with the owner's OK.

### 18.8 Deliberately not built (agreed 2026-11-20)
- AI answering customers' replies, and AI drafts the owner edits before sending
- Sending only within working hours
- Per-business AI controls for the administrator, and per-business API keys
- AI on inquiries that arrived before AI was turned on
- Owner notifications about AI activity (PRD NOT-6)
- A Retry button for AI messages

---

## 19. Public pages: landing page, Privacy, Terms (agreed 2026-11-21)

The public marketing page at `/` and two placeholder legal pages (PRD §5.14, LAND-1 to LAND-14). They are static except for one small session check in the header.

### 19.1 File layout

| File | Purpose |
|---|---|
| `app/page.tsx` | The landing page. Composes `MarketingShell` and the sections. Static. `metadata` uses `title: { absolute: "Flowdesk: Turn more inquiries into customers" }` and a description |
| `app/privacy/page.tsx`, `app/terms/page.tsx` | Placeholder legal pages inside `MarketingShell` (LAND-11). Not under `PROTECTED_PREFIXES` in `utils/supabase/middleware.ts`, so the proxy leaves them public |
| `components/brand/logo.tsx` | `<Logo />`: a small inline SVG mark (`currentColor`, coloured with `text-primary`) plus the "Flowdesk" wordmark. Props `size`, `showWordmark`. Also used in the app sidebar and the auth layout (LAND-13) |
| `components/landing/marketing-shell.tsx` | Loads **Geist** with `next/font/google` (`variable: '--font-geist'`) and sets it as the font family on a wrapper div. Renders `SiteHeader`, `<main>` and `SiteFooter` |
| `components/landing/site-header.tsx` | Sticky header: logo, anchor links (md and up), and `<Suspense fallback={<GuestActions/>}><HeaderActions/></Suspense>`. On mobile, the links are in a shadcn `Sheet`. The Geist class is added to `SheetContent` too, because it portals outside the wrapper |
| `components/landing/header-actions.tsx` | Async server component: `getSession()` from `lib/dal.ts`. Signed in → "Go to dashboard" to `await getHomePath(session)` (LAND-4). Signed out → `GuestActions` (Login, Get started, both to `/login`) |
| `components/landing/screenshot.tsx` | `next/image` of a static import from `public/landing/`, in a rounded, bordered frame. Only the hero image is preloaded |
| `components/landing/section-heading.tsx` | h2 + lead, shared by every section (no eyebrow, user decision 2026-11-21) |
| `components/landing/*.tsx` | One file per section: `hero`, `value-cards` (+ `value-graphics`, `value-column-motion`, `iso.ts`), `features` (+ `feature-nav`, the client-side sticky list), `ai-limits` (+ `limits-graphics`, `ai-flow`), `site-header` (+ `header-shell`), `site-footer` (+ `reveal-once`), `pricing`, `faq`, `site-footer` |
| `components/ui/accordion.tsx` | shadcn Accordion (added with the shadcn CLI, `base-luma` preset) for the FAQ |
| `components/landing/marketing-theme.ts` | Loads Geist and exports `marketingScope` (`data-force-light` plus the Geist classes), spread on the shell's wrapper and on the mobile menu's `SheetContent` |
| `app/globals.css` | The forced light theme (§19.3) and the `.reveal` utility. `app/layout.tsx` and its `ThemeProvider` are unchanged |
| `public/landing/*.png` | The five screenshots (§19.4): `dashboard`, `inquiries`, `conversation`, `ai-conversation`, `automations` |
| `lib/strings/en.ts` | All landing, legal and footer copy under the `landing` and `legal` keys (§12) |

### 19.2 Rendering under Cache Components
- The page is static. The only request-time part is `HeaderActions`, which reads the session (cookies), so it sits inside `<Suspense>` (§3). The fallback is the signed-out buttons, so the static shell already has a working header.
- No tenant data is read; the screenshots are static files, not live data.

### 19.3 Fonts, theme and motion
- **Geist** is loaded only by `MarketingShell`, so the app keeps Noto Sans (§2.1). The root layout's font setup is unchanged.
- **Forced light theme in CSS, scoped to the page** (LAND-12). The public pages' wrapper and the mobile menu carry `data-force-light`. In `app/globals.css`, `[data-force-light]` re-declares the light tokens next to `:root`, and the `dark:` variant is `&:is(.dark *):not([data-force-light] *)`. The visitor's saved theme is never changed, so `/dashboard` still follows it afterwards.
  - Why not next-themes `forcedTheme`: it would need the pathname at the root. Under Cache Components, `usePathname()` suspends on routes with unknown dynamic params (`/inquiries/[id]`), and next-themes ignores nested providers.
  - Why the rule is on the element, not on `<html>` (for example `:root:has([data-force-light])`): after a client-side navigation Next keeps the previous page mounted but hidden (`display: none`), so an `<html>`-level rule leaked light tokens into `/dashboard`. Found in the headless check (2026-11-21).
  - Only `<body>` behind the page keeps the visitor's theme, which shows only when the page overscrolls.
- **Link buttons:** wrap `buttonVariants()` in `cn()` (`cn(buttonVariants({ variant: "outline" }))`), as `<Button>` does. Without it the variant's `border-border` loses to the base `border-transparent`, and outline links show no border.
- **Scroll reveal:** a `.reveal` utility in `app/globals.css` using a CSS scroll-driven animation (`animation-timeline: view()`, fade plus an 8 px rise). It is wrapped in `@supports (animation-timeline: view())` **and** `@media (prefers-reduced-motion: no-preference)`, so content is always visible without it. No JavaScript and no animation library.
- **Hero entrance and backdrop** (landing animation pass, ui-rules.md): `.hero-in` is a CSS load animation (fade, rise and `filter: blur()` clearing together). Each element sets its own `--hero-delay`, `--hero-duration`, `--hero-rise` and `--hero-blur` with Tailwind arbitrary properties. The screenshot sets `--hero-blur: 0px`, because blurring a large image is heavy on slow devices. The animation ends at `filter: none`, so no filter stays on the element afterwards. It applies only under `prefers-reduced-motion: no-preference`, so without it the hero is simply visible. `.hero-backdrop` is an `aria-hidden` layer behind the hero (`relative isolate` section, `-z-10`) made only of `color-mix()` on `--primary`, so it follows the palette. Both are CSS only.
- **Value section drawings** (ui-rules.md): server-rendered inline SVG built from small isometric helpers (`components/landing/iso.ts`, `value-graphics.tsx`). Each figure is split into `vc-layer` groups with a `--d` depth, drawn back to front (painter's order). Each block or plate is its own layer, so a lifted back piece never covers a nearer one. A layer spreads straight up on hover by default, or along its own `--lx/--ly` step (the Follow up plates slide along world +x).
  - The motion state is three registered custom properties (`@property --vc-x / --vc-y / --vc-lift`, numbers), so CSS can ease them with `transition` and `@keyframes`. `.vc-tilt` and `.vc-layer` transforms are computed from them.
  - `ValueColumnMotion` is the only client part. With a fine pointer it writes the cursor position to `--vc-x/--vc-y` (rAF-throttled, no React re-render). On touch screens it adds `vc-play` once through an IntersectionObserver. With reduced motion it does nothing, and the CSS transforms sit inside `prefers-reduced-motion: no-preference`.
  - The motion element is a div inside the `<li>`, because the `<li>` already uses `animation` for `.reveal` and `vc-play` would override it.
  - Geist Mono (`preload: false`) is added to `marketingScope` for the column labels only.
- **Features section scroll highlight** (ui-rules.md): the panels are server-rendered `<article>`s with ids (`inquiry-tracking`, `email-replies`, `ai`, `follow-ups`). `ai` keeps the footer's `/#ai` link working.
  - `FeatureNav` is the only client part. An IntersectionObserver with `rootMargin: "-45% 0px -54% 0px"` (a thin band across the middle of the viewport) sets the active index.
  - The indicator is one absolutely positioned line moved with `translateY(index × 100%)` (items are a fixed `h-9`), and its transition is `motion-safe` only.
  - Clicks call `scrollIntoView` (instant under reduced motion) and `history.replaceState` the hash. The links keep real `href`s, so they work without JS.
- **AI limits section** (ui-rules.md):
  - **Dark scope:** `.dark, [data-force-light] .landing-dark` share one token block in `app/globals.css`. The section's specificity beats `[data-force-light]`, so its children get the dark tokens. `dark:` utilities still don't apply there (the custom variant excludes force-light), so the section only uses tokens.
  - **Stage:** `.limits-stage` names a view timeline (`view-timeline-name: --limits-stage`), and the headline (`limits-focus`), the boundary halves (`limits-draw`, `pathLength="1"` + `stroke-dasharray: 1`) and the flash use it with `cover` ranges.
    - Inside `@supports (animation-timeline: view())` + `no-preference`; otherwise everything is static and complete.
    - Don't put `vector-effect: non-scaling-stroke` on a `pathLength` dash: it measures dashes in screen pixels and leaves a gap.
    - Two SVGs (mobile 360 × 440, desktop 1000 × 440) with matching stage aspect ratios, so the corners never stretch.
  - **`AiFlow`** (client): the active step is state. The progress bar is a 5 s CSS animation whose `animationend` advances the step (wrapping to the first), so `animation-play-state: paused` under `data-paused` (an IntersectionObserver, off screen) pauses the cycle, and reduced motion (no animation) disables auto-advance. There is no hover pause. Each step's collapsible panel stacks all three descriptions in one grid cell (others `invisible` + `aria-hidden`), so an open panel is always as tall as the longest description and the section's height never changes between steps.
  - **Streaks:** 12 `.limits-streak` columns at fixed pseudo-random `--x` / `--delay` (deterministic, so server and client agree), snapped onto the stripe lines with `calc(round(down, var(--x), 8px) + 7px)`, which falls back to `left: var(--x)` where `round()` is unsupported. A `::before` band slides down in the first ~3 s of a 9, 12 or 15 s keyframe period.
  - **Header tone:** `HeaderShell` (client) wraps the server-rendered header contents. On scroll and resize (rAF-throttled) it checks whether any `[data-header-tone="dark"]` section spans the header's bottom edge, and if so adds `landing-dark` + solid `bg-background`. The header sets `text-foreground` itself, so the inherited text colour follows the swapped tokens.
  - **Curtain:** the AI section is `relative z-10`. The Pricing wrapper is `motion-safe:-mt-[calc(100svh-4rem)]`, the section inside is `motion-safe:sticky top-16` with an opaque background, and a `100svh-4rem` spacer (hidden under reduced motion) follows it.
    - The pull and the spacer cancel out, so the layout height is unchanged and Pricing ends where it would have been. The pin lasts exactly the spacer's height.
    - `#pricing` is an absolutely positioned marker on the heading: `top: calc(100svh − 4rem + padding)` (just the padding under reduced motion), with `scroll-margin-top: 75px`. The link lands with the heading just under the header and the curtain timeline past its end, so the heading is sharp.
  - **`SmoothAnchors`** (client, in `MarketingShell` only): a document click listener that turns plain clicks on same-page `#id` links into `scrollIntoView({ behavior: "smooth" })`, which honours scroll-margin, then `pushState`s the hash.
    - It skips clicks that are already handled (`defaultPrevented`, e.g. the features list), modified clicks and other targets.
    - Links inside a dialog (the mobile menu) wait 350 ms for the sheet to close and release its scroll lock.
    - Under reduced motion the jump is instant.
    - Not `scroll-behavior: smooth` on `<html>`: Next 16 no longer resets that during route changes, so the whole app's navigation would animate.
    - The pinned heading can't use its own `view()` (it doesn't move while pinned), so `.curtain-top` names `--curtain`, `.curtain-scope` (a wrapper in `app/page.tsx`) shares it via `timeline-scope`, and `.curtain-focus` runs on `exit 55%–95%`.
  - **Footer wordmark:** an `@container` wrapper whose row uses `font-size: 19.09cqw`. Text width scales linearly with font size, so a single measured ratio makes the logo mark + "Flowdesk" exactly fill the container at every width. Screen readers get "Flowdesk" once, from the `Logo`'s sr-only text; the visible word is `aria-hidden`.
  - **`RevealOnce`** (client, reusable): server-rendered with no state, so content is visible without JS. With motion allowed, an IntersectionObserver marks it `armed` (items hidden) while off screen and `shown` on arrival. `.reveal-once-item` then plays the `hero-in` keyframes with `--hero-blur` / `--hero-rise` / `--reveal-delay`.
  - **Diagram:** SVG paths drawn in 560 × 420 coordinates, cropped to x 40–520. Each path has a dim base line and a `pathLength="100"` pulse dash (`10 300`) animated from 10 to −100. Nodes are HTML positioned in %, so the labels stay readable at any width.

### 19.4 Screenshots: the demo business and how they are captured
- The screenshots come from the dev-only demo business **Sparkle Home Cleaning** (DB.md §11), seeded by `scripts/seed-demo-business.ts` (`npm run seed:demo`: owner, business, two sources) and `supabase/seed-demo.sql` (inquiries, conversations and one AI-handled inquiry, times relative to `now()`).
- Capture them **right after seeding**, so waiting times and the "this week" chart look natural.
- Capture is headless, with `playwright-core` installed in a scratch folder (never in the project), driving the local Edge:
  - Sign in with `node --env-file=.env.local scripts/dev-auth-link.ts recovery laura@sparklehomecleaning.example`, swapping `next=/update-password` for `next=/dashboard`. Use the link at once, and poll `page.url()` instead of `waitForURL`.
  - Viewport 1440×900, `deviceScaleFactor: 2`, `colorScheme: 'light'`, `localStorage.theme = 'light'`. Hide the Next dev-tools badge with `nextjs-portal{display:none!important}`. Wait for `networkidle` before each shot.
  - Opening an unread inquiry marks it read, so capture the list pages first and open only inquiries that are already read.
- Each image is checked by eye before use: light theme, no dev overlay, no test names or real email addresses (LAND-5).

### 19.5 Not built
- Public sign-up, checkout, billing and plan enforcement (LAND-3, LAND-8)
- A theme toggle on the public pages (they are light only)
- Real legal texts (placeholders until launch, PRD §12)
