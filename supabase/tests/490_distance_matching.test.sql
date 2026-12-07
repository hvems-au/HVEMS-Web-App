-- Distance matching: base suburb + radius (CS-27/28, MKT-01/06/10).
begin;
\ir _helpers.psql
select no_plan();

insert into public.postcode_locations (postcode, locality, state, latitude, longitude) values
  ('4510', 'Caboolture', 'QLD', -27.0846, 152.9511),
  ('4000', 'Brisbane City', 'QLD', -27.4679, 153.0281),
  ('4870', 'Cairns City', 'QLD', -16.9186, 145.7781),
  ('4870', 'Cairns North', 'QLD', -16.9050, 145.7600);

-- The arithmetic
select ok(app.distance_km(app.place_coords('4510', 'Caboolture'), app.place_coords('4000', 'Brisbane City')) between 40 and 46,
  'Caboolture to Brisbane City is about 43 km');
select is(app.distance_km(app.place_coords('4000', 'Brisbane City'), app.place_coords('4000', 'Brisbane City')), 0, 'same suburb is 0 km');
select ok(app.place_coords('4870', 'Somewhere Else') is not null, 'an unknown suburb falls back to its postcode');
select ok(app.place_coords(null, 'caboolture') is not null, 'a unique suburb name is found without a postcode');
select is(app.place_coords('9999', 'Nowhere'), null, 'an unknown place has no centre');
select is(app.distance_km(null, app.place_coords('4000', 'Brisbane City')), null, 'no distance without both ends');

-- Users can read the reference data but never change it
select tests.create_user('reader.dm@example.test', 'Rae Reader') as reader \gset
select tests.authenticate_as(:'reader');
select ok((select count(*) from public.postcode_locations) >= 4, 'signed-in people can read suburbs');
select throws_ok($$insert into public.postcode_locations values ('4001', 'Fake', 'QLD', -27, 153)$$, '42501', null, 'and cannot add to them');
reset role;

-- Two providers with no regions: one based in Brisbane (60 km), one in Cairns (100 km)
select tests.create_user('owner.dm@example.test', 'Owen Owner') as cowner \gset
select tests.create_user('near.dm@example.test', 'Nia Near') as nearowner \gset
select tests.create_user('far.dm@example.test', 'Fay Far') as farowner \gset
select tests.create_user('vo.dm@example.test', 'Val Verifier') as vo \gset
insert into public.platform_staff (user_id, role, authorities) values (:'vo', 'support_agent', array['verification_officer']::public.platform_authority[]);

select tests.authenticate_as(:'nearowner');
select public.create_organisation('provider', 'Brisbane Mobile Diesel', '51 824 753 556') as near \gset
select public.save_provider_profile(:'near', '{"categories": ["diesel_mechanical"], "base_suburb": "Brisbane City", "base_postcode": "4000", "radius_km": 60}');
select public.add_provider_document(:'near', 'public_liability', null, 'PL', :'near' || '/pl.pdf', 'pl.pdf', null, null, current_date + 300) as nearpl \gset
select public.submit_provider_verification(:'near');
reset role;
select tests.authenticate_as(:'farowner');
select public.create_organisation('provider', 'Cairns Diesel', '51 824 753 556') as far \gset
select public.save_provider_profile(:'far', '{"categories": ["diesel_mechanical"], "base_suburb": "Cairns City", "base_postcode": "4870", "radius_km": 100}');
select public.add_provider_document(:'far', 'public_liability', null, 'PL', :'far' || '/pl.pdf', 'pl.pdf', null, null, current_date + 300) as farpl \gset
select public.submit_provider_verification(:'far');
reset role;
select tests.authenticate_as(:'vo', 'aal2');
select public.decide_provider_verification(:'near', true, null, true, true, :'nearpl');
select public.decide_provider_verification(:'far', true, null, true, true, :'farpl');
reset role;

-- A company posts a diesel job in Caboolture
select tests.authenticate_as(:'cowner');
select public.create_organisation('company', 'Caboolture Haulage') as co \gset
reset role;
insert into public.assets (organisation_id, asset_number, asset_class_id, make, model)
values (:'co', 'EX-1', tests.class_id('excavator'), 'Komatsu', 'PC200') returning id as asset \gset
select tests.authenticate_as(:'cowner');
select public.post_marketplace_job(:'co', jsonb_build_object(
  'title', 'Engine won''t start', 'description', 'Excavator cranks but will not fire.', 'category', 'diesel_mechanical',
  'job_type', 'breakdown_repair', 'region_code', 'moreton_bay', 'suburb', 'Caboolture', 'postcode', '4510',
  'address', '12 Secret Quarry Rd', 'asset_id', :'asset')) as job \gset
reset role;

select ok(exists (select 1 from public.notifications where recipient_id = :'nearowner' and kind = 'marketplace_job'),
  'a provider whose radius covers the suburb is alerted, with no regions set');
select ok((select body from public.notifications where recipient_id = :'nearowner' and kind = 'marketplace_job' limit 1) like '%km from your base%',
  'the alert says how far away the job is');
select ok(not exists (select 1 from public.notifications where recipient_id = :'farowner' and kind = 'marketplace_job'),
  'a provider whose radius doesn''t reach it is not alerted');

-- Browsing
select tests.authenticate_as(:'nearowner');
select ok((select (b ->> 'distance_km')::int from public.browse_marketplace_jobs(:'near') b where b ->> 'id' = :'job') between 40 and 46,
  'the job shows its distance from the provider''s base');
select ok((select (b ->> 'matches')::boolean from public.browse_marketplace_jobs(:'near') b where b ->> 'id' = :'job'), 'and counts as a match');
select ok(exists (select 1 from public.browse_marketplace_jobs(:'near', p_within_km => 50) b where b ->> 'id' = :'job'), 'within 50 km finds it');
select ok(not exists (select 1 from public.browse_marketplace_jobs(:'near', p_within_km => 20) b where b ->> 'id' = :'job'), 'within 20 km doesn''t');
select ok((public.get_marketplace_job_for_provider(:'near', :'job') ->> 'distance_km')::int between 40 and 46, 'the job page shows the distance too');
reset role;
select tests.authenticate_as(:'farowner');
select ok(not (select (b ->> 'matches')::boolean from public.browse_marketplace_jobs(:'far') b where b ->> 'id' = :'job'),
  'a far provider still finds the job by search, but not as a match');
select ok((select (b ->> 'distance_km')::int from public.browse_marketplace_jobs(:'far') b where b ->> 'id' = :'job') > 1000,
  'with the real distance');
reset role;

-- The distance never comes from the private address
update public.marketplace_jobs set address = 'Somewhere in Cairns' where id = :'job';
select tests.authenticate_as(:'nearowner');
select ok((select (b ->> 'distance_km')::int from public.browse_marketplace_jobs(:'near') b where b ->> 'id' = :'job') between 40 and 46,
  'only the public suburb is used');
reset role;

select * from finish();
rollback;
