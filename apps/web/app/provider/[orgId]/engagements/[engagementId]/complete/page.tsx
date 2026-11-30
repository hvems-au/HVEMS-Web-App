import type { Metadata } from "next";
import { CompletionScreen } from "@/features/marketplace/completion-screen";
import { loadOrgContext } from "@/lib/session";

export const metadata: Metadata = { title: "Mark as complete" };

export default async function ProviderCompletionPage({ params }: { params: Promise<{ orgId: string; engagementId: string }> }) {
  const { orgId, engagementId } = await params;
  await loadOrgContext(orgId, ["provider"]);
  return <CompletionScreen engagementId={engagementId} base={`/provider/${orgId}`} />;
}
