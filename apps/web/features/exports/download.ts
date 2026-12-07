import "server-only";
import { NextResponse } from "next/server";
import { getMyExport } from "@hvems/api-client";
import { loadOrgContext } from "@/lib/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Downloads one part of a background export. The export is read with the person's own
 * session (RLS: only the requester sees it), then a 5-minute link to the private file is
 * made with the service key. Nothing else can read the exports bucket.
 */
export async function exportDownloadResponse(request: Request, orgId: string, exportId: string): Promise<Response> {
  await loadOrgContext(orgId);
  const db = await createSupabaseServerClient();
  const j = await getMyExport(db, exportId);
  const part = Number(new URL(request.url).searchParams.get("part") ?? 0);
  const p = j && j.organisation_id === orgId && j.status === "ready" && j.expires_at && new Date(j.expires_at).getTime() > Date.now() ? j.parts[part] : undefined;
  if (!p) return new NextResponse("This export isn't available.", { status: 404 });
  const { data, error } = await createSupabaseAdminClient().storage.from("exports").createSignedUrl(p.path, 300, { download: p.path.split("/").pop() });
  if (error || !data?.signedUrl) return new NextResponse("The download couldn't be started. Try again.", { status: 500 });
  return NextResponse.redirect(data.signedUrl, { headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
