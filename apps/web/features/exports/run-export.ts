import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { strToU8, zipSync } from "fflate";
import { BACKGROUND_ROW_LIMIT, getMyCapabilities, getOrganisation, logReportExport, type HvemsClient } from "@hvems/api-client";
import { formatDateTimeAU, toCsv } from "@hvems/domain";
import { buildReport, parseReportFilters } from "@/features/reports/build";
import { reportByKey } from "@/features/reports/catalogue";
import { buildFullExportParts } from "@/features/reports/full-export";
import { publicEnv } from "@/lib/env";

export type ExportJob = {
  id: string;
  organisation_id: string;
  requested_by: string;
  kind: "full_export" | "report";
  report_key: string | null;
  filters: Record<string, string>;
};
export type ExportPart = { path: string; bytes: number; label: string };

/**
 * A database session as the person who asked (RLS applies exactly as for them), made the
 * same way as a portal handoff: a single-use magic-link token redeemed on the server. No
 * email is sent. The session is signed out (this session only) when the export is done.
 */
async function sessionAs(admin: SupabaseClient, userId: string): Promise<SupabaseClient> {
  const { data: u, error } = await admin.auth.admin.getUserById(userId);
  if (error || !u.user?.email) throw new Error("The person who asked for this export no longer has an account");
  const { data: link, error: le } = await admin.auth.admin.generateLink({ type: "magiclink", email: u.user.email });
  if (le || !link.properties?.hashed_token || link.user?.id !== userId) throw new Error("Couldn't start a session for the export");
  const db = createClient(publicEnv.NEXT_PUBLIC_SUPABASE_URL, publicEnv.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: s, error: ve } = await db.auth.verifyOtp({ type: "email", token_hash: link.properties.hashed_token });
  if (ve || s.user?.id !== userId) throw new Error("Couldn't start a session for the export");
  return db;
}

const fileSafe = (s: string) => s.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "export";

/** Builds one export job and stores its parts in the private 'exports' bucket. */
export async function runExport(admin: SupabaseClient, job: ExportJob): Promise<{ parts: ExportPart[]; rows: number; incomplete: boolean }> {
  const userDb = await sessionAs(admin, job.requested_by);
  const db = userDb as unknown as HvemsClient;
  try {
    const org = await getOrganisation(db, job.organisation_id);
    const tz = (org as { timezone?: string }).timezone || "Australia/Brisbane";
    const { data: me } = await userDb.auth.getUser();
    const who = (me.user?.user_metadata?.full_name as string | undefined) || me.user?.email || "";
    const day = new Date().toISOString().slice(0, 10);
    // Capabilities as they are now (a role may have changed since the export was asked for).
    const caps = new Set(await getMyCapabilities(db, job.organisation_id));
    const stored: { path: string; bytes: number }[] = [];
    const save = async (zip: Uint8Array, name: string) => {
      const path = `${job.organisation_id}/${job.id}/${name}`;
      const up = await admin.storage.from("exports").upload(path, zip, { contentType: "application/zip", upsert: true });
      if (up.error) throw new Error(`Couldn't store the export: ${up.error.message}`);
      stored.push({ path, bytes: zip.length });
    };

    if (job.kind === "full_export") {
      if (!caps.has("data.full_export")) throw new Error("You no longer have access to the full export");
      const base = `hvems-${fileSafe(org.name)}-export-${day}`;
      const r = await buildFullExportParts(
        db,
        job.organisation_id,
        { company: org.name, generated: `Generated ${formatDateTimeAU(new Date(), tz)} for ${who}`, includeAudit: caps.has("audit.view") },
        BACKGROUND_ROW_LIMIT,
        (zip, i) => save(zip, `${base}-part-${i}.zip`),
      );
      await logReportExport(db, job.organisation_id, "full-export", r.rows, { background: "yes" });
      return { parts: stored.map((s, i) => ({ ...s, label: `Part ${i + 1} of ${stored.length}` })), rows: r.rows, incomplete: r.incomplete };
    }

    const def = job.report_key ? reportByKey(job.report_key) : undefined;
    if (!def || def.unavailable) throw new Error("This report isn't available");
    const seesCosts = caps.has("assets.costs.view");
    if (!caps.has("reports.export") || (def.costs && !seesCosts) || (def.billing && !caps.has("org.billing.view"))) throw new Error("You no longer have access to this report");
    const f = parseReportFilters(job.filters ?? {});
    const built = await buildReport(db, def.key, job.organisation_id, tz, f, { seesCosts, rowLimit: BACKGROUND_ROW_LIMIT });
    const name = `hvems-${def.key}-${day}`;
    await save(zipSync({ [`${name}.csv`]: strToU8("﻿" + toCsv([built.columns, ...built.rows])) }, { level: 6 }), `${name}.zip`);
    await logReportExport(
      db,
      job.organisation_id,
      def.key,
      built.rows.length,
      Object.fromEntries([...Object.entries(f).filter(([, v]) => v), ["background", "yes"]]),
    );
    return { parts: stored.map((s) => ({ ...s, label: `${def.title} (CSV in a zip)` })), rows: built.rows.length, incomplete: built.truncated };
  } finally {
    await userDb.auth.signOut({ scope: "local" }).catch(() => undefined);
  }
}
