"use client";
import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Loader2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { requestExportAction } from "./actions";

/** Queues a background export and emails a link when it's ready (RPT-05). */
export function RequestExportButton({
  orgId,
  base,
  kind,
  reportKey,
  filters,
  label = "Email me a complete export",
  variant = "secondary",
}: {
  orgId: string;
  base: string;
  kind: "full_export" | "report";
  reportKey?: string;
  filters?: Record<string, string>;
  label?: string;
  variant?: "primary" | "secondary" | "ghost";
}) {
  const [busy, setBusy] = React.useState(false);
  const [queued, setQueued] = React.useState<string | null>(null);
  if (queued) {
    return (
      <p className="text-[13.5px] text-ink-muted">
        We&apos;re preparing it and will email you a link.{" "}
        <Link href={`${base}/exports/${queued}`} className="font-semibold text-link hover:underline">
          See progress
        </Link>
      </p>
    );
  }
  return (
    <Button
      type="button"
      variant={variant}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        const res = await requestExportAction(orgId, kind, reportKey, filters);
        setBusy(false);
        if (res.status === "error") return toast.error(res.message);
        if (res.status !== "success") return;
        toast.success(res.message ?? "We'll email you a link when it's ready.");
        setQueued(res.data?.id ?? null);
      }}
    >
      {busy ? <Loader2 className="animate-spin" /> : <Mail />} {label}
    </Button>
  );
}
