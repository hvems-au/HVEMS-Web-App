import "server-only";
import { notFound, redirect } from "next/navigation";
import { getEngagementDetails, type EngagementDetails } from "@hvems/api-client";
import { PageHeader } from "@/components/shell/page";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { CompletionForm } from "./completion-form";

/** "Mark as complete": the provider's completion report on its own page (MKT-14). */
export async function CompletionScreen({ engagementId, base }: { engagementId: string; base: string }) {
  const db = await createSupabaseServerClient();
  const d: EngagementDetails | null = await getEngagementDetails(db, engagementId).catch(() => null);
  if (!d || d.side !== "provider") notFound();
  const e = d.engagement;
  const back = `${base}/engagements/${e.id}`;
  // Only while the work is under way, or when the customer asked for a correction.
  if (!["confirmed", "on_my_way", "on_site", "correction_requested"].includes(e.status)) redirect(back);
  const correcting = e.status === "correction_requested";
  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader
        title={correcting ? "Update the completion report" : "Mark as complete"}
        description={`${d.job.title} · Engagement ${e.number} · ${d.poster.name}`}
        breadcrumb={{ label: `Engagement ${e.number}`, href: back }}
      />
      <CompletionForm
        engagementId={e.id}
        providerId={e.provider_id}
        backHref={back}
        correction={correcting ? e.correction_reason : null}
        initial={{
          outcome: e.completion_outcome === "partial" ? "partial" : "complete",
          notes: e.completion_notes ?? "",
          parts: e.parts_used ?? "",
          remaining: e.remaining_issues ?? "",
          recommendations: e.recommendations ?? "",
        }}
      />
    </div>
  );
}
