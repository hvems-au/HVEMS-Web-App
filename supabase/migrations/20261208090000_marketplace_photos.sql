-- Photos and documents on marketplace proposals and messages (MKT-07/08/09).
--   * A proposal version carries up to 8 files; a revision carries its own list.
--   * A message carries up to 6 files. A message may be files only.
--   * Files sit in marketplace-files under the sender's organisation folder, so the malware
--     scan (20261207120000) covers them. A sender can only attach files from its own folder.
--   * Who can see a file follows who can see the proposal or message (their RLS).

alter table public.marketplace_proposal_versions
  add column file_paths text[] not null default '{}' check (cardinality(file_paths) <= 8);
alter table public.marketplace_messages
  add column file_paths text[] not null default '{}' check (cardinality(file_paths) <= 6);
create index marketplace_proposal_versions_files_idx on public.marketplace_proposal_versions using gin (file_paths);
create index marketplace_messages_files_idx on public.marketplace_messages using gin (file_paths);

-- Clean list of attachments uploaded by p_org, or an error.
create or replace function app.marketplace_attachments(p_org uuid, p_paths text[], p_max integer) returns text[]
language plpgsql immutable set search_path = '' as $$
declare
  v_out text[] := '{}';
  v_path text;
begin
  foreach v_path in array coalesce(p_paths, '{}') loop
    v_path := btrim(v_path);
    continue when v_path = '' or v_path = any (v_out);
    if char_length(v_path) > 300 or split_part(v_path, '/', 1) <> p_org::text or v_path !~ '^[0-9a-f-]{36}/[^/]+$' then
      perform app.raise('invalid_path', 'An attachment was not uploaded for this organisation');
    end if;
    v_out := v_out || v_path;
  end loop;
  if cardinality(v_out) > p_max then
    perform app.raise('too_many_files', 'Attach up to ' || p_max || ' files');
  end if;
  return v_out;
end $$;

create or replace function public.submit_marketplace_proposal(p_provider_id uuid, p_job_id uuid, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  j public.marketplace_jobs%rowtype;
  pr public.marketplace_proposals%rowtype;
  v_block text;
  v_minutes integer;
  v_until timestamptz;
  v_fee bigint;
  v_badge text;
  v_files text[];
begin
  perform app.require_capability(p_provider_id, 'provider.proposals.manage');
  v_block := app.provider_proposal_block(p_provider_id);
  if v_block is not null then perform app.raise('not_eligible', v_block); end if;
  select * into j from public.marketplace_jobs where id = p_job_id for update;
  if j.id is null or not app.provider_can_see_job(p_provider_id, j) then perform app.raise('not_found', 'This job isn''t available'); end if;
  if j.status <> 'open' or j.closes_at <= now() then perform app.raise('job_closed', 'This job is no longer taking proposals'); end if;
  foreach v_badge in array j.required_badges loop
    if not exists (select 1 from public.provider_badges b where b.organisation_id = p_provider_id and b.kind = v_badge and b.revoked_at is null
                   and (b.expires_on is null or b.expires_on >= (now() at time zone 'Australia/Brisbane')::date)) then
      perform app.raise('badge_required', 'This job needs a verified ' || replace(v_badge, '_', ' ') || ' badge');
    end if;
  end loop;
  if not coalesce((p ->> 'fee_consent')::boolean, false) then
    perform app.raise('fee_consent_required', 'Agree to the connection fee to submit');
  end if;
  if (p ->> 'gst_applies') is null then perform app.raise('gst_required', 'Say whether GST applies'); end if;
  v_files := app.marketplace_attachments(p_provider_id,
    array(select jsonb_array_elements_text(case when jsonb_typeof(p -> 'files') = 'array' then p -> 'files' else '[]'::jsonb end)), 8);

  if j.urgency = 'urgent' then
    if nullif(p ->> 'arrival_minutes', '') is null then perform app.raise('arrival_required', 'Give your arrival time in minutes'); end if;
    v_minutes := coalesce(nullif(p ->> 'valid_minutes', '')::integer, app.setting_int('marketplace.urgent_proposal_validity_default_minutes'), 60);
    if v_minutes not between 15 and 240 then perform app.raise('invalid_validity', 'Urgent proposals are valid for 15 to 240 minutes'); end if;
  else
    if nullif(p ->> 'available_from', '') is null then perform app.raise('availability_required', 'Give the dates you can do the work'); end if;
    v_minutes := coalesce(nullif(p ->> 'valid_minutes', '')::integer, coalesce(app.setting_int('marketplace.proposal_validity_default_hours'), 72) * 60);
    if v_minutes not between 60 and 20160 then perform app.raise('invalid_validity', 'Proposals are valid for 1 hour to 14 days'); end if;
  end if;
  v_until := now() + make_interval(mins => v_minutes);
  v_fee := case when j.urgency = 'urgent' then app.setting_int('pricing.connection_fee_urgent_cents') else app.setting_int('pricing.connection_fee_standard_cents') end;

  select * into pr from public.marketplace_proposals where job_id = j.id and provider_id = p_provider_id for update;
  if pr.id is null then
    insert into public.marketplace_proposals (job_id, provider_id, valid_until) values (j.id, p_provider_id, v_until) returning * into pr;
  else
    if pr.status in ('accepted', 'not_selected') then perform app.raise('invalid_status', 'This proposal can no longer be changed'); end if;
    update public.marketplace_proposals set version = version + 1, status = 'active', valid_until = v_until, updated_at = now()
    where id = pr.id returning * into pr;
  end if;
  insert into public.marketplace_proposal_versions (proposal_id, version, price_basis, amount_cents, amount_max_cents, hourly_rate_cents, callout_cents,
    gst_applies, gst_inclusive, available_from, available_to, arrival_minutes, valid_until, inclusions, exclusions, assumptions, note, fee_cents, fee_consented_at,
    file_paths)
  values (pr.id, pr.version, p ->> 'price_basis', nullif(p ->> 'amount_cents', '')::bigint, nullif(p ->> 'amount_max_cents', '')::bigint,
    nullif(p ->> 'hourly_rate_cents', '')::bigint, nullif(p ->> 'callout_cents', '')::bigint, (p ->> 'gst_applies')::boolean,
    coalesce((p ->> 'gst_applies')::boolean, false) and coalesce((p ->> 'gst_inclusive')::boolean, false),
    nullif(p ->> 'available_from', '')::date, nullif(p ->> 'available_to', '')::date, nullif(p ->> 'arrival_minutes', '')::integer, v_until,
    nullif(btrim(coalesce(p ->> 'inclusions', '')), ''), nullif(btrim(coalesce(p ->> 'exclusions', '')), ''),
    nullif(btrim(coalesce(p ->> 'assumptions', '')), ''), nullif(btrim(coalesce(p ->> 'note', '')), ''), v_fee, now(), v_files);

  insert into public.notifications (organisation_id, recipient_id, kind, title, body, link_path)
  select j.organisation_id, m.user_id, 'marketplace_proposal',
         case when pr.version = 1 then 'New proposal on ' else 'Revised proposal on ' end || j.title,
         (select o.name from public.organisations o where o.id = p_provider_id), 'marketplace/' || j.id
  from public.org_memberships m
  where m.organisation_id = j.organisation_id and m.status = 'active' and (m.user_id = j.posted_by or m.role in ('owner', 'account_owner'));
  return pr.id;
end $$;

-- Messages: same rules as before, plus attachments.
drop function public.send_marketplace_message(uuid, uuid, text);
create function public.send_marketplace_message(p_job_id uuid, p_provider_id uuid, p_body text, p_files text[] default '{}') returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  j public.marketplace_jobs%rowtype;
  v_from_provider boolean;
  v_engaged boolean;
  v_id uuid;
  v_files text[];
  v_body text := btrim(coalesce(p_body, ''));
begin
  select * into j from public.marketplace_jobs where id = p_job_id;
  if j.id is null then perform app.raise('not_found', 'Job not found'); end if;
  if v_body = '' and cardinality(coalesce(p_files, '{}')) = 0 then perform app.raise('message_required', 'Write a message or attach a photo'); end if;
  v_engaged := exists (select 1 from public.marketplace_engagements e where e.job_id = j.id and e.provider_id = p_provider_id and app.engagement_live(e.status));
  if app.has_capability(p_provider_id, 'provider.jobs.browse') or (v_engaged and app.has_capability(p_provider_id, 'provider.engagements.work')) then
    v_from_provider := true;
    if not app.provider_can_see_job(p_provider_id, j) then perform app.raise('not_found', 'This job isn''t available'); end if;
    if j.status <> 'open' and not v_engaged then perform app.raise('invalid_status', 'This job is no longer open'); end if;
  elsif app.has_capability(j.organisation_id, 'marketplace.post') or app.has_capability(j.organisation_id, 'marketplace.accept') then
    v_from_provider := false;
    if not exists (select 1 from public.marketplace_messages m where m.job_id = j.id and m.provider_id = p_provider_id)
       and not exists (select 1 from public.marketplace_proposals p where p.job_id = j.id and p.provider_id = p_provider_id) then
      perform app.raise('not_found', 'No conversation with this provider');
    end if;
  else
    perform app.raise('forbidden', 'You can''t message on this job');
  end if;
  v_files := app.marketplace_attachments(case when v_from_provider then p_provider_id else j.organisation_id end, p_files, 6);
  if v_body = '' then
    v_body := case when cardinality(v_files) = 1 then 'Sent an attachment' else 'Sent ' || cardinality(v_files) || ' attachments' end;
  end if;
  v_id := app.post_message(j.id, p_provider_id, v_from_provider, v_body);
  if cardinality(v_files) > 0 then
    update public.marketplace_messages set file_paths = v_files where id = v_id;
  end if;
  insert into public.notifications (organisation_id, recipient_id, kind, title, body, link_path)
  select case when v_from_provider then j.organisation_id else p_provider_id end, m.user_id, 'marketplace_message',
         case when v_from_provider then 'New message on ' else 'Reply on ' end || j.title,
         left((select body from public.marketplace_messages where id = v_id), 140),
         case when v_from_provider then 'marketplace/' || j.id else 'jobs/' || j.id end
  from public.org_memberships m
  where m.status = 'active'
    and ((v_from_provider and m.organisation_id = j.organisation_id and (m.user_id = j.posted_by or m.role in ('owner', 'account_owner')))
      or (not v_from_provider and m.organisation_id = p_provider_id and m.role in ('provider_owner', 'provider_manager', 'owner', 'administrator')));
  return v_id;
end $$;
revoke execute on function public.send_marketplace_message(uuid, uuid, text, text[]) from public, anon;
grant execute on function public.send_marketplace_message(uuid, uuid, text, text[]) to authenticated, service_role;

-- Storage: providers upload to their own folder; whoever can see the proposal or message sees its files.
do $do$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') and exists (select 1 from pg_tables where schemaname = 'storage' and tablename = 'buckets') then
    execute $p$
      create policy marketplace_files_provider_reply_upload on storage.objects for insert to authenticated with check (
        bucket_id = 'marketplace-files' and (storage.foldername(name))[1] = any ((select app.orgs_with_capability('provider.jobs.browse'))::text[])
      )$p$;
    execute $p$
      create policy marketplace_files_reply_view on storage.objects for select to authenticated using (
        bucket_id = 'marketplace-files'
        and (exists (select 1 from public.marketplace_proposal_versions v where v.file_paths @> array[name])
             or exists (select 1 from public.marketplace_messages m where m.file_paths @> array[name])))
      $p$;
  end if;
end $do$;
