import type { Metadata } from "next";
import { ExportScreen } from "@/features/exports/screens";

export const metadata: Metadata = { title: "Export" };

export default async function ExportPage({ params }: { params: Promise<{ orgId: string; exportId: string }> }) {
  const { orgId, exportId } = await params;
  return <ExportScreen orgId={orgId} exportId={exportId} base={`/customer/${orgId}`} />;
}
