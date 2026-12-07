import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { runExport, type ExportJob } from "@/features/exports/run-export";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Builds queued background exports (RPT-05) and removes expired ones. Called by pg_cron +
 * pg_net (app.kick_export_jobs) with the same shared secret as the email dispatch. Each
 * export is built with the requester's own access; the database queues jobs, records
 * results and notifies the requester (who gets an email with the link).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

function authorised(req: NextRequest): boolean {
  const secret = process.env.EMAIL_DISPATCH_SECRET;
  if (!secret || secret.length < 32) return false;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export async function POST(req: NextRequest) {
  if (!authorised(req)) return NextResponse.json({ error: "Not authorised" }, { status: 401 });
  const admin = createSupabaseAdminClient();

  // Expired exports: delete the files, then mark them expired.
  let cleaned = 0;
  const { data: old } = await admin.rpc("claim_export_cleanups", { p_limit: 20 });
  for (const j of (old ?? []) as { id: string; parts: { path: string }[] }[]) {
    const paths = (j.parts ?? []).map((p) => p.path).filter(Boolean);
    const rm = paths.length ? await admin.storage.from("exports").remove(paths) : { error: null };
    if (!rm.error) {
      await admin.rpc("finish_export_cleanup", { p_id: j.id });
      cleaned++;
    }
  }

  // One export per call: a large full export can take minutes.
  const { data, error } = await admin.rpc("claim_export_jobs", { p_limit: 1 });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const jobs = (data ?? []) as ExportJob[];
  const done: { id: string; ok: boolean }[] = [];
  for (const job of jobs) {
    try {
      const r = await runExport(admin, job);
      await admin.rpc("complete_export_job", { p_id: job.id, p_ok: true, p_parts: r.parts, p_rows: r.rows, p_incomplete: r.incomplete, p_error: null });
      done.push({ id: job.id, ok: true });
    } catch (e) {
      const message = e instanceof Error ? e.message : "The export failed";
      console.error("export failed", job.id, message);
      await admin.rpc("complete_export_job", { p_id: job.id, p_ok: false, p_parts: [], p_rows: null, p_incomplete: false, p_error: message });
      done.push({ id: job.id, ok: false });
    }
  }
  return NextResponse.json({ cleaned, exports: done });
}
