# Development progress log

## 2026-12-08 — Photos on marketplace jobs, proposals and messages
**Done**
- Migration `20261208090000 marketplace_photos` (**to apply**). pgTAP `520`.
- **Job posts**: "Photos and documents" is now on step 1 (it was a plain "Attachments" field on step 3), with thumbnails and a Share tick per file. The review step and the job page show photos as pictures that open full size; PDFs stay as file links.
- **Proposals**: providers attach up to 8 photos or PDFs (parts, similar work, a detailed quote). Each revision carries its own list; earlier versions keep theirs. The poster sees them under each proposal.
- **Messages**: both sides attach up to 6 photos or PDFs to a question, reply or engagement message; a message can be photos only ("Sent an attachment").
- All files go to `marketplace-files` under the sender's organisation folder, so the malware scan covers them. The database refuses files from another organisation's folder; a file is visible to whoever can see its proposal or message. On a phone, "Add photos" offers the camera.
- Before the migration is applied, posting job photos works as before; attaching to proposals or messages shows an error.

## 2026-12-07 (later) — Malware scanning, background exports, provider dashboard
**Done**
- Migrations `20261207120000 malware_scanning` (applied), `20261207150000 background_exports` (**to apply**). pgTAP `500`, `510`.
- **Malware scanning** (DOC-02): new uploads in `documents`, `provider-documents`, `marketplace-files` and `work-order-files` are queued (`file_scans`) and scanned by `/api/files/scan` (pg_cron every 2 minutes, same secret as the email dispatch). Scanner by environment: `MALWARE_SCANNER=clamd` + `CLAMD_HOST`/`CLAMD_PORT` (a ClamAV daemon), or `MALWARE_SCANNER=cloudmersive` + `CLOUDMERSIVE_API_KEY`. Infected: moved to the private `quarantine` bucket, the owner notified (account notice, emailed), security event `malware_quarantined`. Failures retry 5 times. Unset: nothing scanned, nothing blocked.
- **Background exports** (RPT-05): "Email me a complete export" (Reports, full export card) and "Email me the complete report" (a report over 10,000 rows). `/api/exports/run` (pg_cron every minute) builds it as the requester (a server-side session like the portal handoff, so RLS applies exactly), stores zip parts under 45 MB in the private `exports` bucket, and the requester gets an "Your export is ready" notice and email linking to **Your exports**. Only the requester sees it; downloads are 5-minute links; files deleted after 7 days. Three at a time per person.
- **Provider dashboard**: work in progress, proposals waiting, matching jobs, verification; a setup checklist from the real state; the next engagements.

**Waiting on information**
- **Refunds on cancellation** (SoW §5.5/§5.7, CS-32/CS-38): the exact rules (who gets the fee back when the customer or provider cancels, or after an upheld no-show; whether a waiver comes back) aren't in the repository. Refunds work today from the console by hand.
- **CS-11**: other inspection and condition form types need the client's form register.
- **Write journeys in E2E** (post, propose, accept, complete) change shared dev data; they stay manual in the tester handover unless a separate test project is set up.

## 2026-12-07 — Distance matching; recovering pages left open across a release
**Done**
- Migration `20261207090000 distance_matching` (applied). pgTAP `490`.
- **Distance matching** (CS-27/28): a provider's base suburb and radius now count. A job matches when it's in one of the provider's regions **or** within the radius. New-job alerts say "about N km from your base". Browse jobs has "Within N km" and "Nearest first"; the job page and the poster's proposal list show distances. Distances are straight lines between suburb centres, never street addresses (pgTAP checks the private address is not used).
- **Suburb data**: `public.postcode_locations`, loaded from Australia Post's licensed **geocoded** postcode file (commercial use needs the licence; the free list is a personal-use PDF without coordinates). `node scripts/data/postcodes-to-sql.mjs <file.csv> <out-dir>` writes upsert SQL to run in the SQL editor. Never commit the licensed file. Until it's loaded, matching stays by region and no distances show.
- **"HVEMS has been updated"**: a page opened before a release that calls a removed Server Action (e.g. the sign-in page after an idle sign-out) now reloads once instead of showing "Something went wrong" (`lib/stale-deployment.ts`).

## 2026-12-02 — Provider portal merged into the marketplace
**Done**
- **Three addresses** (ADR-009 amendment): `portal.` (companies), `market.` (marketplace customers and providers), `admin.`. `provider.` redirects (308, same path) to the marketplace.
- **Marketplace | Provider switch** in the top bar for people with both accounts; the address stays the same.
- **Becoming a provider:** marketplace users start as customers and apply from the dashboard card or the top bar ("Become a provider"); HVEMS verification as before. Enforced in the onboarding server action.
- **Engagements:** "Assign and schedule" only for a company that won the job (company portal).
- Tests: `lib/portals.test.ts`, `app/onboarding/kinds.test.ts`. E2E provider sessions now sign in on `market.`.

**To do outside the code:** add `dev-market.hvems.com.au` (and later `market.hvems.com.au`) to Vercel and to the Supabase Auth redirect allow-list (`/auth/callback**`) if not already there.

## 2026-11-24 — Company as provider, account closure, report 13, case notes, end-to-end tests
**Done**
- Migrations (in the repo; apply in order in the SQL editor): `20261122120000 admin_marketplace_access`, `20261122150000 company_as_provider`, `20261123090000 proposal_gst_inclusive` (applied), `20261124090000 invites_cases_closure` (**to apply**). pgTAP `410`, `420`, `430`.
- **Company Admins** post marketplace jobs and accept proposals like the Owner (O-12).
- **A company works the marketplace from both sides** (O-13): a Marketplace menu group in the company portal (Our Jobs, Find Work, Our Proposals, Engagements, Provider Profile). A company keeps its own provider profile, is verified, quotes on other organisations' jobs and runs those engagements. It never sees its own jobs under Find Work.
- **Proposals** have their own page with search, status and job-status filters; the price can be entered GST inclusive or exclusive.
- **Invitations** reach any organisation with a provider profile (companies included), never the poster.
- **Cases**: HVEMS staff assign an owner and add internal notes, which the parties never see.
- **Closing an account** (Settings, `org.close`): allowed only after a full export in the last 7 days, with no live engagements and no open cases; the organisation name must be typed to confirm. Its open jobs and active proposals are withdrawn. The console's Platform Administrator can reopen with a reason. Both are audited.
- **Report 13 (marketplace)**: jobs posted (proposals, time to first proposal, engaged provider, fee recorded) and proposals sent. Provider engagement lists now show job titles.
- **End-to-end tests** (Playwright, `apps/web/e2e`): sign-in for five roles, menus by role, a Technician refused on Costs, 29 pages open without errors, axe WCAG 2.2 AA (no critical issues) on seven key pages, phone width, marketplace privacy. 49 pass against the dev project; read-only. See `docs/testing/test-report.md`.
- **pgTAP 430**: completing and closing a work order raised for a Critical defect leaves the defect open and the equipment out of service (brief critical test 6).

**Not yet**
- Reports 14 and 15 (connection fees, subscription billing), fee collection, waivers, refunds, subscriptions: Stripe.
- Email notifications (CS-40), large emailed exports (RPT-05), distance matching, malware scanning.
- Write journeys in E2E (post, propose, accept) stay manual in the tester handover; they change shared dev data.

## 2026-11-22 — Console settings and dashboard, company dashboard, export files, conversion to a company
**Done**
- Migration `20261122090000 console_settings_dashboard_conversion` (in the repo; apply in the SQL editor). pgTAP `400`.
- **Console settings** (ADM-08): a Platform Administrator changes a setting with a reason; the value keeps its type; the change history shows who, when, from, to and why (append-only, also in the audit history).
- **Console dashboard** (ADM-09, RPT-07): jobs posted, proposals per job, median time to first proposal (standard and urgent), engagements and acceptance rate, cancellations and no-shows, reviews, connection fees recorded, verification backlog, open cases, jobs by region; safety figures as counts only.
- **Company dashboard** (RPT-01): pre-start completion this month, maintenance cost this month (cost readers), open marketplace jobs and engagements in progress; each figure opens its list.
- **Marketplace-only customer dashboard**: open jobs and proposals, engagements in progress, work to confirm, Post a job.
- **Conversion to a company** (CS-09): the Account Owner converts the account; it keeps the same organisation so jobs, engagements and history stay; the Account Owner becomes Owner and Job Managers become Fleet Managers with the Marketplace Buyer grant. On a past job, "Add to my equipment" turns the described equipment into managed equipment, and jobs with the same registration move with it.
- **Full export** now includes the stored files (documents, photos, receipts, invoices, marketplace files) up to 150 MB, plus marketplace jobs, attachments and engagements; the file list shows which files are in the zip.
- Traceability brought up to date for the safety and maintenance work done in 2B and 2C.

**Limitations**
- Exports over 150 MB of files or 10,000 rows still need the background job with an emailed link (RPT-05).
- Conversion keeps the same organisation rather than creating a new one (spec ACC); the outcome for users is the same and nothing has to be moved.

## 2026-11-21 — 2D Marketplace slice 2: engagements, completion, reviews, cancellations, cases
**Done**
- Migration `20261121090000 marketplace_engagements` (in the repo; apply in the SQL editor). pgTAP `390`.
- **Accept** a proposal from the job page: one engagement per job even if two people accept at once; other proposals Not selected; the job Engaged; the work order shows the provider. Fees are recorded on the engagement but not charged (`marketplace.connection_fees_live` is off until Stripe and A-02); follow-ups within 30 days have no fee.
- **Engagement page** for both sides (company / marketplace-only customer, and provider): agreed proposal version, address, site access and safety, all files, the other party's contacts, unmasked messages. Provider: assign a technician, acknowledge site safety (required before On site), book a start time, On my way with arrival time, On site. Findings: Critical takes the equipment out of service at once (awaiting review), Minor and Advisory become defects when the company confirms. Changes to price, scope or timing are accepted or declined by the other party. Completion report with photos or invoice; the customer confirms or asks for a correction (after 7 days: Completed – not confirmed); the work order is marked completed for the manager to review and close. Confirmation never clears defects.
- **Reviews** (once, within 14 days; the provider replies once; rating shows after 3 reviews), **job payment** marked "Reported by" either party.
- **Cancellations** with a reason; a provider cancellation is a strike and reopens the job with the remaining valid proposals. **No-shows** can be reported only after 60 minutes (urgent) or 2 hours (standard); the provider has 48 hours to respond; HVEMS decides. Three strikes in 90 days open a review case.
- **Console**: Cases (ready to decide, waiting for a response, decided) with history and strikes; Moderation (hidden contact details with the original text; reviews with removal kept for audit).
- Proposals now show the provider's rating, completed jobs, cancellation rate, no-shows and typical response time.

**Not yet**
- Connection fee collection, refunds, waivers, subscriptions and invoices (Stripe; ADR-006 needs A-02).
- Email notifications (CS-40), distance matching (suburb dataset), push (Stage 3).

## 2026-11-20 — 2D Marketplace slice 1: providers, verification, jobs, questions, proposals
**Done**
- Migrations (in the repo; apply in order in the SQL editor): `20261120090000 marketplace_providers`, `20261120120000 marketplace_jobs`, `20261120150000 marketplace_thread_names`. pgTAP `370`, `380`.
- **Regions** (MKT-25): the SEQ council areas, with Moreton Bay, Brisbane, Sunshine Coast, Somerset, Ipswich, Logan and Redland open; the console opens or closes regions with no deployment; posters elsewhere register interest.
- **Providers** (MKT-01..03): Profile & verification page (services, regions or base suburb and radius, mobile service, workshop, hours, unavailable dates, urgent switch, private contacts; insurance and qualification documents with 30/7-day reminders). Submit for verification. The console's Verification queue: the officer checks the ABN by hand on the ABR (O-01), picks the insurance certificate checked and the qualifications, approves (badges stating what was checked, by whom and when) or rejects with a reason. Super Admin can suspend. Expired insurance blocks proposals automatically, and the provider is told why.
- **Jobs** (MKT-04/06/21/22): Post a job in four steps, from a work order (Post to marketplace on the work order page; the job links back) or from equipment (a marketplace work order is created). Marketplace-only customers describe their equipment. Only the chosen equipment fields, the suburb and shared files reach providers; the address, site instructions and unshared files stay private. The review step shows exactly what providers see. Extend once, withdraw (costs nothing), invite providers, invitation-only jobs. Matching verified providers get an in-app alert.
- **Providers browse** (MKT-07): search, service, type, urgency and region filters; matching, saved and my-proposal views.
- **Questions** (MKT-08): private per provider; phone numbers, emails and links are masked for the recipient and kept for HVEMS moderation; one clarification to everyone.
- **Proposals** (MKT-09/20): fixed, estimate or hourly + call-out, GST, window or arrival time, validity (72 h / 60 min defaults), inclusions and exclusions, fee consent; revisions keep every version; the poster compares them with badges and a conflict-of-interest flag.
- Bell and alert tray now in the provider and marketplace-only portals too.

**Not yet (needs decisions or later slices)**
- Accepting a proposal: collecting both connection fees together (ADR-006) needs HVEMS approval of the wording (A-02) and the Stripe account. Engagements, completion, reviews, cases and billing follow.
- Distance (radius) matching needs suburb coordinates: matching is by region until a suburb dataset is chosen.
- Email alerts to providers come with notifications (CS-40); alerts are in-app now.

## 2026-11-19 — 2C Reports, compliance summary, PDFs and full export (CS-24)
**Done**
- Migration `20261119180000 reports` (in the repo; apply in the SQL editor): `log_report_export` records every report, PDF and full export in the audit history (needs `reports.export`); defects keep `deferred_by` / `deferred_at` (set by the database; existing deferrals filled from the audit history) so deferred-defect reports show the approver. pgTAP `360`.
- **Reports** page: reports 1–12 (asset register, condition history, inspections done and missed, defects by age/category/equipment, deferred defects, clearances and return to service, service due and history, work orders and time to complete, maintenance cost, parts, fuel, regulator notices). Each has date, site, client, equipment, class and status filters, a definition of what its rows and figures mean, and a CSV built from the same rows as the screen. Reports 13–15 show as arriving with 2D (no made-up data). Cost columns and the cost report only for people who can see costs.
- **Compliance summary** for any period (default: this month): equipment, pre-starts expected/done/missed, services done/due/missed, defects raised/cleared/deferred/outstanding, notices, the deferrals with their approvers, and return-to-service decisions with evidence counts. Screen, PDF and CSV.
- **PDFs** on HVEMS letterhead with the organisation, the time and who generated them: work order (details, pre/post-work reports, parts, invoices, and costs for cost readers) from the work order page; service history pack from each equipment page.
- **Full export** (Owner and Company Admin): a zip with one CSV per record type, the audit history and a list of every stored file.
- CSV files now neutralise spreadsheet formulas in text (cells starting =, +, -, @).
- Fixed: lists of fuel types, document types and the theme script were defined in client-only files and reached server pages as references, not values (Fuel and Documents pages; the no-flash theme script). Moved to plain modules.

**Limitations**
- The full export lists stored files but doesn't include them yet; exports over 10,000 rows are capped rather than run in the background and emailed (RPT-05). Both need a background worker and email; to be agreed.
- Engagement summary PDF and reports 13–15 come with 2D.

## 2026-11-19 — 2C Documents (CS-22); Fuel & Usage and Costs (CS-23)
**Done**
- Migration `20261119120000 equipment_documents` (in the repo; apply in the SQL editor): documents per equipment in a private bucket, nine categories, expiry dates with bell reminders 30 and 7 days before (daily job), 5-minute links, replace or retire with a reason (kept in the history). pgTAP `340`. Web: Documents card on each equipment page; Documents page with Expired / Expiring filters, type and equipment.
- Migration `20261119150000 fuel_and_costs` (in the repo; apply in the SQL editor): `fuel_records` (the reading is recorded on the equipment as source `fuel`, a lower one needs a reason; operators only on equipment they may operate); corrections by amendment with a reason (original kept, its cost reversed); fuel costs, and on closing a work order its labour (hours × technician cost rate) and other costs, go to the append-only cost lines; reopening reverses them and closing again posts fresh ones; `workforce_cost_rates` readable only with `assets.costs.view`. pgTAP `350`.
- Web: **Fuel & Usage** (record fuel with searchable equipment, reading with the lower-reading reason, receipt photos; correct a record; search, equipment, fuel and date filters; litres and spend totals). **Costs** (cost readers only): totals by type, equipment, work order and client, and every cost line, with filters. Cost rate on each technician's page (cost readers only). Work order completion cost renamed "Other costs" so fitted parts aren't counted twice.

**Limitations**
- Document malware scanning (DOC-02) waits on P-07.
- Labour is costed only when the technician has a cost rate set; vendor jobs post their invoice amount as outside work.
- Not yet checked in the browser: the three migrations (parts, documents, fuel and costs) must be applied to development first.

## 2026-11-19 — 2C Parts: requests, approval by limit, orders, receiving, fitting (CS-20)
**Done**
- Migration `20261119090000 parts_requests` (in the repo; apply to development in the SQL editor): suppliers and a parts catalogue (PRT-06/07); multi-line requests linked to equipment and optionally a work order, with urgency, needed-by date, delivery site and photos (PRT-01); one approval level by Approval Limit: within the requester's limit it is approved automatically and recorded, otherwise members whose limit covers it are alerted and approve or reject with a reason; the Owner has no limit (PRT-02); orders per line by Fleet Managers and above (new capability `parts.manage`), an actual price more than 10% over the approved one sends it back for approval (PRT-03); partial receiving, substitutes and returns to the supplier with reasons (PRT-04); fitting to a work order from deliveries or bought on the spot posts one cost line, a return writes a reversing line, cost lines are append-only (PRT-05, spec 9.2). Technicians see requests and estimates but never actual prices or cost lines. pgTAP `330`.
- Web: Parts (Open / Waiting for approval / Closed, search, status, urgency and date filters), New request (searchable equipment, work order, site, supplier and catalogue), request page with approve / reject / cancel, record order and receive per line, Suppliers and Catalogue pages; Parts section on each job (request parts, record parts used, return); bell alerts for approvals and decisions.

## 2026-11-13 — Technician workspace; HVEMS dialogs everywhere
**Done**
- Migration `20261113042238 technician_workspace` (applied by Claude): only people who work on jobs can be assigned one; a technician starts or completes only their own (or unassigned) jobs; `work_order_reports` (pre/post: checks, notes, photos, readings) and a technician can't complete an internal job without both; `work_order_files` (invoices, receipts, quotes; private bucket `work-order-files`; amounts in cents; removing marks removed); next service due chosen in the post-work report becomes the plan's next due when the job is closed, kept in `service_plan_due_history`. pgTAP `320`; `250` updated.
- Web: **My Jobs** (technicians land here): jobs to do with what's next, overdue, waiting for review, completed, unassigned jobs, Start pre-start, Report an issue. Job page: four-step progress, pre-work report (starts the job), post-work report with labour, costs and next service due (shows what was chosen before), invoices and documents, report an issue and return to the job. Managers open reports and invoices from the work order.
- Work orders: "Done by" renamed "Assigned to" (it always showed the assignee; WO-0004 was assigned to the Finance user and completed by the technician). Assignee lists offer only people who work on jobs.
- Every browser pop-up (confirm / prompt) replaced by one HVEMS dialog, including Review and close, Reopen and Cancel on work orders. Top bar says "Company Portal". Sites no longer show shift times.
- Checked in the browser as Tech User: WO-0005 pre-work → post-work (next due 12/05/2027 · 18,300 km · 780 h) → invoice $312.40 → closed by the Company Admin; the plan's next due and history updated.

**Limitations**
- Report photos are counted on the job page, not shown.
- A manager completing an internal job from Work Orders doesn't need the reports (the rule is for technicians).

## 2026-11-12 — Issue categories, live search everywhere, alert tray, bulk missed review
**Done**
- Migration `20261112154800 issue_categories` (applied by Claude): `defects.issue_category` (breakdown, engine, brakes, tyres, electrical, hydraulics, leak, damage, safety equipment, other) and `submit_issue_report` (category required); `report_issue` still works and files under other. The category never changes severity; urgency does. pgTAP `310`.
- Report an issue: "What kind of issue is it?" picker (Breakdown suggests "stop using it"), "Describe the problem". The kind shows on Defects (new column and filter), the defect page, the equipment page and the operator's history.
- Search and filters apply as you type everywhere (equipment, inspections, audit, operator lists); every filter dropdown can be typed into. Inspections: search on both Pre-starts (equipment, rego, operator) and Missed. Fixed the From/To date filters, which were being ignored.
- Missed pre-starts: tick several (or all) and mark them not used or missed in one go (same note on each; each still checked by the database).
- Bell opens a tray of the latest alerts (mark all read, see all). New back link style on every portal. Operator home: clearer hover on the action cards. Operator equipment search: orange Scan QR at the end of the title row; type the label code (with or without dashes) or scan to go straight to the equipment. Driver / Operator sign in opens on Email login.
- Checked in the browser (phone and desktop, light and dark).

## 2026-11-12 — Operator workspace: direct sign-in, dashboard, issue reports, personal history
**Done**
- Migration `20261112143228 operator_workspace` (applied by Claude): company code (`organisations.operator_code`, generated) and the company setting `operators_any_equipment` (default on: operators may use any current equipment; off: only equipment ticked on their profile). `app.permitted_asset_ids()` is the single place that decides it. `operator_sign_in` (company code + Operator ID + PIN, server only, shares the PIN rules and lock-out of `driver_sign_in`; wrong code gets the same generic message). `report_issue` raises a defect from an operator (source `operator_report`; "stop using it" → critical, out of service, critical alert; "needs attention soon" → minor; "not urgent" → advisory), safe to retry (`client_request_id`). Operators can read defects they reported. pgTAP `300`.
- Migration `20261112143845 additional_roles`: one person can hold several roles in a company (capabilities are the union). pgTAP `290`. Team page: "Additional roles…".
- Web (operator.* portal, `/driver`): "Driver / Operator sign in" with company code, Operator ID and PIN; signed-in operators go straight to their dashboard (or choose a company). Workspace `/driver/o/[company]`: Home (Start pre-start, Report an issue, My pre-starts, My reported issues, recent items), Vehicles & equipment (search by equipment ID, make/model, registration, VIN or serial; filter by type), equipment screen, pre-start (shared form), issue report (urgency, details, photos), My pre-starts, My reported issues (plain-language progress, no internal notes). QR labels still work: signed in → equipment screen; signed out → sign in → straight back to that equipment. Any workspace link opened while signed out returns to the same page after sign-in (handled in `proxy.ts`). Operators page (company portal): company code and the company-wide access switch.
- Checked in the browser on a phone (light and dark) as OP-0002: direct sign-in, dashboard, search (three ways), issue report → company Defects as advisory operator report, pre-start submitted (15,240 km / 530 h) → My pre-starts, QR signed in and signed out, deep link signed out, another company's address shows Page not found. Hosted DB (rolled back): retried report returns the same record, operators can't clear defects, other people's inspections hidden, wrong company code refused.
- Test data left in development: two "Loose step on cab (test)" advisory reports on WC-1, one pre-start on WC-1.

**Limitations**
- No odometer / hour meter reading on an issue report; no saved drafts.
- Operator detail pages count photos but don't show them.
- No switch from the company portal into the operator workspace: sessions are per portal, so people sign in on operator.* separately.
- Another company's workspace address renders "Page not found" with HTTP 200 in development (Next.js streams the layout's not-found); no data is shown.


## 2026-11-12 — Development site live; test accounts; MFA switch for testing
**Done**
- Vercel development site (project from `develop`, Sydney functions): dev-portal / dev-provider / dev-operator / dev-admin / dev-market.hvems.com.au. Portals never indexed (robots.txt, X-Robots-Tag, noindex metadata).
- Repository moved to the hvems-au GitHub organisation; CI runs on `main` and `develop`.
- Migration `20261112114037 mfa_enforcement_switch` (applied by Claude): setting `security.mfa_enforced` (default true) relaxes the company MFA rule and staff console access when false; console and CSV export follow the database's `mfa_satisfied`. pgTAP `280`. **Switched off in the development database only.** Production must keep it on.
- Development test accounts (password in the team's notes, not here): portal@, fleet@, technician@, finance@ (Omnific Developers), operator@ (OP-0002), provider@ (HVEMS Test Provider), all @hvems.com.au, named "Name - Role". Checked: every account signs in on the live development site.
- Staff accounts landing on a customer portal now see a pointer to the console instead of company set-up.

## 2026-11-12 — 2C Technicians: profiles, qualifications, leave, allocation warnings (CS-19)
**Done**
- Migration `20261112072355 workforce` (applied by Claude): `workforce_profiles` (trade, phone, notes, available), `workforce_qualifications` (trade certificate, licence, high-risk work, induction, first aid, manufacturer training, other; expiry), `workforce_leave` (annual / sick / training / other; cancelled with `cancel_leave`, never deleted). All keyed to the membership `(organisation_id, user_id)`, RLS: `workforce.manage` writes, managers and the person read, audited. Expiry alerts: `app.notify_qualification_expiry` (pg_cron `hvems-qualification-expiry`, 7:05 am Brisbane) to the Owner, Fleet Managers and Company Admins, once before (setting `drivers.credential_warning_days`) and once on expiry. Work orders: `required_qualification` and `assignment_warnings`, set by trigger whenever the person, due date or requirement changes (on leave that day, marked unavailable, no current qualification of that kind); never blocks. RPCs `allocation_warnings` (preview, managers) and `set_work_order_requirement`. pgTAP `270`.
- Web: **Technicians** page (availability, leave, qualification expiry counts, open work) and a page per person (profile, qualifications add/edit/remove, leave add/cancel, open work); people can open their own. New work order form: "Needs" (qualification) and live warnings; the work order page shows the requirement and recorded warnings.
- Checked on the hosted project (rolled back) and in the browser as the Owner (test profile left; test leave cancelled; test qualification removed; WO-0002 cancelled).

## 2026-11-11 — Current operator, custom pre-start days, "Operator" wording, inspection filters, simpler screens
**Done**
- Migration `20261111152534 current_operator_custom_prestart` (applied by Claude): `assets.current_operator_id/_since`, set only by a trigger when a pre-start is submitted (a later pre-start by someone else moves it; a late-synced older one doesn't); backfilled from the latest pre-starts. Prestart frequency `custom` with `prestart_every_days` (2–365, required for custom, cleared otherwise); `detect_missed_prestarts` records a custom miss when N days pass with no pre-start, once per N days. `20261111200000 operator_wording` (recorded in history; applied with the first): credential alerts say "Operators page". pgTAP `260`.
- Web: "Operator" replaces "Driver" in every screen, alert label and the role name; Operator IDs show as OP-0001 (D-0001 still accepted). Equipment shows the current operator (detail and list column). Equipment form: "Every few days (custom)" with a days field. Inspections: filters for equipment, operator, result and dates; Missed tab filters for equipment and check. Dashboard: new "To do" card (critical/other defects, missed pre-starts, overdue/due-soon services, work orders); the out-of-date "Coming in the next increments" card is gone; long text behind "Read more". Shorter page descriptions.
- Planned for 2D: "Post to marketplace" from a work order (roadmap).
- Checked on the hosted project (rolled back): operator link, custom days refused without a number, custom miss recorded once per period, days cleared on change.

## 2026-11-11 — 2C slice 1: service plans, schedule, work orders (CS-17, CS-18)
**Done**
- Migration `20261111124944 maintenance_work_orders` (applied by Claude): `service_plans` (every N days / km / hours, last done), view `service_schedule` (security invoker: next due from the last service and the latest accepted readings; Overdue / Due soon / OK with thresholds in settings `maintenance.due_soon_*`); overdue plans open an `overdue_service` condition cause (Needs attention only where the company rule is on), resolved automatically when serviced (pg_cron `hvems-overdue-services` hourly and on plan changes); `work_orders` (WO-0001…, in-house or named vendor, assignee, priority, due) with `create_work_order`, `update_work_order_status` (technicians start / complete with notes, readings, labour, cost in cents; managers close, reopen with a reason, cancel with a reason) and `update_work_order`. Closing a service work order records the service as done. Work orders never clear safety causes. Everything audited. pgTAP `250`.
- Web: **Maintenance** page (schedule, Add service plan, Work order from a plan, Remove) and **Work Orders** (Open / Closed and cancelled, New work order, detail page with actions). Navigation now opens the real pages.
- Checked: on the hosted project as the Owner (rolled back) and in the browser: plan Due soon → WO-0001 started, completed ($245.50, 1.5 h), closed → plan OK with next due 11/12/2026; the test plan was removed afterwards (WO-0001 stays as an example).
- Note: the new tables are queried through an untyped client in the API client until `database.generated.ts` is regenerated.

## 2026-11-11 — Pre-start frequency and missed pre-starts (2B)
**Done**
- Migration `20261111122758 prestart_frequency_missed` (applied by Claude): `prestart_frequency` (daily / weekly / not required) on equipment types (vehicles and mobile plant daily, portable or fixed equipment weekly) with a per-equipment override; `missed_prestarts`; hourly pg_cron job `hvems-missed-prestarts` checks each company in its own timezone after each day (Monday–Sunday for weekly checks) ends: current equipment due a check with no pre-start is recorded, out-of-service / archived / later-added equipment is left out, weekends skipped for daily checks (setting `prestart.skip_weekends`); one alert to the Owner, Fleet Managers and Company Admins. `review_missed_prestart` (inspections.review): "not used" or "missed" (note required), audited.
- Web: Inspections → **Missed** tab with the open count, Review dialog and a Reviewed list; equipment form "Pre-start checks" (As per type / Daily / Weekly / Not required) and the equipment page shows it. pgTAP `240`.
- Checked on the hosted project: the first run recorded WC-1 (no pre-start on Tue 10/11; CAT-ESC-0001 had one). Browser: "missed" without a note refused; reviewed as "Not used" (note: "Water cart parked all day (test review)"); the form option shows.
- Decision (Ahmad): HVEMS support sessions and member sign-in locks stay visible to companies on the Team page.

## 2026-11-11 — Support PIN, change password, credential alerts to Company Admins
**Done**
- Decisions (Ahmad): (1) HVEMS support needs a company's **support PIN** to open a session: 6 digits, shown to the Owner and Company Admins in Settings → Security (Show / New PIN now), changes every 4 hours (setting), derived from a per-company secret nobody can read; 5 wrong PINs lock that staff member out of that company for 15 minutes; every attempt recorded. (2) Expired driver credentials only warn; Company Admins now get the alerts too. (3) **Change password** for every user on Account security (current password checked on a separate session so the MFA session stays; counts towards the lockout; recorded as a security event).
- Migration `20261111190000 support_pin` (`start_support_access` now takes the PIN and returns a result); pgTAP `230`; `010` and `180` updated. Applied by Ahmad in the SQL editor (the connector refused `drop function`); history entry added. Browser-checked: the Owner sees the PIN in Settings → Security; a throwaway Support Agent (deleted) was refused with a wrong PIN, got in with the right one, and the Owner ended the session. The empty marketplace test account was removed (Ahmad, SQL editor).
- Console: PIN field on "Start support access". Browser-checked: change password (wrong current refused, new one signs in, old one refused; throwaway user deleted).

## 2026-11-11 — Sign-in & security events: Super Admin only
**Done**
- Decision (Ahmad): sign-in and security events are for the platform's Super Admin only. Company and provider audit pages show changes only (the tab, the URL and the CSV export all fall back to changes); in the console the tab shows only for the Super Admin. Companies still see HVEMS support sessions and member sign-in locks on the Team page.
- Migration `20261111180000 security_events_super_admin_only` (read policy: Super Admin with MFA only); pgTAP `220`. Applied by Ahmad in the SQL editor (the connector refused `drop policy`); history entry added. Checked: the Owner (with MFA) now sees 0 security events.

## 2026-11-11 — Housekeeping
**Done**
- Australian terms in database messages: `australianWording` in the API client rewrites "meter type", "this meter" and "meter reading(s)" to odometer / hour meter wording for every coded database error (web and mobile alike); unit test.
- CI: `actions/checkout@v5` (runs on Node 24; v4 raised the Node 20 deprecation warning).

## 2026-11-11 — Equipment count history detail (AST-16)
**Done**
- Reconciliation item 7. Migration `20261111104734 asset_count_events_detail` (applied by Claude): every count event records `count_before`, `count_after` and `actor_user_id`, filled by the database (one writer per organisation at a time); `merged` added as a reason (AST-05). Earlier events keep their original fields (append-only).
- Console organisation Details tab: "Equipment count history" (latest 20). Checked on the hosted project as the Owner (rolled back): adding equipment records 2 → 3 with the right person; console card checked with a throwaway Super Admin (deleted). pgTAP `210`.

## 2026-11-11 — Either-or mandatory fields (AST-01)
**Done**
- Reconciliation item 4. Migration `20261111104208 asset_either_or_fields` (applied by Claude): vehicles need make, model and a **registration or a VIN** (a registration always needs its state); equipment needs make and model (the asset number identifies it; serial optional). `required_fields` entries like `registration_number|vin` mean "at least one", so HVEMS can still change the rules as data; company classes follow the same rule.
- Form: the same rule for instant feedback, with "Registration or VIN: at least one" hints; console class list shows "Registration or VIN". Checked on the hosted project as the Owner (rolled back): a truck with only a VIN saves; with neither it is refused. pgTAP `200`; `020` updated (serial no longer required).

## 2026-11-11 — HVEMS staff accounts kept separate
**Done**
- Migration `20261111103641 staff_account_separation` (applied by Claude): a staff login can't join, create or be invited into a customer organisation (`staff_account`), and a member of one can't be made HVEMS staff (`member_account`). The only staff account had no memberships. Checked on the hosted project that ordinary sign-up still creates an organisation (rolled back). pgTAP `190`.

## 2026-11-11 — Support access (ADM-07, NOT-01)
**Done**
- Reconciliation item 5. Migration `20261111102856 support_access_owner` (applied by Claude): sessions at most **60 minutes** (setting, was 240), reason of at least 10 characters, one active session per staff member and organisation; read-only (support sessions only widen read policies). The Owner (and anyone with `support_access.view`) is notified when a session starts and can end it (`owner_end_support_access`); who ended it is recorded; every step is a security event.
- Console organisation page: "Start support access" (reason, 15–60 minutes) or the active-session banner with End now; Support Agents see Team, Equipment and Clients only during their session (the Super Admin directly, O-05). Company Team page: "HVEMS support access" card with recent sessions and End now.
- pgTAP `180`. Browser-checked with a throwaway Support Agent (deleted): fleet hidden → session started → visible; Owner notified, ended it from the Team page → hidden again.
- **Not built:** edit mode with the Owner's approval. The console has no screens for editing company records, so what support staff could change needs a decision first.

## 2026-11-11 — Audit upgrade (AUD-01–03)
**Done**
- Reconciliation item 8. Migration `20261111102026 audit_upgrade` (applied by Claude):
  - Every audit and security event records the portal, IP address and browser (headers the HVEMS server sends; a trigger copies them into `context`). Before/after values for changes were already recorded.
  - Daily hash chain: `audit_daily_digests` (append-only), one SHA-256 digest per Brisbane day over that day's audit and security events, chained to the previous day; sealed by pg_cron `hvems-seal-audit-days` at 00:10 Brisbane. `verify_audit_chain` (HVEMS staff with MFA) recomputes it and lists broken days. Days so far sealed on the hosted project.
- Audit pages (company, provider, console): tabs **Changes** and **Sign-in & security**; filters (dates, record, action, person; event type; organisation in the console); **Export CSV** with the same filters (up to 5,000 rows); "From" column (portal · IP, browser on hover). Console shows the integrity check ("Audit records intact", or the changed days).
- pgTAP `170` (context, sealing, tamper detection). Browser-checked: a credential added and removed shows portal and IP; record filter; security tab; CSV download.
- Limit: someone with full database access could rewrite both the events and the digests; copying each day's digest outside Supabase (e.g. emailed to HVEMS) would close that once email is set up (P-02).

## 2026-11-11 — Driver credentials (2B)
**Done**
- Migration `20261111094848 driver_credentials` (applied by Claude): driver licence, plant ticket (HRWL), induction card, track safety and other credentials on the driver profile (number, class/name, issuer, optional expiry). Managers with `drivers.manage` maintain them; the driver sees their own; one of each kind and class per driver; every change audited.
- Daily pg_cron job `hvems-credential-expiry` (7 am Brisbane) notifies the Owner and Fleet Managers once when a credential is within 30 days of expiry (setting `drivers.credential_warning_days`) and once when it has expired; a new expiry date starts again. New notification kinds `credential_expiring` / `credential_expired`.
- Drivers page: Credentials column (expired red, expiring amber, otherwise "N current") and a Credentials dialog (add, edit, remove). Domain helper `credentialStatus` with tests; pgTAP `160`.
- Browser-checked on D-0001: licence added, amber warning shown, duplicate refused, removed again.
- Not built: an expired credential does not yet stop a driver from doing a pre-start (needs a decision).

## 2026-11-11 — O-11: lock after 5 tries, tries-left counter, unlock by Owner / Company Admin / Super Admin, 3-hour idle
**Done**
- Decision O-11 (Ahmad). Migration `lockout_five_tries_unlock`: settings 5 tries and 180-minute portal idle timeout, new `security.password_warn_after_attempts` (3); `record_password_sign_in` returns the tries left; `member_sign_in_locks`, `unlock_member_sign_in` (`org.members.manage` + MFA rule) and `admin_unlock_sign_in` (Super Admin with MFA, recorded against each of the person's organisations).
- Sign-in page: from the 3rd wrong password, "N tries left before this account is locked for 15 minutes". Team page: "N wrong passwords" or "Locked until 3:42 pm" badge with Unlock; same on the console's organisation Team tab for the Super Admin.
- pgTAP `140` updated for 5 tries; new `150` (unlock rules).
- Applied by Ahmad in the SQL editor (the connector refused it); history entry added. Browser-checked with a throwaway company (deleted): tries left shown at the 3rd and 4th wrong password, locked at the 5th, the Owner (with MFA) unlocks from the Team page, the member then signs in.
- MFA screen simplified: "MFA required" heading and one line about the authenticator app (no role rules). Branded loading screen (HVEMS logo, pulse, orange bar): full screen outside the portals, in the content area inside them (`components/brand/brand-loader.tsx`).

## 2026-11-11 — Password lockout and idle timeouts
**Done**
- Reconciliation item 10 (SoW §2.5, CFG-45, ADM-01). Migration `20261111084221 password_lockout_idle_timeout` (applied by Claude):
  - 10 wrong passwords in a row lock the email address for 15 minutes; failures older than 24 hours are forgotten; a successful sign-in or a password reset clears the count. Unknown addresses are counted the same way (no account enumeration). Every failure and lock is a security event.
  - `password_sign_in_status` / `record_password_sign_in` are callable only by the server (service role); the lock table has no direct access.
  - Settings: `security.password_max_attempts`, `security.password_lockout_minutes`, `security.password_failure_window_minutes`, `security.idle_timeout_minutes_portal` (720), `security.idle_timeout_minutes_console` (30).
- Web: one `passwordSignIn` wrapper (`lib/sign-in-lockout.ts`) used by the portal login and the driver portal's email sign-in; a locked account is refused before the password is checked, with the unlock time in Brisbane time.
- Idle timeout: the proxy keeps the last request time in an httpOnly cookie tied to the session id (a new sign-in starts fresh) and signs out a session idle past the limit (`/login?reason=idle`, driver portal back to `/driver`). The shell also signs out an open, unattended screen at the limit, with a one-minute warning; activity in any tab of the portal counts.
- Checked on the hosted project and in the browser with a throwaway user (deleted): 10th wrong password locks, the right password is refused while locked, sign-in works once unlocked; a 13-hour-old activity cookie signs the session out; the screen timer warns and signs out. pgTAP `140`; unit tests for the activity cookie.
- **Limit:** the count covers sign-ins through HVEMS. Someone calling Supabase Auth's API directly with the public key isn't counted (Supabase's own rate limits still apply). Closing that needs Supabase's password-verification Auth hook, which the Free plan doesn't offer; revisit with P-03.

## 2026-11-11 — MFA recovery codes, MFA reset, "MFA for everyone" setting
**Done**
- Reconciliation item 9 (ACC-03, ACC-15) and O-06. Migration `20261111060000 mfa_recovery_and_reset`:
  - 10 single-use recovery codes per person (bcrypt hashes, no direct table access, shown once). Creating them needs an MFA session; a new set cancels the old one. 5 wrong codes lock recovery for 15 minutes (settings `security.mfa_recovery_*`); every attempt is a security event.
  - Owner / Company Admin reset of a member's MFA (needs their own MFA and a reason; not their own, not the Owner's, not driver PIN profiles). Super Admin console reset for anyone (reason of at least 10 characters, recorded against each of the person's organisations), for an Owner with no codes left.
  - `security.mfa_required_for_all` (off) read by `app.mfa_required`: when on, every member login needs MFA; Driver ID + PIN profiles stay out (O-10).
  - The database decides and records; the server then removes the person's authenticators through the Supabase Auth admin API (`lib/mfa-admin.ts`), only for the user id the database returned.
- Web: recovery codes shown straight after setting up an authenticator (copy, download, "I've saved these"); recovery-code status and "Create new recovery codes" on Account security; "Lost your phone? Use a recovery code" at the sign-in challenge; "Reset MFA…" in the Team member menu; "Reset MFA" on the console's organisation Team tab.
- Checked on the hosted project as signed-in users (rolled back): codes, wrong / right / reused code, no direct read, reset rules (Fleet Manager refused, own MFA needed, not the Owner, not yourself, reason needed). Browser end to end with a throwaway user (deleted afterwards): enrol → codes → new sign-in → wrong code → recovery code → authenticator removed → enrol again → new codes. pgTAP `130`.
- Note: the Supabase connector refused this migration three times although the project allows it; it had in fact been applied (running it again in the SQL editor reported that the table already existed). The history entry was added by hand afterwards.
- Also on 11 Nov: for about 10 minutes (3:10–3:21 pm Brisbane) adding equipment failed with "permission denied for function class_is_mobile_plant"; fixed by `20261111052125 safety_fitted_default_execute`.

## 2026-11-11 — QR label: driver portal address and company logo
**Done**
- The label's "No camera?" box shows the driver portal address. Labels always print the live address (`driver.hvems.com.au`, or the configured `DRIVER_HOST` when it isn't a local host), never a local one.
- Company logo (Settings → Company logo; Owners and Administrators): any image is converted to a PNG of at most 1000 px in the browser and uploaded to the private `organisation-logos` bucket (`<org>/logo-<id>.png`). Replacing or removing the logo deletes the old file. The label shows the logo in place of the company name. Migration `20261111045315 organisation_logo` (column, folder rule `invalid_logo`, bucket and storage policies); pgTAP `110`.
- Browser-checked: SVG logo uploaded, shown in Settings and on the label (one page); replace and remove leave no files behind. The test logo was removed afterwards.

## 2026-11-11 — Company logo everywhere; ROPS / FOPS / fire suppression "fitted" tick-boxes
**Done**
- Company logo also on the sidebar organisation badge (customer and provider portals), the pre-start PDF letterhead (beside the company details) and the driver's scanned-equipment screen. PDFs take the logo as raw bytes (react-pdf doesn't render data-URI images in repeating headers).
- Decision (11 Nov 2026, Ahmad): ROPS, FOPS and fire suppression checks follow "fitted" tick-boxes on each piece of equipment rather than its type, so mine-spec vehicles can carry them. Mobile plant starts ticked (no machine loses a check without someone deciding), vehicles unticked; existing equipment set the same way. Migrations `20261111050947 safety_equipment_fitted` (asset columns, class default, `requires_fitted` on template items, `app.prestart_items` filter, safety template version +1) and `20261111051527 safety_equipment_fitted_grants` (the assets table grants writes column by column). pgTAP `120`.
- Equipment form: "Safety equipment fitted" card; equipment page lists what is fitted.
- Browser-checked: ROPS ticked on the trailer → its pre-start shows ROPS but not FOPS; pre-start PDF and driver screen show the logo. Test changes reverted afterwards (trailer unticked, logo removed).

## 2026-11-10 — Session 2 (continued): QR codes, driver profiles and PIN sign-in; checklist v2
**Done**
- Decision O-10 (QR → sign-in → pre-start; codes generated on demand; no anonymous reports).
- Migrations (applied by Claude): `20261110083110 equipment_codes` (Generate / Replace code, revoked on archive, 10-character typed code), `20261110083349 driver_profiles` (D-0001…, setup code 72 h, bcrypt PIN, 5 wrong → 15 min lock, attempts kept even on failure, deactivate suspends the membership; driver logins excluded from the member limit), `20261110090424 mfa_rule_excludes_drivers` (adding a driver had forced the Owner into MFA), `20261110090332 prestart_content_v2` (client's sample Daily Plant Inspection Check List: separate ROPS and FOPS, fire suppression Critical, neutral start, chassis cracks, wheels/tyres/tracks, hitch pin, articulation, signs and reflective tape, spill kit, plant security; templates v2). pgTAP `100`; `070` count updated.
- Web: QR card on the equipment page (Generate QR code, typed code, Print label, Replace code); 100 × 150 mm QR label PDF; Drivers page (add driver with one-time setup code, reset PIN, deactivate, equipment access); driver portal (type a code, scanned-equipment page with Driver PIN / First time / Email login, pre-start, result page with Sign out); the driver portal keeps its own session.
- Browser-checked end to end: QR generated, label downloaded (one page), driver added, first sign-in with setup code and new PIN, 56-item pre-start passed, sign out, wrong PIN refused, PIN sign-in, the owner sees the pre-start under the driver's name. Test data: driver "Test Driver (test)" (D-0001) with access to CAT-ESC-0001, two passed pre-starts.

## 2026-11-10 — Session 2 (continued): pre-start PDF; holds, breakdowns, defect notices, critical alerts
**Done**
- Pre-start PDF on HVEMS letterhead (`/customer/[org]/inspections/[id]/pdf`, react-pdf): logo, company, outcome banner, equipment and readings, faults with notes and photos, full checklist, declaration, footer with page numbers and the records-only notice. "Download PDF" on the record. Rendered and checked.
- Migrations `20261110075018 holds_breakdowns_notices_alerts` and `20261110075608 alerts_auto_acknowledge` (applied by Claude):
  - Holds (Out of service / Needs attention, with a reason); removing an Out-of-service hold leads to Return to service.
  - Breakdowns (anyone who reports defects; Out of service; resolve → Return to service).
  - Regulator defect notices (Major → Out of service; Minor / self-clearing → Needs attention; clearing needs a date and reference).
  - Critical alerts for every Out-of-service event, to Owner and Fleet Managers; Acknowledge on the Alerts page; escalation at 30 minutes (adds Company Admins) and 2 hours (settings `alerts.escalate_*`), run by pg_cron every 5 minutes (extension enabled); alerts acknowledge themselves when their cause is dealt with.
  - pgTAP `090`.
- Web: equipment page panel (Report breakdown, Place hold, Defect notice; remove / mark fixed / clear); Alerts page with critical alerts, escalation badges and Acknowledge; Defects & Safety lists open holds, breakdowns and notices across the fleet.
- Checked: hosted smoke test (rolled back) and in the browser on CAT-ESC-0001 (hold → acknowledged → removed → returned; breakdown → fixed → returned; Minor notice → cleared). The trailer is Active; the test records stay in its history.

## 2026-11-10 — Session 2 (continued): defect triage and two-step clearance
**Done**
- Decision O-09: Owners and Fleet Managers (and Company Admins) hold the clearance powers by role; capability seed + `matrix.ts` updated.
- Migration `20261110071142 defect_triage_clearance` (applied by Claude): defect statuses repaired / dismissed / merged; triage (raise freely; lower with a reason, and a photo for Critical), dismiss, merge (kept defect takes the more serious severity), defer Minor (reason, at most 30 days past due), mark repaired (repairer recorded; company rule "repairers can't clear their own Critical repairs" enforced), return to service (separate step, only when no other Out-of-service cause is open; recorded in `return_to_service_events`). Minor defects get a due date (7 days, setting). pgTAP `080`; `010` updated.
- Web: defect page with Next step (Mark repaired, Triage, Defer, Merge duplicate, Dismiss) and evidence photos; Defects list with Open / Closed tabs, New, Due and Overdue badges; equipment page banner "Repaired: waiting to return to service" with the Return to service dialog.
- Checked: hosted smoke test (rolled back) and in the browser on CAT-ESC-0001: Advisory raised to Critical -> Out of service; marked repaired with a photo -> still Out of service, banner shown; returned to service -> Active. The test defect is now closed as Repaired.

## 2026-11-10 — Session 2 (continued): pre-start inspections (first version)
**Done**
- Migrations `20261110052909 prestart_inspections` and `20261110052952 prestart_fk_indexes` (applied by Claude): standard templates seeded from the P-01 draft (10 templates, 95 items; SoW severities Critical / Minor / Advisory), `inspections`, `inspection_answers`, `inspection_photos` (private `inspection-photos` bucket, org-scoped storage policies), `defects`, `notifications`; RPCs `prestart_checklist`, `submit_prestart`, `mark_notifications_read`. Operator items (fit for work, licence) fail the pre-start without a defect. Critical faults open a condition cause (Out of service); Minor faults Needs attention; Owner and Fleet Managers notified (O-07). Repeat faults don't duplicate open defects. Pre-starts are append-only.
- Web: Pre-start button on the equipment page; pre-start form with the auto-filled header (equipment ID, class, make/model, rego, VIN/serial, site, client, last odometer and hours, operator, date), meter readings, OK / Fault / N/A per item, "Mark rest OK", notes on faults, photos (recommended, compressed, uploaded to private storage), general notes and photos, declaration. Result page with the outcome banner; Inspections list; Defects & Safety list; Alerts page with unread badge on the bell. Equipment page shows open defects and recent pre-starts.
- Checked: hosted smoke test in a rolled-back transaction (trailer: 47 items; critical fault -> fail, Out of service, defect, owner notified; nothing persisted). Browser: a pre-start with an Advisory fault and a photo on CAT-ESC-0001 (kept as test data; the trailer stays Active). pgTAP `070`.

**Not yet (rest of 2B)**
- Defect triage, repair, two-step clearance and return to service (defects stay open until then); alert acknowledgement and escalation; driver PIN sign-in; template editor; Mobile crane class and add-on sections.

## 2026-11-10 — Session 2 (continued): approved corrections, batch 1
**Done**
- Item 11 and decision O-08 (migration `20261110050534 organisation_timezone_contact`): organisation timezone chosen at sign-up and in Settings, used for every date and time members see; contact name, email, phone; unknown timezones refused by the database. pgTAP `060`. Browser-checked: switching to Perth shows meter times two hours earlier; restored to Brisbane. Fixed the timezone select showing the old value after saving.
- HVEMS approved O-01 to O-05 and reconciliation §3 items 2–13. New decisions O-06 (MFA for every user later, as a setting) and O-07 (critical alerts to Owner and Fleet Managers).
- Items 2, 3, 6 (migration `20261110044311 register_corrections`, applied by Claude): Fleet Managers create/edit equipment and clients; import and archive need the new `assets.import_archive` (Owner/Administrator); Viewers see costs; disposal reasons disposed / transferred out / written off / sold / other. pgTAP `050`; test `020` updated. Types regenerated; advisors unchanged.
- Equipment page: a disabled **Pre-start — Coming soon** button. Checklist content is pending decision P-01 (`docs/roadmap.md`, "Pending decisions").

## 2026-11-10 — Session 2 (continued): Super Admin sees all organisations' team and fleet
**Done**
- O-05: read-only access for the Super Admin (Platform Administrator + MFA) to every organisation's equipment, clients, sites, meter readings and condition records; Support Agents unchanged. Applied by Claude through the Supabase connector (first use of the new local permission); recorded as `20261109123912 super_admin_fleet_read`; checked by simulation (MFA: sees all; no MFA: nothing).
- Console: Organisations list shows member and equipment counts; each organisation has Details, Team, Equipment and Clients & Sites tabs. Opening a team or fleet tab writes a `hvems_staff_viewed_records` security event for that organisation.

**Waiting on**
- HVEMS approval of O-05 (privacy change) and a privacy-policy update.

## 2026-11-10 — Session 2 (continued): custom asset classes; either meter unit
**Done**
- Company asset classes (O-03): "+ Add a new class…" in the equipment form for Owner, Company Admin and Fleet Manager; the class is saved for the company and offered again. Super Admin → Asset Classes lists the standard classes and adds new ones for everyone. The database keeps each company's classes private and stops an asset using another company's class.
- Either meter unit (O-04): the meter form offers odometer and hours; a manager can tick "also track…" and the asset switches to both (audited).
- Migration `20261110090000_asset_classes_and_meters`, applied by Ahmad through the SQL editor and verified; types regenerated; the capability drift test now reads every migration. Browser-tested: class created and reused, equipment saved, odometer recorded on an hours machine.

## 2026-11-09 — Session 2 (continued): edit clients/sites; Super Admin organisation management
**Done**
- Edit clients and sites (company portal, `clients.manage` / `sites.manage`); cleared fields are stored as empty; client notes not on the form are left alone. Browser-tested.
- Super Admin: `/admin/organisations/[id]` to edit name, legal name, ABN and timezone, and to de-activate (suspend) or reinstate with a reason (ADM-02, ACC-18). Support Agents can view only (B.5). Banners in the company and provider portals while suspended.
- Migration `platform_organisation_admin` + pgTAP `030`: RPCs `admin_update_organisation`, `admin_set_organisation_suspended` (Platform Administrator + MFA), suspension blocks new equipment, invitations and members; safety functions continue. Dry-run on the hosted project inside a rolled-back transaction: all checks as expected.

- Migration applied by Ahmad through the SQL editor (recorded as `20261109160000 platform_organisation_admin`); verified columns, functions, privileges and triggers; types regenerated; advisors show no new findings.

**Waiting on**
- A Super Admin browser test of the edit and de-activate screens (needs an MFA sign-in).

## 2026-11-09 — Session 2 (continued): five portals
**Done**
- ADR-009: Super Admin console, company portal (with marketplace inside), marketplace (marketplace-only customers), provider portal and driver sign-in, each on its own host with its own session.
- Signed, single-use 60-second portal handoff (`/auth/handoff`), logged in `security_events`; per-portal login, sign-up, onboarding and email links.
- Sign-in now does a full-page navigation after success: the in-action redirect rendered the target before the new session cookie was visible, which showed the login page again.
- Placeholders on the login, sign-up, forgot-password and reset-password fields. Super Admin naming; ABN Lookup dropped (O-01).
- Checked in the browser (Edge): separate sessions per host; handoff works once, and a reused or tampered token is refused; a company org gives 404 on the marketplace host; signing out of one portal keeps the others signed in. Vitest 121/121.

**Waiting on**
- Supabase Auth redirect allow-list entries need a trailing `**` (`http://company.localhost:3000/auth/callback**` etc.); production hosts once the domain is live.
- Production domain names for the five hosts.

## 2026-11-09 — Session 2: console, brand, development specification
**Done**
- Local run documented: `corepack pnpm install`; start with `corepack pnpm --filter @hvems/web dev` (the root scripts call `pnpm` recursively, which fails when pnpm is only available through corepack).
- Test accounts on the hosted project: Platform Administrator `ahmad.khattak@omnificit.com.au`; company "Omnific Developers" owned by `ahmad.khattak@omnificdevelopers.com`. Change the temporary passwords before any real use.
- Admin host: "Administrator Login" title and subtitle; no sign-up option; `/sign-up` redirects to `/login` (`lib/admin-host.ts` shared with `proxy.ts`).
- Console Audit History (`/admin/audit`): every organisation plus platform-level events, filters by organisation and record. RLS checked by simulation: staff with MFA see everything, staff without MFA see nothing, company owner sees only their own company.
- Brand Identity Guidelines v1.0 applied: Montserrat, Charcoal `#444444`, Orange `#CE5502`, type scale utilities (`docs/design/brand.md`).
- Development Specification v2.2 received and reconciled (`docs/requirements/dev-spec-reconciliation.md`); AP-6 resolved.

**Waiting on**
- Approval to implement the spec corrections (reconciliation §3 items 2–8, 10–12) on the hosted project.
- Decision on per-portal sessions and handoff (§3 item 1, D-06) and on the MFA recovery-code approach (item 9).

## 2026-11-09 — Session 1 (continued): hosted database
**Approvals received (Ahmad):** AP-1 apply migrations ✅ · AP-2 hosting (Supabase ap-southeast-2 + Vercel `syd1`) ✅ · AP-3 backups — owned by Ahmad, outside this workstream.

**Done**
- Applied `foundation`, `identity`, `fleet` to project `anvqykllajezwaasguqp`; renamed local migration files to the hosted versions.
- Ran security and performance advisors; added `fk_indexes` migration (tenancy FK indexes) and recorded the accepted findings in `docs/database/schema.md`.
- Hosted smoke test (PG 17), rolled back: 24/24 checks as expected; verified nothing persisted.
- Generated `packages/types/src/database.generated.ts`; added a compile-time drift check (`schema-compat.ts`) between generated enums and the shared types.
- pgTAP 130/130 and Vitest 107/107 re-run with the renamed migrations; typecheck clean.

**AP-5 resolved (Ahmad):** build follows the SoW for F-01–F-12. F-04 no company approval gate; F-06 providers use a customer account under the same login (pointer added to the provider dashboard); F-08 no in-app tickets — the support link now comes from `NEXT_PUBLIC_SUPPORT_URL` and is hidden until HVEMS names its helpdesk (the hard-coded, unverified address was removed).

**Waiting on**
- Auth dashboard settings (Site URL, redirect URLs, leaked-password protection, TOTP).
- AP-4 (connection-fee hold-then-charge design and terms wording) — explained, not yet approved.
- Name of HVEMS's helpdesk product / contact form URL (F-08).

**Next**
- Playwright E2E against the hosted project (CI) → increment 2B Safety.

## 2026-11-09 — Session 1
**Done**
- Repository `ahmadkhattakOD/HVEMS-Web-App` created and pushed (5 commits).
- Read the Client Scope of Work v2.2 in full; Figma analysed (117 frames); Supabase project inspected (Sydney, PG 17, empty, Free plan).
- Monorepo scaffolded; shared packages (domain, permissions, validation, types, api-client, ui, config).
- Migrations: foundation (settings, audit, security events), identity (orgs, memberships, roles/grants/capabilities, invitations, staff, support access, payment-method stub, MFA rule, RPCs), fleet (classes, clients, sites, assets, count history, consent, operator permissions, condition engine, meter readings, archive, import).
- Web app: auth flows, MFA, onboarding, context switcher, Customer/Provider/Admin shells, dashboard, equipment list/detail/create/edit/archive/import, meter readings, clients & sites, team & grants, settings, audit history.
- Tests: pgTAP 130/130, Vitest 107/107, typecheck, lint (0 errors), production build; visual check against Figma.

**Blocked / waiting**
- AP-1 approval to apply migrations to the hosted project.
- Network access to `*.supabase.co` from the dev environment for browser E2E (or run E2E in CI).

**Next**
- Apply migrations → remote pgTAP → advisors → generated types → Auth configuration → Playwright E2E → start 2B.
