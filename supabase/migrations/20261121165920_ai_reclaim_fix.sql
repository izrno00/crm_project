-- Phase 12 fix (DB.md §7.2, §7.4, §12 item 13b; agreed 2026-11-21): an AI message past the point of
-- no return can no longer be cancelled, and a delivered AI email is always recorded.
--
-- 1. claim_ai_jobs: a job whose lease expired while `sending` is reclaimed but STAYS `sending` (the
--    lease is renewed and the attempt counted), so the cancel functions, which only touch
--    `scheduled` and `running` jobs, can't cancel it (Tech.md §18.3). Before, it went back to
--    `running` and could be cancelled while its email might already have gone out.
-- 2. handle_message_status: when an AI message is recorded as `sent`, its job becomes `sent`
--    whatever state a race left it in. A cancel reason or skip code is cleared (the email did go
--    out), so the update can no longer break `ai_jobs_cancelled_has_reason` and roll back the
--    message's own `sent` update. A job that had been cancelled schedules no follow-up (the owner or
--    the customer had acted); any other job (including one given up as `failed`) schedules the next
--    one as usual. Everything else in the function is unchanged.
-- Signatures, `security definer`, `search_path` and grants are unchanged (`create or replace`).

create or replace function public.claim_ai_jobs(p_limit integer default 10)
returns setof public.ai_jobs
language sql
security definer
set search_path = ''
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
     set status          = case when j.status = 'sending' then 'sending'::public.ai_job_status
                                else 'running'::public.ai_job_status end,
         attempt_count   = j.attempt_count + 1,
         last_attempt_at = now(),
         locked_until    = now() + interval '5 minutes'
    from claimable c
   where j.id = c.id
  returning j.*;
$$;

create or replace function private.handle_message_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind       public.ai_job_kind;
  v_job_status public.ai_job_status;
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
      -- An AI message: its job is done, whatever state a race left it in (the email went out).
      select j.status into v_job_status
        from public.ai_jobs j
       where j.id = new.ai_job_id
         for update;

      update public.ai_jobs j
         set status = 'sent', finished_at = now(), locked_until = null,
             cancel_reason = null, skip_code = null, skip_reason = null
       where j.id = new.ai_job_id
      returning j.kind into v_kind;

      -- The next follow-up is due 48 h after this message, unless the job had been cancelled
      -- meanwhile (the owner or the customer had acted).
      if v_job_status is distinct from 'cancelled' then
        if v_kind = 'reply' then
          perform private.schedule_ai_follow_up(new.inquiry_id, 'follow_up_1', new.sent_at);
        elsif v_kind = 'follow_up_1' then
          perform private.schedule_ai_follow_up(new.inquiry_id, 'follow_up_2', new.sent_at);
        end if;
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
