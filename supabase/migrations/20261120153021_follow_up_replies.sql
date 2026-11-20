-- Flowdesk: follow-up replies (DB.md §12, migration 10; PRD REP-11, agreed 2026-11-20)
-- The one-reply index is dropped separately (follow_up_replies_drop_one_reply_index): the Supabase
-- MCP declines destructive statements, so the owner ran that drop in the SQL editor.

-- 1. Activity time and message count (DB.md §5.7).
alter table public.inquiries
  add column last_activity_at timestamptz not null default now(),
  add column message_count    integer     not null default 0;

alter table public.inquiries
  add constraint inquiries_message_count_check check (message_count >= 0);

-- Backfill without touching updated_at.
alter table public.inquiries disable trigger set_updated_at;

update public.inquiries i
   set last_activity_at = greatest(
         i.created_at,
         (select max(m.sent_at)
            from public.messages m
           where m.inquiry_id = i.id
             and m.direction = 'outbound'
             and m.status = 'sent')),
       message_count = (
         select count(*)
           from public.messages m
          where m.inquiry_id = i.id
            and ((m.direction = 'outbound' and m.status = 'sent') or m.direction = 'inbound'));

alter table public.inquiries enable trigger set_updated_at;

-- 2. Outbound status trigger (DB.md §7.4). `sent` is a final status (Retry starts only from
--    `failed` or a stale `sending`), so counting the switch to `sent` counts each reply once.
--    Failed, sending and unknown replies are not counted and do not move the activity time.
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
    update public.inquiries
       set answered_at      = coalesce(answered_at, new.sent_at),
           last_activity_at = greatest(last_activity_at, new.sent_at),
           message_count    = message_count + 1
     where id = new.inquiry_id
       and business_id = new.business_id;

    insert into public.inquiry_events (business_id, inquiry_id, type, actor_id, message_id)
    values (new.business_id, new.inquiry_id, 'reply_sent', new.sent_by, new.id);

  elsif new.status = 'failed' then
    insert into public.inquiry_events (business_id, inquiry_id, type, message_id)
    values (new.business_id, new.inquiry_id, 'reply_failed', new.id);
  end if;

  return null;
end;
$$;

-- 3. Default list sort: latest activity first (DB.md §9).
create index inquiries_last_activity_idx
  on public.inquiries (business_id, last_activity_at desc);

-- 4. The view (DB.md §6). Columns are listed explicitly and new ones are appended at the end, so
--    `create or replace` works and the view keeps its grants (no drop, no re-grant).
create or replace view public.inquiries_view
with (security_invoker = true) as
select
  i.id, i.business_id, i.customer_id, i.source_id, i.customer_name, i.customer_email,
  i.subject, i.message, i.answered_at, i.answered_manually, i.read_at, i.archived_at,
  i.reply_token, i.ip_hash, i.origin, i.user_agent, i.search_text, i.created_at, i.updated_at,
  case
    when i.answered_at is not null                       then 'answered'
    when i.created_at > now() - interval '48 hours'      then 'new'
    else                                                      'awaiting'
  end                                   as status,
  (i.read_at is null)                   as is_unread,
  (i.archived_at is not null)           as is_archived,
  i.last_activity_at,
  i.message_count
from public.inquiries i;
