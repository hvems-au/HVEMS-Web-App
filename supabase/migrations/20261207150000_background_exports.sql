-- Background exports (RPT-05, SoW 3.8): exports too large for one download are
-- built in the background and the person gets an email with a link.
--
-- request_export queues a job for the person asking (capabilities checked here).
-- A background route (/api/exports/run, kicked by pg_cron + pg_net) builds it
-- with the requester's own access (RLS), stores it in the private 'exports'
-- bucket in parts of up to 45 MB (Supabase Free plan file limit), and
-- complete_export_job notifies the requester (account notice, always emailed).
-- Only the requester can see a job and download its parts; files expire after 7 days.

create table public.export_jobs (
  id uuid primary key default gen_random_uuid(),
  organisation_id uuid not null references public.organisations (id) on delete cascade,
  requested_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('full_export', 'report')),
  report_key text check (report_key is null or report_key ~ '^[a-z0-9-]{2,60}$'),
  filters jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued', 'running', 'ready', 'failed', 'expired')),
  -- [{ "path": "...", "bytes": 123, "label": "Part 1 of 3" }]
  parts jsonb not null default '[]'::jsonb,
  rows integer,
  incomplete boolean not null default false,
  error text,
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  expires_at timestamptz,
  cleaned_at timestamptz,
  check (kind = 'full_export' or report_key is not null)
);
create index export_jobs_requester_idx on public.export_jobs (requested_by, created_at desc);
create index export_jobs_org_idx on public.export_jobs (organisation_id);
create index export_jobs_queue_idx on public.export_jobs (status, created_at) where status in ('queued', 'running');
alter table public.export_jobs enable row level security;
revoke all on public.export_jobs from anon, authenticated;
grant select on public.export_jobs to authenticated;
-- Only the person who asked sees an export (it holds their view of the records).
create policy export_jobs_read on public.export_jobs for select to authenticated using (requested_by = (select auth.uid()));

-- Private bucket: no storage policies, so only the service role reads it (downloads use 5-minute links).
do $do$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    insert into storage.buckets (id, name, public, file_size_limit)
    values ('exports', 'exports', false, 52428800)
    on conflict (id) do nothing;
  end if;
end $do$;

-- Notices: "your export is ready" / "your export failed" (account notices, always emailed).
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'critical_defect', 'minor_defect', 'operator_not_fit', 'out_of_service_hold', 'needs_attention_hold',
  'breakdown', 'regulator_notice', 'alert_escalated', 'credential_expiring', 'credential_expired', 'support_access_started',
  'prestart_missed', 'meter_reading_review', 'parts_approval', 'parts_decision', 'document_expiring',
  'provider_verification', 'provider_document_expiring', 'marketplace_job', 'marketplace_message', 'marketplace_proposal',
  'marketplace_engagement', 'marketplace_case', 'billing_invoice', 'billing_payment_failed', 'billing_restricted', 'billing_restored',
  'file_quarantined', 'export_ready'));

create or replace function app.notification_group(p_kind text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_kind in ('critical_defect', 'operator_not_fit', 'out_of_service_hold', 'breakdown', 'regulator_notice', 'alert_escalated') then 'safety'
    when p_kind in ('support_access_started', 'file_quarantined', 'export_ready') or p_kind like 'billing\_%' then 'account'
    when p_kind like 'marketplace\_%' or p_kind like 'provider\_%' then 'marketplace'
    else 'maintenance'
  end
$$;

-- ---------------------------------------------------------------------------
-- Asking for an export
-- ---------------------------------------------------------------------------
create or replace function public.request_export(p_organisation_id uuid, p_kind text, p_report_key text default null, p_filters jsonb default '{}'::jsonb)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if p_kind = 'full_export' then
    perform app.require_capability(p_organisation_id, 'data.full_export');
  elsif p_kind = 'report' then
    perform app.require_capability(p_organisation_id, 'reports.export');
    if p_report_key is null or p_report_key !~ '^[a-z0-9-]{2,60}$' then perform app.raise('invalid', 'Choose a report'); end if;
  else
    perform app.raise('invalid', 'Unknown export');
  end if;
  if (select count(*) from public.export_jobs
      where requested_by = auth.uid() and status in ('queued', 'running')) >= 3 then
    perform app.raise('too_many_exports', 'You already have 3 exports being prepared. Wait for one to finish.');
  end if;
  insert into public.export_jobs (organisation_id, kind, report_key, filters)
  values (p_organisation_id, p_kind, case when p_kind = 'report' then p_report_key end,
          coalesce(jsonb_strip_nulls(p_filters), '{}'::jsonb))
  returning id into v_id;
  perform app.security_event('export_requested', p_organisation_id, jsonb_build_object('export_id', v_id, 'kind', p_kind, 'report', p_report_key));
  return v_id;
end $$;
revoke execute on function public.request_export(uuid, text, text, jsonb) from public, anon;
grant execute on function public.request_export(uuid, text, text, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Service functions (service role only)
-- ---------------------------------------------------------------------------

-- Claim jobs to build: queued, or running for 20 minutes (stalled); at most 3 attempts.
create or replace function public.claim_export_jobs(p_limit integer default 1)
returns setof public.export_jobs
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_service_role();
  -- Give up on jobs that keep failing.
  update public.export_jobs set status = 'failed', finished_at = now(),
    error = coalesce(error, 'The export couldn''t be prepared after 3 attempts.')
  where status in ('queued', 'running') and attempts >= 3
    and (status = 'queued' or started_at < now() - interval '20 minutes');
  return query
  update public.export_jobs j
  set status = 'running', started_at = now(), attempts = j.attempts + 1
  where j.id in (
    select x.id from public.export_jobs x
    where (x.status = 'queued' or (x.status = 'running' and x.started_at < now() - interval '20 minutes'))
      and x.attempts < 3
    order by x.created_at
    limit greatest(1, least(coalesce(p_limit, 1), 5))
    for update skip locked)
  returning j.*;
end $$;

-- Record the result and tell the requester.
create or replace function public.complete_export_job(p_id uuid, p_ok boolean, p_parts jsonb default '[]'::jsonb, p_rows integer default null,
  p_incomplete boolean default false, p_error text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare j public.export_jobs%rowtype;
begin
  perform app.require_service_role();
  update public.export_jobs
  set status = case when p_ok then 'ready' when attempts >= 3 then 'failed' else 'queued' end,
      parts = case when p_ok then coalesce(p_parts, '[]'::jsonb) else parts end,
      rows = p_rows, incomplete = coalesce(p_incomplete, false), error = left(p_error, 500),
      finished_at = case when p_ok or attempts >= 3 then now() end,
      expires_at = case when p_ok then now() + interval '7 days' end
  where id = p_id
  returning * into j;
  if j.id is null then perform app.raise('not_found', 'Export not found'); end if;
  if j.status in ('ready', 'failed') then
    insert into public.notifications (organisation_id, recipient_id, kind, title, body, link_path)
    values (j.organisation_id, j.requested_by, 'export_ready',
            case when j.status = 'ready' then 'Your export is ready' else 'Your export couldn''t be prepared' end,
            case when j.status = 'ready'
                 then format('%s is ready to download until %s.',
                             case when j.kind = 'full_export' then 'The full export' else 'The report export' end,
                             to_char(j.expires_at at time zone 'Australia/Brisbane', 'DD/MM/YYYY'))
                 else 'Please try again, or contact HVEMS support if it keeps happening.' end,
            'exports/' || j.id);
  end if;
end $$;

-- Ready exports past their expiry: the route deletes the files, then marks them expired.
create or replace function public.claim_export_cleanups(p_limit integer default 20)
returns table (id uuid, parts jsonb)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  perform app.require_service_role();
  return query
  select j.id, j.parts from public.export_jobs j
  where j.status = 'ready' and j.expires_at < now() and j.cleaned_at is null
  order by j.expires_at
  limit greatest(1, least(coalesce(p_limit, 20), 100));
end $$;

create or replace function public.finish_export_cleanup(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_service_role();
  update public.export_jobs set status = 'expired', cleaned_at = now() where id = p_id and status = 'ready';
end $$;

do $do$
declare f text;
begin
  foreach f in array array['public.claim_export_jobs(integer)', 'public.complete_export_job(uuid, boolean, jsonb, integer, boolean, text)',
                           'public.claim_export_cleanups(integer)', 'public.finish_export_cleanup(uuid)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $do$;

-- Kick the export route when there's work (every minute).
create or replace function app.kick_export_jobs() returns void
language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secret text;
begin
  if not exists (select 1 from public.export_jobs where status = 'queued'
                 or (status = 'running' and started_at < now() - interval '20 minutes')
                 or (status = 'ready' and expires_at < now() and cleaned_at is null)) then
    return;
  end if;
  if not exists (select 1 from pg_extension where extname = 'pg_net') or not exists (select 1 from pg_namespace where nspname = 'vault') then return; end if;
  execute $q$select (select decrypted_secret from vault.decrypted_secrets where name = 'email_dispatch_url'),
                    (select decrypted_secret from vault.decrypted_secrets where name = 'email_dispatch_secret')$q$
    into v_url, v_secret;
  if v_url is null or v_secret is null then return; end if;
  execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := $2, timeout_milliseconds := 55000)'
    using replace(v_url, '/api/email/dispatch', '/api/exports/run'),
          jsonb_build_object('Authorization', 'Bearer ' || v_secret, 'Content-Type', 'application/json');
end $$;
revoke execute on function app.kick_export_jobs() from public, anon, authenticated;

do $do$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('hvems-export-jobs', '* * * * *', 'select app.kick_export_jobs()');
  end if;
end $do$;
