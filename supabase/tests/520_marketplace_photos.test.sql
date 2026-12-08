-- Photos and documents on proposals and marketplace messages.
begin;
\ir _helpers.psql
select no_plan();

select tests.create_user('owner.mp@example.test', 'Owen Owner') as cowner \gset
select tests.create_user('prov.mp@example.test', 'Pia Provider') as powner \gset
select tests.create_user('vo.mp@example.test', 'Val Verifier') as vo \gset
insert into public.platform_staff (user_id, role, authorities) values (:'vo', 'support_agent', array['verification_officer']::public.platform_authority[]);

select tests.authenticate_as(:'powner');
select public.create_organisation('provider', 'Northside Diesel', '51 824 753 556') as prov \gset
select public.save_provider_profile(:'prov', '{"categories": ["diesel_mechanical"], "region_codes": ["moreton_bay"]}');
select public.add_provider_document(:'prov', 'public_liability', null, 'PL', :'prov' || '/pl.pdf', 'pl.pdf', null, null, current_date + 300) as pl \gset
select public.submit_provider_verification(:'prov');
reset role;
select tests.authenticate_as(:'vo', 'aal2');
select public.decide_provider_verification(:'prov', true, null, true, true, :'pl');
reset role;

select tests.authenticate_as(:'cowner');
select public.create_organisation('company', 'Caboolture Haulage') as co \gset
reset role;
insert into public.assets (organisation_id, asset_number, asset_class_id, make, model)
values (:'co', 'EX-1', tests.class_id('excavator'), 'Komatsu', 'PC200') returning id as asset \gset
select tests.authenticate_as(:'cowner');
select public.post_marketplace_job(:'co', jsonb_build_object(
  'title', 'Hydraulic leak', 'description', 'Boom cylinder is leaking oil.', 'category', 'diesel_mechanical',
  'job_type', 'breakdown_repair', 'region_code', 'moreton_bay', 'suburb', 'Caboolture', 'postcode', '4510',
  'asset_id', :'asset')) as job \gset
reset role;

-- Proposals
select tests.authenticate_as(:'powner');
select is(tests.error_code(format($$select public.submit_marketplace_proposal(%L, %L, %L)$$, :'prov', :'job',
  jsonb_build_object('price_basis', 'fixed', 'amount_cents', 90000, 'gst_applies', true, 'available_from', '2026-12-20', 'fee_consent', true,
                     'files', jsonb_build_array(:'co' || '/x.jpg')))),
  'invalid_path', 'a provider can''t attach a file from someone else''s folder');
select is(tests.error_code(format($$select public.submit_marketplace_proposal(%L, %L, %L)$$, :'prov', :'job',
  jsonb_build_object('price_basis', 'fixed', 'amount_cents', 90000, 'gst_applies', true, 'available_from', '2026-12-20', 'fee_consent', true,
                     'files', (select jsonb_agg(:'prov' || '/p' || g || '.jpg') from generate_series(1, 9) g)))),
  'too_many_files', 'at most 8 files on a proposal');
select public.submit_marketplace_proposal(:'prov', :'job',
  jsonb_build_object('price_basis', 'fixed', 'amount_cents', 90000, 'gst_applies', true, 'available_from', '2026-12-20', 'fee_consent', true,
                     'files', jsonb_build_array(:'prov' || '/seal-kit.jpg', :'prov' || '/seal-kit.jpg', :'prov' || '/quote.pdf'))) as proposal \gset
select is((select file_paths from public.marketplace_proposal_versions where proposal_id = :'proposal' and version = 1),
  array[:'prov' || '/seal-kit.jpg', :'prov' || '/quote.pdf'], 'the proposal keeps its files, without repeats');
select public.submit_marketplace_proposal(:'prov', :'job',
  jsonb_build_object('price_basis', 'fixed', 'amount_cents', 85000, 'gst_applies', true, 'available_from', '2026-12-20', 'fee_consent', true));
select is((select file_paths from public.marketplace_proposal_versions where proposal_id = :'proposal' and version = 2), '{}'::text[],
  'a revision carries its own list');
select is((select file_paths from public.marketplace_proposal_versions where proposal_id = :'proposal' and version = 1),
  array[:'prov' || '/seal-kit.jpg', :'prov' || '/quote.pdf'], 'and the earlier version is unchanged');
reset role;

select tests.authenticate_as(:'cowner');
select ok((select p -> 'terms' -> 'file_paths' from public.list_job_proposals(:'job') p limit 1) is not null, 'the poster sees the files on the proposal');

-- Messages
select is(tests.error_code(format($$select public.send_marketplace_message(%L, %L, '', '{}')$$, :'job', :'prov')),
  'message_required', 'an empty message with no files is refused');
select public.send_marketplace_message(:'job', :'prov', '', array[:'co' || '/leak.jpg']) as m1 \gset
select is((select body from public.marketplace_messages where id = :'m1'), 'Sent an attachment', 'a photo can be sent on its own');
select is((select file_paths from public.marketplace_messages where id = :'m1'), array[:'co' || '/leak.jpg'], 'with the photo attached');
select is(tests.error_code(format($$select public.send_marketplace_message(%L, %L, 'See this', %L)$$, :'job', :'prov', array[:'prov' || '/x.jpg'])),
  'invalid_path', 'the poster can''t attach the provider''s files');
reset role;

select tests.authenticate_as(:'powner');
select public.send_marketplace_message(:'job', :'prov', 'Here''s the worn seal', array[:'prov' || '/seal.jpg', :'prov' || '/seal2.jpg']) as m2 \gset
select is(cardinality((select file_paths from public.marketplace_messages where id = :'m2')), 2, 'a provider replies with photos');
select is(tests.error_code(format($$select public.send_marketplace_message(%L, %L, 'Too many', %L)$$, :'job', :'prov',
  (select array_agg(:'prov' || '/m' || g || '.jpg') from generate_series(1, 7) g))), 'too_many_files', 'at most 6 files on a message');
select lives_ok(format($$select public.send_marketplace_message(%L, %L, 'Text only')$$, :'job', :'prov'), 'text-only messages still work');
reset role;

-- Nobody can write the columns directly
select tests.authenticate_as(:'powner');
select throws_ok(format($$update public.marketplace_messages set file_paths = '{}' where id = %L$$, :'m2'), '42501', null, 'files can''t be changed directly');
reset role;

select * from finish();
rollback;
