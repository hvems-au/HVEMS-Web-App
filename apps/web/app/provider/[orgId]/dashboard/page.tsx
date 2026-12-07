import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, Briefcase, CheckCircle2, ChevronRight, Circle, FileText, Handshake } from "lucide-react";
import { browseMarketplaceJobs, getEngagementDetails, getOrganisation, getProviderProfile, listEngagements, listMembers, listMyProposals } from "@hvems/api-client";
import { formatAbn, formatDateTimeAU } from "@hvems/domain";
import { can } from "@hvems/permissions";
import { PageHeader, StatCard } from "@/components/shell/page";
import { Badge, Card, CardBody, CardHeader, EmptyState } from "@/components/ui/primitives";
import { ENGAGEMENT_STATUS, VERIFICATION_STATUS } from "@/features/marketplace/labels";
import { loadOrgContext } from "@/lib/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Provider dashboard" };

/** Work under way, from accepted to completed (the customer still has to confirm "completed"). */
const LIVE = ["confirmed", "on_my_way", "on_site", "correction_requested", "no_show_reported"];
const stillValid = (iso: string) => new Date(iso).getTime() > Date.now();

/** Provider dashboard: work in progress, proposals waiting, matching jobs, and setup still to do. */
export default async function ProviderDashboard({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  const ctx = await loadOrgContext(orgId, ["provider"]);
  const db = await createSupabaseServerClient();
  const seesBilling = can(ctx.capabilities, "org.billing.view");
  const [org, members, profile, jobs, engagements, proposals, cards] = await Promise.all([
    getOrganisation(db, orgId),
    listMembers(db, orgId).catch(() => []),
    getProviderProfile(db, orgId).catch(() => null),
    can(ctx.capabilities, "provider.jobs.browse") ? browseMarketplaceJobs(db, orgId).catch(() => []) : Promise.resolve([]),
    listEngagements(db, { providerId: orgId }).catch(() => []),
    can(ctx.capabilities, "provider.jobs.browse") ? listMyProposals(db, orgId).catch(() => []) : Promise.resolve([]),
    seesBilling
      ? db.from("payment_methods").select("stripe_payment_method_id", { count: "exact", head: true }).eq("organisation_id", orgId).is("detached_at", null).then((r) => r.count ?? 0)
      : Promise.resolve(null),
  ]);
  const base = `/provider/${orgId}`;
  const vs = VERIFICATION_STATUS[profile?.status ?? "draft"];
  const verified = profile?.status === "verified";
  const live = engagements.filter((e) => LIVE.includes(e.status));
  // Providers can't read the jobs table: the job's public details come with each engagement (only the ones shown).
  await Promise.all(
    live.slice(0, 6).map(async (e) => {
      const d = await getEngagementDetails(db, e.id).catch(() => null);
      if (d) e.job = { title: d.job.title, number: d.job.number, urgency: d.job.urgency, suburb: d.job.suburb };
    }),
  );
  const toConfirm = engagements.filter((e) => e.status === "completed").length;
  const waiting = proposals.filter((p) => p.status === "active" && stillValid(p.valid_until)).length;
  const open = jobs.filter((j) => j.status === "open");
  const matching = open.filter((j) => j.matches).length;
  const when = (iso: string | null) => (iso ? formatDateTimeAU(new Date(iso), ctx.timezone) : null);

  // Setup steps, ticked from the real state; the card disappears once everything is done.
  const steps = [
    { done: verified, label: "Get verified", body: "Your services and area, public liability insurance and any licences. HVEMS checks your ABN by hand.", href: `${base}/verification` },
    ...(cards !== null
      ? [{ done: cards > 0, label: "Save a card for connection fees", body: "$29 standard or $49 urgent for each accepted job, charged only when a customer accepts your proposal.", href: `${base}/billing` }]
      : []),
    { done: members.length > 1, label: "Add your team (optional)", body: "Provider Managers find jobs and send proposals; Provider Technicians do the work.", href: `${base}/team` },
  ];
  const setupLeft = steps.some((s) => !s.done && !s.label.includes("optional"));

  return (
    <>
      <PageHeader title="Dashboard" description={`${org.name}${org.abn ? ` · ABN ${formatAbn(org.abn)}` : ""}`} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Work in progress" value={live.length} sub={toConfirm ? `${toConfirm} waiting for the customer to confirm` : "Accepted engagements"} icon={<Handshake />} href={`${base}/engagements`} />
        <StatCard label="Proposals waiting" value={waiting} sub="Sent, still open for the customer" icon={<FileText />} href={`${base}/proposals`} />
        <StatCard label="Jobs for you" value={matching} sub={`${open.length} open in the marketplace`} icon={<Briefcase />} href={`${base}/jobs?view=matching`} />
        <StatCard label="Verification" value={vs.label} sub={verified ? "Badges show on your proposals" : "Needed before you can propose"} icon={<BadgeCheck />} tone={verified ? "green" : "amber"} href={`${base}/verification`} />
      </div>

      {setupLeft ? (
        <Card className="mt-5">
          <CardHeader title="Getting ready to quote" description="Finish these to start sending proposals." />
          <CardBody className="flex flex-col gap-2 pt-0">
            {steps.map((s) => (
              <Link
                key={s.label}
                href={s.href}
                className={cn("flex items-start gap-3 rounded-[10px] border px-4 py-3 transition-colors hover:border-brand", s.done ? "border-stroke bg-surface-muted" : "border-stroke")}
              >
                {s.done ? <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-ok-ink" aria-label="Done" /> : <Circle className="mt-0.5 size-5 shrink-0 text-ink-subtle" aria-label="To do" />}
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-[14.5px] font-semibold", s.done ? "text-ink-muted line-through" : "text-ink")}>{s.label}</span>
                  {s.done ? null : <span className="block text-[13px] text-ink-muted">{s.body}</span>}
                </span>
                {s.done ? null : <ChevronRight className="mt-0.5 size-4 shrink-0 text-ink-subtle" aria-hidden />}
              </Link>
            ))}
            <p className="mt-1 text-[12.5px] text-ink-subtle">Founding providers verified before public launch, or within 90 days after it, pay no subscription for their first three months.</p>
          </CardBody>
        </Card>
      ) : null}

      <Card className="mt-5">
        <CardHeader title="Work in progress" action={live.length ? <Link href={`${base}/engagements`} className="text-[13.5px] font-semibold text-link hover:underline">All engagements</Link> : undefined} />
        {live.length === 0 ? (
          <EmptyState title="Nothing under way">
            {verified ? (
              <>
                Accepted proposals appear here.{" "}
                <Link href={`${base}/jobs?view=matching`} className="font-semibold text-link hover:underline">
                  Find jobs that match your services
                </Link>
              </>
            ) : (
              "Once you're verified and a customer accepts your proposal, the job appears here."
            )}
          </EmptyState>
        ) : (
          <ul className="divide-y divide-stroke">
            {live.slice(0, 6).map((e) => {
              const st = ENGAGEMENT_STATUS[e.status] ?? { label: e.status, tone: "grey" as const };
              return (
                <li key={e.id} className="relative flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 hover:bg-surface-hover">
                  <div className="min-w-0">
                    <Link href={`${base}/engagements/${e.id}`} className="text-[14.5px] font-semibold text-ink after:absolute after:inset-0 hover:text-link">
                      {e.job?.title ?? `Engagement ${e.number}`}
                    </Link>
                    <p className="text-[13px] text-ink-muted">
                      Engagement {e.number}
                      {e.job?.suburb ? ` · ${e.job.suburb}` : ""}
                      {e.scheduled_start ? ` · starts ${when(e.scheduled_start)}` : ""}
                    </p>
                  </div>
                  <span className="flex items-center gap-1.5">
                    {e.job?.urgency === "urgent" ? <Badge tone="red">Urgent</Badge> : null}
                    <Badge tone={st.tone}>{st.label}</Badge>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {!ctx.contexts.some((c) => c.kind === "marketplace_customer") ? (
        <Card className="mt-5">
          <CardHeader title="Need work done on your own equipment?" />
          <CardBody className="pt-0">
            <p className="text-[14px] text-ink-muted">
              Provider accounts quote for jobs; they don&apos;t post them. To post a job, open a marketplace customer account with the same login, then use the
              Marketplace | Provider switch at the top. Each keeps its own records.
            </p>
            <Link href="/onboarding" className="mt-3 inline-block text-[14px] font-semibold text-link hover:underline">
              Open a customer account
            </Link>
          </CardBody>
        </Card>
      ) : null}
    </>
  );
}
