import type { Metadata } from "next";
import { ExportsListScreen } from "@/features/exports/screens";

export const metadata: Metadata = { title: "Your exports" };

export default async function ExportsPage({ params }: { params: Promise<{ orgId: string }> }) {
  const { orgId } = await params;
  return <ExportsListScreen orgId={orgId} base={`/provider/${orgId}`} />;
}
