import "server-only";
import { strToU8, zipSync, type Zippable } from "fflate";
import { REPORT_ROW_LIMIT, reportRows, type HvemsClient } from "@hvems/api-client";
import { toCsv } from "@hvems/domain";

/** Every type of company record, one CSV each (SoW 3.8 full export). Read under the person's own permissions. */
const TABLES: { table: string; file: string; order?: string }[] = [
  { table: "assets", file: "equipment" },
  { table: "clients", file: "clients" },
  { table: "sites", file: "sites" },
  { table: "asset_operator_permissions", file: "operator-permissions" },
  { table: "meter_readings", file: "odometer-and-hour-meter-readings" },
  { table: "asset_condition_history", file: "condition-history" },
  { table: "inspections", file: "pre-start-inspections" },
  { table: "inspection_answers", file: "pre-start-answers" },
  { table: "inspection_photos", file: "pre-start-photos" },
  { table: "missed_prestarts", file: "missed-pre-starts" },
  { table: "defects", file: "defects" },
  { table: "holds", file: "holds" },
  { table: "breakdowns", file: "breakdowns" },
  { table: "regulator_notices", file: "regulator-notices" },
  { table: "return_to_service_events", file: "return-to-service" },
  { table: "service_plans", file: "service-plans" },
  { table: "service_plan_due_history", file: "service-due-history" },
  { table: "work_orders", file: "work-orders" },
  { table: "work_order_reports", file: "work-order-reports" },
  { table: "work_order_files", file: "work-order-files" },
  { table: "suppliers", file: "suppliers" },
  { table: "parts_catalogue", file: "parts-catalogue" },
  { table: "parts_requests", file: "parts-requests" },
  { table: "parts_request_lines", file: "parts-request-lines" },
  { table: "parts_receipts", file: "parts-receipts" },
  { table: "parts_usage", file: "parts-usage" },
  { table: "fuel_records", file: "fuel-records" },
  { table: "cost_lines", file: "cost-lines" },
  { table: "documents", file: "documents" },
  { table: "workforce_profiles", file: "technician-profiles", order: "user_id" },
  { table: "workforce_qualifications", file: "technician-qualifications" },
  { table: "workforce_leave", file: "technician-leave" },
  { table: "driver_profiles", file: "operator-profiles" },
  { table: "driver_credentials", file: "operator-credentials" },
  { table: "marketplace_jobs", file: "marketplace-jobs" },
  { table: "marketplace_job_files", file: "marketplace-job-files" },
  { table: "marketplace_engagements", file: "marketplace-engagements" },
];

/** One direct download carries up to 150 MB of stored files. */
export const FILE_BUDGET_BYTES = 150 * 1024 * 1024;
/** A background export (RPT-05) carries up to 2 GB of stored files, in parts. */
export const BACKGROUND_FILE_BUDGET_BYTES = 2048 * 1024 * 1024;
/** Each stored part stays under the Supabase Free plan's 50 MB file limit. */
export const PART_BYTES = 45 * 1024 * 1024;

function objectsToCsv(rows: Record<string, unknown>[]): string {
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))];
  return toCsv([
    cols,
    ...rows.map((r) =>
      cols.map((c) => {
        const v = r[c];
        if (v === null || v === undefined) return null;
        if (typeof v === "number") return v;
        if (typeof v === "object") return JSON.stringify(v);
        return String(v);
      }),
    ),
  ]);
}

type Info = { company: string; generated: string; includeAudit: boolean };
type Manifest = (string | number | null)[][];

/** The records as CSVs, plus the list of stored files they refer to. */
async function collectRecords(db: HvemsClient, orgId: string, info: Info, rowLimit: number) {
  const csvs: Zippable = {};
  const notes: string[] = [];
  let total = 0;
  let incomplete = false;
  const results = await Promise.all(
    TABLES.map(async (t) => {
      try {
        return { t, rows: await reportRows<Record<string, unknown>>(db, t.table, "*", orgId, { order: t.order ?? "id", limit: rowLimit }) };
      } catch {
        return { t, rows: null };
      }
    }),
  );
  const manifest: Manifest = [["Record type", "File", "Storage bucket", "Path", "Included"]];
  for (const { t, rows } of results) {
    if (rows === null) {
      notes.push(`- ${t.file}: not included (your role can't read these records).`);
      continue;
    }
    total += rows.length;
    csvs[`${t.file}.csv`] = strToU8("﻿" + objectsToCsv(rows));
    if (rows.length >= rowLimit) {
      incomplete = true;
      notes.push(`- ${t.file}: first ${rowLimit.toLocaleString("en-AU")} rows only.`);
    }
    for (const r of rows) {
      const add = (bucket: string, p: unknown) => typeof p === "string" && p && manifest.push([t.file, String(r.file_name ?? r.title ?? ""), bucket, p, null]);
      if (t.table === "documents") add("documents", r.path);
      if (t.table === "work_order_files") add("work-order-files", r.path);
      if (t.table === "inspection_photos") add("inspection-photos", r.storage_path);
      if (t.table === "marketplace_job_files") add("marketplace-files", r.path);
      if (t.table === "marketplace_engagements" && Array.isArray(r.completion_paths)) for (const p of r.completion_paths as unknown[]) add("marketplace-files", p);
      for (const k of ["evidence_paths", "receipt_paths", "photo_paths"]) if (Array.isArray(r[k])) for (const p of r[k] as unknown[]) add("inspection-photos", p);
    }
  }
  if (info.includeAudit) {
    try {
      const audit = await reportRows<Record<string, unknown>>(db, "audit_events", "*", orgId, { order: "occurred_at", limit: rowLimit });
      total += audit.length;
      csvs["audit-history.csv"] = strToU8("﻿" + objectsToCsv(audit));
      if (audit.length >= rowLimit) {
        incomplete = true;
        notes.push(`- audit-history: latest ${rowLimit.toLocaleString("en-AU")} events only (use Audit History to export by date).`);
      }
    } catch {
      notes.push("- audit-history: not included.");
    }
  }
  return { csvs, manifest, notes, total, incomplete };
}

function readme(info: Info, lines: string[], notes: string[]): Uint8Array {
  return strToU8(
    [
      `HVEMS full export for ${info.company}`,
      info.generated,
      "",
      "One CSV per type of record. Dates and times are in UTC (ISO 8601); amounts ending _cents are whole cents (AUD).",
      ...lines,
      ...(notes.length ? ["", "Notes:", ...notes] : []),
      "",
    ].join("\r\n"),
  );
}

/**
 * Stored files one at a time, read with the person's own access, within a byte budget.
 * Calls `take` with each file; marks the manifest row with what happened.
 */
async function eachStoredFile(
  db: HvemsClient,
  manifest: Manifest,
  budget: number,
  take: (key: string, bytes: Uint8Array) => Promise<string>,
): Promise<{ skipped: number; overBudget: boolean }> {
  let used = 0;
  let skipped = 0;
  let overBudget = false;
  const seen = new Map<string, string>();
  for (const row of manifest.slice(1)) {
    const bucket = String(row[2]);
    const path = String(row[3]);
    const key = `files/${bucket}/${path}`;
    if (seen.has(key)) {
      row[4] = seen.get(key)!;
      continue;
    }
    if (used >= budget) {
      row[4] = "no (size limit)";
      skipped++;
      overBudget = true;
      seen.set(key, row[4]);
      continue;
    }
    const { data } = await db.storage.from(bucket).download(path);
    if (!data) {
      row[4] = "no (not readable)";
      skipped++;
      seen.set(key, row[4]);
      continue;
    }
    const bytes = new Uint8Array(await data.arrayBuffer());
    if (used + bytes.length > budget) {
      row[4] = "no (size limit)";
      skipped++;
      overBudget = true;
      seen.set(key, row[4]);
      continue;
    }
    used += bytes.length;
    row[4] = await take(key, bytes);
    seen.set(key, row[4]);
  }
  return { skipped, overBudget };
}

/** The direct download: one zip with the CSVs, the audit history when permitted, up to 150 MB of stored files, a file list and a README. */
export async function buildFullExport(db: HvemsClient, orgId: string, info: Info): Promise<{ zip: Uint8Array; rows: number; incomplete: boolean }> {
  const { csvs, manifest, notes, total, incomplete } = await collectRecords(db, orgId, info, REPORT_ROW_LIMIT);
  const files: Zippable = { ...csvs };
  const { skipped, overBudget } = await eachStoredFile(db, manifest, FILE_BUDGET_BYTES, async (key, bytes) => {
    // Photos and PDFs are already compressed: store them as they are.
    files[key] = [bytes, { level: 0 }];
    return "yes";
  });
  if (skipped)
    notes.push(
      `- ${skipped} stored file(s) are listed in original-files.csv but not included (over the ${FILE_BUDGET_BYTES / 1048576} MB limit for one download, or not readable with your access). Use "Email me a complete export" for everything.`,
    );
  files["original-files.csv"] = strToU8("﻿" + toCsv(manifest));
  files["README.txt"] = readme(
    info,
    ["Stored files (documents, photos, receipts, invoices) are in the files/ folder, by storage bucket and path.", "original-files.csv lists every one and whether it is in this zip."],
    notes,
  );
  return { zip: zipSync(files, { level: 6 }), rows: total, incomplete: incomplete || overBudget };
}

/**
 * The background export (RPT-05): the same content without the row cap, in zip parts of up to 45 MB.
 * Part 1 holds the CSVs; the stored files follow in as many parts as needed; the last part holds
 * original-files.csv (which part each file is in) and the README. `save` stores each part as it's made,
 * so only one part is in memory at a time.
 */
export async function buildFullExportParts(
  db: HvemsClient,
  orgId: string,
  info: Info,
  rowLimit: number,
  save: (zip: Uint8Array, index: number) => Promise<void>,
): Promise<{ parts: number; rows: number; incomplete: boolean }> {
  const { csvs, manifest, notes, total, incomplete } = await collectRecords(db, orgId, info, rowLimit);
  let index = 1;
  await save(zipSync(csvs, { level: 6 }), index);
  let current: Zippable = {};
  let currentBytes = 0;
  const flush = async () => {
    if (!currentBytes) return;
    index++;
    await save(zipSync(current, { level: 0 }), index);
    current = {};
    currentBytes = 0;
  };
  const { skipped, overBudget } = await eachStoredFile(db, manifest, BACKGROUND_FILE_BUDGET_BYTES, async (key, bytes) => {
    if (currentBytes && currentBytes + bytes.length > PART_BYTES) await flush();
    current[key] = [bytes, { level: 0 }];
    currentBytes += bytes.length;
    return `part ${index + 1}`;
  });
  await flush();
  if (skipped) notes.push(`- ${skipped} stored file(s) are listed in original-files.csv but not included (over the 2 GB limit, or not readable with your access).`);
  index++;
  await save(
    zipSync(
      {
        "original-files.csv": strToU8("﻿" + toCsv(manifest)),
        "README.txt": readme(
          info,
          [
            `This export is in ${index} parts. Part 1 holds the records (CSV); the stored files (documents, photos, receipts, invoices) follow in the files/ folder of the other parts.`,
            `original-files.csv (in part ${index}) lists every stored file and which part it is in.`,
          ],
          notes,
        ),
      },
      { level: 6 },
    ),
    index,
  );
  return { parts: index, rows: total, incomplete: incomplete || overBudget };
}
