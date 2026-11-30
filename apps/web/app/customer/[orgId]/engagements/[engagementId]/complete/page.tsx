import type { Metadata } from "next";
import { CompletionScreen } from "@/features/marketplace/completion-screen";
import { loadOrgContext } from "@/lib/session";

export const metadata: Metadata = { title: "Mark as complete" };

/** A company working as a provider completes its engagement here (O-13). */
export default async function CompanyCompletionPage({ params }: { params: Promise<{ orgId: string; engagementId: string }> }) {
  const { orgId, engagementId } = await params;
  await loadOrgContext(orgId, ["company"]);
  return <CompletionScreen engagementId={engagementId} base={`/customer/${orgId}`} />;
}
