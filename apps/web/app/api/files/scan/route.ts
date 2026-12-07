import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { scannerFromEnv } from "@/features/files/scanner";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * Scans new uploads for malware (DOC-02). Called by pg_cron + pg_net (app.kick_file_scan)
 * with the same shared secret as the email dispatch. The database queues the files
 * (claim_file_scans) and records results (complete_file_scan, which notifies and
 * writes the security event); this route only fetches each file, scans it and, when
 * infected, moves it to the private quarantine bucket so it can't be downloaded.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorised(req: NextRequest): boolean {
  const secret = process.env.EMAIL_DISPATCH_SECRET;
  if (!secret || secret.length < 32) return false;
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

type Claimed = { id: string; bucket_id: string; object_name: string; size_bytes: number | null; attempts: number };

export async function POST(req: NextRequest) {
  if (!authorised(req)) return NextResponse.json({ error: "Not authorised" }, { status: 401 });
  const scanner = scannerFromEnv();
  // No scanner configured: leave the queue alone (files stay available; nothing is lost).
  if (!scanner) return NextResponse.json({ skipped: "No malware scanner is configured (MALWARE_SCANNER)." });

  const db = createSupabaseAdminClient();
  const started = Date.now();
  const { data, error } = await db.rpc("claim_file_scans", { p_limit: 10 });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const files = (data ?? []) as Claimed[];
  const results: Record<string, number> = { clean: 0, infected: 0, failed: 0, missing: 0, deferred: 0 };
  const complete = (id: string, status: string, signature?: string | null, err?: string | null) =>
    db.rpc("complete_file_scan", { p_id: id, p_status: status, p_engine: scanner.engine, p_signature: signature ?? null, p_error: err ?? null });

  for (const f of files) {
    // Leave time to finish cleanly; anything not started goes back in the queue.
    if (Date.now() - started > 45_000) {
      await complete(f.id, "pending");
      results.deferred!++;
      continue;
    }
    const dl = await db.storage.from(f.bucket_id).download(f.object_name);
    if (dl.error || !dl.data) {
      const gone = /not found|does not exist|404/i.test(dl.error?.message ?? "");
      await complete(f.id, gone ? "missing" : "failed", null, dl.error?.message ?? "Download failed");
      results[gone ? "missing" : "failed"]!++;
      continue;
    }
    const bytes = new Uint8Array(await dl.data.arrayBuffer());
    const r = await scanner.scan(bytes, f.object_name.split("/").pop() ?? "file");
    if (r.status === "clean") {
      await complete(f.id, "clean");
      results.clean!++;
    } else if (r.status === "infected") {
      // Quarantine first (service role only), then remove the original so nobody can download it.
      const q = await db.storage
        .from("quarantine")
        .upload(`${f.bucket_id}/${f.object_name}`, bytes, { upsert: true, contentType: "application/octet-stream" });
      if (q.error) console.error("quarantine copy failed", f.id, q.error.message);
      const rm = await db.storage.from(f.bucket_id).remove([f.object_name]);
      if (rm.error) console.error("removing infected file failed", f.id, rm.error.message);
      await complete(f.id, "infected", r.signature);
      results.infected!++;
    } else {
      await complete(f.id, "failed", null, r.error);
      results.failed!++;
    }
  }
  return NextResponse.json({ scanned: files.length, ...results });
}
