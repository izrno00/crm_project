-- Flowdesk dev seed: demo conversations with customer replies (DB.md §11, Phase 11).
-- DEV ONLY. Never run this on production. Needs migrations 11 and 12, and supabase/seed.sql.
--
-- INSERT-ONLY. Customer replies are inserted as inbound messages, so the real triggers do the
-- rest (count, activity, status clock, reopen, unread, auto-restore, customer_replied event).
-- Nothing is emailed: triggers never send email, and all four customers use @seed.example.com.
-- Each conversation is skipped when its inquiry already has customer replies, so running the
-- file twice changes nothing.
--
-- Test Business A only:
--   1. Reopened    Sara Matić, "Emergency availability" (answered by email): the customer replies
--                  25 minutes ago, so it becomes unread and New again.
--   2. Long thread Josip Tomić, "Partnership proposal" (answered by email): 8 messages in all,
--                  alternating customer and owner, ending with a sent reply (Answered, read).
--   3. Unusual     Petra Novak, "Question about an invoice" (answered by email): a reply from
--                  another address with two attachments that are not imported.
--   4. Archived    Ivana Babić, "Partnership proposal" (answered, archived): the customer replies
--                  and the inquiry is restored automatically.

do $conversations$
declare
  biz      record;
  v_inq    record;
  v_t0     timestamptz;
  v_at     timestamptz;
  v_msg    uuid;
  v_quote  text;
  k        integer;
  v_lines  text[] := array[
    E'Thanks for getting back to me. We are a small chain of three cafés and would like to talk about a longer partnership.',
    E'That sounds good. We could start with one location first. Could you send me an outline of the terms?',
    E'Thanks for the outline. Two questions: is the price per month fixed for a year, and can we pause in August?',
    E'Great, that answers it. I will talk to my partner and come back to you by Friday.'
  ];
  v_replies text[] := array[
    E'Hi Josip,\n\nThank you, that is great to hear. A longer partnership is something we would love to discuss. Which location would you like to start with?',
    E'Hi Josip,\n\nOf course. I have put together a short outline: a fixed monthly price, a three-month trial and a review after that. I will send the details in a moment.',
    E'Hi Josip,\n\nYes, the monthly price is fixed for twelve months, and pausing in August is no problem: just let us know two weeks ahead.'
  ];
begin
  select b.id, b.name, b.sender_name, b.sender_email, b.email, m.user_id as owner_id
    into biz
    from public.businesses b
    join public.memberships m on m.business_id = b.id
   where b.slug = 'test-business-a'
   limit 1;
  if biz.id is null then
    raise notice 'Test Business A not found: run npm run seed:dev and supabase/seed.sql first.';
    return;
  end if;

  ---------------------------------------------------------------------------------------------
  -- 1. Reopened: answered by email, then the customer replies (unread, New).
  ---------------------------------------------------------------------------------------------
  select i.id, i.customer_id, i.customer_name, i.message into v_inq
    from public.inquiries i
    join public.customers c on c.id = i.customer_id
   where i.business_id = biz.id
     and c.email = 'sara.matic@seed.example.com'
     and i.subject = 'Emergency availability'
     and not exists (select 1 from public.messages m where m.inquiry_id = i.id and m.direction = 'inbound')
   limit 1;
  if v_inq.id is not null then
    -- The customer's email quotes the owner's latest sent reply.
    v_quote := coalesce(
      (select m.content from public.messages m
        where m.inquiry_id = v_inq.id and m.direction = 'outbound' and m.status = 'sent'
        order by m.created_at desc limit 1),
      v_inq.message);
    v_at := now() - interval '25 minutes';
    insert into public.messages
      (business_id, inquiry_id, customer_id, direction, status, from_name, from_email, to_email,
       subject, content, body_text, provider, provider_message_id, rfc_message_id, received_at, created_at)
    values
      (biz.id, v_inq.id, v_inq.customer_id, 'inbound', 'received', v_inq.customer_name,
       'sara.matic@seed.example.com', 'reply+seed@inbound.flowdesk.invalid', 'Re: Emergency availability',
       E'Thank you! Could you come tomorrow morning instead? The leak has got worse overnight.',
       E'Thank you! Could you come tomorrow morning instead? The leak has got worse overnight.\n\n'
         || E'On ' || to_char(v_at - interval '1 day', 'Dy, DD Mon YYYY') || ', ' || biz.sender_name || ' wrote:\n> '
         || replace(v_quote, E'\n', E'\n> '),
       'resend', 'seed-in-' || gen_random_uuid(), '<seed-in-' || gen_random_uuid() || '@seed.example.com>',
       v_at, v_at);
  end if;

  ---------------------------------------------------------------------------------------------
  -- 2. Long thread: 8 messages (the original, the seeded reply, then 6 alternating).
  ---------------------------------------------------------------------------------------------
  select i.id, i.customer_id, i.customer_name, i.message into v_inq
    from public.inquiries i
    join public.customers c on c.id = i.customer_id
   where i.business_id = biz.id
     and c.email = 'josip.tomic@seed.example.com'
     and i.subject = 'Partnership proposal'
     and not exists (select 1 from public.messages m where m.inquiry_id = i.id and m.direction = 'inbound')
   limit 1;
  if v_inq.id is not null then
    select greatest(coalesce(max(m.sent_at), i.created_at), now() - interval '4 days') into v_t0
      from public.inquiries i
      left join public.messages m on m.inquiry_id = i.id and m.direction = 'outbound' and m.status = 'sent'
     where i.id = v_inq.id
     group by i.created_at;

    for k in 1..6 loop
      v_at := least(now() - interval '1 hour', v_t0 + make_interval(hours => 7 * k));
      if k % 2 = 1 then
        insert into public.messages
          (business_id, inquiry_id, customer_id, direction, status, from_name, from_email, to_email,
           subject, content, body_text, provider, provider_message_id, rfc_message_id, received_at, created_at)
        values
          (biz.id, v_inq.id, v_inq.customer_id, 'inbound', 'received', v_inq.customer_name,
           'josip.tomic@seed.example.com', 'reply+seed@inbound.flowdesk.invalid', 'Re: Partnership proposal',
           v_lines[(k + 1) / 2], v_lines[(k + 1) / 2],
           'resend', 'seed-in-' || gen_random_uuid(), '<seed-in-' || gen_random_uuid() || '@seed.example.com>',
           v_at, v_at);
      else
        v_msg := gen_random_uuid();
        insert into public.messages
          (id, business_id, inquiry_id, customer_id, direction, status, from_name, from_email,
           to_email, reply_to_email, subject, content, body_text, provider, provider_message_id,
           rfc_message_id, attempt_count, last_attempt_at, sent_by, sent_at, created_at)
        values
          (v_msg, biz.id, v_inq.id, v_inq.customer_id, 'outbound', 'sent', biz.sender_name, biz.sender_email,
           'josip.tomic@seed.example.com', biz.email, 'Re: Partnership proposal', v_replies[k / 2],
           v_replies[k / 2] || E'\n\n' || biz.sender_name,
           'resend', 'seed-' || v_msg, '<' || v_msg || '@mail.flowdesk.invalid>',
           1, v_at, biz.owner_id, v_at, v_at);
      end if;
    end loop;
    -- The owner has read the whole thread.
    update public.inquiries set read_at = v_at + interval '10 minutes' where id = v_inq.id;
  end if;

  ---------------------------------------------------------------------------------------------
  -- 3. Unusual: from another address, with two attachments that are not imported.
  ---------------------------------------------------------------------------------------------
  select i.id, i.customer_id, i.customer_name, i.message into v_inq
    from public.inquiries i
    join public.customers c on c.id = i.customer_id
   where i.business_id = biz.id
     and c.email = 'petra.novak@seed.example.com'
     and i.subject = 'Question about an invoice'
     and not exists (select 1 from public.messages m where m.inquiry_id = i.id and m.direction = 'inbound')
   limit 1;
  if v_inq.id is not null then
    v_at := now() - interval '3 hours';
    insert into public.messages
      (business_id, inquiry_id, customer_id, direction, status, from_name, from_email, to_email,
       subject, content, body_text, attachment_names, provider, provider_message_id, rfc_message_id,
       received_at, created_at)
    values
      (biz.id, v_inq.id, v_inq.customer_id, 'inbound', 'received', 'Petra Novak (Office)',
       'petra.office@seed.example.com', 'reply+seed@inbound.flowdesk.invalid', 'Re: Question about an invoice',
       E'Hello again,\n\nI am writing from my work address. I have attached the invoice and a photo of the receipt.\n\nPetra',
       E'Hello again,\n\nI am writing from my work address. I have attached the invoice and a photo of the receipt.\n\nPetra',
       array['invoice-2026-114.pdf', 'receipt-photo.jpg'],
       'resend', 'seed-in-' || gen_random_uuid(), '<seed-in-' || gen_random_uuid() || '@seed.example.com>',
       v_at, v_at);
  end if;

  ---------------------------------------------------------------------------------------------
  -- 4. Archived: the customer replies and the inquiry is restored automatically.
  ---------------------------------------------------------------------------------------------
  select i.id, i.customer_id, i.customer_name, i.message into v_inq
    from public.inquiries i
    join public.customers c on c.id = i.customer_id
   where i.business_id = biz.id
     and c.email = 'ivana.babic@seed.example.com'
     and i.subject = 'Partnership proposal'
     and i.archived_at is not null
     and not exists (select 1 from public.messages m where m.inquiry_id = i.id and m.direction = 'inbound')
   limit 1;
  if v_inq.id is not null then
    v_at := now() - interval '90 minutes';
    insert into public.messages
      (business_id, inquiry_id, customer_id, direction, status, from_name, from_email, to_email,
       subject, content, body_text, provider, provider_message_id, rfc_message_id, received_at, created_at)
    values
      (biz.id, v_inq.id, v_inq.customer_id, 'inbound', 'received', v_inq.customer_name,
       'ivana.babic@seed.example.com', 'reply+seed@inbound.flowdesk.invalid', 'Re: Partnership proposal',
       E'Hi, sorry for the late answer. Is your offer from last month still valid?',
       E'Hi, sorry for the late answer. Is your offer from last month still valid?',
       'resend', 'seed-in-' || gen_random_uuid(), '<seed-in-' || gen_random_uuid() || '@seed.example.com>',
       v_at, v_at);
    -- The automatic restore is logged at "now": move it to when the reply arrived.
    update public.inquiry_events
       set created_at = v_at
     where inquiry_id = v_inq.id and type = 'restored' and actor_id is null and created_at = now();
  end if;

  -- The triggers log customer_replied and reply_sent events at "now". Move them to when each
  -- message was received or sent, so the activity feed reads realistically.
  update public.inquiry_events e
     set created_at = coalesce(m.received_at, m.sent_at)
    from public.messages m
   where e.message_id = m.id
     and e.business_id = biz.id
     and e.type in ('customer_replied', 'reply_sent')
     and e.created_at = now()
     and m.provider_message_id like 'seed-%';
end
$conversations$;
