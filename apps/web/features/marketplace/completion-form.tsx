"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, CircleDashed, FileText, Loader2, Paperclip, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormAlert, Textarea } from "@/components/ui/form";
import { Card, CardBody, CardHeader } from "@/components/ui/primitives";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { submitCompletionAction } from "./engagement-actions";

type Initial = { outcome: "complete" | "partial"; notes: string; parts: string; remaining: string; recommendations: string };

/** The provider's completion report (MKT-14): what was done, parts, anything left, files. */
export function CompletionForm({
  engagementId,
  providerId,
  backHref,
  initial,
  correction,
}: {
  engagementId: string;
  providerId: string;
  backHref: string;
  initial: Initial;
  correction: string | null;
}) {
  const router = useRouter();
  const [f, setF] = React.useState<Initial>(initial);
  const [files, setFiles] = React.useState<{ path: string; name: string }[]>([]);
  const [uploading, setUploading] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const upload = async (list: File[]) => {
    setUploading(true);
    for (const file of list.slice(0, 12 - files.length)) {
      const path = `${providerId}/${crypto.randomUUID()}-${file.name.replace(/[^\w.\-]+/g, "_").slice(-80)}`;
      const up = await getSupabaseBrowserClient().storage.from("marketplace-files").upload(path, file, { contentType: file.type || undefined, upsert: false });
      if (up.error) toast.error(`${file.name} didn't upload`);
      else setFiles((cur) => [...cur, { path, name: file.name }]);
    }
    setUploading(false);
  };

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        if (f.notes.trim().length < 3) return setError("Describe the work you did.");
        if (f.outcome === "partial" && f.remaining.trim().length < 3) return setError("Say what's still to be done.");
        setBusy(true);
        const res = await submitCompletionAction(engagementId, { ...f, paths: files.map((x) => x.path) });
        setBusy(false);
        if (res.status === "error") return setError(res.message);
        toast.success("Completion report sent to the customer");
        router.push(backHref);
        router.refresh();
      }}
    >
      {correction ? <FormAlert tone="info">The customer asked for a correction: {correction}</FormAlert> : null}

      <Card>
        <CardHeader title="1. How did it go?" />
        <CardBody className="grid grid-cols-1 gap-3 pt-0 sm:grid-cols-2" role="radiogroup" aria-label="Outcome">
          {(
            [
              { v: "complete", title: "All done", body: "The work in the agreed proposal is finished.", icon: CheckCircle2 },
              { v: "partial", title: "Partly done", body: "Something's left: a part on order, a return visit or more work needed.", icon: CircleDashed },
            ] as const
          ).map((o) => (
            <button
              key={o.v}
              type="button"
              role="radio"
              aria-checked={f.outcome === o.v}
              onClick={() => setF({ ...f, outcome: o.v })}
              className={cn(
                "flex items-start gap-3 rounded-[12px] border-2 p-4 text-left transition-colors",
                f.outcome === o.v ? "border-brand bg-brand-soft" : "border-stroke hover:border-ink-subtle",
              )}
            >
              <o.icon className={cn("mt-0.5 size-5 shrink-0", f.outcome === o.v ? "text-brand-ink" : "text-ink-subtle")} aria-hidden />
              <span>
                <span className="block text-[15px] font-semibold text-ink">{o.title}</span>
                <span className="block text-[13.5px] text-ink-muted">{o.body}</span>
              </span>
            </button>
          ))}
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="2. What you did" description="The customer keeps this with the equipment's history." />
        <CardBody className="flex flex-col gap-4 pt-0">
          <Field label="Work done" htmlFor="cr-notes" required>
            <Textarea id="cr-notes" rows={5} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} maxLength={4000} placeholder="e.g. Replaced engine oil and filters, checked hydraulic hoses, greased all pivot points." />
          </Field>
          <Field label="Parts used" htmlFor="cr-parts" hint="Part names, numbers and quantities.">
            <Textarea id="cr-parts" rows={3} value={f.parts} onChange={(e) => setF({ ...f, parts: e.target.value })} maxLength={2000} />
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="3. Anything else the customer should know" />
        <CardBody className="grid grid-cols-1 gap-4 pt-0 sm:grid-cols-2">
          <Field label="Remaining issues" htmlFor="cr-rem" required={f.outcome === "partial"} hint={f.outcome === "partial" ? "What's still to be done, and why." : "Problems you noticed but didn't fix."}>
            <Textarea id="cr-rem" rows={3} value={f.remaining} onChange={(e) => setF({ ...f, remaining: e.target.value })} maxLength={2000} />
          </Field>
          <Field label="Recommendations" htmlFor="cr-rec" hint="e.g. replace the tracks within 200 hours.">
            <Textarea id="cr-rec" rows={3} value={f.recommendations} onChange={(e) => setF({ ...f, recommendations: e.target.value })} maxLength={2000} />
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="4. Photos and invoice" description="Optional. Up to 12 files: photos or PDFs." />
        <CardBody className="flex flex-col gap-3 pt-0">
          <label
            className={cn(
              "flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[12px] border-2 border-dashed border-stroke px-4 py-6 text-center text-[14px] transition-colors hover:border-brand",
              uploading && "pointer-events-none opacity-60",
            )}
          >
            {uploading ? <Loader2 className="size-6 animate-spin text-ink-subtle" aria-hidden /> : <Paperclip className="size-6 text-ink-subtle" aria-hidden />}
            <span className="font-medium text-ink">{uploading ? "Uploading…" : "Choose photos or PDFs"}</span>
            <span className="text-[12.5px] text-ink-subtle">{files.length ? `${files.length} attached` : "Before and after photos, the invoice, test results"}</span>
            <input type="file" multiple accept=".pdf,image/*" className="sr-only" disabled={uploading || files.length >= 12} onChange={(e) => upload(Array.from(e.target.files ?? []))} />
          </label>
          {files.length ? (
            <ul className="flex flex-col gap-1.5">
              {files.map((x) => (
                <li key={x.path} className="flex items-center justify-between gap-2 rounded-[8px] bg-surface-muted px-3 py-2 text-[13.5px]">
                  <span className="flex min-w-0 items-center gap-2">
                    <FileText className="size-4 shrink-0 text-ink-subtle" aria-hidden />
                    <span className="truncate">{x.name}</span>
                  </span>
                  <button type="button" onClick={() => setFiles((cur) => cur.filter((y) => y.path !== x.path))} aria-label={`Remove ${x.name}`} className="rounded p-1 text-ink-subtle hover:text-ink">
                    <X className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </CardBody>
      </Card>

      {error ? <FormAlert>{error}</FormAlert> : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button asChild variant="secondary">
          <Link href={backHref}>Back to the engagement</Link>
        </Button>
        <Button type="submit" disabled={busy || uploading}>
          {busy ? <Loader2 className="animate-spin" /> : <Send />} Send completion report
        </Button>
      </div>
      <p className="text-right text-[12.5px] text-ink-subtle">
        The customer has 7 days to confirm or ask for a correction. Completing the job never clears defects or returns equipment to service.
      </p>
    </form>
  );
}
