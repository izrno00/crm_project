-- Flowdesk: AI replies and follow-ups (DB.md §12, migration 13; Phase 12, agreed 2026-11-20)
-- The database decides what is scheduled and cancels it when the owner or the customer acts; the
-- app writes the text and sends it (Tech.md §18). This migration adds:
--   - the enums ai_job_kind and ai_job_status (§4)
--   - business_ai_settings (§5.12) with one default row per existing business, and ai_jobs (§5.13)
--   - inquiries.ai_auto_reply (§5.7) and messages.ai_job_id (§5.8)
--   - the private AI helpers and the "AI turned off" trigger (§7.1, §7.4)
--   - the AI parts of submit_inquiry, create_business_with_owner, mark_inquiry_answered,
--     set_inquiry_archived, handle_message_status and handle_inbound_message (§7.2–§7.4)
--   - claim_ai_jobs (service role) and cancel_ai_job (owners) (§7.2, §7.3)
--   - RLS, revokes and grants (§8) and indexes (§9)
-- It enables no extension and schedules no cron job (that is migration 14 and §7.5).

-- 1. Enums (DB.md §4). New types can be used in the migration that creates them. -----------------
create type public.ai_job_kind as enum ('reply', 'follow_up_1', 'follow_up_2');

create type public.ai_job_status as enum (
  'scheduled',
  'running',
  'sending',
  'sent',
  'skipped',
  'failed',
  'cancelled'
);

-- 2. business_ai_settings: one row per business (DB.md §5.12). -----------------------------------
create table public.business_ai_settings (
  business_id         uuid primary key references public.businesses (id) on delete cascade,
  enabled             boolean  not null default false,
  reply_delay_minutes integer  not null default 30,
  follow_up_count     smallint not null default 1,
  about               text not null default '',
  services            text not null default '',
  prices              text not null default '',
  working_hours       text not null default '',
  location            text not null default '',
  contact             text not null default '',
  faq                 text not null default '',
  extra_instructions  text not null default '',
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  constraint business_ai_settings_reply_delay_check
    check (reply_delay_minutes in (5, 15, 30, 60, 120, 240)),
  constraint business_ai_settings_follow_up_count_check
    check (follow_up_count between 0 and 2),
  constraint business_ai_settings_about_length              check (char_length(about) <= 2000),
  constraint business_ai_settings_services_length           check (char_length(services) <= 2000),
  constraint business_ai_settings_prices_length             check (char_length(prices) <= 2000),
  constraint business_ai_settings_working_hours_length      check (char_length(working_hours) <= 2000),
  constraint business_ai_settings_location_length           check (char_length(location) <= 2000),
  constraint business_ai_settings_contact_length            check (char_length(contact) <= 2000),
  constraint business_ai_settings_faq_length                check (char_length(faq) <= 2000),
  constraint business_ai_settings_extra_instructions_length check (char_length(extra_instructions) <= 2000),
  -- AI can't be turned on without the required fields, and they can't be cleared while it is on
  -- (PRD AI-3).
  constraint business_ai_settings_required_when_enabled check (
    not enabled or (
          btrim(about)         <> ''
      and btrim(services)      <> ''
      and btrim(prices)        <> ''
      and btrim(working_hours) <> ''
    )
  )
);

create trigger set_updated_at
  before update on public.business_ai_settings
  for each row execute function private.set_updated_at();

alter table public.business_ai_settings enable row level security;

create policy "members read ai settings"
on public.business_ai_settings for select to authenticated
using (business_id in (select private.active_business_ids()));

create policy "members update ai settings"
on public.business_ai_settings for update to authenticated
using      (business_id in (select private.active_business_ids()))
with check (business_id in (select private.active_business_ids()));

-- New tables get Supabase's default privileges, so revoke first (DB.md §8.3). Owners never insert
-- or delete the row; they update the settings columns only.
revoke all on public.business_ai_settings from anon, authenticated;
grant select on public.business_ai_settings to authenticated;
grant update (enabled, reply_delay_minutes, follow_up_count, about, services, prices,
              working_hours, location, contact, faq, extra_instructions)
  on public.business_ai_settings to authenticated;

-- The row always exists: one default row (off, 30 minutes, 1 follow-up, empty) per business.
-- New businesses get theirs from create_business_with_owner (section 7).
insert into public.business_ai_settings (business_id)
select b.id
from public.businesses b;

-- 3. ai_jobs: one row per scheduled, running or finished AI message (DB.md §5.13). ---------------
create table public.ai_jobs (
  id              uuid primary key default gen_random_uuid(),
  business_id     uuid not null references public.businesses (id) on delete cascade,
  inquiry_id      uuid not null,
  kind            public.ai_job_kind   not null,
  status          public.ai_job_status not null default 'scheduled',
  due_at          timestamptz not null,
  attempt_count   integer not null default 0,
  last_attempt_at timestamptz,
  locked_until    timestamptz,
  cancel_reason   text,
  skip_code       text,
  skip_reason     text,
  error_message   text,
  finished_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),

  -- Target of the messages.ai_job_id composite FK.
  constraint ai_jobs_id_business_key unique (id, business_id),
  -- At most one AI reply and one of each follow-up per inquiry, ever.
  constraint ai_jobs_inquiry_kind_key unique (inquiry_id, kind),
  constraint ai_jobs_inquiry_fk foreign key (inquiry_id, business_id)
    references public.inquiries (id, business_id) on delete cascade,
  constraint ai_jobs_cancel_reason_check check (
    cancel_reason is null or cancel_reason in (
      'manual_reply', 'manual_message', 'customer_reply', 'marked_answered', 'archived',
      'owner_cancelled', 'ai_turned_off', 'business_suspended', 'follow_ups_reduced'
    )
  ),
  constraint ai_jobs_skip_code_check check (
    skip_code is null or skip_code in ('ai_decision', 'daily_limit', 'ai_refused')
  ),
  constraint ai_jobs_skip_reason_length check (char_length(skip_reason) <= 300),
  constraint ai_jobs_cancelled_has_reason check ((status = 'cancelled') = (cancel_reason is not null)),
  constraint ai_jobs_skipped_has_code     check ((status = 'skipped')   = (skip_code is not null))
);

-- Indexes (DB.md §9): due jobs for claim_ai_jobs, expired leases, and a business's jobs by status
-- (cancelling them all when AI is turned off; the settings page's pending count).
create index ai_jobs_due_idx
  on public.ai_jobs (due_at)
  where status = 'scheduled';

create index ai_jobs_running_idx
  on public.ai_jobs (locked_until)
  where status in ('running', 'sending');

create index ai_jobs_business_status_idx
  on public.ai_jobs (business_id, status);

create trigger set_updated_at
  before update on public.ai_jobs
  for each row execute function private.set_updated_at();

alter table public.ai_jobs enable row level security;

-- Owners read their jobs (the conversation shows them, PRD DET-4g) but never write them;
-- cancelling goes through cancel_ai_job (section 8).
create policy "members read ai jobs"
on public.ai_jobs for select to authenticated
using (business_id in (select private.active_business_ids()));

revoke all on public.ai_jobs from anon, authenticated;
grant select on public.ai_jobs to authenticated;

-- 4. New columns on inquiries and messages (DB.md §5.7, §5.8). ----------------------------------
-- Set once by submit_inquiry: the inquiry arrived while AI replies were on (PRD AI-8). A constant
-- default needs no table rewrite, so existing inquiries read false without an update.
alter table public.inquiries
  add column ai_auto_reply boolean not null default false;

-- The AI job that sent this message; null on the owner's replies and on inbound messages.
alter table public.messages
  add column ai_job_id uuid;

alter table public.messages
  add constraint messages_ai_job_id_key unique (ai_job_id),
  add constraint messages_ai_job_fk foreign key (ai_job_id, business_id)
    references public.ai_jobs (id, business_id) on delete set null (ai_job_id),
  add constraint messages_ai_outbound_only check (ai_job_id is null or direction = 'outbound');

-- The rolling 24-hour AI limit per business (PRD AI-25).
create index messages_ai_daily_idx
  on public.messages (business_id, created_at)
  where ai_job_id is not null;

-- 5. Private AI helpers and the "AI turned off" trigger (DB.md §7.1, §7.4). ----------------------
-- Cancels the inquiry's pending AI jobs (scheduled or running), optionally only some kinds.
-- A job already 'sending' is past the point of no return and is left alone.
create function private.cancel_ai_jobs(
  p_inquiry_id uuid,
  p_reason     text,
  p_kinds      public.ai_job_kind[] default null
) returns void
language sql volatile security definer set search_path = ''
as $$
  update public.ai_jobs j
     set status = 'cancelled', cancel_reason = p_reason, finished_at = now(), locked_until = null
   where j.inquiry_id = p_inquiry_id
     and j.status in ('scheduled', 'running')
     and (p_kinds is null or j.kind = any (p_kinds));
$$;

-- Schedules an AI follow-up when the inquiry is AI-handled, not archived, AI is still on,
-- and the business wants at least that many follow-ups (PRD AI-10, AI-13).
create function private.schedule_ai_follow_up(
  p_inquiry_id uuid,
  p_kind       public.ai_job_kind,
  p_after      timestamptz
) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  insert into public.ai_jobs (business_id, inquiry_id, kind, due_at)
  select i.business_id, i.id, p_kind, p_after + interval '48 hours'
  from public.inquiries i
  join public.business_ai_settings s on s.business_id = i.business_id
  where i.id = p_inquiry_id
    and i.ai_auto_reply
    and i.archived_at is null
    and s.enabled
    and s.follow_up_count >= case p_kind when 'follow_up_1' then 1 when 'follow_up_2' then 2 end
  on conflict (inquiry_id, kind) do nothing;
end;
$$;

-- Turning AI replies off cancels every pending AI job of the business (PRD AI-7).
create function private.handle_ai_settings_disabled()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.ai_jobs j
     set status = 'cancelled', cancel_reason = 'ai_turned_off', finished_at = now(), locked_until = null
   where j.business_id = new.business_id
     and j.status in ('scheduled', 'running');

  return null;
end;
$$;

create trigger on_ai_settings_disabled
  after update of enabled on public.business_ai_settings
  for each row
  when (old.enabled and not new.enabled)
  execute function private.handle_ai_settings_disabled();

-- Executable by no API role: only the triggers and functions in this migration call them.
revoke execute on function private.cancel_ai_jobs(uuid, text, public.ai_job_kind[])
  from public, anon, authenticated;
revoke execute on function private.schedule_ai_follow_up(uuid, public.ai_job_kind, timestamptz)
  from public, anon, authenticated;
revoke execute on function private.handle_ai_settings_disabled()
  from public, anon, authenticated;

-- 6. Message triggers (DB.md §7.4): the AI additions. ---------------------------------------------
-- Outbound replies. A sent reply answers the inquiry only when it was written at or after the
-- customer's latest message, so an old failed reply retried later does not answer a newer reply.
-- Migration 13: a sent AI message marks its job sent and schedules the next follow-up; the owner's
-- first sent message cancels a pending AI reply and schedules follow-up 1; a later one cancels the
-- follow-ups.
create or replace function private.handle_message_status()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_kind public.ai_job_kind;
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

    if new.ai_job_id is not null then
      -- An AI message: its job is done; the next follow-up is due 48 h after this message.
      update public.ai_jobs j
         set status = 'sent', finished_at = now(), locked_until = null
       where j.id = new.ai_job_id
      returning j.kind into v_kind;

      if v_kind = 'reply' then
        perform private.schedule_ai_follow_up(new.inquiry_id, 'follow_up_1', new.sent_at);
      elsif v_kind = 'follow_up_1' then
        perform private.schedule_ai_follow_up(new.inquiry_id, 'follow_up_2', new.sent_at);
      end if;
    else
      -- The owner's message replaces a pending AI reply (PRD AI-11).
      perform private.cancel_ai_jobs(new.inquiry_id, 'manual_reply', '{reply}');

      if not exists (
        select 1
        from public.messages m
        where m.inquiry_id = new.inquiry_id
          and m.direction = 'outbound'
          and m.status = 'sent'
          and m.id <> new.id
      ) then
        -- The inquiry's first sent message: follow-ups start from it (PRD AI-10).
        perform private.schedule_ai_follow_up(new.inquiry_id, 'follow_up_1', new.sent_at);
      else
        -- A later manual message: the owner has taken over the conversation.
        perform private.cancel_ai_jobs(new.inquiry_id, 'manual_message', '{follow_up_1,follow_up_2}');
      end if;
    end if;

  elsif new.status = 'failed' then
    insert into public.inquiry_events (business_id, inquiry_id, type, message_id)
    values (new.business_id, new.inquiry_id, 'reply_failed', new.id);
  end if;

  return null;
end;
$$;

-- Customer replies: count, activity, status clock, reopen, unread, auto-restore and the event.
-- Migration 13: a customer reply cancels the pending AI reply and follow-ups (PRD AI-11, AI-12).
create or replace function private.handle_inbound_message()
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

  perform private.cancel_ai_jobs(new.inquiry_id, 'customer_reply');

  return null;
end;
$$;

-- 7. Service-role RPCs (DB.md §7.2): the AI parts of intake and onboarding. ----------------------
-- Admin onboarding (and future self-registration with p_status => 'pending').
-- Inserts the business, its AI settings row (all defaults), the owner membership and, if origins
-- are given, a first source named "Main website", in one transaction.
create or replace function public.create_business_with_owner(
  p_owner_id        uuid,
  p_name            text,
  p_slug            text,
  p_email           extensions.citext,
  p_website         text,
  p_timezone        text,
  p_sender_name     text,
  p_sender_email    extensions.citext,
  p_allowed_origins text[],
  p_status          public.business_status default 'active'
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_business_id uuid;
begin
  insert into public.businesses
    (name, slug, email, website, timezone, status, sender_name, sender_email)
  values
    (p_name, p_slug, p_email, p_website, coalesce(p_timezone, 'UTC'), p_status,
     coalesce(nullif(p_sender_name, ''), p_name), p_sender_email)
  returning id into v_business_id;

  insert into public.business_ai_settings (business_id)
  values (v_business_id);

  insert into public.memberships (business_id, user_id, role)
  values (v_business_id, p_owner_id, 'owner');

  if coalesce(cardinality(p_allowed_origins), 0) > 0 then
    insert into public.inquiry_sources (business_id, name, allowed_origins)
    values (v_business_id, 'Main website', p_allowed_origins);
  end if;

  return v_business_id;
end;
$$;

-- Public intake: checks source + business are active, upserts the customer, inserts the inquiry
-- and its 'received' event. Migration 13: when the business's AI replies are on, the inquiry is
-- AI-handled and its AI reply is scheduled after the owner's delay (PRD AI-8, AI-9).
create or replace function public.submit_inquiry(
  p_source_id  uuid,
  p_name       text,
  p_email      extensions.citext,
  p_subject    text,
  p_message    text,
  p_ip_hash    text,
  p_origin     text,
  p_user_agent text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_business_id uuid;
  v_customer_id uuid;
  v_inquiry_id  uuid;
  v_ai_enabled  boolean;
  v_ai_delay    integer;
begin
  select s.business_id into v_business_id
  from public.inquiry_sources s
  join public.businesses b on b.id = s.business_id
  where s.id = p_source_id and s.is_active and b.status = 'active';

  if v_business_id is null then
    raise exception 'source_inactive' using errcode = 'P0001';
  end if;

  select ai.enabled, ai.reply_delay_minutes into v_ai_enabled, v_ai_delay
  from public.business_ai_settings ai
  where ai.business_id = v_business_id;
  v_ai_enabled := coalesce(v_ai_enabled, false);

  insert into public.customers (business_id, email, name)
  values (v_business_id, p_email, p_name)
  on conflict (business_id, email) do update set name = excluded.name
  returning id into v_customer_id;

  insert into public.inquiries
    (business_id, customer_id, source_id, customer_name, customer_email,
     subject, message, ip_hash, origin, user_agent, ai_auto_reply)
  values
    (v_business_id, v_customer_id, p_source_id, p_name, p_email,
     p_subject, p_message, p_ip_hash, p_origin, left(p_user_agent, 500), v_ai_enabled)
  returning id into v_inquiry_id;

  insert into public.inquiry_events (business_id, inquiry_id, type)
  values (v_business_id, v_inquiry_id, 'received');

  if v_ai_enabled then
    insert into public.ai_jobs (business_id, inquiry_id, kind, due_at)
    values (v_business_id, v_inquiry_id, 'reply', now() + v_ai_delay * interval '1 minute');
  end if;

  return v_inquiry_id;
end;
$$;

-- The AI runner (Tech.md §18.4): claims up to p_limit due jobs, oldest first. Also reclaims a
-- running or sending job whose lease expired (the runner died mid-job). skip locked, so two runner
-- calls never take the same job.
create function public.claim_ai_jobs(p_limit integer default 10)
returns setof public.ai_jobs
language sql volatile security definer set search_path = ''
as $$
  with claimable as (
    select j.id
    from public.ai_jobs j
    where (j.status = 'scheduled' and j.due_at <= now())
       or (j.status in ('running', 'sending') and j.locked_until < now())
    order by j.due_at
    limit p_limit
    for update skip locked
  )
  update public.ai_jobs j
     set status          = 'running',
         attempt_count   = j.attempt_count + 1,
         last_attempt_at = now(),
         locked_until    = now() + interval '5 minutes'
    from claimable c
   where j.id = c.id
  returning j.*;
$$;

revoke execute on function public.claim_ai_jobs(integer) from public, anon, authenticated;
grant  execute on function public.claim_ai_jobs(integer) to service_role;

-- 8. Owner RPCs (DB.md §7.3). ---------------------------------------------------------------------
-- Mark as answered (manual). Returns true when something changed. Migration 13: it also cancels
-- the pending AI jobs (PRD STAT-3, AI-11).
create or replace function public.mark_inquiry_answered(p_inquiry_id uuid)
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

  update public.inquiries
     set answered_at = now(),
         answered_manually = true
   where id = p_inquiry_id
     and business_id = v_business_id
     and answered_at is null;
  if not found then return false; end if;

  insert into public.inquiry_events (business_id, inquiry_id, type, actor_id)
  values (v_business_id, p_inquiry_id, 'marked_answered', (select auth.uid()));

  perform private.cancel_ai_jobs(p_inquiry_id, 'marked_answered');

  return true;
end;
$$;

-- Archive / restore. Returns true when the state changed. Migration 13: archiving cancels the
-- pending AI jobs; restoring schedules nothing (PRD STAT-4).
create or replace function public.set_inquiry_archived(p_inquiry_id uuid, p_archived boolean)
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

  update public.inquiries
     set archived_at = case when p_archived then now() else null end
   where id = p_inquiry_id
     and business_id = v_business_id
     and (archived_at is null) = p_archived;
  if not found then return false; end if;

  insert into public.inquiry_events (business_id, inquiry_id, type, actor_id)
  values (
    v_business_id,
    p_inquiry_id,
    (case when p_archived then 'archived' else 'restored' end)::public.inquiry_event_type,
    (select auth.uid())
  );

  if p_archived then
    perform private.cancel_ai_jobs(p_inquiry_id, 'archived');
  end if;

  return true;
end;
$$;

-- The Cancel button on a scheduled AI message (PRD DET-4g). Only a job that is still scheduled or
-- running can be cancelled; a sending one is past the point of no return. Returns true when it
-- changed something.
create function public.cancel_ai_job(p_job_id uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_business_id uuid;
begin
  select j.business_id into v_business_id
  from public.ai_jobs j
  where j.id = p_job_id
    and j.business_id in (select private.active_business_ids());
  if v_business_id is null then return false; end if;

  update public.ai_jobs
     set status = 'cancelled', cancel_reason = 'owner_cancelled', finished_at = now(), locked_until = null
   where id = p_job_id
     and business_id = v_business_id
     and status in ('scheduled', 'running');

  return found;
end;
$$;

revoke execute on function public.cancel_ai_job(uuid) from public, anon;
grant  execute on function public.cancel_ai_job(uuid) to authenticated;
