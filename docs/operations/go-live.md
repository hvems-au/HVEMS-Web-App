# Go-live checklist (production)

For whoever sets up and releases production: Ahmad (Omnific IT), with HVEMS for the accounts HVEMS owns.
Addresses and hosting are in [hosting.md](hosting.md); portals in ADR-009. Tick each line in the release ticket.

## 1. Accounts (owned by HVEMS)
- [ ] Supabase: a **new Pro project** in the HVEMS organisation, region `ap-southeast-2` (Sydney). Not connected to the Claude connector.
- [ ] Vercel: the production site on branch `main`, region `syd1`.
- [ ] Stripe: **live** account activated (business details, bank account). No Connect.
- [ ] MailerSend: `hvems.com.au` domain verified (SPF, DKIM, return path).
- [ ] Malware scanner chosen (P-07): a ClamAV daemon HVEMS hosts, or a Cloudmersive plan.
- [ ] Australia Post **geocoded postcode file** licensed (for distances in the marketplace).

## 2. Database
- [ ] Apply every file in `supabase/migrations/` in order (SQL editor), then add each history row (version and name) so `supabase_migrations.schema_migrations` matches the repo.
- [ ] Run the security and performance advisors; expected: the "security definer function executable" notes (by design: every RPC checks capabilities inside).
- [ ] Vault secrets: `email_dispatch_url` = `https://portal.hvems.com.au/api/email/dispatch`, `email_dispatch_secret` = the same value as `EMAIL_DISPATCH_SECRET`. The billing, fee sweep, malware scan and export jobs reuse them.
- [ ] Check the cron jobs exist: `select jobname, schedule from cron.job order by 1;` (email, billing, fee sweep, file scan, export jobs, expiries, escalations).
- [ ] Load suburb centres: `node scripts/data/postcodes-to-sql.mjs <geocoded.csv> out/` and run the files. Never commit the licensed file.
- [ ] Create the first HVEMS staff (Super Admin) through the documented staff process; MFA on.
- [ ] Platform settings reviewed with HVEMS (pricing, idle time-outs, `email.enabled`, fees live switch).
- [ ] Backups (AP-3): Pro plan daily backups on; point-in-time recovery if HVEMS agrees the cost.

## 3. Supabase Auth
- [ ] Site URL `https://portal.hvems.com.au`.
- [ ] Redirect URLs: `https://portal.hvems.com.au/auth/callback**`, `https://market.hvems.com.au/auth/callback**`, `https://admin.hvems.com.au/auth/callback**` (the `**` matters).
- [ ] SMTP through MailerSend, sender `noreply@hvems.com.au`; templates applied with `scripts/email/apply-templates.mjs`.
- [ ] Leaked password protection on; email confirmation on.

## 4. Vercel environment (production)
- [ ] `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY` (server only).
- [ ] Hosts: `COMPANY_HOST=portal.hvems.com.au`, `MARKET_HOST=market.hvems.com.au`, `ADMIN_HOST=admin.hvems.com.au`, `PROVIDER_HOST=provider.hvems.com.au` and `DRIVER_HOST=operator.hvems.com.au` (both redirect only).
- [ ] `NEXT_PUBLIC_APP_URL=https://portal.hvems.com.au`, `NEXT_PUBLIC_SUPPORT_URL`.
- [ ] Stripe **live** keys: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` (webhook endpoint `https://portal.hvems.com.au/api/stripe/webhook`). Live keys only here, never on development.
- [ ] Email: `SMTP_*` (or `EMAIL_PROVIDER_API_KEY`), `EMAIL_DISPATCH_SECRET` (32+ random characters).
- [ ] Malware: `MALWARE_SCANNER` and `CLAMD_HOST`/`CLAMD_PORT` or `CLOUDMERSIVE_API_KEY`.
- [ ] `SENTRY_DSN` if error monitoring is used.
- [ ] Function time limit: background exports run up to 5 minutes (needs a paid Vercel plan).

## 5. DNS (at whoever manages hvems.com.au)
- [ ] CNAMEs to Vercel for `portal`, `market`, `admin`, `provider`, `operator`. The website (`@`, `www`) and MailerSend records stay as they are.

## 6. Smoke test after the first deploy
- [ ] Sign up on `portal.` and `market.`; confirmation email arrives with the HVEMS logo; the link signs in.
- [ ] `provider.` and `operator.` redirect (308) to `market.` and `portal.`.
- [ ] Super Admin signs in on `admin.` with MFA.
- [ ] Save a card in Billing (live mode shows no "test mode" notice). Check the first real connection fee with HVEMS watching.
- [ ] Upload a document; within 2 minutes its `file_scans` row is `clean`. Optional: upload the EICAR test file and see it quarantined and the owner notified.
- [ ] Ask for "Email me a complete export"; the email arrives and the download works.
- [ ] Notifications: a test critical defect alerts the right people and emails them.
- [ ] Run the read-only E2E suite against production with production test accounts (`E2E_COMPANY_URL`, `E2E_PROVIDER_URL`, `E2E_*_EMAIL`, `E2E_PASSWORD`).

## 7. Sign-offs before real customers
- [ ] Client approvals A-01 to A-08 (`docs/requirements/traceability.md`).
- [ ] Cancellation refund rules (SoW §5.5/§5.7) confirmed and built.
- [ ] HVEMS has accepted the tester handover results.
