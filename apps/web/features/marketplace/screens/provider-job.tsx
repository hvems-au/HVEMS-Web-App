import "server-only";
import { notFound, redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import Link from "next/link";
import { getJobForProvider, getMyProposal, getPersonNames, listEngagements, listMarketplaceMessages, signMarketplaceFiles, type PublicJob } from "@hvems/api-client";
import { formatDateTimeAU } from "@hvems/domain";
import { can } from "@hvems/permissions";
import { PageHeader } from "@/components/shell/page";
import { Badge, Card, CardBody, CardHeader } from "@/components/ui/primitives";
import { AttachmentGallery } from "@/features/marketplace/attachment-gallery";
import { JobSummary } from "@/features/marketplace/job-summary";
import { PROPOSAL_STATUS, availabilityText, priceText } from "@/features/marketplace/labels";
import { MessageThread } from "@/features/marketplace/message-thread";
import { SaveJobButton, WithdrawProposalButton } from "@/features/marketplace/provider-controls";
import { ProposalForm } from "@/features/marketplace/proposal-form";
import { ProviderPendingFee } from "@/features/marketplace/fee-controls";
import { aud } from "@/features/marketplace/labels";
import { loadOrgContext } from "@/lib/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** A job as a provider sees it: public details, private questions, and the provider's proposal (MKT-04/08/09). */
export async function ProviderJobScreen({ orgId, jobId, portal }: { orgId: string; jobId: string; portal: "provider" | "company" }) {
  const ctx = await loadOrgContext(orgId, portal === "provider" ? ["provider"] : ["company"]);
  const portalBase = portal === "provider" ? `/provider/${orgId}` : `/customer/${orgId}`;
  if (!can(ctx.capabilities, "provider.jobs.browse")) notFound();
  const canPropose = can(ctx.capabilities, "provider.proposals.manage");
  const db = await createSupabaseServerClient();
  const job: PublicJob | null = await getJobForProvider(db, orgId, jobId).catch(() => null);
  if (!job) notFound();
  const [mine, messages, links, validity, engagements, pendingFee] = await Promise.all([
    getMyProposal(db, orgId, jobId),
    listMarketplaceMessages(db, jobId, orgId),
    signMarketplaceFiles(
      db,
      job.files.map((f) => f.path),
    ),
    db.from("platform_settings").select("key, value").in("key", ["marketplace.proposal_validity_default_hours", "marketplace.urgent_proposal_validity_default_minutes"]),
    listEngagements(db, { providerId: orgId, jobId }),
    // An acceptance waiting on this provider's connection fee (ADR-006).
    db
      .from("connection_fee_attempts" as never)
      .select("id, provider_fee_cents, pending_until, last_error")
      .eq("provider_id" as never, orgId as never)
      .eq("job_id" as never, jobId as never)
      .eq("state" as never, "pending_provider" as never)
      .maybeSingle()
      .then((r) => r.data as unknown as { id: string; provider_fee_cents: number; pending_until: string; last_error: string | null } | null),
  ]);
  const setting = (k: string, d: number) => Number(validity.data?.find((r) => r.key === k)?.value ?? d) || d;
  const validityDefault = job.urgency === "urgent" ? setting("marketplace.urgent_proposal_validity_default_minutes", 60) : setting("marketplace.proposal_validity_default_hours", 72) * 60;
  // Once this provider is engaged, the engagement is where the work, address and messages are.
  const live = engagements.find((e) => e.status !== "cancelled");
  if (live) redirect(`${portalBase}/engagements/${live.id}`);
  const names = await getPersonNames(db, [...new Set(messages.filter((m) => m.from_provider).map((m) => m.sender_id))]);
  const open = job.status === "open";
  const current = mine?.versions[0] ?? null;
  const editable = !mine || ["active", "withdrawn", "expired"].includes(mine.status);
  const status = mine ? PROPOSAL_STATUS[mine.status] : null;
  // Photos on this provider's proposal versions and in the thread.
  const replyLinks = Object.fromEntries(
    await signMarketplaceFiles(db, [...new Set([...(mine?.versions ?? []).flatMap((v) => v.file_paths ?? []), ...messages.flatMap((m) => m.file_paths ?? [])])]),
  );

  return (
    <>
      <PageHeader
        title={job.title}
        description={`Job ${job.number}`}
        breadcrumb={{ label: portal === "provider" ? "Browse jobs" : "Find work", href: `${portalBase}/jobs` }}
        actions={open ? <SaveJobButton providerId={orgId} jobId={job.id} saved={!!job.saved} /> : null}
      />
      {pendingFee ? (
        <ProviderPendingFee
          portalBase={portalBase}
          attemptId={pendingFee.id}
          feeText={aud(pendingFee.provider_fee_cents)}
          pendingUntil={pendingFee.pending_until}
          lastError={pendingFee.last_error}
          canPay={can(ctx.capabilities, "org.billing.manage") || can(ctx.capabilities, "provider.engagements.manage")}
        />
      ) : null}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
        <div className="flex flex-col gap-5 xl:col-span-2">
          <Card>
            <CardBody>
              <JobSummary job={job} fileLinks={links} />
            </CardBody>
          </Card>
          <Card>
            <CardHeader title={mine ? "Your proposal" : "Submit a proposal"} action={status ? <Badge tone={status.tone}>{status.label}</Badge> : null} />
            <CardBody className="flex flex-col gap-4 pt-0">
              {engagements[0] ? (
                <p className="rounded-[10px] border border-brand/40 bg-brand-soft p-3 text-[14px] text-brand-ink">
                  Accepted.{" "}
                  <Link href={`${portalBase}/engagements/${engagements[0]!.id}`} className="font-semibold underline">
                    Open engagement {engagements[0]!.number}
                  </Link>{" "}
                  for the address, site safety and the customer&apos;s contacts.
                </p>
              ) : null}
              {current ? (
                <div className="rounded-[10px] border border-stroke p-3.5 text-[14px]">
                  <p className="font-semibold text-ink">{priceText(current)}</p>
                  <p className="text-ink-muted">
                    {availabilityText(current)} · valid until {formatDateTimeAU(new Date(mine!.valid_until), ctx.timezone)} · version {current.version}
                  </p>
                  {current.file_paths?.length ? <AttachmentGallery files={current.file_paths.map((path) => ({ path }))} links={replyLinks} size="sm" className="mt-2" /> : null}
                  {mine && mine.status === "active" && canPropose ? (
                    <div className="mt-2">
                      <WithdrawProposalButton providerId={orgId} proposalId={mine.id} />
                    </div>
                  ) : null}
                </div>
              ) : null}
              {job.block ? (
                <p className="flex items-start gap-2 rounded-[10px] border border-warn-line bg-warn-soft p-3 text-[14px] text-warn-ink">
                  <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {job.block}. You can view jobs and ask questions, but not propose.
                </p>
              ) : !open ? (
                <p className="text-[14px] text-ink-muted">This job is no longer taking proposals.</p>
              ) : !canPropose ? (
                <p className="text-[14px] text-ink-muted">Ask your Provider Owner or Manager to propose.</p>
              ) : editable ? (
                <ProposalForm providerId={orgId} jobId={job.id} urgent={job.urgency === "urgent"} feeCents={job.fee_cents} defaults={current} validityDefaultMinutes={validityDefault} fileLinks={replyLinks} />
              ) : null}
              {mine && mine.versions.length > 1 ? (
                <details className="text-[13.5px]">
                  <summary className="cursor-pointer text-ink-muted">Earlier versions ({mine.versions.length - 1})</summary>
                  <ul className="mt-2 flex flex-col gap-1.5">
                    {mine.versions.slice(1).map((v) => (
                      <li key={v.id} className="text-ink-muted">
                        v{v.version}: {priceText(v)} · {availabilityText(v)} · {formatDateTimeAU(new Date(v.created_at), ctx.timezone)}
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </CardBody>
          </Card>
        </div>
        <Card className="self-start">
          <CardHeader title="Questions" description="Private between you and the customer" />
          <CardBody className="pt-0">
            <MessageThread
              jobId={job.id}
              providerId={orgId}
              portalPath={portalBase}
              canSend={open}
              uploadOrgId={orgId}
              fileLinks={replyLinks}
              messages={messages.map((m) => ({
                id: m.id,
                mine: m.from_provider,
                who: m.from_provider ? (names.get(m.sender_id) ?? "Your team") : job.poster,
                body: m.body,
                when: formatDateTimeAU(new Date(m.created_at), ctx.timezone),
                masked: m.masked,
                clarification: m.is_clarification,
                files: m.file_paths ?? [],
              }))}
            />
          </CardBody>
        </Card>
      </div>
    </>
  );
}
