-- Flowdesk dev seed: data for the demo business "Sparkle Home Cleaning" (DB.md §11, Phase 13).
-- DEV ONLY. Never run this on production. Its only purpose is the landing page screenshots
-- (PRD LAND-5, Tech.md §19.4): capture them right after running it, because every time below
-- is relative to now().
--
-- Run `npm run seed:demo` first: it creates the owner (Laura Bennett), the business and its two
-- sources ("Website" and "Booking form"). This file adds the data.
--
-- INSERT / UPDATE ONLY, no deletes. It does nothing when the demo business already has inquiries.
-- To re-run it, first delete the demo business's customers in the app ("Delete customer") or in
-- the SQL editor. Note that supabase/seed.sql deletes every @seed.example.com customer of every
-- business, so re-running seed.sql also wipes this demo data.
--
-- Nothing is ever emailed: no intake or reply action runs, triggers never send email, and every
-- customer uses an @seed.example.com address.
--
-- What it creates (45 inquiries over ~40 days, 42 customers, 3 of them returning):
--   6 New (3 unread, one of them reopened by a customer reply 45 minutes ago)
--   3 Awaiting response (waiting 2-4 days)
--  33 Answered (31 by email, 2 marked answered manually)
--   3 Archived (spam, a job request, and one answered inquiry)
-- Inquiries land on every day of the current week up to today, for the dashboard chart.
-- Showcases:
--   * Emma Clarke, "Weekly cleaning for a 3-bed house": read, Answered, 4 messages including an
--     inbound customer reply (the Conversations screenshot).
--   * Daniel Brooks, "Office cleaning quote – 120 m²": read, ai_auto_reply, an AI reply sent ~3 h
--     ago; the message trigger marks the job sent and schedules follow_up_1 48 h after it (the AI
--     screenshot). Don't run `npm run ai:run` for this business: there is nothing due anyway, and
--     a send to an @seed.example.com address fails in Resend test mode.
--   * AI replies are ON for this business (15-minute delay, 2 follow-ups), with business
--     information adapted to London from Test Business A's.

do $demo$
declare
  biz        record;
  sc         record;
  v_src_web  uuid;
  v_src_book uuid;
  v_signature text;
  v_ids      uuid[] := '{}';

  names  text[] := array[
    'Emma Clarke', 'Daniel Brooks', 'Sofia Martins', 'Mateo García', 'Priya Sharma',
    'Kenji Tanaka', 'Hannah Schmidt', 'Lucas Meyer', 'Aisha Khan', 'Chloe Dubois',
    'Liam Murphy', 'Isabella Rossi', 'Samuel Okafor', 'Freya Lindqvist', 'Jakub Nowak',
    'Amira Haddad', 'Grace O''Connor', 'Noah Williams', 'Elena Petrova', 'Marco Bianchi',
    'Zoe Taylor', 'Ryan Patel', 'Ana Costa', 'David Kim', 'Leah Cohen',
    'Omar Farouk', 'Nora Berg', 'Tomás Silva', 'Charlotte Evans', 'Yuki Sato',
    'Ben Harris', 'Julia Novak', 'Mark Ellison', 'Olivia Grant', 'Henry Adams',
    'Sarah Mitchell', 'Ethan Walker', 'Mia Jensen', 'James Wilson', 'Laila Ahmadi',
    'Ines Moreau', 'Victor Lang'];
  locals text[] := array[
    'emma.clarke', 'daniel.brooks', 'sofia.martins', 'mateo.garcia', 'priya.sharma',
    'kenji.tanaka', 'hannah.schmidt', 'lucas.meyer', 'aisha.khan', 'chloe.dubois',
    'liam.murphy', 'isabella.rossi', 'samuel.okafor', 'freya.lindqvist', 'jakub.nowak',
    'amira.haddad', 'grace.oconnor', 'noah.williams', 'elena.petrova', 'marco.bianchi',
    'zoe.taylor', 'ryan.patel', 'ana.costa', 'david.kim', 'leah.cohen',
    'omar.farouk', 'nora.berg', 'tomas.silva', 'charlotte.evans', 'yuki.sato',
    'ben.harris', 'julia.novak', 'mark.ellison', 'olivia.grant', 'henry.adams',
    'sarah.mitchell', 'ethan.walker', 'mia.jensen', 'james.wilson', 'laila.ahmadi',
    'ines.moreau', 'victor.lang'];
  replies text[] := array[
    E'Hi {first},\n\nThanks for getting in touch! We''d be happy to help with this. Could you let us know which days suit you best? We''ll confirm a time and the price.',
    E'Hi {first},\n\nThank you for your message. Yes, this is something we do regularly. All cleaning products and equipment are included. When would you like us to come?',
    E'Hi {first},\n\nThanks for reaching out. We can certainly help. I''ll call you tomorrow morning to go through the details, if that suits you.'
  ];

  v_cust     uuid;
  v_inq      uuid;
  v_msg      uuid;
  v_job      uuid;
  v_name     text;
  v_first    text;
  v_email    text;
  v_reply    text;
  v_subject  text;
  v_message  text;
  v_created  timestamptz;
  v_at       timestamptz;
  v_at2      timestamptz;
  v_answered timestamptz;
  v_archived timestamptz;
begin
  select b.id, b.name, b.sender_name, b.sender_email, b.email, m.user_id as owner_id, p.full_name
    into biz
    from public.businesses b
    join public.memberships m on m.business_id = b.id
    join public.profiles p on p.id = m.user_id
   where b.slug = 'sparkle-home-cleaning'
   limit 1;
  if biz.id is null then
    raise notice 'Sparkle Home Cleaning not found: run npm run seed:demo first.';
    return;
  end if;
  if exists (select 1 from public.inquiries i where i.business_id = biz.id) then
    raise notice 'Sparkle Home Cleaning already has inquiries: nothing to do.';
    return;
  end if;

  select s.id into v_src_web  from public.inquiry_sources s where s.business_id = biz.id and s.name = 'Website'      limit 1;
  select s.id into v_src_book from public.inquiry_sources s where s.business_id = biz.id and s.name = 'Booking form' limit 1;
  -- The app's default signature: owner name, then business name.
  v_signature := biz.full_name || E'\n' || biz.name;

  -- AI replies on, with business information adapted to London (Test Business A's text, made-up).
  update public.business_ai_settings
     set enabled = true,
         reply_delay_minutes = 15,
         follow_up_count = 2,
         about = 'Sparkle Home Cleaning is a small cleaning company for homes and small offices in London. We have been working since 2015 with a team of six trained cleaners.',
         services = 'Regular home cleaning (weekly or every two weeks), one-off deep cleaning, move-in and end of tenancy cleaning, window cleaning, oven cleaning, and small office cleaning.',
         prices = E'Regular home cleaning: from £20 per hour.\nDeep cleaning of a 2-bedroom flat: about £150-200.\nEnd of tenancy cleaning: from £180.\nOffice cleaning: from £22 per hour.\nWindow cleaning: from £3 per window.\nOven cleaning add-on: £45.',
         working_hours = 'Monday to Friday 8:00-18:00, Saturday 9:00-13:00. Closed on Sundays and bank holidays.',
         location = 'London, within about 10 miles of the city centre.',
         contact = '020 7946 0123',
         faq = E'Do you bring your own supplies? Yes, all cleaning products and equipment are included.\nDo I need to be home? No, many customers leave us a key.',
         extra_instructions = 'Write friendly and short replies.'
   where business_id = biz.id;

  -- n, customer, hours ago, subject, message, kind (open | email | manual | ai), read?, archived?, booking form?
  for sc in
    select * from (values
      ( 1, 30,   0.6, 'Window cleaning next week?',
        E'Hi,\n\nCould you clean the windows of our flat next week, inside and out? It''s a second-floor flat with 9 windows.\n\nThanks,\nYuki',
        'open', false, false, false),
      ( 2, 21,   2.3, 'Airbnb turnover cleaning',
        E'Hello,\n\nI rent out a one-bedroom flat on Airbnb and need a reliable cleaner for turnovers, usually two or three times a week. Is that something you do, and how does pricing work?\n\nBest,\nZoe',
        'open', false, false, true),
      ( 3,  2,  3.25, 'Office cleaning quote – 120 m²',
        E'Hi there,\n\nWe''re a small design studio (about 120 m², 12 desks, a kitchen and two toilets) looking for an office cleaner twice a week, ideally early in the morning. Could you give us a rough quote?\n\nThanks,\nDaniel',
        'ai', true, false, false),
      ( 4, 36,     7, 'Do you clean on Saturdays?',
        E'Hi,\n\nI work long hours during the week. Could you clean my flat on a Saturday morning?\n\nSarah',
        'email', true, false, false),
      ( 5, 11,    11, 'Carpet stain removal',
        E'Hello,\n\nWe had a small accident with red wine on a light carpet in the living room. Is stain removal something you can help with?\n\nThanks,\nLiam',
        'open', true, false, false),
      ( 6, 25,    23, 'Do you bring your own supplies?',
        E'Hi,\n\nBefore I book: do you bring your own cleaning products and equipment, or should I buy anything?\n\nThanks,\nLeah',
        'open', true, false, false),
      ( 7, 13,    27, 'Deep clean before moving out',
        E'Hello,\n\nWe''re moving out of a two-bedroom flat at the end of the month and need a deep clean so we get our deposit back. Do you have availability in the last week of November?\n\nRegards,\nSamuel',
        'email', true, false, true),
      ( 8, 22,    33, 'Post-renovation clean',
        E'Hi,\n\nOur kitchen renovation finishes next Thursday and the whole ground floor is covered in dust. Could you do a thorough clean afterwards?\n\nRyan',
        'open', true, false, false),
      ( 9,  1,    36, 'Weekly cleaning for a 3-bed house',
        E'Hi,\n\nWe''re looking for someone to clean our 3-bedroom house once a week, ideally on a Tuesday or Wednesday morning. Could you tell me roughly what it would cost?\n\nMany thanks,\nEmma',
        'email', true, false, false),
      (10,  4,    45, 'End of tenancy clean',
        E'Hello,\n\nMy tenancy ends on 30 November and the letting agent wants a professional end of tenancy clean. It''s a one-bedroom flat. How much would that be?\n\nThanks,\nMateo',
        'email', true, false, true),
      (11,  7,    50, 'One-off clean before guests arrive',
        E'Hi,\n\nWe have friends staying with us next weekend. Could you do a one-off clean of our flat on Thursday or Friday?\n\nHannah',
        'email', true, false, false),
      (12, 35,    52, 'Deep clean before Christmas',
        E'Hi,\n\nWe''re hosting family over Christmas and would love a proper deep clean of our 4-bedroom house beforehand, including the kitchen and two bathrooms. Do you still have dates in mid-December?\n\nHenry',
        'open', true, false, false),
      (13,  8,    57, 'Fortnightly cleaning for a flat',
        E'Hello,\n\nI''m looking for a cleaner every two weeks for a two-bedroom flat in Islington. Do you cover that area?\n\nLucas',
        'email', true, false, false),
      (14, 26,    60, 'Window cleaning for a shop front',
        E'Hi,\n\nWe run a small café and need the front windows cleaned once a month. Could you send me a price?\n\nOmar',
        'email', true, false, true),
      (15, 19,    71, 'Cleaning after a birthday party',
        E'Hi,\n\nWe''re having a big birthday party at home next Saturday. Could someone come on Sunday or Monday to help us clean up?\n\nElena',
        'open', true, false, false),
      (16, 14,    75, 'Oven cleaning add-on',
        E'Hello,\n\nYou clean our house every two weeks already. Could you add an oven clean to the next visit?\n\nFreya',
        'email', true, false, false),
      (17,  9,    80, 'Weekly cleaning, 2-bed flat',
        E'Hi,\n\nI''d like a weekly clean of my two-bedroom flat, ideally on Friday afternoons. Is that possible?\n\nAisha',
        'email', true, false, true),
      (18, 15,    84, 'Do you need us to be home?',
        E'Hi,\n\nWe both work during the day. Do we need to be at home while you clean?\n\nJakub',
        'manual', true, false, false),
      (19, 31,    94, 'Regular cleaning every two weeks',
        E'Hello,\n\nWe''ve just moved to Clapham and are looking for a cleaner every two weeks for a three-bedroom house. What would that cost?\n\nBen',
        'open', true, false, false),
      (20,  3,    98, 'Move-in clean for a new flat',
        E'Hi,\n\nWe''ve just bought a flat and want it cleaned top to bottom before we move in. It''s two bedrooms, about 70 m². Can you help?\n\nSofia',
        'email', true, false, true),
      (21, 10,   103, 'Cleaning for an elderly parent',
        E'Hello,\n\nI''m looking for a weekly cleaner for my mother, who lives alone in a one-bedroom flat. Someone friendly and patient would be ideal.\n\nChloe',
        'email', true, false, false),
      (22, 24,   107, 'Small office cleaning',
        E'Hi,\n\nWe have a small office with six desks and a meeting room. Could you clean it twice a week after 18:00?\n\nDavid',
        'email', true, false, false),
      (23, 12,   120, 'Ironing as well?',
        E'Hi,\n\nBesides cleaning, do you also do ironing during your visits?\n\nIsabella',
        'email', true, false, false),
      (24, 20,   124, 'Kitchen deep clean',
        E'Hello,\n\nOur kitchen needs a serious deep clean: oven, hob, extractor fan and the inside of the cupboards. Could you quote for that?\n\nMarco',
        'email', true, false, true),
      (25, 27,   127, 'Cleaning before a house viewing',
        E'Hi,\n\nWe''re selling our house and have viewings next week. Could you do a full clean on Monday?\n\nNora',
        'email', true, false, false),
      (26, 29,   145, 'Regular cleaning from January',
        E'Hello,\n\nWe''d like to start a weekly clean in January for our three-bedroom house. Can we book that now?\n\nCharlotte',
        'email', true, false, false),
      (27, 33,   150, 'Get your website to page 1 of Google',
        E'Hello,\n\nI noticed your website isn''t ranking on the first page of Google. Our SEO package can fix that within 30 days. Reply to this email for a free audit!\n\nMark',
        'open', true, true, false),
      (28, 16,   160, 'Window cleaning for a 3-bed house',
        E'Hi,\n\nCould you clean all the windows of our three-bedroom house, inside and out? There are about 18 windows.\n\nAmira',
        'email', true, false, true),
      (29,  6,   175, 'Deep clean of a rental property',
        E'Hello,\n\nI''m a landlord and my tenants have just moved out of a two-bedroom flat. It needs a deep clean before the next tenants arrive.\n\nKenji',
        'email', true, false, false),
      (30, 17,   200, 'Can you clean a garage?',
        E'Hi,\n\nThis is probably unusual, but could you clean out and sweep our garage?\n\nGrace',
        'email', true, false, false),
      (31, 18,   230, 'Weekly office clean, 6 desks',
        E'Hello,\n\nWe''re a small accounting firm with six desks. We''d like a weekly clean on Friday evenings. Do you work after hours?\n\nNoah',
        'email', true, false, true),
      (32, 37,   260, 'After-builders clean for a loft conversion',
        E'Hi,\n\nOur loft conversion is finished and there''s dust everywhere. Could you do an after-builders clean of the top two floors?\n\nEthan',
        'email', true, false, false),
      (33,  9,   290, 'Extra clean before my in-laws visit',
        E'Hi again,\n\nCould you add an extra clean this Thursday, on top of my usual Friday visit? My in-laws are coming.\n\nAisha',
        'manual', true, false, false),
      (34, 38,   330, 'Do you offer gift vouchers?',
        E'Hello,\n\nI''d love to give my sister a deep clean as a birthday present. Do you offer gift vouchers?\n\nMia',
        'email', true, false, true),
      (35, 23,   370, 'Weekly cleaning for a family home',
        E'Hi,\n\nWe''re a family of five in a four-bedroom house and need help with a weekly clean. What would you recommend?\n\nAna',
        'email', true, false, false),
      (36, 34,   400, 'Looking for a cleaning job',
        E'Hello,\n\nI have three years of experience as a cleaner and would love to join your team. Are you hiring?\n\nOlivia',
        'open', true, true, false),
      (37, 39,   420, 'Quote for a 2-bed flat deep clean',
        E'Hi,\n\nCould you give me a quote for a deep clean of a two-bedroom flat in Hackney?\n\nJames',
        'email', true, false, true),
      (38,  8,   470, 'Window cleaning add-on',
        E'Hi,\n\nCould you add window cleaning to my fortnightly clean from now on?\n\nLucas',
        'email', true, false, false),
      (39, 28,   520, 'Pet hair everywhere!',
        E'Hello,\n\nWe have two dogs and a cat, and there''s pet hair on every sofa and rug. Can you help us get on top of it?\n\nTomás',
        'email', true, false, false),
      (40, 40,   580, 'Cleaning before a baby arrives',
        E'Hi,\n\nOur baby is due in three weeks and we''d love a thorough clean of the flat before then.\n\nLaila',
        'email', true, false, true),
      (41, 32,   600, 'Oven and fridge cleaning',
        E'Hello,\n\nDo you clean ovens and fridges as a standalone job?\n\nJulia',
        'email', true, true, false),
      (42, 41,   650, 'Weekly cleaning, 1-bed flat',
        E'Hi,\n\nI''m looking for a weekly clean of my one-bedroom flat on Monday mornings.\n\nInes',
        'email', true, false, false),
      (43,  5,   720, 'Move-out clean, 3-bed house',
        E'Hello,\n\nWe''re moving out of a three-bedroom house at the end of the month. Could you give us a quote for a move-out clean?\n\nPriya',
        'email', true, false, true),
      (44,  1,   820, 'Deep clean before moving in',
        E'Hi,\n\nWe''re moving into a new house next month and would like a deep clean before our furniture arrives.\n\nEmma',
        'email', true, false, false),
      (45, 42,   950, 'Small office, twice a month',
        E'Hello,\n\nWe have a small office of four people. Would a clean twice a month be possible?\n\nVictor',
        'email', true, false, false)
    ) as t(n, cust, hours, subject, message, kind, is_read, archived, booking)
    order by n
  loop
    v_name    := names[sc.cust];
    v_first   := split_part(v_name, ' ', 1);
    v_email   := locals[sc.cust] || '@seed.example.com';
    -- A little jitter so the inquiries do not all land on a round minute.
    v_created := now() - make_interval(secs => (sc.hours * 3600)::integer) - make_interval(mins => (sc.n * 7) % 11);

    insert into public.customers (business_id, email, name)
    values (biz.id, v_email, v_name)
    on conflict (business_id, email) do update set name = excluded.name
    returning id into v_cust;

    -- No insert trigger sets the status clock or the activity time, so backdate them here.
    insert into public.inquiries
      (business_id, customer_id, source_id, customer_name, customer_email, subject, message,
       origin, user_agent, ai_auto_reply, last_customer_message_at, last_activity_at, created_at)
    values
      (biz.id, v_cust, case when sc.booking then v_src_book else v_src_web end,
       v_name, v_email, sc.subject, sc.message,
       'http://localhost:5500', 'Demo data', sc.kind = 'ai', v_created, v_created, v_created)
    returning id into v_inq;
    v_ids[sc.n] := v_inq;

    insert into public.inquiry_events (business_id, inquiry_id, type, created_at)
    values (biz.id, v_inq, 'received', v_created);

    if sc.is_read then
      update public.inquiries
         set read_at = least(now() - interval '1 minute', v_created + make_interval(mins => 20 + (sc.n * 13) % 90))
       where id = v_inq;
    end if;

    if sc.kind = 'email' and sc.n not in (9, 10, 20, 29) then
      -- A sent reply. The on_message_status trigger sets answered_at, the count and reply_sent.
      v_at    := least(now() - interval '5 minutes', v_created + make_interval(mins => 40 + (sc.n * 17) % 200));
      v_msg   := gen_random_uuid();
      v_reply := replace(replies[(sc.n % 3) + 1], '{first}', v_first);
      insert into public.messages
        (id, business_id, inquiry_id, customer_id, direction, status, from_name, from_email,
         to_email, reply_to_email, subject, content, body_text, provider, provider_message_id,
         rfc_message_id, attempt_count, last_attempt_at, sent_by, sent_at, created_at)
      values
        (v_msg, biz.id, v_inq, v_cust, 'outbound', 'sent', biz.sender_name, biz.sender_email,
         v_email, biz.email, 'Re: ' || sc.subject, v_reply,
         v_reply || E'\n\n' || v_signature || E'\n\n> ' || replace(sc.message, E'\n', E'\n> '),
         'resend', 'demo-' || v_msg, '<demo-' || v_msg || '@flowdesk.invalid>',
         1, v_at, biz.owner_id, v_at, v_at);

    elsif sc.kind = 'manual' then
      -- Handled by phone and marked as answered by hand.
      v_answered := least(now() - interval '5 minutes', v_created + make_interval(hours => 2 + sc.n % 5));
      update public.inquiries set answered_at = v_answered, answered_manually = true where id = v_inq;
      insert into public.inquiry_events (business_id, inquiry_id, type, actor_id, created_at)
      values (biz.id, v_inq, 'marked_answered', biz.owner_id, v_answered);
    end if;

    if sc.archived then
      select coalesce(i.answered_at, i.created_at) into v_answered from public.inquiries i where i.id = v_inq;
      v_archived := least(now() - interval '1 minute', v_answered + make_interval(hours => 3 + sc.n % 20));
      update public.inquiries set archived_at = v_archived where id = v_inq;
      insert into public.inquiry_events (business_id, inquiry_id, type, actor_id, created_at)
      values (biz.id, v_inq, 'archived', biz.owner_id, v_archived);
    end if;
  end loop;

  ---------------------------------------------------------------------------------------------
  -- Conversations. Each step inserts one message; the triggers do the rest.
  -- Arguments of each insert: inquiry n, direction, minutes after the inquiry, text.
  ---------------------------------------------------------------------------------------------
  for sc in
    select * from (values
      -- Emma Clarke (n 9): the Conversations screenshot. Ends Answered.
      ( 9, 1, 'outbound',  90,
        E'Hi Emma,\n\nThanks for getting in touch! A 3-bedroom house usually takes our team about three hours, so a weekly clean would be around £60 a visit. All products and equipment are included.\n\nWe have Tuesday and Wednesday mornings free from next week. Which would suit you better?'),
      ( 9, 2, 'inbound',  315,
        E'That sounds great, thank you! Wednesday mornings would be perfect. Do I need to be home, or can I leave a key?'),
      ( 9, 3, 'outbound', 370,
        E'Wednesday it is! You don''t need to be home: lots of our customers leave us a key or a lockbox code. We''ll start next Wednesday at 9:00, and I''ll send you a reminder the day before.'),
      -- Mateo García (n 10): answered, then the customer replies 45 minutes ago (unread, New).
      (10, 1, 'outbound', 600,
        E'Hi Mateo,\n\nThanks for your message. An end of tenancy clean for a one-bedroom flat starts from £180, including the oven and the inside of the kitchen cupboards. Which day before the 30th would suit you?'),
      (10, 2, 'inbound',  -45,
        E'Thanks Laura! The 28th would be ideal, any time after 10am. Could you also clean the windows on the inside?'),
      -- Sofia Martins (n 20): 4 messages, ends Answered.
      (20, 1, 'outbound',  95,
        E'Hi Sofia,\n\nCongratulations on the new flat! A move-in clean of a two-bedroom flat is usually around £150-200, depending on its condition. When can we get access?'),
      (20, 2, 'inbound',  880,
        E'Thank you! We get the keys on Thursday, so any time from Friday morning works.'),
      (20, 3, 'outbound', 915,
        E'Perfect, we''ve pencilled you in for Friday at 9:00. We''ll bring everything we need.'),
      -- Kenji Tanaka (n 29): a reply and a follow-up two days later, ends Answered.
      (29, 1, 'outbound', 120,
        E'Hi Kenji,\n\nThanks for your message. A deep clean of a two-bedroom flat is usually around £150-200. Would you like us to come and take a look first?'),
      (29, 2, 'outbound', 2990,
        E'Hi Kenji,\n\nJust checking in about the deep clean for your rental. We still have a few slots next week if you''d like one.')
    ) as t(n, step, direction, minutes, body)
    order by n, step
  loop
    select i.id, i.customer_id, i.customer_name, i.customer_email, i.subject, i.message, i.created_at
      into v_inq, v_cust, v_name, v_email, v_subject, v_message, v_created
      from public.inquiries i where i.id = v_ids[sc.n];
    -- Negative minutes count back from now (the reopened conversation); others from the inquiry.
    v_at := case when sc.minutes < 0 then now() + make_interval(mins => sc.minutes)
                 else least(now() - interval '5 minutes', v_created + make_interval(mins => sc.minutes)) end;

    if sc.direction = 'outbound' then
      v_msg := gen_random_uuid();
      insert into public.messages
        (id, business_id, inquiry_id, customer_id, direction, status, from_name, from_email,
         to_email, reply_to_email, subject, content, body_text, provider, provider_message_id,
         rfc_message_id, attempt_count, last_attempt_at, sent_by, sent_at, created_at)
      values
        (v_msg, biz.id, v_inq, v_cust, 'outbound', 'sent', biz.sender_name, biz.sender_email,
         v_email, biz.email, 'Re: ' || v_subject, sc.body,
         sc.body || E'\n\n' || v_signature || E'\n\n> ' || replace(v_message, E'\n', E'\n> '),
         'resend', 'demo-' || v_msg, '<demo-' || v_msg || '@flowdesk.invalid>',
         1, v_at, biz.owner_id, v_at, v_at);
    else
      insert into public.messages
        (business_id, inquiry_id, customer_id, direction, status, from_name, from_email, to_email,
         subject, content, body_text, provider, provider_message_id, rfc_message_id, received_at, created_at)
      values
        (biz.id, v_inq, v_cust, 'inbound', 'received', v_name, v_email, 'reply+demo@inbound.flowdesk.invalid',
         'Re: ' || v_subject, sc.body, sc.body,
         'resend', 'demo-in-' || gen_random_uuid(), '<demo-in-' || gen_random_uuid() || '@flowdesk.invalid>',
         v_at, v_at);
    end if;
  end loop;

  -- A customer reply marks the inquiry unread. Emma, Sofia and Kenji's threads were read after
  -- the last message; Mateo's stays unread (his reply is new).
  update public.inquiries i
     set read_at = least(now() - interval '1 minute', i.last_activity_at + interval '25 minutes')
   where i.id in (v_ids[9], v_ids[20], v_ids[29]);

  ---------------------------------------------------------------------------------------------
  -- Daniel Brooks (n 3): an AI reply sent ~3 hours ago (the AI screenshot).
  -- The job is inserted as 'sending' (as the runner leaves it just before the send); the sent
  -- message makes the trigger mark it sent and schedule follow_up_1 48 h after the reply.
  ---------------------------------------------------------------------------------------------
  select i.id, i.customer_id, i.customer_name, i.customer_email, i.subject, i.message, i.created_at
    into v_inq, v_cust, v_name, v_email, v_subject, v_message, v_created
    from public.inquiries i where i.id = v_ids[3];
  v_at  := v_created + interval '15 minutes';
  v_at2 := v_at + interval '20 seconds';
  v_job := gen_random_uuid();
  insert into public.ai_jobs
    (id, business_id, inquiry_id, kind, status, due_at, attempt_count, last_attempt_at, locked_until, created_at)
  values
    (v_job, biz.id, v_inq, 'reply', 'sending', v_at, 1, v_at, v_at + interval '5 minutes', v_created);

  v_msg := gen_random_uuid();
  insert into public.messages
    (id, business_id, inquiry_id, customer_id, direction, status, from_name, from_email,
     to_email, reply_to_email, subject, content, body_text, provider, provider_message_id,
     rfc_message_id, attempt_count, last_attempt_at, sent_by, ai_job_id, sent_at, created_at)
  values
    (v_msg, biz.id, v_inq, v_cust, 'outbound', 'sent', biz.sender_name, biz.sender_email,
     v_email, biz.email, 'Re: ' || v_subject,
     E'Hi Daniel,\n\nThanks for getting in touch! Our estimated price for office cleaning is from £22 per hour, so the total depends on how long each visit takes for your space. We''d be happy to give you a firmer estimate once we know a bit more.\n\nEarly-morning visits twice a week sound possible: we start at 8:00 on weekdays. Could you tell us which two days would suit you best? Our team will check availability and confirm with you.',
     E'Hi Daniel,\n\nThanks for getting in touch! Our estimated price for office cleaning is from £22 per hour, so the total depends on how long each visit takes for your space. We''d be happy to give you a firmer estimate once we know a bit more.\n\nEarly-morning visits twice a week sound possible: we start at 8:00 on weekdays. Could you tell us which two days would suit you best? Our team will check availability and confirm with you.'
       || E'\n\n' || v_signature || E'\nThis reply was prepared with the help of AI.\n\nOn '
       || to_char(v_created at time zone 'Europe/London', 'FMDD Mon YYYY, HH24:MI') || ', ' || v_name || E' wrote:\n> '
       || replace(v_message, E'\n', E'\n> '),
     'resend', 'demo-' || v_msg, '<demo-' || v_msg || '@flowdesk.invalid>',
     1, v_at2, null, v_job, v_at2, v_at);
  update public.ai_jobs set finished_at = v_at2 where id = v_job;
  -- The owner opened it after the AI replied (an AI reply doesn't change read/unread).
  update public.inquiries set read_at = least(now() - interval '1 minute', v_at2 + interval '40 minutes') where id = v_inq;

  ---------------------------------------------------------------------------------------------
  -- The triggers log reply_sent and customer_replied at "now". Move them to when each message
  -- was sent or received, so the activity feed reads realistically.
  ---------------------------------------------------------------------------------------------
  update public.inquiry_events e
     set created_at = coalesce(m.sent_at, m.received_at)
    from public.messages m
   where e.message_id = m.id
     and e.business_id = biz.id
     and e.type in ('reply_sent', 'customer_replied')
     and m.provider_message_id like 'demo-%';
end
$demo$;

-- Check (read-only):
-- select v.status, count(*) filter (where v.archived_at is null) as active,
--        count(*) filter (where v.read_at is null and v.archived_at is null) as unread,
--        count(*) filter (where v.archived_at is not null) as archived
--   from public.inquiries_view v join public.businesses b on b.id = v.business_id
--  where b.slug = 'sparkle-home-cleaning' group by v.status;
