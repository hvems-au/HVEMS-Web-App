-- Distance matching (CS-27, CS-28, MKT-01/06/10): providers who set a base suburb
-- and radius now match jobs within that radius, not only jobs in their regions.
--
-- Distances are straight-line kilometres between suburb centres (postcode
-- reference data), never between street addresses: the job's private address is
-- not used, so a distance can't reveal it. No PostGIS needed (haversine).

-- ---------------------------------------------------------------------------
-- Reference data: Australian localities with their postcode and centre point.
-- Loaded with scripts/data/postcodes (not tenant data; read-only to users).
-- ---------------------------------------------------------------------------
create table public.postcode_locations (
  postcode text not null check (postcode ~ '^\d{4}$'),
  locality text not null check (char_length(locality) between 2 and 80),
  state text not null check (state in ('ACT', 'NSW', 'NT', 'QLD', 'SA', 'TAS', 'VIC', 'WA', 'OT')),
  latitude double precision not null check (latitude between -55 and -9),
  longitude double precision not null check (longitude between 72 and 168),
  primary key (postcode, locality)
);
create index postcode_locations_locality_idx on public.postcode_locations (lower(locality));
alter table public.postcode_locations enable row level security;
revoke all on public.postcode_locations from anon, authenticated;
grant select on public.postcode_locations to authenticated;
-- Public reference data (suburb names and centres): every signed-in person may read it.
create policy postcode_locations_read on public.postcode_locations for select to authenticated using (true);

-- Centre of a suburb: the exact suburb and postcode; else the postcode's average;
-- else the suburb name when it is unique in Australia. Null when unknown.
create or replace function app.place_coords(p_postcode text, p_suburb text) returns double precision[]
language sql stable set search_path = '' as $$
  select coalesce(
    (select array[l.latitude, l.longitude] from public.postcode_locations l
      where l.postcode = btrim(p_postcode) and lower(l.locality) = lower(btrim(p_suburb)) limit 1),
    (select array[avg(l.latitude), avg(l.longitude)] from public.postcode_locations l
      where l.postcode = btrim(p_postcode) having count(*) > 0),
    (select array[min(l.latitude), min(l.longitude)] from public.postcode_locations l
      where lower(l.locality) = lower(btrim(p_suburb)) having count(*) = 1))
$$;

-- Straight-line distance in whole kilometres (haversine, Earth radius 6371 km).
create or replace function app.distance_km(a double precision[], b double precision[]) returns integer
language sql immutable set search_path = '' as $$
  select case when a is null or b is null then null else
    round(2 * 6371 * asin(least(1, sqrt(
      power(sin(radians(b[1] - a[1]) / 2), 2)
      + cos(radians(a[1])) * cos(radians(b[1])) * power(sin(radians(b[2] - a[2]) / 2), 2)))))::integer end
$$;

-- From the provider's base suburb to the job's suburb; null without both.
create or replace function app.provider_job_distance_km(pp public.provider_profiles, j public.marketplace_jobs) returns integer
language sql stable set search_path = '' as $$
  select case when pp.base_suburb is null and pp.base_postcode is null then null
              else app.distance_km(app.place_coords(pp.base_postcode, pp.base_suburb), app.place_coords(j.postcode, j.suburb)) end
$$;

-- A provider serves a job's area when the job is in one of its regions, or within its radius.
create or replace function app.provider_serves_area(pp public.provider_profiles, j public.marketplace_jobs) returns boolean
language sql stable set search_path = '' as $$
  select j.region_code = any (pp.region_codes)
      or (pp.radius_km is not null and coalesce(app.provider_job_distance_km(pp, j) <= pp.radius_km, false))
$$;

grant execute on function app.place_coords(text, text) to authenticated, service_role;
grant execute on function app.distance_km(double precision[], double precision[]) to authenticated, service_role;
grant execute on function app.provider_job_distance_km(public.provider_profiles, public.marketplace_jobs) to authenticated, service_role;
grant execute on function app.provider_serves_area(public.provider_profiles, public.marketplace_jobs) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- New-job alerts: the radius now counts (was: regions only).
-- ---------------------------------------------------------------------------
create or replace function app.alert_providers_of_job(p_job uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  j public.marketplace_jobs%rowtype;
  v_n integer;
begin
  select * into j from public.marketplace_jobs where id = p_job;
  insert into public.notifications (organisation_id, recipient_id, kind, title, body, link_path)
  select pp.organisation_id, m.user_id, 'marketplace_job',
         case when j.urgency = 'urgent' then 'URGENT job: ' else 'New job: ' end || j.title,
         format('%s · %s', j.suburb, (select r.name from public.marketplace_regions r where r.code = j.region_code))
           || coalesce(format(' · about %s km from your base', app.provider_job_distance_km(pp, j)), ''),
         'jobs/' || j.id
  from public.provider_profiles pp
  join public.org_memberships m on m.organisation_id = pp.organisation_id and m.status = 'active' and m.role in ('provider_owner', 'provider_manager', 'owner', 'administrator')
  where app.provider_proposal_block(pp.organisation_id) is null
    and pp.organisation_id <> j.organisation_id
    and case when j.invited_only then exists (select 1 from public.marketplace_job_invites i where i.job_id = j.id and i.provider_id = pp.organisation_id)
             else j.category = any (pp.categories) and app.provider_serves_area(pp, j)
                  and (j.urgency = 'standard' or pp.accepting_urgent)
                  and not ((now() at time zone 'Australia/Brisbane')::date = any (pp.unavailable_dates)) end;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ---------------------------------------------------------------------------
-- Browse jobs: distance on every job, "within N km" filter, nearest-first sort.
-- ---------------------------------------------------------------------------
drop function public.browse_marketplace_jobs(uuid, text, text, text, text, text, boolean, boolean);
create function public.browse_marketplace_jobs(
  p_provider_id uuid,
  p_query text default null,
  p_category text default null,
  p_job_type text default null,
  p_urgency text default null,
  p_region text default null,
  p_saved_only boolean default false,
  p_mine boolean default false,
  p_within_km integer default null,
  p_sort text default null
) returns setof jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := nullif(lower(btrim(coalesce(p_query, ''))), '');
  pp public.provider_profiles%rowtype;
begin
  perform app.require_capability(p_provider_id, 'provider.jobs.browse');
  select * into pp from public.provider_profiles where organisation_id = p_provider_id;
  return query
  select x.doc from (
    select app.job_public(j) || jsonb_build_object(
             'saved', exists (select 1 from public.marketplace_saved_jobs s where s.provider_id = p_provider_id and s.job_id = j.id),
             'invited', exists (select 1 from public.marketplace_job_invites i where i.job_id = j.id and i.provider_id = p_provider_id),
             'my_proposal', (select p.status from public.marketplace_proposals p where p.job_id = j.id and p.provider_id = p_provider_id),
             'distance_km', d.km,
             'matches', coalesce(pp.organisation_id is not null and j.category = any (pp.categories) and app.provider_serves_area(pp, j), false)) as doc,
           j.urgency, j.posted_at, d.km
    from public.marketplace_jobs j
    join public.marketplace_regions r on r.code = j.region_code and r.open
    cross join lateral (select case when pp.organisation_id is null then null else app.provider_job_distance_km(pp, j) end as km) d
    where app.provider_can_see_job(p_provider_id, j)
      and (v_q is null or lower(j.title || ' ' || j.description || ' ' || j.suburb) like '%' || v_q || '%')
      and (p_category is null or j.category = p_category)
      and (p_job_type is null or j.job_type = p_job_type)
      and (p_urgency is null or j.urgency = p_urgency)
      and (p_region is null or j.region_code = p_region)
      and (p_within_km is null or d.km <= p_within_km)
      and (not coalesce(p_saved_only, false) or exists (select 1 from public.marketplace_saved_jobs s where s.provider_id = p_provider_id and s.job_id = j.id))
      and (not coalesce(p_mine, false) or exists (select 1 from public.marketplace_proposals p where p.job_id = j.id and p.provider_id = p_provider_id))
  ) x
  order by case when p_sort = 'nearest' then x.km end asc nulls last, (x.urgency = 'urgent') desc, x.posted_at desc
  limit 500;
end $$;
revoke execute on function public.browse_marketplace_jobs(uuid, text, text, text, text, text, boolean, boolean, integer, text) from public, anon;
grant execute on function public.browse_marketplace_jobs(uuid, text, text, text, text, text, boolean, boolean, integer, text) to authenticated, service_role;

-- One job for a provider: with the distance from its base.
create or replace function public.get_marketplace_job_for_provider(p_provider_id uuid, p_job_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  j public.marketplace_jobs%rowtype;
  pp public.provider_profiles%rowtype;
begin
  perform app.require_capability(p_provider_id, 'provider.jobs.browse');
  select * into j from public.marketplace_jobs where id = p_job_id;
  if j.id is null or not app.provider_can_see_job(p_provider_id, j) then
    perform app.raise('not_found', 'This job isn''t available');
  end if;
  select * into pp from public.provider_profiles where organisation_id = p_provider_id;
  return app.job_public(j) || jsonb_build_object(
    'saved', exists (select 1 from public.marketplace_saved_jobs s where s.provider_id = p_provider_id and s.job_id = j.id),
    'invited', exists (select 1 from public.marketplace_job_invites i where i.job_id = j.id and i.provider_id = p_provider_id),
    'block', app.provider_proposal_block(p_provider_id),
    'distance_km', case when pp.organisation_id is null then null else app.provider_job_distance_km(pp, j) end);
end $$;

-- Proposals for the poster: each provider's distance from the job's suburb (MKT-10).
create or replace function public.list_job_proposals(p_job_id uuid) returns setof jsonb
language plpgsql stable security definer set search_path = '' as $$
declare j public.marketplace_jobs%rowtype;
begin
  select * into j from public.marketplace_jobs where id = p_job_id;
  if j.id is null then perform app.raise('not_found', 'Job not found'); end if;
  if not (app.has_capability(j.organisation_id, 'marketplace.post') or app.has_capability(j.organisation_id, 'marketplace.accept')
          or app.has_capability(j.organisation_id, 'work_orders.manage')) then
    perform app.raise('forbidden', 'You can''t see proposals on this job');
  end if;
  return query
  select jsonb_build_object(
    'id', p.id, 'status', case when p.status = 'active' and p.valid_until <= now() then 'expired' else p.status end,
    'version', p.version, 'valid_until', p.valid_until, 'submitted_at', p.submitted_at, 'updated_at', p.updated_at,
    'provider', jsonb_build_object('id', o.id, 'name', o.name, 'mobile_service', pp.mobile_service,
      'categories', pp.categories,
      'regions', (select coalesce(jsonb_agg(r.name order by r.sort_order), '[]') from public.marketplace_regions r where r.code = any (pp.region_codes)),
      'badges', (select coalesce(jsonb_agg(jsonb_build_object('kind', b.kind, 'details', b.details, 'checked_at', b.checked_at, 'expires_on', b.expires_on)), '[]')
                 from public.provider_badges b where b.organisation_id = o.id and b.revoked_at is null),
      'reliability', app.provider_reliability(o.id),
      'distance_km', case when pp.organisation_id is null then null else app.provider_job_distance_km(pp, j) end),
    'conflict', app.marketplace_conflict(o.id, j.organisation_id),
    'terms', to_jsonb(v) - 'proposal_id' - 'created_by',
    'versions', (select count(*) from public.marketplace_proposal_versions x where x.proposal_id = p.id))
  from public.marketplace_proposals p
  join public.organisations o on o.id = p.provider_id
  left join public.provider_profiles pp on pp.organisation_id = o.id
  join public.marketplace_proposal_versions v on v.proposal_id = p.id and v.version = p.version
  where p.job_id = j.id
  order by (p.status = 'active' and p.valid_until > now()) desc, p.updated_at desc;
end $$;
