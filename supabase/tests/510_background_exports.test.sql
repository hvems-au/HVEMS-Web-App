-- Background exports with an emailed link (RPT-05, SoW 3.8).
begin;
\ir _helpers.psql
select no_plan();

create function pg_temp.as_service() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  perform set_config('role', 'service_role', true);
end $$;

select tests.create_user('owner.ex@example.test', 'Owen Owner') as owner \gset
select tests.create_user('fm.ex@example.test', 'Fiona Fleet') as fm \gset
select tests.create_user('tech.ex@example.test', 'Terry Tech') as tech \gset
select tests.authenticate_as(:'owner');
select public.create_organisation('company', 'Export Haulage') as org \gset
reset role;
select tests.add_member(:'org', :'fm', 'fleet_manager') as fm_m \gset
select tests.add_member(:'org', :'tech', 'technician') as tech_m \gset

-- Who can ask
select tests.authenticate_as(:'tech');
select is(tests.error_code(format($$select public.request_export(%L, 'full_export')$$, :'org')), 'forbidden', 'a Technician can''t ask for a full export');
reset role;
select tests.authenticate_as(:'fm');
select is(tests.error_code(format($$select public.request_export(%L, 'full_export')$$, :'org')), 'forbidden', 'nor can a Fleet Manager (Owner only)');
select public.request_export(:'org', 'report', 'inspections', '{"from": "2026-01-01"}') as fm_job \gset
select ok(:'fm_job' is not null, 'a Fleet Manager can ask for a complete report');
select is(tests.error_code(format($$select public.request_export(%L, 'report', 'NOT A REPORT')$$, :'org')), 'invalid', 'the report name is checked');
reset role;
select tests.authenticate_as(:'owner');
select public.request_export(:'org', 'full_export') as job \gset
select public.request_export(:'org', 'full_export') as job2 \gset
select public.request_export(:'org', 'full_export') as job3 \gset
select is(tests.error_code(format($$select public.request_export(%L, 'full_export')$$, :'org')), 'too_many_exports', 'at most three exports being prepared at once');

-- Only the requester sees an export
select is((select count(*)::int from public.export_jobs), 3, 'the Owner sees their own three');
reset role;
select ok(exists (select 1 from public.security_events where event_type = 'export_requested' and organisation_id = :'org'), 'asking is recorded');
select tests.authenticate_as(:'owner');
reset role;
select tests.authenticate_as(:'fm');
select is((select count(*)::int from public.export_jobs), 1, 'the Fleet Manager sees only theirs');
select is(tests.error_code(format($$update public.export_jobs set status = 'ready' where id = %L$$, :'fm_job')), '42501', 'nobody changes a job directly');
select is(tests.error_code('select public.claim_export_jobs(1)'), '42501', 'members can''t claim jobs');
reset role;

-- The server builds them one at a time, oldest first
select pg_temp.as_service();
select is((select id from public.claim_export_jobs(1)), :'fm_job'::uuid, 'the oldest is claimed first');
select is((select count(*)::int from public.claim_export_jobs(5)), 3, 'the rest can be claimed');
select is((select count(*)::int from public.claim_export_jobs(5)), 0, 'a job being built isn''t handed out twice');
select public.complete_export_job(:'job', true, '[{"path": "x/1.zip", "bytes": 100, "label": "Part 1 of 1"}]', 1234, false, null);
select public.complete_export_job(:'job2', false, '[]', null, false, 'Storage unavailable');
reset role;

select is((select status from public.export_jobs where id = :'job'), 'ready', 'a finished export is ready');
select ok((select expires_at between now() + interval '6 days 23 hours' and now() + interval '7 days 1 hour' from public.export_jobs where id = :'job'), 'for 7 days');
select ok(exists (select 1 from public.notifications where recipient_id = :'owner' and kind = 'export_ready' and link_path = 'exports/' || :'job'),
  'the requester is told, with a link to the export');
select is(app.notification_group('export_ready'), 'account', 'an account notice, so it is always emailed');
select is((select status from public.export_jobs where id = :'job2'), 'queued', 'a failed attempt is retried');
select ok(not exists (select 1 from public.notifications where kind = 'export_ready' and link_path = 'exports/' || :'job2'), 'without a notice yet');

-- After three attempts it fails for good, and the requester hears about it
update public.export_jobs set attempts = 3 where id = :'job2';
select pg_temp.as_service();
select public.complete_export_job(:'job2', false, '[]', null, false, 'Storage unavailable');
reset role;
select is((select status from public.export_jobs where id = :'job2'), 'failed', 'three failures end it');
select ok(exists (select 1 from public.notifications where kind = 'export_ready' and link_path = 'exports/' || :'job2' and title like '%couldn''t%'), 'and the requester is told');

-- Expiry: files are removed by the server, then the job is marked expired
update public.export_jobs set expires_at = now() - interval '1 minute' where id = :'job';
select pg_temp.as_service();
select is((select count(*)::int from public.claim_export_cleanups(20)), 1, 'an expired export is handed out for clean-up');
select public.finish_export_cleanup(:'job');
select is((select count(*)::int from public.claim_export_cleanups(20)), 0, 'once');
reset role;
select is((select status from public.export_jobs where id = :'job'), 'expired', 'and is marked expired');

select * from finish();
rollback;
