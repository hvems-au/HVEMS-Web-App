import "server-only";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, FileArchive } from "lucide-react";
import { getMyExport, listMyExports, type ExportJobRow } from "@hvems/api-client";
import { formatDateTimeAU } from "@hvems/domain";
import { PageHeader } from "@/components/shell/page";
import { Button } from "@/components/ui/button";
import { Badge, Card, CardBody, CardHeader, EmptyState } from "@/components/ui/primitives";
import { reportByKey } from "@/features/reports/catalogue";
import { loadOrgContext } from "@/lib/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const STATUS: Record<ExportJobRow["status"], { label: string; tone: "grey" | "blue" | "green" | "red" | "amber" }> = {
  queued: { label: "Waiting", tone: "grey" },
  running: { label: "Being prepared", tone: "blue" },
  ready: { label: "Ready", tone: "green" },
  failed: { label: "Failed", tone: "red" },
  expired: { label: "Expired", tone: "grey" },
};

export function exportTitle(j: Pick<ExportJobRow, "kind" | "report_key">): string {
  return j.kind === "full_export" ? "Full export" : (reportByKey(j.report_key ?? "")?.title ?? "Report");
}

const mb = (bytes: number) => (bytes < 1048576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(1)} MB`);
const expired = (j: ExportJobRow) => j.status === "expired" || (!!j.expires_at && new Date(j.expires_at).getTime() < Date.now());

/** The person's own background exports (RPT-05). Only the requester sees them. */
export async function ExportsListScreen({ orgId, base }: { orgId: string; base: string }) {
  const ctx = await loadOrgContext(orgId);
  const db = await createSupabaseServerClient();
  const jobs = await listMyExports(db, orgId);
  const when = (iso: string | null) => (iso ? formatDateTimeAU(new Date(iso), ctx.timezone) : "");
  return (
    <>
      <PageHeader title="Your exports" description="Large exports are prepared in the background; we email you when each is ready. Downloads are kept for 7 days." />
      <Card>
        {jobs.length === 0 ? (
          <EmptyState title="No exports yet">Use &quot;Email me a complete export&quot; on Reports when an export is too large to download straight away.</EmptyState>
        ) : (
          <ul className="divide-y divide-stroke">
            {jobs.map((j) => {
              const st = expired(j) ? STATUS.expired : STATUS[j.status];
              return (
                <li key={j.id} className="relative flex flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-surface-hover">
                  <div className="min-w-0">
                    <Link href={`${base}/exports/${j.id}`} className="text-[15px] font-semibold text-ink after:absolute after:inset-0 hover:text-link">
                      {exportTitle(j)}
                    </Link>
                    <p className="text-[13px] text-ink-muted">
                      Asked for {when(j.created_at)}
                      {j.status === "ready" && j.expires_at && !expired(j) ? ` · available until ${when(j.expires_at)}` : ""}
                    </p>
                  </div>
                  <Badge tone={st.tone}>{st.label}</Badge>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}

/** One export: its status and a download button for each part. The emailed link opens this page. */
export async function ExportScreen({ orgId, exportId, base }: { orgId: string; exportId: string; base: string }) {
  const ctx = await loadOrgContext(orgId);
  const db = await createSupabaseServerClient();
  const j = await getMyExport(db, exportId);
  if (!j || j.organisation_id !== orgId) notFound();
  const when = (iso: string | null) => (iso ? formatDateTimeAU(new Date(iso), ctx.timezone) : "");
  const gone = expired(j);
  const st = gone ? STATUS.expired : STATUS[j.status];
  return (
    <div className="mx-auto w-full max-w-3xl">
      <PageHeader title={exportTitle(j)} description={`Asked for ${when(j.created_at)}`} breadcrumb={{ label: "Your exports", href: `${base}/exports` }} actions={<Badge tone={st.tone}>{st.label}</Badge>} />
      <Card>
        <CardHeader
          title={j.status === "ready" && !gone ? "Download" : st.label}
          description={
            j.status === "ready" && !gone
              ? `Available until ${when(j.expires_at)}. ${j.parts.length > 1 ? "Download every part: each is a separate zip." : ""}`
              : gone
                ? "This export has expired and its files were deleted. Ask for a new one from Reports."
                : j.status === "failed"
                  ? (j.error ?? "The export couldn't be prepared.")
                  : "We're preparing it now and will email you when it's ready. You can leave this page."
          }
        />
        {j.status === "ready" && !gone ? (
          <CardBody className="flex flex-col gap-2 pt-0">
            {j.parts.map((p, i) => (
              <div key={p.path} className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-stroke px-4 py-3">
                <span className="flex min-w-0 items-center gap-2.5 text-[14px]">
                  <FileArchive className="size-5 shrink-0 text-ink-subtle" aria-hidden />
                  <span className="min-w-0">
                    <span className="block font-medium text-ink">{p.label}</span>
                    <span className="block text-[12.5px] text-ink-subtle">{mb(p.bytes)}</span>
                  </span>
                </span>
                <Button asChild size="sm" variant="secondary">
                  {/* A 5-minute link is made when you click, so the download can't be shared from this page. */}
                  <a href={`${base}/exports/${j.id}/download?part=${i}`}>
                    <Download /> Download
                  </a>
                </Button>
              </div>
            ))}
            <p className="mt-1 text-[12.5px] text-ink-subtle">
              {j.rows !== null ? `${j.rows.toLocaleString("en-AU")} records. ` : ""}
              {j.incomplete ? "Some records or files were over the export limits; the README in the zip lists what's missing." : "Everything you can see is included."}
            </p>
          </CardBody>
        ) : null}
      </Card>
    </div>
  );
}
