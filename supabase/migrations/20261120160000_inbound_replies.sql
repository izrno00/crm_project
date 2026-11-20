-- Flowdesk: customer replies in Flowdesk (DB.md §12, migration 12; Phase 11, agreed 2026-11-20)
-- The two replaced objects (the old `messages_content_length` check and `inquiries_unanswered_idx`)
-- are dropped separately by `inbound_replies_drop_replaced` (12b): the Supabase MCP declines
-- destructive statements. Their replacements are created here under new names.

-- 1. Inquiries: the status clock and the "New" marker's reference point (DB.md §5.7). --------------
alter table public.inquiries
  add column last_customer_message_at timestamptz not null default now(),
  add column seen_until               timestamptz;

-- Backfill without touching updated_at: until a customer replies, the clock is the submission time.
alter table public.inquiries disable trigger set_updated_at;
update public.inquiries set last_customer_message_at = created_at;
alter table public.inquiries enable trigger set_updated_at;

-- 2. Messages: inbound content may be empty (attachments only) and up to 20,000 chars (DB.md §5.8).
alter table public.messages
  add column attachment_names text[]  not null default '{}',
  add column is_truncated     boolean not null default false;

alter table public.messages
  add constraint messages_content_by_direction check (
    (direction = 'outbound' and char_length(content) between 1 and 10000)
    or (direction = 'inbound' and char_length(content) <= 20000)
  );

-- 3. Businesses: the "customer replied" notification toggle (DB.md §5.1, PRD NOT-4). --------------
alter table public.businesses
  add column notify_customer_reply boolean not null default true;

grant update (notify_customer_reply) on public.businesses to authenticated;

-- 4. inbound_emails: every email the inbound webhook received, service role only (DB.md §5.11). ---
create table public.inbound_emails (
  id                uuid primary key default gen_random_uuid(),
  provider          text not null default 'resend',
  provider_email_id text not null,
  business_id       uuid references public.businesses (id) on delete cascade,
  inquiry_id        uuid,
  message_id        uuid references public.messages (id) on delete cascade,
  outcome           text not null default 'pending',
  reason            text,
  from_email        extensions.citext,
  subject           text,
  received_at       timestamptz,
  payload           jsonb not null,
  content           jsonb,
  processed_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint inbound_emails_provider_email_id_key unique (provider_email_id),
  constraint inbound_emails_inquiry_fk foreign key (inquiry_id, business_id)
    references public.inquiries (id, business_id) on delete cascade,
  constraint inbound_emails_outcome_check
    check (outcome in ('pending', 'imported', 'unmatched', 'ignored', 'failed'))
);

alter table public.inbound_emails enable row level security;
revoke all on public.inbound_emails from anon, authenticated;

create index inbound_emails_inquiry_id_idx    on public.inbound_emails (inquiry_id);
create index inbound_emails_business_id_idx   on public.inbound_emails (business_id);
create index inbound_emails_message_id_idx    on public.inbound_emails (message_id);
create index inbound_emails_outcome_created_idx on public.inbound_emails (outcome, created_at);

create trigger set_updated_at
  before update on public.inbound_emails
  for each row execute function private.set_updated_at();

-- 5. The view (DB.md §6): status on the customer's latest message; two columns appended. ----------
create or replace view public.inquiries_view
with (security_invoker = true) as
select
  i.id, i.business_id, i.customer_id, i.source_id, i.customer_name, i.customer_email,
  i.subject, i.message, i.answered_at, i.answered_manually, i.read_at, i.archived_at,
  i.reply_token, i.ip_hash, i.origin, i.user_agent, i.search_text, i.created_at, i.updated_at,
  case
    when i.answered_at is not null                                 then 'answered'
    when i.last_customer_message_at > now() - interval '48 hours'  then 'new'
    else                                                                'awaiting'
  end                                   as status,
  (i.read_at is null)                   as is_unread,
  (i.archived_at is not null)           as is_archived,
  i.last_activity_at,
  i.message_count,
  i.last_customer_message_at,
  i.seen_until
from public.inquiries i;

-- 6. Owner RPCs (DB.md §7.3). -----------------------------------------------------------------------
create or replace function public.get_dashboard_stats(p_business_id uuid)
returns table (total bigint, "new" bigint, awaiting bigint, answered bigint, unread bigint)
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

-- Undo a manual mark. Only when no "answering reply" exists: a sent outbound message written at or
-- after the customer's latest message (PRD STAT-3, REP-10).
create or replace function public.mark_inquiry_unanswered(p_inquiry_id uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_business_id uuid;
begin
  select i.business_id into v_business_id
  from public.inquiries i
  where i.id = p_inquiry_id
    and i.business_id in (select private.active_business_ids());
  if v_business_id is null then return false; end if;

  update public.inquiries i
     set answered_at = null,
         answered_manually = false
   where i.id = p_inquiry_id
     and i.business_id = v_business_id
     and i.answered_manually
     and not exists (
       select 1
       from public.messages m
       where m.inquiry_id = i.id
         and m.business_id = i.business_id
         and m.direction = 'outbound'
         and m.status = 'sent'
         and m.created_at >= i.last_customer_message_at
     );
  if not found then return false; end if;

  insert into public.inquiry_events (business_id, inquiry_id, type, actor_id)
  values (v_business_id, p_inquiry_id, 'marked_unanswered', (select auth.uid()));

  return true;
end;
$$;

-- 7. Triggers (DB.md §7.4). ---------------------------------------------------------------------
-- Outbound replies. A sent reply answers the inquiry only when it was written at or after the
-- customer's latest message, so an old failed reply retried later does not answer a newer reply.
create or replace function private.handle_message_status()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.direction <> 'outbound' then
    return null;
  end if;

  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    return null;
  end if;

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

    insert into public.inquiry_events (business_id, inquiry_id, type, actor_id, message_id)
    values (new.business_id, new.inquiry_id, 'reply_sent', new.sent_by, new.id);

  elsif new.status = 'failed' then
    insert into public.inquiry_events (business_id, inquiry_id, type, message_id)
    values (new.business_id, new.inquiry_id, 'reply_failed', new.id);
  end if;

  return null;
end;
$$;

-- Customer replies: count, activity, status clock, reopen, unread, auto-restore and the event.
create function private.handle_inbound_message()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_at       timestamptz := coalesce(new.received_at, new.created_at);
  v_archived boolean;
begin
  select (i.archived_at is not null) into v_archived
  from public.inquiries i
  where i.id = new.inquiry_id
    and i.business_id = new.business_id
  for update;

  update public.inquiries i
     set message_count            = i.message_count + 1,
         last_customer_message_at = greatest(i.last_customer_message_at, v_at),
         last_activity_at         = greatest(i.last_activity_at, v_at),
         -- Reopen, unless the reply is older than the latest answer (a late delivery).
         answered_at              = case when i.answered_at >= v_at then i.answered_at else null end,
         answered_manually        = case when i.answered_at >= v_at then i.answered_manually else false end,
         read_at                  = null,
         archived_at              = null
   where i.id = new.inquiry_id
     and i.business_id = new.business_id;

  if v_archived then
    -- Restored automatically (actor null) because the customer replied.
    insert into public.inquiry_events (business_id, inquiry_id, type)
    values (new.business_id, new.inquiry_id, 'restored');
  end if;

  insert into public.inquiry_events (business_id, inquiry_id, type, message_id)
  values (new.business_id, new.inquiry_id, 'customer_replied', new.id);

  return null;
end;
$$;

create trigger on_inbound_message
  after insert on public.messages
  for each row
  when (new.direction = 'inbound')
  execute function private.handle_inbound_message();

-- The "New" marker's reference point: when an inquiry turns unread again (a customer reply or a
-- manual "Mark as unread"), remember when the owner last had it open.
create function private.set_seen_until()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if old.read_at is not null and new.read_at is null then
    new.seen_until := old.read_at;
  end if;
  return new;
end;
$$;

create trigger set_seen_until
  before update of read_at on public.inquiries
  for each row execute function private.set_seen_until();

revoke execute on function private.handle_inbound_message() from public, anon, authenticated;
revoke execute on function private.set_seen_until()         from public, anon, authenticated;

-- 8. Index (DB.md §9): New / Awaiting / Needs attention on the status clock. -----------------------
create index inquiries_waiting_idx
  on public.inquiries (business_id, last_customer_message_at)
  where answered_at is null and archived_at is null;
