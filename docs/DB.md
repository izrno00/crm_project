# Flowdesk: Database Schema

| | |
|---|---|
| Database | Supabase Postgres (dev project `zbpimhaqjuabdzjruxjd`; prod project created before launch) |
| Schemas used | `public` (exposed through the Supabase Data API), `private` (internal helpers, not exposed), `auth` and `storage` (managed by Supabase) |
| Related | [PRD.md](PRD.md) (product requirements), [Tech.md](Tech.md) (architecture) |
| Status | Migrated to the dev project on 2026-11-07 (9 migrations in `supabase/migrations/`). Migrations 10–12 (ongoing conversations, agreed 2026-11-20) were applied on 2026-11-20 in Phases 10 and 11 (§12). Prod not created yet |

This document is the source of truth for the schema. Migrations in `supabase/migrations/` implement it. If the two ever differ, update this document in the same change.

---

## 1. Design principles

1. **Tenant key on every tenant table.** Every table holding business data has a `business_id` column, even when it could be derived through a parent. This keeps access rules simple and fast.
2. **Row Level Security (RLS) everywhere.** RLS is enabled on every table in `public`. Access is granted only by explicit policies. The `anon` role gets nothing; the website intake goes through the server.
3. **Cross-tenant links are impossible.** Child rows reference parents with **composite foreign keys** `(id, business_id)`. For example, an inquiry cannot point at another business's customer.
4. **Status is derived, not stored.** New, Awaiting and Answered are calculated from `last_customer_message_at` and `answered_at`. No scheduled job is needed.
5. **Writes that must stay consistent go through SQL functions and triggers.** Intake, onboarding and status actions run inside one transaction, and their timeline events are written at the same time. Message triggers keep the inquiry's answered state, activity time, message count, read state and events in step with its messages.
6. **Ready for later.**
   - Memberships have roles.
   - Businesses have a `pending` status.
7. **Conventions.**
   - Names are `snake_case`; tables are plural.
   - Primary keys are `uuid` with a `gen_random_uuid()` default.
   - Times are `timestamptz` (stored in UTC, displayed in the business timezone).
   - Email addresses are `citext` (case-insensitive).
   - Every mutable table has `created_at` and `updated_at`.

---

## 2. Entity relationship diagram

```mermaid
erDiagram
    AUTH_USERS ||--|| PROFILES : "has"
    AUTH_USERS ||--o| PLATFORM_ADMINS : "may be"
    AUTH_USERS ||--o{ MEMBERSHIPS : "has"
    BUSINESSES ||--o{ MEMBERSHIPS : "has"
    BUSINESSES ||--o{ INQUIRY_SOURCES : "connects"
    BUSINESSES ||--o{ CUSTOMERS : "has"
    BUSINESSES ||--o{ INQUIRIES : "receives"
    CUSTOMERS ||--o{ INQUIRIES : "submits"
    INQUIRY_SOURCES |o--o{ INQUIRIES : "received via"
    INQUIRIES ||--o{ MESSAGES : "has"
    CUSTOMERS ||--o{ MESSAGES : "addressed to / from"
    INQUIRIES ||--o{ INQUIRY_EVENTS : "has"
    MESSAGES |o--o{ INQUIRY_EVENTS : "referenced by"
    INQUIRIES |o--o{ INBOUND_EMAILS : "matched to"
    MESSAGES |o--o| INBOUND_EMAILS : "imported as"

    BUSINESSES {
        uuid id PK
        text name
        text slug UK
        business_status status
        citext sender_email
    }
    INQUIRY_SOURCES {
        uuid id PK
        uuid business_id FK
        text public_key UK
        text_array allowed_origins
    }
    CUSTOMERS {
        uuid id PK
        uuid business_id FK
        citext email
    }
    INQUIRIES {
        uuid id PK
        uuid business_id FK
        uuid customer_id FK
        uuid source_id FK
        timestamptz answered_at
        timestamptz read_at
        timestamptz archived_at
        timestamptz last_customer_message_at
        timestamptz last_activity_at
        text reply_token UK
    }
    INBOUND_EMAILS {
        uuid id PK
        text provider_email_id UK
        uuid inquiry_id FK
        uuid message_id FK
        text outcome
    }
    MESSAGES {
        uuid id PK
        uuid inquiry_id FK
        message_direction direction
        message_status status
        text rfc_message_id UK
    }
    INQUIRY_EVENTS {
        uuid id PK
        uuid inquiry_id FK
        inquiry_event_type type
    }
```

`rate_limits` stands alone and is not shown.

### Delete behaviour (cascades)
| When this is deleted | These are deleted too | These are kept (link set to null) |
|---|---|---|
| business | memberships, inquiry_sources, customers, inquiries, messages, inquiry_events, inbound_emails | — |
| auth user | profile, platform_admins row, memberships | `messages.sent_by`, `inquiry_events.actor_id` |
| customer | all their inquiries, messages (both directions), events and matched inbound_emails | — |
| inquiry | its messages, events and matched inbound_emails | — |
| inquiry source | — | `inquiries.source_id` |
| message | events and the inbound_emails row referencing it | — |

`inbound_emails` rows that matched no inquiry (`unmatched`) have no inquiry to cascade from. They are deleted by the inbound pipeline after 30 days, together with `ignored` rows (§5.11, PRD PRIV-6).

Referential cascades are not subject to RLS. Deleting a customer as an owner removes all their data in one statement.

---

## 3. Extensions

| Extension | Schema | Used for |
|---|---|---|
| `citext` | `extensions` | Case-insensitive email columns |
| `pg_trgm` | `extensions` | Fast `ILIKE '%term%'` search on inquiries |
| `pgcrypto` | `extensions` | `gen_random_bytes()` for form keys and reply tokens (enabled by default on Supabase) |

---

## 4. Enum types

| Type | Values | Notes |
|---|---|---|
| `business_status` | `pending`, `active`, `suspended` | `pending` is reserved for future self-registration |
| `membership_role` | `owner`, `member` | MVP uses only `owner` |
| `message_direction` | `outbound`, `inbound` | `outbound` = the owner's replies; `inbound` = imported customer replies (Phase 11) |
| `message_status` | `sending`, `sent`, `failed`, `received` | `received` is used by every inbound message |
| `inquiry_event_type` | `received`, `reply_sent`, `reply_failed`, `marked_answered`, `marked_unanswered`, `archived`, `restored`, `customer_replied` | Feeds the timeline and the dashboard activity feed. `customer_replied` is added by migration 11 on its own, because Postgres cannot use a new enum value in the transaction that adds it |

The derived inquiry status (`new`, `awaiting`, `answered`) is **not** an enum column. It is computed in `inquiries_view` (§6).

---

## 5. Tables

### 5.1 `businesses`
One row per business on the platform.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `name` | text | no | | 1–200 chars |
| `slug` | text | no | | Unique. Lowercase kebab-case (`^[a-z0-9]+(-[a-z0-9]+)*$`). Used in the default sender address |
| `email` | citext | no | | Business email: notifications, BCC copies. Emails from this address to a reply address are not imported (PRD IN-4) |
| `website` | text | yes | | Public website URL (informational) |
| `logo_path` | text | yes | | Object path in the `business-logos` storage bucket |
| `timezone` | text | no | `'UTC'` | IANA name (e.g. `Europe/Berlin`). The app validates it against `Intl.supportedValuesOf('timeZone')` |
| `status` | business_status | no | `'active'` | `suspended` blocks owner access and intake |
| `notify_new_inquiry` | boolean | no | `true` | Email the business on each new inquiry. Toggle on the Email tab (PRD NOT-2) |
| `notify_customer_reply` | boolean | no | `true` | Email the business when a customer replies (PRD NOT-4). Added by migration 12 |
| `bcc_replies` | boolean | no | `false` | BCC the business email on every reply |
| `signature` | text | yes | | Plain text, max 1000 chars. `null` = default (owner name + business name) |
| `sender_name` | text | no | | The "From" display name. Defaults to `name` at creation |
| `sender_email` | citext | no | | The "From" address, e.g. `acme@mail.<platform-domain>`. **Admin only** |
| `reply_to_email` | citext | yes | | **Fallback only, no longer editable in the app** (2026-11-20). Replies use the inquiry's reply address (`reply+{reply_token}@{INBOUND_EMAIL_DOMAIN}`); this column (or `email` when null) is the Reply-To only when no inbound domain is configured. Also treated as the business's own address by the inbound pipeline |
| `custom_sending_domain` | text | yes | | A domain verified in Resend for this business. **Admin only**, for reference |
| `created_at` | timestamptz | no | `now()` | |
| `updated_at` | timestamptz | no | `now()` | Trigger-maintained |

Constraints: `unique (slug)`, plus `check` constraints for the name length, slug format and signature length.

### 5.2 `profiles`
Extra data for each auth user. A trigger creates a profile when a user is created.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | | PK, FK → `auth.users(id)` on delete cascade |
| `full_name` | text | no | `''` | Max 200 chars |
| `created_at` | timestamptz | no | `now()` | |
| `updated_at` | timestamptz | no | `now()` | |

The login email lives in `auth.users.email`. It is not duplicated here.

### 5.3 `platform_admins`
Users with access to `/admin`. No client policies can write to it, so nobody can make themselves an admin. Rows are added manually in the Supabase dashboard (SQL editor).

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `user_id` | uuid | no | | PK, FK → `auth.users(id)` on delete cascade |
| `created_at` | timestamptz | no | `now()` | |

### 5.4 `memberships`
Links users to businesses. Many-to-many is ready for employees later; the MVP UI assumes one business per user.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `business_id` | uuid | no | | FK → `businesses(id)` on delete cascade |
| `user_id` | uuid | no | | FK → `auth.users(id)` on delete cascade |
| `role` | membership_role | no | `'owner'` | |
| `created_at` | timestamptz | no | `now()` | |

Constraints: `unique (business_id, user_id)`.

### 5.5 `inquiry_sources`
A connected website or form. Only the admin manages these; owners can read them.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `business_id` | uuid | no | | FK → `businesses(id)` on delete cascade |
| `name` | text | no | | e.g. "Main website", max 100 chars |
| `public_key` | text | no | `private.generate_public_key()` | Unique. Format `pk_` + 40 hex chars. Rotate with `update … set public_key = default` |
| `allowed_origins` | text[] | no | `'{}'` | Exact origins such as `https://acme.com`, `https://www.acme.com`, `http://localhost:3000` (no paths, no trailing slash) |
| `is_active` | boolean | no | `true` | Inactive sources reject submissions |
| `created_at` | timestamptz | no | `now()` | |
| `updated_at` | timestamptz | no | `now()` | |

Constraints: `unique (public_key)`, `unique (id, business_id)` (target for composite FKs), and `check (public_key ~ '^pk_[0-9a-f]{40}$')`.

### 5.6 `customers`
One row per distinct email per business. Inquiries, replies in both directions and (later) invoices hang off it.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `business_id` | uuid | no | | FK → `businesses(id)` on delete cascade |
| `email` | citext | no | | |
| `name` | text | no | | The latest name submitted with this email |
| `created_at` | timestamptz | no | `now()` | |
| `updated_at` | timestamptz | no | `now()` | |

Constraints: `unique (business_id, email)`, `unique (id, business_id)`.

### 5.7 `inquiries`
One row per form submission.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `business_id` | uuid | no | | FK → `businesses(id)` on delete cascade |
| `customer_id` | uuid | no | | Composite FK `(customer_id, business_id)` → `customers(id, business_id)` on delete cascade |
| `source_id` | uuid | yes | | Composite FK `(source_id, business_id)` → `inquiry_sources(id, business_id)` on delete set null (`source_id`) |
| `customer_name` | text | no | | Snapshot as submitted, 1–200 chars |
| `customer_email` | citext | no | | Snapshot as submitted, max 254 chars |
| `subject` | text | no | | 1–200 chars; the inquiry title |
| `message` | text | no | | 1–5000 chars |
| `answered_at` | timestamptz | yes | | Set by a sent reply that answers the customer's latest message, or by a manual mark. Cleared when a newer customer reply arrives (§7.4) |
| `answered_manually` | boolean | no | `false` | `true` when set by "Mark as answered". Cleared together with `answered_at` |
| `read_at` | timestamptz | yes | | `null` = unread. A customer reply sets it back to `null` |
| `seen_until` | timestamptz | yes | | When the owner last had the inquiry open before it became unread again: the old `read_at`, copied by a trigger (§7.4). Customer replies received after it get the "New" marker. `null` = never read. Migration 12 |
| `archived_at` | timestamptz | yes | | `null` = not archived. A customer reply clears it (auto-restore) |
| `last_customer_message_at` | timestamptz | no | `now()` | The customer's latest message: `created_at` until they reply, then their latest reply's `received_at`. **The status clock** (§6). Migration 12, backfilled with `created_at` |
| `last_activity_at` | timestamptz | no | `now()` | The latest sent reply or customer reply, else `created_at`. Status changes do not move it. Sorts the list. Migration 10, backfilled with `greatest(created_at, max sent_at)` |
| `message_count` | integer | no | `0` | Sent outbound replies + inbound customer replies. Failed, sending and unknown replies are not counted; a retried reply is counted once it is sent. The list shows `message_count + 1` (the original inquiry included). Migration 10, backfilled with the same rule |
| `reply_token` | text | no | `encode(extensions.gen_random_bytes(16), 'hex')` | Unique, 32 hex chars. The inquiry's reply address is `reply+{reply_token}@{INBOUND_EMAIL_DOMAIN}`. Never sent to the browser |
| `ip_hash` | text | yes | | SHA-256 of salt + visitor IP. Never the raw IP |
| `origin` | text | yes | | The `Origin` the request came from |
| `user_agent` | text | yes | | Truncated to 500 chars |
| `search_text` | text | no | generated | `generated always as (lower(customer_name \|\| ' ' \|\| customer_email::text \|\| ' ' \|\| subject)) stored` |
| `created_at` | timestamptz | no | `now()` | Submission time |
| `updated_at` | timestamptz | no | `now()` | |

Constraints:
- `unique (id, business_id)` and `unique (reply_token)`
- length checks as above
- `check (not answered_manually or answered_at is not null)`

Owners can update only `read_at` (§8.3). `seen_until`, `last_customer_message_at`, `last_activity_at` and `message_count` are written by triggers only.

### 5.8 `messages`
The conversation. Outbound rows are the owner's replies (written by the reply action). Inbound rows are imported customer replies (written by the inbound pipeline, Phase 11).

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK. Also used in the `Message-ID` header and the Resend idempotency key |
| `business_id` | uuid | no | | FK → `businesses(id)` on delete cascade |
| `inquiry_id` | uuid | no | | Composite FK `(inquiry_id, business_id)` → `inquiries(id, business_id)` on delete cascade |
| `customer_id` | uuid | no | | Composite FK `(customer_id, business_id)` → `customers(id, business_id)` on delete cascade |
| `direction` | message_direction | no | `'outbound'` | |
| `status` | message_status | no | | See the check constraint below |
| `from_name` | text | yes | | Outbound: snapshot of the sender name. Inbound: the display name in the email's From |
| `from_email` | citext | no | | Outbound: snapshot of the sender address. Inbound: the sender's address (may differ from the customer's, PRD IN-3) |
| `to_email` | citext | no | | Outbound: the customer. Inbound: the reply address it was sent to |
| `reply_to_email` | citext | yes | | Outbound snapshot (the inquiry's reply address). Null for inbound |
| `bcc_email` | citext | yes | | Set when BCC was applied |
| `subject` | text | no | | e.g. `Re: <inquiry subject>` |
| `content` | text | no | | Outbound: what the owner wrote, 1–10,000 chars. Inbound: the customer's new text with the quoted part removed, 0–20,000 chars (empty when the email had only attachments) |
| `body_text` | text | no | | Outbound: the full plain-text email as sent (content + signature + quote). Inbound: the full email as plain text, max 200,000 chars |
| `body_html` | text | yes | | Outbound: the full HTML email as sent. **Always null for inbound** (customer HTML is never stored or rendered) |
| `attachment_names` | text[] | no | `'{}'` | Inbound: filenames of attachments that were not imported. Migration 12 |
| `is_truncated` | boolean | no | `false` | Inbound: `content` or `body_text` was cut to its limit (PRD IN-9). Migration 12 |
| `provider` | text | no | `'resend'` | |
| `provider_message_id` | text | yes | | Outbound: Resend email id after acceptance. Inbound: Resend's received-email id |
| `rfc_message_id` | text | no | | Unique. Outbound: `<{id}@{sending domain}>`. Inbound: the email's own `Message-ID`, or `<inbound-{uuid}@flowdesk.invalid>` when it has none. A second import of the same email hits this constraint |
| `in_reply_to` | text | yes | | `Message-ID` this email replies to. Outbound follow-ups: the latest earlier message of the conversation |
| `references_header` | text | yes | | Space-separated `References` chain (`references` is a reserved word). Outbound follow-ups: the first earlier `Message-ID` plus the last 10 |
| `error_message` | text | yes | | The last provider error, for failed sends |
| `attempt_count` | integer | no | `0` | Incremented on each send attempt |
| `last_attempt_at` | timestamptz | yes | | |
| `sent_by` | uuid | yes | | FK → `auth.users(id)` on delete set null |
| `sent_at` | timestamptz | yes | | When the provider accepted it |
| `received_at` | timestamptz | yes | | Inbound: when Resend received the email |
| `created_at` | timestamptz | no | `now()` | Outbound: when the owner sent it from the composer. Decides whether a sent reply answers the customer's latest message (§7.4) |
| `updated_at` | timestamptz | no | `now()` | |

Constraints:
- `unique (rfc_message_id)`
- Any number of replies per inquiry (migration 10 dropped `messages_one_outbound_per_inquiry`). A double submit still cannot send twice, because the composer's message id is the primary key
- `messages_content_by_direction`: `check ((direction = 'outbound' and char_length(content) between 1 and 10000) or (direction = 'inbound' and char_length(content) <= 20000))` (migration 12). It replaces `messages_content_length` (`between 1 and 10000` for all rows), which migration 12b drops
- `check ((direction = 'outbound' and status in ('sending','sent','failed')) or (direction = 'inbound' and status = 'received'))`
- `check (status <> 'sent' or sent_at is not null)`

### 5.9 `inquiry_events`
An append-only log for the inquiry timeline and the dashboard activity feed.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `business_id` | uuid | no | | FK → `businesses(id)` on delete cascade |
| `inquiry_id` | uuid | no | | Composite FK `(inquiry_id, business_id)` → `inquiries(id, business_id)` on delete cascade |
| `type` | inquiry_event_type | no | | |
| `actor_id` | uuid | yes | | FK → `auth.users(id)` on delete set null. `null` = system, visitor or customer. A `restored` event with a null actor is the automatic restore by a customer reply |
| `message_id` | uuid | yes | | FK → `messages(id)` on delete cascade, for `reply_sent`, `reply_failed` and `customer_replied` |
| `created_at` | timestamptz | no | `now()` | |

### 5.10 `rate_limits`
A fixed-window counter for the public intake. It is accessed only by the service role.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `key` | text | no | | e.g. `src:<source_id>:ip:<ip_hash>` or `src:<source_id>` |
| `window_start` | timestamptz | no | | Start of the window |
| `hits` | integer | no | `0` | |

PK: `(key, window_start)`. `check_rate_limit` deletes rows older than 1 day as it runs.

### 5.11 `inbound_emails`
Every email Resend delivered to the inbound webhook, with what happened to it (migration 12). It makes webhook retries idempotent and keeps a short audit trail. **Service role only**: RLS is enabled with no policies, and every privilege is revoked from `anon` and `authenticated`.

| Column | Type | Null | Default | Notes |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK |
| `provider` | text | no | `'resend'` | |
| `provider_email_id` | text | no | | Unique. Resend's `email_id`; dev simulations use `sim_<uuid>` |
| `business_id` | uuid | yes | | FK → `businesses(id)` on delete cascade. Set once matched |
| `inquiry_id` | uuid | yes | | Composite FK `(inquiry_id, business_id)` → `inquiries(id, business_id)` on delete cascade. Set once matched |
| `message_id` | uuid | yes | | FK → `messages(id)` on delete cascade. Set when imported |
| `outcome` | text | no | `'pending'` | `pending`, `imported`, `unmatched`, `ignored` or `failed` |
| `reason` | text | yes | | A code: `no_match`, `auto_reply`, `from_business`, `fetch_failed`, `already_imported` |
| `from_email` | citext | yes | | The sender's address |
| `subject` | text | yes | | |
| `received_at` | timestamptz | yes | | Resend's receive time |
| `payload` | jsonb | no | | The webhook event's `data` (metadata only: addresses, subject, attachment metadata) |
| `content` | jsonb | yes | | The fetched text and headers. Kept **only** for `unmatched` and `ignored` rows; `null` for imported rows, whose text lives in `messages` |
| `processed_at` | timestamptz | yes | | When a final outcome was stored |
| `created_at` | timestamptz | no | `now()` | |
| `updated_at` | timestamptz | no | `now()` | Trigger-maintained |

Constraints: `unique (provider_email_id)`, `check (outcome in ('pending','imported','unmatched','ignored','failed'))`.

Retention: rows that end `unmatched` or `ignored` are deleted after 30 days by the inbound pipeline (Tech.md §10.3). Other rows live as long as their inquiry (cascade).

---

## 6. View: `inquiries_view`

This view gives the UI the derived status and flags. It is defined `with (security_invoker = true)`, so the RLS policies of `inquiries` apply to whoever queries it.

```sql
create view public.inquiries_view
with (security_invoker = true) as
select
  i.*,
  case
    when i.answered_at is not null                                 then 'answered'
    when i.last_customer_message_at > now() - interval '48 hours'  then 'new'
    else                                                                'awaiting'
  end                                   as status,
  (i.read_at is null)                   as is_unread,
  (i.archived_at is not null)           as is_archived
from public.inquiries i;
```

| Status | Rule |
|---|---|
| `new` | `answered_at is null and last_customer_message_at > now() - interval '48 hours'` |
| `awaiting` | `answered_at is null and last_customer_message_at <= now() - interval '48 hours'` |
| `answered` | `answered_at is not null` |

Before migration 12 the clock column is `created_at`. Until a customer replies, `last_customer_message_at = created_at`, so the rule is unchanged for inquiries without customer replies.

**Changing the view.** Postgres expanded `i.*` into a fixed column list when the view was created, so new `inquiries` columns do not appear by themselves. Since migration 10 the view lists its columns explicitly, and new columns are **appended at the end** (after `is_archived`). That lets `create or replace view` change it in place: no `drop`, and the view keeps its grants (`anon`: nothing; `authenticated`: select only). Current column order: the 19 original `inquiries` columns, then `status`, `is_unread`, `is_archived`, then `last_activity_at`, `message_count` (migration 10). Migration 12 appends `last_customer_message_at` and `seen_until` the same way. (Dropping and recreating it would also work, but Supabase's default privileges would then grant everything on the new view, so the grants would have to be revoked again.)

For list filters, query the view but **filter on the base columns** (`answered_at`, `last_customer_message_at`, `archived_at`) so indexes are used. The `status` column is for display.

---

## 7. Functions and triggers

### 7.1 Private helpers (schema `private`, not exposed by the API)
All helpers are `security definer`, `stable`, with `set search_path = ''`. `authenticated` gets `usage` on schema `private` and `execute` on `member_business_ids`, `active_business_ids` and `is_platform_admin` only. `service_role` gets `usage` on schema `private` and `execute` on `generate_public_key` (it is the `inquiry_sources.public_key` default, and only the service role inserts sources or rotates keys). Execute on every other `private` function is revoked from `public`, `anon` and `authenticated`.

```sql
create schema if not exists private;

-- Businesses the current user belongs to (any status). Used to read their own business row.
create function private.member_business_ids()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select m.business_id
  from public.memberships m
  where m.user_id = (select auth.uid());
$$;

-- Businesses the current user belongs to that are ACTIVE. Used for all tenant data.
create function private.active_business_ids()
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select m.business_id
  from public.memberships m
  join public.businesses b on b.id = m.business_id
  where m.user_id = (select auth.uid())
    and b.status = 'active';
$$;

create function private.is_platform_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.platform_admins where user_id = (select auth.uid()));
$$;

create function private.generate_public_key()
returns text
language sql volatile set search_path = ''
as $$ select 'pk_' || encode(extensions.gen_random_bytes(20), 'hex'); $$;
```

Policies use the pattern `business_id in (select private.active_business_ids())`. Postgres evaluates the subquery once per statement, not once per row, which is the recommended RLS pattern for performance.

### 7.2 Service-role-only RPCs (schema `public`)
These functions run with the secret key from server code. Execute is **revoked from `public`, `anon` and `authenticated`** and granted to `service_role`.

| Function | Returns | Purpose |
|---|---|---|
| `create_business_with_owner(p_owner_id uuid, p_name text, p_slug text, p_email citext, p_website text, p_timezone text, p_sender_name text, p_sender_email citext, p_allowed_origins text[], p_status business_status default 'active')` | `uuid` (business id) | Admin onboarding (and future self-registration with `p_status => 'pending'`). In one transaction it inserts the business, the owner membership and, if `p_allowed_origins` is not empty, a first source named "Main website" |
| `submit_inquiry(p_source_id uuid, p_name text, p_email citext, p_subject text, p_message text, p_ip_hash text, p_origin text, p_user_agent text)` | `uuid` (inquiry id) | Public intake. Checks that the source is active and its business is active. Upserts the customer (`on conflict (business_id, email) do update set name = excluded.name`), inserts the inquiry and inserts a `received` event. Raises an error if the source or business is not active |
| `check_rate_limit(p_key text, p_max integer, p_window_seconds integer)` | `boolean` (`true` = allowed) | Upserts `(key, window_start)` and increments `hits`. Returns `hits <= p_max`. Deletes rows older than 1 day as it runs |

`submit_inquiry` sketch:
```sql
create function public.submit_inquiry(
  p_source_id uuid, p_name text, p_email extensions.citext, p_subject text,
  p_message text, p_ip_hash text, p_origin text, p_user_agent text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_business_id uuid;
  v_customer_id uuid;
  v_inquiry_id  uuid;
begin
  select s.business_id into v_business_id
  from public.inquiry_sources s
  join public.businesses b on b.id = s.business_id
  where s.id = p_source_id and s.is_active and b.status = 'active';

  if v_business_id is null then
    raise exception 'source_inactive' using errcode = 'P0001';
  end if;

  insert into public.customers (business_id, email, name)
  values (v_business_id, p_email, p_name)
  on conflict (business_id, email) do update set name = excluded.name
  returning id into v_customer_id;

  insert into public.inquiries
    (business_id, customer_id, source_id, customer_name, customer_email,
     subject, message, ip_hash, origin, user_agent)
  values
    (v_business_id, v_customer_id, p_source_id, p_name, p_email,
     p_subject, p_message, p_ip_hash, p_origin, left(p_user_agent, 500))
  returning id into v_inquiry_id;

  insert into public.inquiry_events (business_id, inquiry_id, type)
  values (v_business_id, v_inquiry_id, 'received');

  return v_inquiry_id;
end;
$$;

revoke execute on function public.submit_inquiry from public, anon, authenticated;
grant  execute on function public.submit_inquiry to service_role;
```

### 7.3 Owner-callable RPCs (schema `public`, granted to `authenticated`)

| Function | Security | Behaviour |
|---|---|---|
| `get_dashboard_stats(p_business_id uuid)` | invoker | Returns one row: `total`, `new`, `awaiting`, `answered`, `unread`. Counts **non-archived** inquiries only. New and Awaiting use `last_customer_message_at` (migration 12; `created_at` before). RLS limits rows to the caller's business |
| `get_inquiry_activity(p_business_id uuid, p_days integer default 30)` | invoker | Returns `(day date, inquiries bigint)` for each of the last `p_days` days in the **business timezone**. Days with no inquiries return 0. Non-archived only. Counts inquiries **received** (by `created_at`); customer replies are not counted |
| `mark_inquiry_answered(p_inquiry_id uuid)` | definer + membership check | If `answered_at is null`: sets `answered_at = now()` and `answered_manually = true`, then inserts a `marked_answered` event (actor = caller). Works after a customer reply too. Returns `boolean` (changed) |
| `mark_inquiry_unanswered(p_inquiry_id uuid)` | definer + membership check | Only if `answered_manually` is true **and** no **answering reply** exists: no outbound message with `status = 'sent'` and `created_at >= last_customer_message_at` (migration 12; before it, no sent message at all). Clears `answered_at` and `answered_manually`, then inserts a `marked_unanswered` event. Returns `boolean` |
| `set_inquiry_archived(p_inquiry_id uuid, p_archived boolean)` | definer + membership check | Sets or clears `archived_at` and inserts an `archived` or `restored` event. Returns `boolean` |

The definer functions start with this guard, then use `v_business_id` in their update:
```sql
select i.business_id into v_business_id
from public.inquiries i
where i.id = p_inquiry_id
  and i.business_id in (select private.active_business_ids());
if v_business_id is null then return false; end if;
```

`get_dashboard_stats` sketch:
```sql
create function public.get_dashboard_stats(p_business_id uuid)
returns table (total bigint, new bigint, awaiting bigint, answered bigint, unread bigint)
language sql stable security invoker set search_path = ''
as $$
  select
    count(*),
    count(*) filter (where answered_at is null and last_customer_message_at >  now() - interval '48 hours'),
    count(*) filter (where answered_at is null and last_customer_message_at <= now() - interval '48 hours'),
    count(*) filter (where answered_at is not null),
    count(*) filter (where read_at is null)
  from public.inquiries
  where business_id = p_business_id
    and archived_at is null;
$$;
```

Read/unread is **not** an RPC. Owners update `inquiries.read_at` directly; a column grant allows only that column (§8.3).

### 7.4 Triggers

| Trigger | On | Function | Behaviour |
|---|---|---|---|
| `set_updated_at` | before update on `businesses`, `profiles`, `inquiry_sources`, `customers`, `inquiries`, `messages` | `private.set_updated_at()` | `new.updated_at = now()` |
| `on_auth_user_created` | after insert on `auth.users` | `private.handle_new_user()` (definer) | Inserts `profiles (id, full_name)` from `raw_user_meta_data->>'full_name'` |
| `set_updated_at` | before update on `inbound_emails` | `private.set_updated_at()` | Migration 12 |
| `on_message_status` | after insert or update of `status` on `messages` | `private.handle_message_status()` (definer) | Outbound replies. See below |
| `on_inbound_message` | after insert on `messages`, `when (new.direction = 'inbound')` | `private.handle_inbound_message()` (definer) | Customer replies (migration 12). See below |
| `set_seen_until` | before update of `read_at` on `inquiries` | `private.set_seen_until()` | Migration 12. See below |

These keep the answered state, activity time, message count, read state and timeline correct no matter which code path writes a message.

**`handle_message_status`** runs only for outbound messages whose status changed.
- **`sent`** (a final status: Retry starts only from `failed` or a stale `sending`, so this runs once per reply), in one update of the inquiry:
  - `last_activity_at = greatest(last_activity_at, new.sent_at)` (migration 10)
  - `message_count = message_count + 1` (migration 10)
  - `answered_at = new.sent_at` only when `answered_at is null` **and** `new.created_at >= last_customer_message_at` (the second condition from migration 12). An older failed reply that is retried after the customer replied is sent, but does not answer the newer reply (PRD REP-10)
  - then a `reply_sent` event (`actor_id = new.sent_by`, `message_id = new.id`)
- **`failed`:** a `reply_failed` event with `message_id`. Nothing else changes.

```sql
-- migration 12 version
if new.status = 'sent' then
  update public.inquiries i
     set answered_at = case
           when i.answered_at is null and new.created_at >= i.last_customer_message_at
             then new.sent_at
           else i.answered_at
         end,
         last_activity_at = greatest(i.last_activity_at, new.sent_at),
         message_count    = i.message_count + 1
   where i.id = new.inquiry_id
     and i.business_id = new.business_id;
  -- reply_sent event as before
```

**`handle_inbound_message`** runs once per imported customer reply. In one update of the inquiry:
- `message_count = message_count + 1`
- `last_customer_message_at = greatest(last_customer_message_at, new.received_at)`
- `last_activity_at = greatest(last_activity_at, new.received_at)`
- **reopen**, unless the reply is older than the latest answer: `answered_at = case when answered_at >= new.received_at then answered_at else null end`, and `answered_manually` the same way (`false` when reopened)
- `read_at = null` (PRD IN-8)
- `archived_at = null`. When the inquiry was archived, it also inserts a `restored` event with `actor_id = null` (automatic restore)
- then a `customer_replied` event (`actor_id = null`, `message_id = new.id`)

**`set_seen_until`** keeps the "New" marker's reference point. When `old.read_at is not null and new.read_at is null`, it sets `new.seen_until := old.read_at`. That covers both a customer reply and a manual "Mark as unread". Column grants check only the `SET` list of the statement, so owners still update only `read_at` while the trigger writes `seen_until`.

---

## 8. Row Level Security

### 8.1 Roles
| Role | Who | Access |
|---|---|---|
| `anon` | Not signed in | **None** on any table (all privileges revoked) |
| `authenticated` | Signed-in owners (and admins) | Only through the policies below |
| `service_role` | Server code using `SUPABASE_SECRET_KEY` | Bypasses RLS. Used only by the intake API, the admin area, message writes, notifications and the inbound pipeline (see Tech.md §5) |

Platform admins have **no** policies on inquiries, customers, messages or events (PRD ADM-7). The admin area uses the service role for configuration tables only.

### 8.2 Policies (all `to authenticated`)
"Active" below means `business_id in (select private.active_business_ids())`.

| Table | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| `businesses` | `id in (select private.member_business_ids())` (so suspended owners can still read their status) | — | `id in (select private.active_business_ids())`, restricted columns (§8.3) | — |
| `profiles` | `id = (select auth.uid())` | — (trigger) | `id = (select auth.uid())`, column `full_name` only | — |
| `platform_admins` | `user_id = (select auth.uid())` | — | — | — |
| `memberships` | `user_id = (select auth.uid())` | — | — | — |
| `inquiry_sources` | Active | — | — | — |
| `customers` | Active | — | — | Active |
| `inquiries` | Active | — | Active, column `read_at` only | Active |
| `messages` | Active | — (server writes) | — | — (via cascade) |
| `inquiry_events` | Active | — (functions/triggers) | — | — (via cascade) |
| `rate_limits` | — | — | — | — |
| `inbound_emails` | — | — | — | — |

`rate_limits` and `inbound_emails` have RLS enabled with **no policies**: only the service role uses them.

Example:
```sql
alter table public.inquiries enable row level security;

create policy "members read inquiries"
on public.inquiries for select to authenticated
using (business_id in (select private.active_business_ids()));

create policy "members mark inquiries read"
on public.inquiries for update to authenticated
using      (business_id in (select private.active_business_ids()))
with check (business_id in (select private.active_business_ids()));

create policy "members delete inquiries"
on public.inquiries for delete to authenticated
using (business_id in (select private.active_business_ids()));
```

### 8.3 Column-level grants
Policies decide *which rows* a user can touch; grants decide *which columns*.

```sql
revoke all on all tables in schema public from anon;

-- TRUNCATE, REFERENCES and TRIGGER are not covered by RLS, so they are revoked too.
revoke insert, update, delete, truncate, references, trigger
  on all tables in schema public from authenticated;

grant update (name, email, website, logo_path, timezone, notify_new_inquiry,
              bcc_replies, signature, sender_name, reply_to_email)
  on public.businesses to authenticated;

grant update (full_name) on public.profiles  to authenticated;
grant update (read_at)   on public.inquiries to authenticated;
grant delete on public.inquiries, public.customers to authenticated;

-- migration 12
grant update (notify_customer_reply) on public.businesses to authenticated;
revoke all on public.inbound_emails from anon, authenticated;
```

The `reply_to_email` grant stays (harmless), but the app no longer writes it.

Owners therefore **cannot** change these through the API:
- `businesses`: `slug`, `status`, `sender_email`, `custom_sending_domain`
- `inquiries`: any field except `read_at` (so not `seen_until`, `last_customer_message_at`, `last_activity_at` or `message_count`)
- any row in `messages`, `inquiry_events`, `inquiry_sources`, `memberships` or `platform_admins`
- `inbound_emails` at all (not even select)

---

## 9. Indexes

| Table | Index | Purpose |
|---|---|---|
| `memberships` | `unique (business_id, user_id)`; `(user_id)` | RLS helper lookups |
| `inquiry_sources` | `unique (public_key)`; `(business_id)` | Intake lookup; FK |
| `customers` | `unique (business_id, email)` | Upsert at intake; FK |
| `inquiries` | `(business_id, created_at desc)` | Sort by received, chart, recent inquiries |
| `inquiries` | `inquiries_last_activity_idx`: `(business_id, last_activity_at desc)` | Default list sort by activity (migration 10) |
| `inquiries` | `inquiries_waiting_idx`: `(business_id, last_customer_message_at) where answered_at is null and archived_at is null` | New / Awaiting / Needs attention (migration 12). It replaces `inquiries_unanswered_idx` (the same on `created_at`), which migration 12b drops |
| `inquiries` | `(customer_id)`, `(source_id)` | FKs, "other inquiries from this customer" |
| `inquiries` | `gin (search_text extensions.gin_trgm_ops)` | Search on name, email and subject |
| `inquiries` | `unique (reply_token)` | Inbound matching by reply address |
| `messages` | `(inquiry_id, created_at)` | Timeline |
| `messages` | `(business_id)`, `(customer_id)`, `(sent_by)` | FKs |
| `messages` | `unique (rfc_message_id)`, `(provider_message_id)` | Threading, inbound fallback matching, duplicate imports |
| `inquiry_events` | `(business_id, created_at desc)` | Dashboard activity feed |
| `inquiry_events` | `(inquiry_id, created_at)`, `(message_id)`, `(actor_id)` | Timeline; FKs |
| `inbound_emails` | `unique (provider_email_id)` | Idempotent webhook retries |
| `inbound_emails` | `(inquiry_id)`, `(business_id)`, `(message_id)` | FKs, cascades |
| `inbound_emails` | `(outcome, created_at)` | 30-day pruning of `unmatched` and `ignored` rows |

`messages_one_outbound_per_inquiry` (one reply per inquiry, migration 9) was dropped by migration 10 when follow-ups arrived.

---

## 10. Storage

| Setting | Value |
|---|---|
| Bucket | `business-logos` |
| Public | Yes. Logos appear in emails and must load without auth |
| File size limit | 1 MB |
| Allowed MIME types | `image/png`, `image/jpeg`, `image/webp` |
| Object path | `{business_id}/logo-{timestamp}.{ext}` (a new name per upload avoids stale caches) |

Policies on `storage.objects` (to `authenticated`) for `select`, `insert`, `update` and `delete`:
```sql
bucket_id = 'business-logos'
and (storage.foldername(name))[1] in (select id::text from private.active_business_ids() as id)
```

---

## 11. Seed data (dev only)

`supabase/seed.sql` holds the business data. `scripts/seed-dev-users.ts` creates the auth users with the Admin API, because passwords must be hashed by Supabase Auth.

| Item | Content |
|---|---|
| Users | 1 platform admin, 2 owners (`owner-a@flowdesk.test`, `owner-b@flowdesk.test`, made-up addresses) |
| Businesses | **Test Business A** and **Test Business B** (`test-business-a`, `test-business-b`), both `active`, timezone `Europe/Zagreb` |
| Sources | Each business has "Main website", allowing `http://localhost:5500` (the test website, `npm run test-site`). Test Business A also has "Landing page" (same origin), to test multiple websites |
| Customers / inquiries | 12 customers and 30 inquiries per business, spread over ~42 days: 7 new (< 48 h; some unread; one with a failed reply), 8 awaiting (backdated > 48 h), 12 answered (9 by email, 3 marked answered manually), 3 archived (2 unanswered, 1 answered), 5 unread in total. One returning customer (Marko Kovač) has 3 inquiries. Demo customers use `@seed.example.com` addresses, so no real person is ever emailed |
| Messages | Per business: 10 `sent` replies and 1 `failed` reply (to test Retry) |
| Events | Matching `received` (30), `reply_sent` (10), `reply_failed` (1), `marked_answered` (3) and `archived` (3) events, backdated to when each happened |
| Conversations (Phase 11) | `supabase/seed-conversations.sql`, Test Business A only, on demo inquiries whose customers have `@seed.example.com` addresses (nothing is emailed). **Insert-only**: inbound rows go through the real triggers. (1) A **reopened** conversation: an answered inquiry gets a customer reply and becomes unread and New. (2) A **long thread** of 8 messages, alternating, to test collapsing. (3) An **unusual reply** from a different address with two attachment names. (4) An **archived** inquiry that gets a customer reply and is restored automatically |

Notes on the dev data:
- `supabase/seed.sql` is re-runnable: it first deletes the demo customers (`@seed.example.com`), and the cascade removes their inquiries, messages and events. Real test submissions are kept. The first run on 2026-11-07 was applied without that `DELETE` (the tables were empty), so it was applied once.
- Test Business A's **business email** was changed by hand (not in `seed.sql`) to the developer's own Resend account address. Until a sending domain is verified, Resend only delivers to that address, so this lets the new-inquiry notification email be received. Test Business B keeps its made-up address; its notifications are rejected by Resend and logged, which never affects the stored inquiry (PRD NOT-3).
- For testing replies (2026-11-08), the `inquiries.customer_email` of Test Business A's 20 inquiries without a sent reply, and the `messages.to_email` of its 2 failed replies, were changed by hand (not in `seed.sql`) to the same Resend account address, so replies and Retry are delivered in Resend test mode. The `customers` rows keep their `@seed.example.com` addresses (an email is unique per business). Re-running `seed.sql` undoes this, and so does `update inquiries i set customer_email = c.email from customers c where c.id = i.customer_id` for the business's inquiries.
- `supabase/seed-conversations.sql` was applied once to dev on 2026-11-20 with inserts only. Verifying Phase 11 with `npm run simulate:inbound` the same day added simulated customer replies to four more answered Test Business A inquiries (Maja Knežević "Emergency availability", Marko Kovač "Partnership proposal", Sara Matić "Question about opening hours", Josip Tomić "Booking a visit next week"), and left eight `inbound_emails` rows (imported, ignored and unmatched). The ignored and unmatched rows are pruned after 30 days; a re-seed removes the rest. The same block is appended to `supabase/seed.sql` for future re-seeds; the existing `DELETE` in `seed.sql` is not run as part of this feature.
- Intake was verified end to end on 2026-11-07. It left 3 real test inquiries in Test Business A (subjects "Intake verification (JSON)", "Intake verification (HTML form)" and "Redirect probe"). They were deleted on 2026-11-08 while verifying the inquiry detail page, so Test Business A is back to the 30 seeded inquiries. Their two customers ("Intake Tester" and "Redirect Probe") remain with no inquiries; deleting an inquiry never removes its customer.

Seed data is never applied to production.

---

## 12. Migration order

Migration files are created with `supabase migration new <name>`; the CLI prefixes a timestamp.

1. `extensions_and_enums`: `citext`, `pg_trgm`, the enum types, schema `private`, and `private.generate_public_key()` (it must exist before `inquiry_sources`, which uses it as a column default)
2. `core_tables`: `businesses`, `profiles`, `platform_admins`, `memberships`, `inquiry_sources`
3. `inquiry_tables`: `customers`, `inquiries`, `messages`, `inquiry_events`, `rate_limits`
4. `helper_functions_and_triggers`: the other `private.*` helpers, `set_updated_at`, `handle_new_user`, `handle_message_status`, and the `private` schema grants
5. `rpc_functions_and_view`: `inquiries_view`, the service-only RPCs, the owner RPCs, and execute grants/revokes
6. `rls_policies_and_grants`: enable RLS, the policies, and the column grants
7. `indexes`
8. `storage_business_logos`: the bucket and storage policies
9. `one_reply_per_inquiry`: the partial unique index `messages_one_outbound_per_inquiry` (Phase 6, 2026-11-08)
10. `follow_up_replies` (Phase 10, applied 2026-11-20 as `20261120153021`):
    - `inquiries.last_activity_at` and `inquiries.message_count` (with `check (message_count >= 0)`), with their backfills (§5.7)
    - the new `handle_message_status` `sent` branch (activity time and count; §7.4)
    - `inquiries_last_activity_idx`
    - `create or replace` `inquiries_view` with the two columns appended (§6)

    10b. `follow_up_replies_drop_one_reply_index` (`20261120154000`): `drop index if exists messages_one_outbound_per_inquiry`. The Supabase MCP declines destructive statements, so on dev the owner ran this drop in the SQL editor; it is therefore not in dev's migration history, and `if exists` keeps a later `db push` safe.
11. `customer_replied_event` (Phase 11, applied 2026-11-20 as `20261120155529`): `alter type public.inquiry_event_type add value 'customer_replied'`, on its own (§4)
12. `inbound_replies` (Phase 11, file `20261120160000`). The MCP declined it on 2026-11-20 (it backfills every inquiry and revokes privileges), so on dev the owner ran it in the SQL editor together with 12b on 2026-11-20; neither is in dev's migration history:
    - `inquiries.last_customer_message_at` (backfill `created_at`) and `inquiries.seen_until`
    - `messages.attachment_names`, `messages.is_truncated`, and the new `messages_content_by_direction` check
    - `businesses.notify_customer_reply` and its column grant
    - the `inbound_emails` table, its RLS, revokes, indexes and `set_updated_at` trigger
    - `create or replace` `inquiries_view`: the status on `last_customer_message_at`, and the two new columns appended (§6)
    - `get_dashboard_stats` and `mark_inquiry_unanswered` on `last_customer_message_at`
    - the "answering reply" rule in `handle_message_status`
    - `handle_inbound_message` + `on_inbound_message`, and `set_seen_until` + its trigger
    - `inquiries_waiting_idx` on `last_customer_message_at`

    12b. `inbound_replies_drop_replaced` (file `20261120160100`): `drop constraint if exists messages_content_length` and `drop index if exists inquiries_unanswered_idx`, the two objects migration 12 replaced under new names (a check expression cannot be altered in place, and the MCP declines drops).

Migrations 10–12 are applied with the Supabase MCP (`apply_migration`). Each file is saved in `supabase/migrations/` under the version `list_migrations` reports. The MCP declines destructive statements (`drop`, `delete`, `truncate`), so keep them in their own small migration and have the owner run that one in the SQL editor (as with 10b). For the same reason the full `supabase/tests/rls.sql` (which deletes its own rolled-back test rows) is run by the owner in the SQL editor; the agent runs the delete-free checks for each new migration through the MCP.

After applying migrations:
- run the Supabase **security and performance advisors** and fix every warning
- regenerate TypeScript types into `lib/database.types.ts`
- extend and run `supabase/tests/rls.sql`. Migration 10: owners cannot update `last_activity_at` or `message_count`. Migration 12: owner B cannot read A's inbound messages; `authenticated` cannot select or insert `inbound_emails`; owners can update their own `notify_customer_reply` but not `last_customer_message_at` or `seen_until`

---

## 13. Future extensions (not in MVP)

All future tables follow the same rules: a `business_id` column, composite FKs and RLS on the active business.

| Feature | Schema change |
|---|---|
| **Invoicing** | `invoices` (business_id, customer_id, inquiry_id nullable, number unique per business, status enum `draft/sent/paid/overdue/cancelled`, currency, issue_date, due_date, subtotal/tax_total/total as `bigint` minor units, pdf_path, stripe_payment_link_id, sent_at, paid_at). `invoice_items` (invoice_id, description, quantity `numeric(12,3)`, unit_price `bigint` minor units, tax_rate `numeric(5,2)`, line_total). `payments` (invoice_id, amount, currency, stripe_payment_intent_id unique, status, paid_at). A storage bucket `invoices` (private) |
| **Employees** | Use `memberships.role = 'member'`. Add `membership_invitations` (business_id, email, role, token, expires_at, accepted_at) |
| **Self-registration** | No changes: `create_business_with_owner(…, p_status => 'pending')` |
| **Internal notes** | `inquiry_notes` (business_id, inquiry_id, author_id, body, created_at), plus a `note_added` event type |
| **Priority** | `inquiries.priority` enum (`low/normal/high`) |
| **Attachments** | `message_attachments` (business_id, message_id, storage_path, filename, mime_type, size_bytes), plus a private bucket. Inbound replies already record their attachment filenames in `messages.attachment_names` |
| **Delivery tracking** | Add `delivered_at`, `bounced_at` and `complained_at` to `messages`, updated by a Resend webhook matched on `provider_message_id` |
| **Data retention** | `businesses.retention_days`, plus a scheduled job (`pg_cron`) |
