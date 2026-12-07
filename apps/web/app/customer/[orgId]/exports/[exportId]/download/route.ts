import { exportDownloadResponse } from "@/features/exports/download";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ orgId: string; exportId: string }> }) {
  const { orgId, exportId } = await params;
  return exportDownloadResponse(request, orgId, exportId);
}
