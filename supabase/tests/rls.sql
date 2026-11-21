-- Flowdesk: database smoke test + RLS isolation checks (Tech.md §15)
--
-- HOW TO RUN
--   Supabase dashboard → SQL Editor → paste this whole file → Run.
--   Run it as the default `postgres` role (the SQL Editor default).
--
-- WHAT HAPPENS
--   Everything runs inside one DO block that ends with RAISE EXCEPTION, so the
--   whole transaction is ROLLED BACK. Nothing is kept: not the two test users
--   in auth.users, not the businesses, inquiries or anything else (nor the pg_temp helper
--   functions the migration 13 section creates).
--   The editor therefore shows an ERROR that starts with
--   "SMOKE TEST (rolled back)". That is expected: the report is the error text.
--
-- EXPECTED REPORT (any line that differs, or contains "BAD", is a failure)
--   profiles_trigger=2
--   source_a_key_ok=true sources_b=0 sender_name_default=Smoke A tz_b=UTC
--   customers_a=1 latest_name=Jane D ua_len=500 search_text=jane jane@example.test hello
--   rate_limit_1st=true rate_limit_2nd=false
--   answered_while_sending=false answered_after_fail=false answered_after_sent=true events_inq1=received,reply_failed,reply_sent reply_sent_actor_ok=true
--   count_after_fail=0 count_after_sent=1 activity_is_sent_at=true followup_allowed=true count_after_failed_followup=1 count_after_sent_followup=2
--   inbound: reopened=true unread=true seen_until_kept=true restored=true clock_moved=true count=3 status=new events=customer_replied,restored(auto) answered_by_followup=true old_reply_keeps_answered=true empty_content_ok=true count_after=5
--   B: inquiries=0 view=0 customers=0 messages=0 events=0 sources=0 businesses=1 memberships=1 profiles=1 archive_A_inquiry=false mark_A_inquiry=false delete_A_inquiry=0 read_A_inquiry=0 update_A_business=0
--   A: view=2 statuses=answered,new stats(total,new,awaiting,answered,unread)=2,1,0,1,2 activity_days=30 activity_sum=2
--   A: mark_answered(inq2)=true again=false unanswered(inq2)=true unanswered(inq1,has_sent_reply)=false archive=true archive_again=false total_while_archived=1 restore=true events_inq2=archived,marked_answered,marked_unanswered,received,restored
--   A: set read_at rows=1 update business name rows=1 update own profile rows=1 update notify_customer_reply rows=1 update_subject=denied update_status=denied update_sender_email=denied update_last_activity=denied update_message_count=denied update_last_customer_message=denied update_seen_until=denied insert_message=denied insert_event=denied select_inbound_emails=denied insert_inbound_emails=denied self_admin=denied update_source=denied call_submit_inquiry=denied call_check_rate_limit=denied truncate=denied
--   A suspended: inquiries=0 sources=0 businesses(readable status)=1 mark_answered=false update_business=0 intake=rejected(source_inactive)
--   anon select businesses=denied anon select view=denied anon rpc=denied anon select inbound_emails=denied
--   key_rotated=true source_deleted_inquiries_kept=2 after_customer_delete: inquiries=0 messages=0 events=0
--   m13 setup: settings_a=1 settings_b=1 defaults(enabled,delay,follow_ups)=false,30,1 intake_off(ai_auto_reply,jobs)=false,0
--   m13 A: enable_empty=rejected(business_ai_settings_required_when_enabled) enable_blank_about=rejected enable_filled rows=1 clear_required_while_on=rejected insert_settings=denied delete_settings=denied update_settings_business_id=denied update_ai_auto_reply=denied insert_job=denied update_job=denied delete_job=denied call_claim_ai_jobs=denied call_cancel_ai_jobs=denied call_schedule_ai_follow_up=denied exec_settings_disabled_fn=false exec_cancel_ai_job=true
--   m13 intake_on: ai_auto_reply=true jobs=1 reply=scheduled due_after_delay=true
--   m13 manual: reply=cancelled(manual_reply) f1=scheduled f1_due_48h=true second_manual: f1=cancelled(manual_message) f2=none
--   m13 ai: claim_future=0 claim_due=1 claimed(status,attempts,lease_5min)=running,1,true reply=sent finished=true lease_cleared=true answered=true event_actor_null=true f1=scheduled f1_due_48h=true | f1=sent f2=scheduled f2_due_48h=true | f2=sent jobs=3
--   m13 follow_ups=1: f1=sent f2=none follow_ups=0: after_ai_reply(reply,f1)=sent,none after_manual_reply(reply,f1)=cancelled(manual_reply),none
--   m13 B: read_A_settings=0 update_A_settings=0 read_A_jobs=0 cancel_A_job=false A_job_after=scheduled
--   m13 cancel: customer_reply f1=cancelled(customer_reply) marked_answered reply=cancelled(marked_answered) archived reply=cancelled(archived) jobs_after_restore=1 owner_cancel=true again=false reply=cancelled(owner_cancelled) | sending: mark_answered=true cancel_ai_job=false job=sending
--   m13 claim: reclaimed_expired=2 other_A_jobs_claimed=0 after(status,attempts)=running,2;sending,2
--   m13 off: scheduled=cancelled(ai_turned_off) running=cancelled(ai_turned_off) lease_cleared=true sending=sending pending_left=0 sent_after_off(reply,f1)=sent,none
--   m13 anon: select ai_jobs=denied select ai_settings=denied cancel_ai_job=denied claim_ai_jobs=denied
--   m13b reclaim: sending(status,attempts,lease_5min)=sending,2,true cancel_ai_job=false customer_reply=sending sent_after(reply,f1)=sent,scheduled | sent_on_cancelled: job=sent reason_cleared=true f1=none answered=true | late_success_after_failed(reply,f1)=sent,scheduled

do $$
declare
  v_owner_a uuid := gen_random_uuid();
  v_owner_b uuid := gen_random_uuid();
  v_biz_a   uuid;
  v_biz_b   uuid;
  v_src_a   uuid;
  v_inq1    uuid;
  v_inq2    uuid;
  v_msg     uuid := gen_random_uuid();
  v_cnt     int;
  v_fail_cnt int;
  v_ok      boolean;
  v_txt     text;
  r         record;
  rep       text := '';
  -- migration 13
  v_src_ai  uuid;
  v_off     uuid;
  v_ai1 uuid; v_ai2 uuid; v_ai3 uuid; v_ai4 uuid; v_ai5 uuid; v_ai6 uuid; v_ai7 uuid;
  v_ai8 uuid; v_ai9 uuid; v_ai10 uuid; v_ai11 uuid; v_ai12 uuid; v_ai13 uuid;
  -- migration 13b (ai_reclaim_fix)
  v_ai14 uuid; v_ai15 uuid; v_ai16 uuid;
  v_job     uuid;
  v_job2    uuid;
  v_msg2    uuid;
  v_cnt2    int;
  v_txt2    text;
begin
  -- Setup as postgres --------------------------------------------------
  -- Auth users -> on_auth_user_created creates the profiles
  insert into auth.users (id, email, raw_user_meta_data) values
    (v_owner_a, 'smoke-a@example.test', '{"full_name":"Owner A"}'),
    (v_owner_b, 'smoke-b@example.test', '{"full_name":"Owner B"}');
  select count(*) into v_cnt from public.profiles where id in (v_owner_a, v_owner_b) and full_name like 'Owner _';
  rep := rep || 'profiles_trigger=' || v_cnt || E'\n';

  -- Onboarding: A gets a "Main website" source, B (no origins) gets none
  v_biz_a := public.create_business_with_owner(v_owner_a, 'Smoke A', 'smoke-a', 'a@example.test', 'https://a.test',
             'Europe/Berlin', null, 'smoke-a@mail.flowdesk.invalid', array['https://a.test']);
  v_biz_b := public.create_business_with_owner(v_owner_b, 'Smoke B', 'smoke-b', 'b@example.test', null,
             null, 'B Sender', 'smoke-b@mail.flowdesk.invalid', '{}');
  select s.id, s.public_key ~ '^pk_[0-9a-f]{40}$' into v_src_a, v_ok from public.inquiry_sources s where s.business_id = v_biz_a;
  select count(*) into v_cnt from public.inquiry_sources where business_id = v_biz_b;
  select sender_name into v_txt from public.businesses where id = v_biz_a;
  rep := rep || 'source_a_key_ok=' || v_ok || ' sources_b=' || v_cnt || ' sender_name_default=' || v_txt
             || ' tz_b=' || (select timezone from public.businesses where id = v_biz_b) || E'\n';

  -- Intake: the same email in different case = one customer, latest name wins
  v_inq1 := public.submit_inquiry(v_src_a, 'Jane', 'Jane@Example.test', 'Hello', 'Message body', 'h', 'https://a.test', repeat('x', 900));
  v_inq2 := public.submit_inquiry(v_src_a, 'Jane D', 'jane@example.test', 'Second', 'Another', 'h', 'https://a.test', 'UA');
  select count(*), max(name) into v_cnt, v_txt from public.customers where business_id = v_biz_a;
  rep := rep || 'customers_a=' || v_cnt || ' latest_name=' || v_txt
             || ' ua_len=' || (select char_length(user_agent) from public.inquiries where id = v_inq1)
             || ' search_text=' || (select search_text from public.inquiries where id = v_inq1) || E'\n';

  -- Rate limit: max 1 per window
  v_ok := public.check_rate_limit('smoke', 1, 60);
  rep := rep || 'rate_limit_1st=' || v_ok;
  v_ok := public.check_rate_limit('smoke', 1, 60);
  rep := rep || ' rate_limit_2nd=' || v_ok || E'\n';

  -- Message lifecycle: sending -> failed -> sending (retry) -> sent
  insert into public.messages (id, business_id, inquiry_id, customer_id, status, from_email, to_email,
                               subject, content, body_text, rfc_message_id, sent_by, attempt_count)
  select v_msg, v_biz_a, i.id, i.customer_id, 'sending', 'x@a.test', i.customer_email,
         'Re: Hello', 'Hi', 'Hi', '<' || v_msg || '@a.test>', v_owner_a, 1
  from public.inquiries i where i.id = v_inq1;
  select (answered_at is not null) into v_ok from public.inquiries where id = v_inq1;
  rep := rep || 'answered_while_sending=' || v_ok;
  update public.messages set status = 'failed', error_message = 'boom' where id = v_msg;
  select (answered_at is not null), message_count into v_ok, v_fail_cnt from public.inquiries where id = v_inq1;
  rep := rep || ' answered_after_fail=' || v_ok;
  update public.messages set status = 'sending', attempt_count = 2 where id = v_msg;
  update public.messages set status = 'sent', sent_at = now() where id = v_msg;
  select (answered_at is not null) into v_ok from public.inquiries where id = v_inq1;
  rep := rep || ' answered_after_sent=' || v_ok;
  select string_agg(type::text, ',' order by type::text) into v_txt from public.inquiry_events where inquiry_id = v_inq1;
  rep := rep || ' events_inq1=' || v_txt
             || ' reply_sent_actor_ok=' || (select actor_id = v_owner_a from public.inquiry_events where message_id = v_msg and type = 'reply_sent') || E'\n';

  -- Follow-ups (migration 10): count and activity move only for sent replies
  rep := rep || 'count_after_fail=' || v_fail_cnt
             || ' count_after_sent=' || (select message_count from public.inquiries where id = v_inq1)
             || ' activity_is_sent_at=' || (select i.last_activity_at = m.sent_at from public.inquiries i, public.messages m where i.id = v_inq1 and m.id = v_msg);
  insert into public.messages (business_id, inquiry_id, customer_id, status, from_email, to_email,
                               subject, content, body_text, rfc_message_id, sent_by, attempt_count)
  select v_biz_a, i.id, i.customer_id, 'failed', 'x@a.test', i.customer_email,
         'Re: Hello', 'Again', 'Again', '<followup-1@a.test>', v_owner_a, 1
  from public.inquiries i where i.id = v_inq1;
  rep := rep || ' followup_allowed=true count_after_failed_followup=' || (select message_count from public.inquiries where id = v_inq1);
  insert into public.messages (business_id, inquiry_id, customer_id, status, sent_at, from_email, to_email,
                               subject, content, body_text, rfc_message_id, sent_by, attempt_count)
  select v_biz_a, i.id, i.customer_id, 'sent', now(), 'x@a.test', i.customer_email,
         'Re: Hello', 'Third', 'Third', '<followup-2@a.test>', v_owner_a, 1
  from public.inquiries i where i.id = v_inq1;
  rep := rep || ' count_after_sent_followup=' || (select message_count from public.inquiries where id = v_inq1) || E'\n';

  -- Customer replies (migration 12): reopen, unread, auto-restore, status clock, events
  -- The whole test is one transaction, so every now() is the same instant. Move the answer an hour
  -- back: a reply received at exactly the answer's time would (correctly) not reopen it.
  update public.inquiries set read_at = now() - interval '1 hour', archived_at = now() - interval '30 minutes',
                              answered_at = now() - interval '1 hour' where id = v_inq1;
  insert into public.messages (business_id, inquiry_id, customer_id, direction, status, from_email, to_email,
                               subject, content, body_text, rfc_message_id, received_at)
  select v_biz_a, i.id, i.customer_id, 'inbound', 'received', 'jane@example.test', 'reply+x@in.test',
         'Re: Hello', 'Thanks!', 'Thanks!', '<inbound-1@example.test>', now()
  from public.inquiries i where i.id = v_inq1;
  select * into r from public.inquiries_view where id = v_inq1;
  rep := rep || 'inbound: reopened=' || (r.answered_at is null)
             || ' unread=' || r.is_unread
             || ' seen_until_kept=' || (r.seen_until = now() - interval '1 hour')
             || ' restored=' || (not r.is_archived)
             || ' clock_moved=' || (r.last_customer_message_at = now())
             || ' count=' || r.message_count
             || ' status=' || r.status;
  select string_agg(type::text || case when type = 'restored' and actor_id is null then '(auto)' else '' end, ',' order by type::text)
    into v_txt from public.inquiry_events where inquiry_id = v_inq1 and type in ('customer_replied', 'restored');
  rep := rep || ' events=' || v_txt;
  -- A follow-up written after the customer's reply answers it again.
  insert into public.messages (business_id, inquiry_id, customer_id, status, sent_at, from_email, to_email,
                               subject, content, body_text, rfc_message_id, sent_by, attempt_count)
  select v_biz_a, i.id, i.customer_id, 'sent', now(), 'x@a.test', i.customer_email,
         'Re: Hello', 'Fourth', 'Fourth', '<followup-3@a.test>', v_owner_a, 1
  from public.inquiries i where i.id = v_inq1;
  rep := rep || ' answered_by_followup=' || (select answered_at is not null from public.inquiries where id = v_inq1);
  -- A late-delivered reply older than the answer does not reopen; an inbound reply may be empty.
  insert into public.messages (business_id, inquiry_id, customer_id, direction, status, from_email, to_email,
                               subject, content, body_text, rfc_message_id, received_at, attachment_names)
  select v_biz_a, i.id, i.customer_id, 'inbound', 'received', 'jane@example.test', 'reply+x@in.test',
         'Re: Hello', '', '', '<inbound-2@example.test>', now() - interval '2 days', array['a.jpg']
  from public.inquiries i where i.id = v_inq1;
  rep := rep || ' old_reply_keeps_answered=' || (select answered_at is not null from public.inquiries where id = v_inq1)
             || ' empty_content_ok=true count_after=' || (select message_count from public.inquiries where id = v_inq1) || E'\n';
  insert into public.inbound_emails (provider_email_id, business_id, inquiry_id, outcome, payload)
  values ('smoke-email', v_biz_a, v_inq1, 'unmatched', '{}');

  -- As owner B: must not see or touch anything of business A -----------
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner_b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_cnt from public.inquiries;          rep := rep || 'B: inquiries=' || v_cnt;
  select count(*) into v_cnt from public.inquiries_view;     rep := rep || ' view=' || v_cnt;
  select count(*) into v_cnt from public.customers;          rep := rep || ' customers=' || v_cnt;
  select count(*) into v_cnt from public.messages;           rep := rep || ' messages=' || v_cnt;
  select count(*) into v_cnt from public.inquiry_events;     rep := rep || ' events=' || v_cnt;
  select count(*) into v_cnt from public.inquiry_sources;    rep := rep || ' sources=' || v_cnt;
  select count(*) into v_cnt from public.businesses;         rep := rep || ' businesses=' || v_cnt;
  select count(*) into v_cnt from public.memberships;        rep := rep || ' memberships=' || v_cnt;
  select count(*) into v_cnt from public.profiles;           rep := rep || ' profiles=' || v_cnt;
  v_ok := public.set_inquiry_archived(v_inq1, true);         rep := rep || ' archive_A_inquiry=' || v_ok;
  v_ok := public.mark_inquiry_answered(v_inq2);              rep := rep || ' mark_A_inquiry=' || v_ok;
  delete from public.inquiries where id = v_inq1;
  get diagnostics v_cnt = row_count;                         rep := rep || ' delete_A_inquiry=' || v_cnt;
  update public.inquiries set read_at = now() where id = v_inq1;
  get diagnostics v_cnt = row_count;                         rep := rep || ' read_A_inquiry=' || v_cnt;
  update public.businesses set name = 'Hacked' where id = v_biz_a;
  get diagnostics v_cnt = row_count;                         rep := rep || ' update_A_business=' || v_cnt || E'\n';
  execute 'reset role';

  -- As owner A: reads, RPCs, allowed writes, blocked writes -------------
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner_a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_cnt from public.inquiries_view;     rep := rep || 'A: view=' || v_cnt;
  select string_agg(status, ',' order by status) into v_txt from public.inquiries_view;
  rep := rep || ' statuses=' || v_txt;
  select * into r from public.get_dashboard_stats(v_biz_a);
  rep := rep || ' stats(total,new,awaiting,answered,unread)=' || r.total || ',' || r."new" || ',' || r.awaiting || ',' || r.answered || ',' || r.unread;
  select count(*) as days, sum(a.inquiries) as total into r from public.get_inquiry_activity(v_biz_a) a;
  rep := rep || ' activity_days=' || r.days || ' activity_sum=' || r.total || E'\n';

  v_ok := public.mark_inquiry_answered(v_inq2);    rep := rep || 'A: mark_answered(inq2)=' || v_ok;
  v_ok := public.mark_inquiry_answered(v_inq2);    rep := rep || ' again=' || v_ok;
  v_ok := public.mark_inquiry_unanswered(v_inq2);  rep := rep || ' unanswered(inq2)=' || v_ok;
  v_ok := public.mark_inquiry_unanswered(v_inq1);  rep := rep || ' unanswered(inq1,has_sent_reply)=' || v_ok;
  v_ok := public.set_inquiry_archived(v_inq2, true);  rep := rep || ' archive=' || v_ok;
  v_ok := public.set_inquiry_archived(v_inq2, true);  rep := rep || ' archive_again=' || v_ok;
  select r2.total into v_cnt from public.get_dashboard_stats(v_biz_a) r2;  rep := rep || ' total_while_archived=' || v_cnt;
  v_ok := public.set_inquiry_archived(v_inq2, false); rep := rep || ' restore=' || v_ok;
  select string_agg(type::text, ',' order by type::text) into v_txt from public.inquiry_events where inquiry_id = v_inq2;
  rep := rep || ' events_inq2=' || v_txt || E'\n';

  update public.inquiries set read_at = now() where id = v_inq1;
  get diagnostics v_cnt = row_count;                         rep := rep || 'A: set read_at rows=' || v_cnt;
  update public.businesses set name = 'Smoke A2' where id = v_biz_a;
  get diagnostics v_cnt = row_count;                         rep := rep || ' update business name rows=' || v_cnt;
  update public.profiles set full_name = 'Owner A2' where id = v_owner_a;
  get diagnostics v_cnt = row_count;                         rep := rep || ' update own profile rows=' || v_cnt;
  update public.businesses set notify_customer_reply = false where id = v_biz_a;
  get diagnostics v_cnt = row_count;                         rep := rep || ' update notify_customer_reply rows=' || v_cnt;

  begin update public.inquiries set subject = 'x' where id = v_inq1; rep := rep || ' update_subject=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' update_subject=denied'; end;
  begin update public.businesses set status = 'suspended' where id = v_biz_a; rep := rep || ' update_status=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' update_status=denied'; end;
  begin update public.businesses set sender_email = 'evil@x.test' where id = v_biz_a; rep := rep || ' update_sender_email=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' update_sender_email=denied'; end;
  begin update public.inquiries set last_activity_at = now() where id = v_inq1; rep := rep || ' update_last_activity=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' update_last_activity=denied'; end;
  begin update public.inquiries set message_count = 99 where id = v_inq1; rep := rep || ' update_message_count=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' update_message_count=denied'; end;
  begin update public.inquiries set last_customer_message_at = now() where id = v_inq1; rep := rep || ' update_last_customer_message=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' update_last_customer_message=denied'; end;
  begin update public.inquiries set seen_until = now() where id = v_inq1; rep := rep || ' update_seen_until=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' update_seen_until=denied'; end;
  begin insert into public.messages (business_id, inquiry_id, customer_id, status, from_email, to_email, subject, content, body_text, rfc_message_id)
        values (v_biz_a, v_inq1, gen_random_uuid(), 'sending', 'a@a', 'b@b', 's', 'c', 'c', 'r'); rep := rep || ' insert_message=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' insert_message=denied'; end;
  begin insert into public.inquiry_events (business_id, inquiry_id, type) values (v_biz_a, v_inq1, 'received'); rep := rep || ' insert_event=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' insert_event=denied'; end;
  begin select count(*) into v_cnt from public.inbound_emails; rep := rep || ' select_inbound_emails=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' select_inbound_emails=denied'; end;
  begin insert into public.inbound_emails (provider_email_id, payload) values ('x', '{}'); rep := rep || ' insert_inbound_emails=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' insert_inbound_emails=denied'; end;
  begin insert into public.platform_admins (user_id) values (v_owner_a); rep := rep || ' self_admin=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' self_admin=denied'; end;
  begin update public.inquiry_sources set allowed_origins = '{https://evil.test}' where business_id = v_biz_a; rep := rep || ' update_source=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' update_source=denied'; end;
  begin perform public.submit_inquiry(v_src_a, 'x', 'x@x.test', 's', 'm', null, null, null); rep := rep || ' call_submit_inquiry=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' call_submit_inquiry=denied'; end;
  begin perform public.check_rate_limit('x', 1, 60); rep := rep || ' call_check_rate_limit=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' call_check_rate_limit=denied'; end;
  begin truncate public.inquiries; rep := rep || ' truncate=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' truncate=denied'; end;
  rep := rep || E'\n';
  execute 'reset role';

  -- Suspension: tenant data hidden, status still readable, intake rejected
  update public.businesses set status = 'suspended' where id = v_biz_a;
  execute 'set local role authenticated';
  select count(*) into v_cnt from public.inquiries;          rep := rep || 'A suspended: inquiries=' || v_cnt;
  select count(*) into v_cnt from public.inquiry_sources;    rep := rep || ' sources=' || v_cnt;
  select count(*) into v_cnt from public.businesses;         rep := rep || ' businesses(readable status)=' || v_cnt;
  v_ok := public.mark_inquiry_answered(v_inq2);              rep := rep || ' mark_answered=' || v_ok;
  update public.businesses set name = 'While suspended' where id = v_biz_a;
  get diagnostics v_cnt = row_count;                         rep := rep || ' update_business=' || v_cnt;
  execute 'reset role';
  begin perform public.submit_inquiry(v_src_a, 'x', 'x@x.test', 's', 'm', null, null, null); rep := rep || ' intake=ACCEPTED(BAD)';
  exception when raise_exception then rep := rep || ' intake=rejected(' || sqlerrm || ')'; end;
  update public.businesses set status = 'active' where id = v_biz_a;
  rep := rep || E'\n';

  -- Anon: no table or RPC access ---------------------------------------
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  begin select count(*) into v_cnt from public.businesses; rep := rep || 'anon select businesses=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || 'anon select businesses=denied'; end;
  begin select count(*) into v_cnt from public.inquiries_view; rep := rep || ' anon select view=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' anon select view=denied'; end;
  begin perform public.get_dashboard_stats(v_biz_a); rep := rep || ' anon rpc=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' anon rpc=denied'; end;
  begin select count(*) into v_cnt from public.inbound_emails; rep := rep || ' anon select inbound_emails=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' anon select inbound_emails=denied'; end;
  execute 'reset role';

  -- Source key rotation + delete behaviour ------------------------------
  select public_key into v_txt from public.inquiry_sources where id = v_src_a;
  update public.inquiry_sources set public_key = default where id = v_src_a;
  rep := rep || E'\nkey_rotated=' || (select public_key <> v_txt from public.inquiry_sources where id = v_src_a);
  delete from public.inquiry_sources where id = v_src_a;
  rep := rep || ' source_deleted_inquiries_kept=' || (select count(*) from public.inquiries where business_id = v_biz_a and source_id is null);
  delete from public.customers where business_id = v_biz_a;
  rep := rep || ' after_customer_delete: inquiries=' || (select count(*) from public.inquiries where business_id = v_biz_a)
             || ' messages=' || (select count(*) from public.messages where business_id = v_biz_a)
             || ' events=' || (select count(*) from public.inquiry_events where business_id = v_biz_a);

  -- Migration 13: AI replies and follow-ups (DB.md §12) -----------------
  -- Business A with a fresh source (the first one is gone). The AI runner's writes are simulated as
  -- postgres, the way the service role makes them. The pg_temp helpers are called as postgres only.
  create function pg_temp.m13_send(p_inquiry uuid, p_job uuid, p_by uuid) returns uuid
  language sql as $f$
    insert into public.messages (business_id, inquiry_id, customer_id, status, sent_at, from_email, to_email,
                                 subject, content, body_text, rfc_message_id, sent_by, attempt_count, ai_job_id)
    select i.business_id, i.id, i.customer_id, 'sent', now(), 'x@a.test', i.customer_email,
           'Re: AI', 'Hi', 'Hi', '<' || gen_random_uuid() || '@a.test>', p_by, 1, p_job
    from public.inquiries i where i.id = p_inquiry
    returning id;
  $f$;
  create function pg_temp.m13_id(p_inquiry uuid, p_kind public.ai_job_kind) returns uuid
  language sql as $f$ select j.id from public.ai_jobs j where j.inquiry_id = p_inquiry and j.kind = p_kind; $f$;
  create function pg_temp.m13_due(p_inquiry uuid, p_kind public.ai_job_kind) returns timestamptz
  language sql as $f$ select j.due_at from public.ai_jobs j where j.inquiry_id = p_inquiry and j.kind = p_kind; $f$;
  -- 'none', 'scheduled', 'sent', 'cancelled(<cancel_reason>)', ...
  create function pg_temp.m13_job(p_inquiry uuid, p_kind public.ai_job_kind) returns text
  language sql as $f$
    select coalesce((select j.status::text || coalesce('(' || coalesce(j.cancel_reason, j.skip_code) || ')', '')
                     from public.ai_jobs j where j.inquiry_id = p_inquiry and j.kind = p_kind), 'none');
  $f$;

  -- Onboarding created one default settings row per business
  select * into r from public.business_ai_settings where business_id = v_biz_a;
  rep := rep || E'\nm13 setup: settings_a=' || (select count(*) from public.business_ai_settings where business_id = v_biz_a)
             || ' settings_b=' || (select count(*) from public.business_ai_settings where business_id = v_biz_b)
             || ' defaults(enabled,delay,follow_ups)=' || r.enabled || ',' || r.reply_delay_minutes || ',' || r.follow_up_count;
  insert into public.inquiry_sources (business_id, name, allowed_origins)
  values (v_biz_a, 'AI test', '{https://a.test}') returning id into v_src_ai;
  -- AI off: no flag, no job, and a manual reply schedules no follow-up
  v_off := public.submit_inquiry(v_src_ai, 'Ann', 'ann@example.test', 'Off', 'm', null, null, null);
  perform pg_temp.m13_send(v_off, null, v_owner_a);
  rep := rep || ' intake_off(ai_auto_reply,jobs)=' || (select ai_auto_reply from public.inquiries where id = v_off)
             || ',' || (select count(*) from public.ai_jobs where inquiry_id = v_off) || E'\n';

  -- As owner A: the switch needs the four required fields (PRD AI-3); no writes outside the grants
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner_a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin update public.business_ai_settings set enabled = true where business_id = v_biz_a; rep := rep || 'm13 A: enable_empty=ACCEPTED(BAD)';
  exception when check_violation then
    get stacked diagnostics v_txt = constraint_name; rep := rep || 'm13 A: enable_empty=rejected(' || v_txt || ')'; end;
  begin update public.business_ai_settings set enabled = true, about = '   ', services = 'S', prices = 'P', working_hours = 'H'
         where business_id = v_biz_a; rep := rep || ' enable_blank_about=ACCEPTED(BAD)';
  exception when check_violation then rep := rep || ' enable_blank_about=rejected'; end;
  update public.business_ai_settings
     set enabled = true, about = 'About us', services = 'Services', prices = 'Prices', working_hours = 'Mon-Fri',
         reply_delay_minutes = 15, follow_up_count = 2
   where business_id = v_biz_a;
  get diagnostics v_cnt = row_count;                         rep := rep || ' enable_filled rows=' || v_cnt;
  begin update public.business_ai_settings set prices = '' where business_id = v_biz_a; rep := rep || ' clear_required_while_on=ALLOWED(BAD)';
  exception when check_violation then rep := rep || ' clear_required_while_on=rejected'; end;
  begin insert into public.business_ai_settings (business_id) values (v_biz_a); rep := rep || ' insert_settings=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' insert_settings=denied'; end;
  begin delete from public.business_ai_settings where business_id = v_biz_a; rep := rep || ' delete_settings=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' delete_settings=denied'; end;
  begin update public.business_ai_settings set business_id = v_biz_b where business_id = v_biz_a; rep := rep || ' update_settings_business_id=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' update_settings_business_id=denied'; end;
  begin update public.inquiries set ai_auto_reply = true where id = v_off; rep := rep || ' update_ai_auto_reply=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' update_ai_auto_reply=denied'; end;
  begin insert into public.ai_jobs (business_id, inquiry_id, kind, due_at) values (v_biz_a, v_off, 'reply', now()); rep := rep || ' insert_job=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' insert_job=denied'; end;
  begin update public.ai_jobs set status = 'sent' where business_id = v_biz_a; rep := rep || ' update_job=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' update_job=denied'; end;
  begin delete from public.ai_jobs where business_id = v_biz_a; rep := rep || ' delete_job=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' delete_job=denied'; end;
  begin perform public.claim_ai_jobs(1); rep := rep || ' call_claim_ai_jobs=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' call_claim_ai_jobs=denied'; end;
  begin perform private.cancel_ai_jobs(v_off, 'archived'); rep := rep || ' call_cancel_ai_jobs=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' call_cancel_ai_jobs=denied'; end;
  begin perform private.schedule_ai_follow_up(v_off, 'follow_up_1', now()); rep := rep || ' call_schedule_ai_follow_up=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' call_schedule_ai_follow_up=denied'; end;
  rep := rep || ' exec_settings_disabled_fn=' || has_function_privilege('private.handle_ai_settings_disabled()', 'execute')
             || ' exec_cancel_ai_job=' || has_function_privilege('public.cancel_ai_job(uuid)', 'execute') || E'\n';
  execute 'reset role';

  -- Intake with AI on: AI-handled, one reply job due after the delay (PRD AI-8, AI-9)
  v_ai1 := public.submit_inquiry(v_src_ai, 'Ann', 'ann@example.test', 'Q1', 'm', null, null, null);
  rep := rep || 'm13 intake_on: ai_auto_reply=' || (select ai_auto_reply from public.inquiries where id = v_ai1)
             || ' jobs=' || (select count(*) from public.ai_jobs where inquiry_id = v_ai1)
             || ' reply=' || pg_temp.m13_job(v_ai1, 'reply')
             || ' due_after_delay=' || (pg_temp.m13_due(v_ai1, 'reply') = now() + interval '15 minutes') || E'\n';

  -- The owner replies first: the AI reply is cancelled and follow-up 1 starts from the manual reply
  -- (PRD AI-10, AI-11); a second manual message hands the conversation to the owner
  perform pg_temp.m13_send(v_ai1, null, v_owner_a);
  rep := rep || 'm13 manual: reply=' || pg_temp.m13_job(v_ai1, 'reply')
             || ' f1=' || pg_temp.m13_job(v_ai1, 'follow_up_1')
             || ' f1_due_48h=' || (pg_temp.m13_due(v_ai1, 'follow_up_1') = now() + interval '48 hours');
  perform pg_temp.m13_send(v_ai1, null, v_owner_a);
  rep := rep || ' second_manual: f1=' || pg_temp.m13_job(v_ai1, 'follow_up_1')
             || ' f2=' || pg_temp.m13_job(v_ai1, 'follow_up_2') || E'\n';

  -- The AI path: claim, send the reply, then follow-up 1, follow-up 2, and nothing after it
  v_ai2 := public.submit_inquiry(v_src_ai, 'Ann', 'ann@example.test', 'Q2', 'm', null, null, null);
  v_job := pg_temp.m13_id(v_ai2, 'reply');
  select count(*) into v_cnt from public.claim_ai_jobs(1000) c where c.id = v_job;
  rep := rep || 'm13 ai: claim_future=' || v_cnt;
  update public.ai_jobs set due_at = now() - interval '1 minute' where id = v_job;
  select count(*) into v_cnt from public.claim_ai_jobs(1000) c where c.id = v_job;
  select * into r from public.ai_jobs where id = v_job;
  rep := rep || ' claim_due=' || v_cnt || ' claimed(status,attempts,lease_5min)=' || r.status || ',' || r.attempt_count
             || ',' || (r.locked_until = now() + interval '5 minutes' and r.last_attempt_at = now());
  update public.ai_jobs set status = 'sending' where id = v_job and status = 'running';
  v_msg2 := pg_temp.m13_send(v_ai2, v_job, null);
  select * into r from public.ai_jobs where id = v_job;
  rep := rep || ' reply=' || r.status || ' finished=' || (r.finished_at is not null) || ' lease_cleared=' || (r.locked_until is null)
             || ' answered=' || (select answered_at is not null from public.inquiries where id = v_ai2)
             || ' event_actor_null=' || (select actor_id is null from public.inquiry_events where message_id = v_msg2 and type = 'reply_sent')
             || ' f1=' || pg_temp.m13_job(v_ai2, 'follow_up_1')
             || ' f1_due_48h=' || (pg_temp.m13_due(v_ai2, 'follow_up_1') = now() + interval '48 hours');
  perform pg_temp.m13_send(v_ai2, pg_temp.m13_id(v_ai2, 'follow_up_1'), null);
  rep := rep || ' | f1=' || pg_temp.m13_job(v_ai2, 'follow_up_1')
             || ' f2=' || pg_temp.m13_job(v_ai2, 'follow_up_2')
             || ' f2_due_48h=' || (pg_temp.m13_due(v_ai2, 'follow_up_2') = now() + interval '48 hours');
  perform pg_temp.m13_send(v_ai2, pg_temp.m13_id(v_ai2, 'follow_up_2'), null);
  rep := rep || ' | f2=' || pg_temp.m13_job(v_ai2, 'follow_up_2')
             || ' jobs=' || (select count(*) from public.ai_jobs where inquiry_id = v_ai2) || E'\n';

  -- follow_up_count 1: follow-up 2 is never scheduled; 0: no follow-up at all (PRD AI-4, AI-10)
  update public.business_ai_settings set follow_up_count = 1 where business_id = v_biz_a;
  v_ai3 := public.submit_inquiry(v_src_ai, 'Ann', 'ann@example.test', 'Q3', 'm', null, null, null);
  perform pg_temp.m13_send(v_ai3, pg_temp.m13_id(v_ai3, 'reply'), null);
  perform pg_temp.m13_send(v_ai3, pg_temp.m13_id(v_ai3, 'follow_up_1'), null);
  rep := rep || 'm13 follow_ups=1: f1=' || pg_temp.m13_job(v_ai3, 'follow_up_1') || ' f2=' || pg_temp.m13_job(v_ai3, 'follow_up_2');
  update public.business_ai_settings set follow_up_count = 0 where business_id = v_biz_a;
  v_ai4 := public.submit_inquiry(v_src_ai, 'Ann', 'ann@example.test', 'Q4', 'm', null, null, null);
  perform pg_temp.m13_send(v_ai4, pg_temp.m13_id(v_ai4, 'reply'), null);
  v_ai5 := public.submit_inquiry(v_src_ai, 'Ann', 'ann@example.test', 'Q5', 'm', null, null, null);
  perform pg_temp.m13_send(v_ai5, null, v_owner_a);
  rep := rep || ' follow_ups=0: after_ai_reply(reply,f1)=' || pg_temp.m13_job(v_ai4, 'reply') || ',' || pg_temp.m13_job(v_ai4, 'follow_up_1')
             || ' after_manual_reply(reply,f1)=' || pg_temp.m13_job(v_ai5, 'reply') || ',' || pg_temp.m13_job(v_ai5, 'follow_up_1') || E'\n';
  update public.business_ai_settings set follow_up_count = 2 where business_id = v_biz_a;

  -- Cancellations (PRD AI-7, AI-11, AI-12, STAT-3, STAT-4). A customer reply cancels the follow-up:
  v_ai6 := public.submit_inquiry(v_src_ai, 'Ann', 'ann@example.test', 'Q6', 'm', null, null, null);
  perform pg_temp.m13_send(v_ai6, pg_temp.m13_id(v_ai6, 'reply'), null);
  insert into public.messages (business_id, inquiry_id, customer_id, direction, status, from_email, to_email,
                               subject, content, body_text, rfc_message_id, received_at)
  select i.business_id, i.id, i.customer_id, 'inbound', 'received', i.customer_email, 'reply+x@in.test',
         'Re: AI', 'Thanks', 'Thanks', '<' || gen_random_uuid() || '@example.test>', now()
  from public.inquiries i where i.id = v_ai6;
  v_ai7  := public.submit_inquiry(v_src_ai, 'Ann', 'ann@example.test', 'Q7', 'm', null, null, null);
  v_ai8  := public.submit_inquiry(v_src_ai, 'Ann', 'ann@example.test', 'Q8', 'm', null, null, null);
  v_ai9  := public.submit_inquiry(v_src_ai, 'Ann', 'ann@example.test', 'Q9', 'm', null, null, null);
  v_ai10 := public.submit_inquiry(v_src_ai, 'Ann', 'ann@example.test', 'Q10', 'm', null, null, null);
  v_job  := pg_temp.m13_id(v_ai9, 'reply');
  v_job2 := pg_temp.m13_id(v_ai10, 'reply');
  -- v_ai10's job is past the point of no return (the runner set it to 'sending')
  update public.ai_jobs set status = 'sending', attempt_count = 1, last_attempt_at = now(),
                            locked_until = now() + interval '5 minutes'
   where id = v_job2;

  -- As owner B: A's AI settings and jobs are invisible and untouchable
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner_b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into v_cnt from public.business_ai_settings where business_id = v_biz_a;  rep := rep || 'm13 B: read_A_settings=' || v_cnt;
  update public.business_ai_settings set about = 'Hacked' where business_id = v_biz_a;
  get diagnostics v_cnt = row_count;                         rep := rep || ' update_A_settings=' || v_cnt;
  select count(*) into v_cnt from public.ai_jobs;            rep := rep || ' read_A_jobs=' || v_cnt;
  v_ok := public.cancel_ai_job(v_job);                       rep := rep || ' cancel_A_job=' || v_ok;
  execute 'reset role';
  rep := rep || ' A_job_after=' || pg_temp.m13_job(v_ai9, 'reply') || E'\n';

  -- As owner A: mark answered, archive + restore, Cancel, and a 'sending' job is never cancelled
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner_a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_ok := public.mark_inquiry_answered(v_ai7);
  v_ok := public.set_inquiry_archived(v_ai8, true);
  v_ok := public.set_inquiry_archived(v_ai8, false);
  v_ok := public.cancel_ai_job(v_job);                       v_txt := 'owner_cancel=' || v_ok;
  v_ok := public.cancel_ai_job(v_job);                       v_txt := v_txt || ' again=' || v_ok;
  v_ok := public.mark_inquiry_answered(v_ai10);              v_txt2 := 'sending: mark_answered=' || v_ok;
  v_ok := public.cancel_ai_job(v_job2);                      v_txt2 := v_txt2 || ' cancel_ai_job=' || v_ok;
  execute 'reset role';
  rep := rep || 'm13 cancel: customer_reply f1=' || pg_temp.m13_job(v_ai6, 'follow_up_1')
             || ' marked_answered reply=' || pg_temp.m13_job(v_ai7, 'reply')
             || ' archived reply=' || pg_temp.m13_job(v_ai8, 'reply')
             || ' jobs_after_restore=' || (select count(*) from public.ai_jobs where inquiry_id = v_ai8)
             || ' ' || v_txt || ' reply=' || pg_temp.m13_job(v_ai9, 'reply')
             || ' | ' || v_txt2 || ' job=' || pg_temp.m13_job(v_ai10, 'reply') || E'\n';

  -- claim_ai_jobs reclaims an expired running or sending lease; never a live lease or a future job
  v_ai11 := public.submit_inquiry(v_src_ai, 'Ann', 'ann@example.test', 'Q11', 'm', null, null, null);
  v_ai12 := public.submit_inquiry(v_src_ai, 'Ann', 'ann@example.test', 'Q12', 'm', null, null, null);
  update public.ai_jobs set status = 'running', attempt_count = 1, locked_until = now() - interval '1 minute'
   where id = pg_temp.m13_id(v_ai11, 'reply');
  update public.ai_jobs set status = 'sending', attempt_count = 1, locked_until = now() - interval '1 minute'
   where id = pg_temp.m13_id(v_ai12, 'reply');
  select count(*) filter (where c.inquiry_id in (v_ai11, v_ai12)),
         count(*) filter (where c.inquiry_id not in (v_ai11, v_ai12))
    into v_cnt, v_cnt2
    from public.claim_ai_jobs(1000) c where c.business_id = v_biz_a;
  rep := rep || 'm13 claim: reclaimed_expired=' || v_cnt || ' other_A_jobs_claimed=' || v_cnt2
             || ' after(status,attempts)=' || (select status || ',' || attempt_count from public.ai_jobs where id = pg_temp.m13_id(v_ai11, 'reply'))
             || ';' || (select status || ',' || attempt_count from public.ai_jobs where id = pg_temp.m13_id(v_ai12, 'reply')) || E'\n';

  -- Turning AI off cancels every pending job of the business, except one already sending (PRD AI-7)
  v_ai13 := public.submit_inquiry(v_src_ai, 'Ann', 'ann@example.test', 'Q13', 'm', null, null, null);
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner_a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  update public.business_ai_settings set enabled = false where business_id = v_biz_a;
  execute 'reset role';
  rep := rep || 'm13 off: scheduled=' || pg_temp.m13_job(v_ai13, 'reply')
             || ' running=' || pg_temp.m13_job(v_ai11, 'reply')
             || ' lease_cleared=' || (select locked_until is null from public.ai_jobs where id = pg_temp.m13_id(v_ai11, 'reply'))
             || ' sending=' || pg_temp.m13_job(v_ai10, 'reply')
             || ' pending_left=' || (select count(*) from public.ai_jobs where business_id = v_biz_a and status in ('scheduled', 'running'));
  -- The sending job still completes, but AI is off, so no follow-up is scheduled
  perform pg_temp.m13_send(v_ai10, v_job2, null);
  rep := rep || ' sent_after_off(reply,f1)=' || pg_temp.m13_job(v_ai10, 'reply') || ',' || pg_temp.m13_job(v_ai10, 'follow_up_1') || E'\n';

  -- Anon: no AI table or RPC access
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  execute 'set local role anon';
  begin select count(*) into v_cnt from public.ai_jobs; rep := rep || 'm13 anon: select ai_jobs=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || 'm13 anon: select ai_jobs=denied'; end;
  begin select count(*) into v_cnt from public.business_ai_settings; rep := rep || ' select ai_settings=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' select ai_settings=denied'; end;
  begin perform public.cancel_ai_job(v_job2); rep := rep || ' cancel_ai_job=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' cancel_ai_job=denied'; end;
  begin perform public.claim_ai_jobs(1); rep := rep || ' claim_ai_jobs=ALLOWED(BAD)';
  exception when insufficient_privilege then rep := rep || ' claim_ai_jobs=denied'; end;
  execute 'reset role';

  -- Migration 13b (ai_reclaim_fix, DB.md §7.2, §7.4) ---------------------
  -- AI back on (it was turned off above), as postgres
  update public.business_ai_settings set enabled = true where business_id = v_biz_a;
  -- A job whose lease expired while 'sending' is reclaimed but stays 'sending', so nothing cancels it
  v_ai14 := public.submit_inquiry(v_src_ai, 'Ann', 'ann@example.test', 'Q14', 'm', null, null, null);
  v_job  := pg_temp.m13_id(v_ai14, 'reply');
  update public.ai_jobs set status = 'sending', attempt_count = 1, locked_until = now() - interval '1 minute' where id = v_job;
  perform 1 from public.claim_ai_jobs(1000) c where c.business_id = v_biz_a;
  select * into r from public.ai_jobs where id = v_job;
  rep := rep || E'\nm13b reclaim: sending(status,attempts,lease_5min)=' || r.status || ',' || r.attempt_count
             || ',' || (r.locked_until = now() + interval '5 minutes');
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner_a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  v_ok := public.cancel_ai_job(v_job);
  execute 'reset role';
  rep := rep || ' cancel_ai_job=' || v_ok;
  perform private.cancel_ai_jobs(v_ai14, 'customer_reply');
  rep := rep || ' customer_reply=' || pg_temp.m13_job(v_ai14, 'reply');
  perform pg_temp.m13_send(v_ai14, v_job, null);
  rep := rep || ' sent_after(reply,f1)=' || pg_temp.m13_job(v_ai14, 'reply') || ',' || pg_temp.m13_job(v_ai14, 'follow_up_1');
  -- A delivered AI message whose job was cancelled meanwhile is still recorded: the job is sent,
  -- its reason cleared, and no follow-up is scheduled (the owner or the customer had acted)
  v_ai15 := public.submit_inquiry(v_src_ai, 'Ann', 'ann@example.test', 'Q15', 'm', null, null, null);
  v_job  := pg_temp.m13_id(v_ai15, 'reply');
  update public.ai_jobs set status = 'cancelled', cancel_reason = 'customer_reply', finished_at = now() where id = v_job;
  begin
    perform pg_temp.m13_send(v_ai15, v_job, null);
    rep := rep || ' | sent_on_cancelled: job=' || pg_temp.m13_job(v_ai15, 'reply')
               || ' reason_cleared=' || (select cancel_reason is null from public.ai_jobs where id = v_job)
               || ' f1=' || pg_temp.m13_job(v_ai15, 'follow_up_1')
               || ' answered=' || (select answered_at is not null from public.inquiries where id = v_ai15);
  exception when others then rep := rep || ' | sent_on_cancelled=ERROR(BAD:' || sqlstate || ')'; end;
  -- A late success after the runner gave the job up as 'failed' counts as a normal AI send
  v_ai16 := public.submit_inquiry(v_src_ai, 'Ann', 'ann@example.test', 'Q16', 'm', null, null, null);
  v_job  := pg_temp.m13_id(v_ai16, 'reply');
  update public.ai_jobs set status = 'failed', error_message = 'delivery_unconfirmed: test', finished_at = now() where id = v_job;
  perform pg_temp.m13_send(v_ai16, v_job, null);
  rep := rep || ' | late_success_after_failed(reply,f1)=' || pg_temp.m13_job(v_ai16, 'reply') || ',' || pg_temp.m13_job(v_ai16, 'follow_up_1');

  -- Always roll back
  raise exception E'SMOKE TEST (rolled back)\n%', rep;
end $$;
