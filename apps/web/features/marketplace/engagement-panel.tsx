"use client";
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Flag,
  Loader2,
  MapPin,
  MoreHorizontal,
  Navigation,
  Pencil,
  Receipt,
  Repeat,
  ShieldCheck,
  Star,
  UserRound,
  XCircle,
} from "lucide-react";
import type {
  EngagementFinding,
  EngagementReview,
  EngagementVariation,
  MarketplaceCase,
} from "@hvems/api-client";
import { Button } from "@/components/ui/button";
import { confirmDialog, promptDialog } from "@/components/ui/confirm";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Badge, Card, CardBody, CardHeader } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import {
  attendanceAction,
  assignTechnicianAction,
  cancelEngagementAction,
  confirmCompletionAction,
  decideFindingAction,
  decideVariationAction,
  proposeVariationAction,
  raiseCaseAction,
  recordFindingAction,
  replyReviewAction,
  reportNoShowAction,
  reportPaymentAction,
  respondCaseAction,
  reviewAction,
} from "./engagement-actions";
import { aud } from "./labels";

const CASE_CATEGORY: Record<string, string> = {
  no_show: "No-show",
  conduct: "Conduct",
  safety: "Safety concern",
  fee: "Fee",
  strike_review: "Strike review",
  other: "Other",
};
const CASE_STATUS: Record<string, string> = {
  awaiting_response: "Waiting for a response",
  under_review: "With HVEMS",
  decided: "Decided",
  closed: "Closed",
};
const LIVE = [
  "confirmed",
  "on_my_way",
  "on_site",
  "completed",
  "correction_requested",
  "no_show_reported",
];
const BEFORE_COMPLETION = [
  "confirmed",
  "on_my_way",
  "on_site",
  "no_show_reported",
];

export type PanelData = {
  engagementId: string;
  jobId: string;
  base: string;
  side: "poster" | "provider";
  status: string;
  urgent: boolean;
  feeCents: number;
  feeStatus: string;
  providerId: string;
  canManage: boolean;
  /** Assigning a technician and a start time: only a company working as a provider (company portal). */
  assignable: boolean;
  safetyAcknowledged: boolean;
  safetyAt: string | null;
  siteNotes: string | null;
  scheduledStart: string | null;
  onMyWayAt: string | null;
  eta: string | null;
  onSite: string | null;
  technicianId: string | null;
  technicianName: string | null;
  team: { value: string; label: string }[];
  completion: {
    outcome: string | null;
    notes: string | null;
    parts: string | null;
    remaining: string | null;
    recommendations: string | null;
    at: string | null;
    files: { name: string; url: string | null }[];
  };
  correctionReason: string | null;
  confirmedAt: string | null;
  payment: { by: string | null; at: string | null; note: string | null };
  findings: EngagementFinding[];
  variations: (EngagementVariation & { when: string })[];
  cases: (MarketplaceCase & { when: string; respondBy: string | null })[];
  review: EngagementReview | null;
  canReview: boolean;
  cancel: { at: string | null; by: string | null; reason: string | null };
  otherName: string;
};

function useRun() {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const go = async (p: Promise<{ status: string; message?: string }>) => {
    setBusy(true);
    const res = await p;
    setBusy(false);
    if (res.status === "error")
      toast.error(res.message ?? "Something went wrong");
    else toast.success(res.message ?? "Done");
    router.refresh();
    return res.status !== "error";
  };
  return { busy, go };
}

/** Everything that happens on a confirmed engagement (MKT-11..19), laid out as the steps of the job. */
export function EngagementPanel({ d }: { d: PanelData }) {
  return (
    <div className="flex flex-col gap-5">
      <Progress d={d} />
      <CompletionSummary d={d} />
      <Findings d={d} />
      <Variations d={d} />
      <Cases d={d} />
      <ReviewCard d={d} />
      <MoreActions d={d} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Progress
// ---------------------------------------------------------------------------

type StepState = "done" | "current" | "upcoming";

function Step({
  n,
  state,
  title,
  detail,
  last,
  children,
}: {
  n: number;
  state: StepState;
  title: string;
  detail?: React.ReactNode;
  last?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <li className="relative flex gap-4 pb-6 last:pb-0">
      {!last ? (
        <span
          className={cn(
            "absolute top-9 bottom-0 left-[17px] w-0.5",
            state === "done" ? "bg-ok" : "bg-stroke",
          )}
          aria-hidden
        />
      ) : null}
      <span
        className={cn(
          "relative z-10 grid size-9 shrink-0 place-items-center rounded-full text-[14px] font-semibold",
          state === "done" && "bg-ok text-white",
          state === "current" && "bg-brand text-white ring-4 ring-brand-soft",
          state === "upcoming" &&
            "border-2 border-stroke bg-surface text-ink-subtle",
        )}
        aria-hidden
      >
        {state === "done" ? (
          <Check className="size-[18px]" strokeWidth={3} />
        ) : (
          n
        )}
      </span>
      <div className="min-w-0 flex-1 pt-1.5">
        <p
          className={cn(
            "text-[15px] font-semibold",
            state === "upcoming" ? "text-ink-subtle" : "text-ink",
          )}
        >
          {title}
          <span className="sr-only">
            {state === "done"
              ? " (done)"
              : state === "current"
                ? " (next step)"
                : ""}
          </span>
        </p>
        {detail ? (
          <div className="mt-0.5 text-[13.5px] text-ink-muted">{detail}</div>
        ) : null}
        {children ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {children}
          </div>
        ) : null}
      </div>
    </li>
  );
}

function Progress({ d }: { d: PanelData }) {
  const { busy, go } = useRun();
  const provider = d.side === "provider";
  const act = provider && d.canManage && d.assignable;
  // Provider businesses skip this step; the customer sees it only when the provider set a technician or start time.
  const showAssign = provider
    ? d.assignable
    : !!(d.technicianId || d.scheduledStart);
  const k = showAssign ? 1 : 0;
  const actWork = provider; // technicians assigned to the work can also update attendance (the database checks)

  if (d.status === "cancelled") {
    return (
      <Card className="border-danger-line">
        <CardBody className="flex items-start gap-3">
          <XCircle className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
          <div>
            <p className="text-[15px] font-semibold text-danger-ink">
              Engagement cancelled
            </p>
            <p className="text-[14px] text-ink-muted">
              {d.cancel.by === "hvems"
                ? "HVEMS"
                : d.cancel.by === "provider"
                  ? provider
                    ? "You"
                    : "The provider"
                  : provider
                    ? "The customer"
                    : "You"}{" "}
              cancelled it
              {d.cancel.at ? ` on ${d.cancel.at}` : ""}
              {d.cancel.reason ? `: ${d.cancel.reason}` : "."}
            </p>
          </div>
        </CardBody>
      </Card>
    );
  }

  const completed =
    !!d.completion.at && !["correction_requested"].includes(d.status);
  const confirmed = ["confirmed_complete", "completed_unconfirmed"].includes(
    d.status,
  );
  const steps = {
    assign: !!(d.technicianId || d.scheduledStart),
    safety: d.safetyAcknowledged,
    onMyWay: !!d.onMyWayAt || !!d.onSite,
    onSite: !!d.onSite,
    complete: completed,
    confirmed,
  };
  // Assigning is the first step for a manager; for everyone else it is information only.
  const order: (keyof typeof steps)[] = [
    ...(act && BEFORE_COMPLETION.includes(d.status)
      ? (["assign"] as const)
      : []),
    "safety",
    "onMyWay",
    "onSite",
    "complete",
    "confirmed",
  ];
  const current = order.find((k) => !steps[k]);
  const state = (k: keyof typeof steps): StepState =>
    steps[k] ? "done" : current === k ? "current" : "upcoming";
  const completeHref = `${d.base}/engagements/${d.engagementId}/complete`;

  return (
    <Card>
      <CardHeader
        title="Progress"
        description={
          provider
            ? "Work through these steps. The customer sees each one as you go."
            : `Follow ${d.otherName}'s progress. You're told at each step.`
        }
      />
      <CardBody className="pt-1">
        {d.status === "no_show_reported" ? (
          <p className="mb-4 flex items-start gap-2 rounded-[10px] border border-warn-line bg-warn-soft px-3.5 py-2.5 text-[13.5px] text-ink">
            <AlertTriangle
              className="mt-0.5 size-4 shrink-0 text-warn-ink"
              aria-hidden
            />
            {provider
              ? "The customer reported a no-show. Respond to the case below; HVEMS decides."
              : "You reported a no-show. HVEMS decides after the provider responds (see Cases)."}
          </p>
        ) : null}
        <ol>
          {showAssign ? (
            <Step
              n={1}
              state={state("assign")}
              title={
                provider ? "Assign and schedule" : "Technician and start time"
              }
              detail={
                d.technicianName || d.scheduledStart ? (
                  <>
                    {d.technicianName ? (
                      <span className="mr-3 inline-flex items-center gap-1">
                        <UserRound className="size-3.5" aria-hidden />{" "}
                        {d.technicianName}
                      </span>
                    ) : null}
                    {d.scheduledStart
                      ? `Starts ${d.scheduledStart}`
                      : d.urgent
                        ? "Urgent: as soon as possible"
                        : null}
                  </>
                ) : provider ? (
                  "Choose who's doing the work" +
                  (d.urgent ? "." : " and when it starts.")
                ) : (
                  "The provider hasn't set these yet."
                )
              }
            >
              {act && BEFORE_COMPLETION.includes(d.status) ? (
                <ScheduleDialog d={d} />
              ) : null}
            </Step>
          ) : null}
          <Step
            n={1 + k}
            state={state("safety")}
            title={
              provider
                ? "Read the site safety information"
                : "Site safety acknowledged"
            }
            detail={
              d.safetyAcknowledged
                ? `Acknowledged ${d.safetyAt ?? ""}`
                : provider
                  ? "Needed before you can check in on site."
                  : null
            }
          >
            {actWork &&
            !d.safetyAcknowledged &&
            BEFORE_COMPLETION.includes(d.status) ? (
              <Button
                variant={
                  state("safety") === "current" ? "primary" : "secondary"
                }
                disabled={busy}
                onClick={async () => {
                  const ok = await confirmDialog({
                    title: "Site access and safety",
                    description: d.siteNotes
                      ? `${d.siteNotes}\n\nConfirm you've read and will follow these instructions.`
                      : "The customer left no special instructions. Confirm you'll follow the site's usual safety rules.",
                    confirmLabel: "I've read it",
                  });
                  if (ok)
                    await go(
                      attendanceAction(d.engagementId, "acknowledge_safety"),
                    );
                }}
              >
                <ShieldCheck /> Read and acknowledge
              </Button>
            ) : null}
          </Step>
          <Step
            n={2 + k}
            state={state("onMyWay")}
            title={provider ? "On my way" : "On the way"}
            detail={
              d.onMyWayAt
                ? `Left ${d.onMyWayAt}${d.eta ? ` · arriving about ${d.eta}` : ""}`
                : provider
                  ? "Tell the customer you're coming and when you'll arrive."
                  : d.urgent
                    ? "You can report a no-show 60 minutes after the committed arrival time."
                    : "You can report a no-show 2 hours after the agreed start."
            }
          >
            {actWork && !d.onSite && BEFORE_COMPLETION.includes(d.status) ? (
              <Button
                variant={
                  state("onMyWay") === "current" ? "primary" : "secondary"
                }
                disabled={busy}
                onClick={async () => {
                  const m = await promptDialog({
                    title: d.onMyWayAt
                      ? "Update your arrival time"
                      : "On my way",
                    input: { label: "Arriving in (minutes)", required: true },
                    confirmLabel: "Send",
                  });
                  const n = Number(m);
                  if (m && Number.isFinite(n) && n > 0)
                    await go(
                      attendanceAction(
                        d.engagementId,
                        d.onMyWayAt ? "update_eta" : "on_my_way",
                        Math.round(n),
                      ),
                    );
                }}
              >
                <Navigation />{" "}
                {d.onMyWayAt ? "Update arrival time" : "I'm on my way"}
              </Button>
            ) : null}
            {!provider &&
            ["confirmed", "on_my_way"].includes(d.status) &&
            !d.onSite &&
            d.canManage ? (
              <Button
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={async () => {
                  const note = await promptDialog({
                    title: "Report a no-show?",
                    description: d.urgent
                      ? "Allowed 60 minutes after the committed arrival time."
                      : "Allowed 2 hours after the agreed start. The provider has 48 hours to respond before HVEMS decides.",
                    input: { label: "What happened", required: true },
                    confirmLabel: "Report no-show",
                    danger: true,
                  });
                  if (note) await go(reportNoShowAction(d.engagementId, note));
                }}
              >
                <Flag /> Report a no-show
              </Button>
            ) : null}
          </Step>
          <Step
            n={3 + k}
            state={state("onSite")}
            title="On site"
            detail={
              d.onSite
                ? `Checked in ${d.onSite}`
                : provider && !d.safetyAcknowledged
                  ? "Acknowledge the site safety information first."
                  : null
            }
          >
            {actWork && !d.onSite && BEFORE_COMPLETION.includes(d.status) ? (
              <Button
                variant={
                  state("onSite") === "current" ? "primary" : "secondary"
                }
                disabled={busy || !d.safetyAcknowledged}
                onClick={() => go(attendanceAction(d.engagementId, "on_site"))}
              >
                <MapPin /> Check in on site
              </Button>
            ) : null}
          </Step>
          <Step
            n={4 + k}
            state={state("complete")}
            title={provider ? "Mark the work complete" : "Work completed"}
            detail={
              d.status === "correction_requested" ? (
                <span className="text-warn-ink">
                  Correction requested: {d.correctionReason}
                </span>
              ) : d.completion.at ? (
                `${d.completion.outcome === "partial" ? "Partly complete" : "Complete"} · report sent ${d.completion.at}`
              ) : provider ? (
                "Send the completion report: work done, parts, anything left, photos or the invoice."
              ) : (
                "The provider sends a completion report when the work is done."
              )
            }
          >
            {provider &&
            [
              "confirmed",
              "on_my_way",
              "on_site",
              "correction_requested",
            ].includes(d.status) ? (
              <Button
                asChild
                variant={
                  state("complete") === "current" ? "primary" : "secondary"
                }
              >
                <Link href={completeHref}>
                  <ClipboardCheck />{" "}
                  {d.status === "correction_requested"
                    ? "Update the completion report"
                    : "Mark as complete"}
                </Link>
              </Button>
            ) : null}
          </Step>
          <Step
            n={5 + k}
            last
            state={state("confirmed")}
            title={provider ? "Customer confirms" : "Confirm the work"}
            detail={
              d.status === "confirmed_complete"
                ? `Confirmed${d.confirmedAt ? ` ${d.confirmedAt}` : ""}`
                : d.status === "completed_unconfirmed"
                  ? "Closed without a response after 7 days."
                  : d.status === "completed"
                    ? provider
                      ? "Waiting for the customer: they have 7 days to confirm or ask for a correction."
                      : "Check the completion report below, then confirm or ask for a correction. Confirming doesn't clear defects or return equipment to service."
                    : null
            }
          >
            {!provider && d.status === "completed" && d.canManage ? (
              <>
                <Button
                  disabled={busy}
                  onClick={() =>
                    go(confirmCompletionAction(d.engagementId, true))
                  }
                >
                  <CheckCircle2 /> Confirm completion
                </Button>
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={async () => {
                    const r = await promptDialog({
                      title: "Ask for a correction",
                      input: { label: "What needs correcting", required: true },
                      confirmLabel: "Send",
                    });
                    if (r)
                      await go(
                        confirmCompletionAction(d.engagementId, false, r),
                      );
                  }}
                >
                  Ask for a correction
                </Button>
              </>
            ) : null}
          </Step>
        </ol>
      </CardBody>
    </Card>
  );
}

function ScheduleDialog({ d }: { d: PanelData }) {
  const { busy, go } = useRun();
  const [open, setOpen] = React.useState(false);
  const [tech, setTech] = React.useState(d.technicianId ?? "");
  const [start, setStart] = React.useState("");
  const set = !!(d.technicianId || d.scheduledStart);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={set ? "ghost" : "primary"} size={set ? "sm" : "md"}>
          {set ? <Pencil /> : <UserRound />}{" "}
          {set ? "Change" : "Assign and schedule"}
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Assign and schedule"
        description="The technician sees the job, the address and the site safety information in their work list."
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            let ok = true;
            if (tech !== (d.technicianId ?? ""))
              ok = await go(assignTechnicianAction(d.engagementId, tech));
            if (ok && start)
              ok = await go(
                attendanceAction(d.engagementId, "schedule", undefined, start),
              );
            if (ok) setOpen(false);
          }}
        >
          <Field label="Technician" htmlFor="eng-tech">
            <Select
              id="eng-tech"
              value={tech}
              onChange={(e) => setTech(e.target.value)}
            >
              <option value="">Not assigned</option>
              {d.team.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </Select>
          </Field>
          {!d.urgent ? (
            <Field
              label="Start time"
              htmlFor="eng-start"
              hint={
                d.scheduledStart
                  ? `Currently ${d.scheduledStart}`
                  : "Within the availability you proposed."
              }
            >
              <Input
                id="eng-start"
                type="datetime-local"
                value={start}
                onChange={(e) => setStart(e.target.value)}
              />
            </Field>
          ) : null}
          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button type="button" variant="secondary">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : null} Save
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Completion report (read-only here; written on its own page)
// ---------------------------------------------------------------------------

function CompletionSummary({ d }: { d: PanelData }) {
  if (!d.completion.at) return null;
  const c = d.completion;
  return (
    <Card>
      <CardHeader
        title="Completion report"
        description={`Sent ${c.at}`}
        action={
          <Badge tone={c.outcome === "partial" ? "amber" : "green"}>
            {c.outcome === "partial" ? "Partly complete" : "Complete"}
          </Badge>
        }
      />
      <CardBody className="flex flex-col gap-3 pt-0 text-[14px]">
        <div>
          <p className="text-[12.5px] text-ink-subtle">Work done</p>
          <p className="whitespace-pre-wrap">{c.notes}</p>
        </div>
        {c.parts || c.remaining || c.recommendations ? (
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {(
              [
                ["Parts used", c.parts],
                ["Remaining issues", c.remaining],
                ["Recommendations", c.recommendations],
              ] as const
            ).map(([label, v]) =>
              v ? (
                <div key={label}>
                  <dt className="text-[12.5px] text-ink-subtle">{label}</dt>
                  <dd className="whitespace-pre-wrap">{v}</dd>
                </div>
              ) : null,
            )}
          </dl>
        ) : null}
        {c.files.length ? (
          <div>
            <p className="text-[12.5px] text-ink-subtle">
              Photos and documents
            </p>
            <p className="flex flex-wrap gap-x-4 gap-y-1">
              {c.files.map((x, i) =>
                x.url ? (
                  <a
                    key={i}
                    href={x.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-link hover:underline"
                  >
                    {x.name}
                  </a>
                ) : (
                  <span key={i}>{x.name}</span>
                ),
              )}
            </p>
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Findings
// ---------------------------------------------------------------------------

function Findings({ d }: { d: PanelData }) {
  const { busy, go } = useRun();
  const canRecord =
    d.side === "provider" &&
    LIVE.includes(d.status) &&
    d.status !== "completed";
  if (!d.findings.length && !canRecord) return null;
  return (
    <Card>
      <CardHeader
        title="Findings"
        description={
          d.side === "poster"
            ? "Issues the provider found. Critical ones take the equipment out of service at once."
            : "Problems you find on the equipment. The customer decides what goes on their defect list."
        }
        action={canRecord ? <FindingDialog d={d} /> : undefined}
      />
      <CardBody className="flex flex-col gap-2 pt-0 text-[14px]">
        {d.findings.length === 0 ? (
          <p className="text-ink-muted">None recorded.</p>
        ) : null}
        {d.findings.map((f) => (
          <div
            key={f.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-stroke p-3"
          >
            <span className="min-w-0">
              <Badge
                tone={
                  f.severity === "critical"
                    ? "red"
                    : f.severity === "minor"
                      ? "amber"
                      : "grey"
                }
                className="mr-2"
              >
                {f.severity === "critical"
                  ? "Critical"
                  : f.severity === "minor"
                    ? "Minor"
                    : "Advisory"}
              </Badge>
              <span className="font-medium">{f.title}</span>
              {f.description ? (
                <span className="block text-ink-muted">{f.description}</span>
              ) : null}
            </span>
            {d.side === "poster" && f.status === "suggested" && d.canManage ? (
              <span className="flex gap-2">
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => go(decideFindingAction(f.id, true))}
                >
                  Add to Defects
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => go(decideFindingAction(f.id, false))}
                >
                  Dismiss
                </Button>
              </span>
            ) : (
              <span className="text-[12.5px] text-ink-subtle">
                {
                  {
                    suggested: "Waiting for the customer",
                    confirmed: "Added to Defects",
                    dismissed: "Dismissed",
                    recorded: "Recorded",
                  }[f.status]
                }
              </span>
            )}
          </div>
        ))}
      </CardBody>
    </Card>
  );
}

function FindingDialog({ d }: { d: PanelData }) {
  const { busy, go } = useRun();
  const [open, setOpen] = React.useState(false);
  const [sev, setSev] = React.useState<"critical" | "minor" | "advisory">(
    "minor",
  );
  const [title, setTitle] = React.useState("");
  const [desc, setDesc] = React.useState("");
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="secondary">
          <AlertTriangle /> Record a finding
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Record a finding"
        description="Something wrong with the equipment that the customer should know about."
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (title.trim().length < 3)
              return toast.error("Say what you found");
            if (
              sev === "critical" &&
              !(await confirmDialog({
                title: "Record a Critical finding?",
                description:
                  "The customer's equipment is taken out of service at once, awaiting their review.",
                confirmLabel: "Record",
                danger: true,
              }))
            )
              return;
            if (
              await go(recordFindingAction(d.engagementId, sev, title, desc))
            ) {
              setTitle("");
              setDesc("");
              setOpen(false);
            }
          }}
        >
          <Field label="Severity" htmlFor="fd-sev">
            <Select
              id="fd-sev"
              value={sev}
              onChange={(e) => setSev(e.target.value as typeof sev)}
            >
              <option value="critical">Critical: unsafe to use</option>
              <option value="minor">Minor: needs repair</option>
              <option value="advisory">Advisory</option>
            </Select>
          </Field>
          <Field label="What you found" htmlFor="fd-title" required>
            <Input
              id="fd-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
            />
          </Field>
          <Field label="Details" htmlFor="fd-desc">
            <Textarea
              id="fd-desc"
              rows={3}
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              maxLength={4000}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button type="button" variant="secondary">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={busy}>
              {busy ? <Loader2 className="animate-spin" /> : null} Record
              finding
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Changes, cases, review (only shown when there's something in them)
// ---------------------------------------------------------------------------

function Variations({ d }: { d: PanelData }) {
  const { busy, go } = useRun();
  const can = LIVE.includes(d.status) && d.canManage;
  if (!d.variations.length) return null;
  return (
    <Card>
      <CardHeader
        title="Changes"
        description="Price, scope or timing changes need the other party's agreement. They don't change connection fees."
      />
      <CardBody className="flex flex-col gap-2 pt-0 text-[14px]">
        {d.variations.map((v) => (
          <div
            key={v.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-stroke p-3"
          >
            <span>
              <span className="font-medium">
                {{ price: "Price", scope: "Scope", timing: "Timing" }[v.kind]}
              </span>
              : {v.description}
              {v.new_amount_cents !== null
                ? ` · new price ${aud(v.new_amount_cents)}`
                : ""}
              {v.new_date
                ? ` · new date ${v.new_date.split("-").reverse().join("/")}`
                : ""}
              <span className="block text-[12.5px] text-ink-subtle">
                Proposed by{" "}
                {v.proposed_by_side === d.side
                  ? "you"
                  : v.proposed_by_side === "poster"
                    ? "the customer"
                    : "the provider"}
                , {v.when}
              </span>
            </span>
            {v.status === "pending" && v.proposed_by_side !== d.side && can ? (
              <span className="flex gap-2">
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => go(decideVariationAction(v.id, true))}
                >
                  Accept
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => go(decideVariationAction(v.id, false))}
                >
                  Decline
                </Button>
              </span>
            ) : (
              <Badge
                tone={
                  v.status === "accepted"
                    ? "green"
                    : v.status === "pending"
                      ? "amber"
                      : "grey"
                }
              >
                {
                  {
                    pending: "Waiting",
                    accepted: "Accepted",
                    declined: "Declined",
                    withdrawn: "Withdrawn",
                  }[v.status]
                }
              </Badge>
            )}
          </div>
        ))}
      </CardBody>
    </Card>
  );
}

function Cases({ d }: { d: PanelData }) {
  const { busy, go } = useRun();
  if (!d.cases.length) return null;
  return (
    <Card>
      <CardHeader
        title="Cases"
        description="HVEMS decides no-show, conduct, safety and fee cases. Work quality and job payments are between you."
      />
      <CardBody className="flex flex-col gap-2 pt-0 text-[14px]">
        {d.cases.map((c) => (
          <div key={c.id} className="rounded-[10px] border border-stroke p-3">
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-medium">
                Case {c.number}: {CASE_CATEGORY[c.category]}
              </span>
              <Badge
                tone={
                  c.status === "decided"
                    ? c.upheld
                      ? "red"
                      : "green"
                    : "amber"
                }
              >
                {CASE_STATUS[c.status]}
              </Badge>
            </p>
            <p className="mt-1 text-ink-muted">
              {c.raised_by_side === d.side
                ? "You"
                : c.raised_by_side === "poster"
                  ? "Customer"
                  : c.raised_by_side === "provider"
                    ? "Provider"
                    : "HVEMS"}
              , {c.when}: {c.description}
            </p>
            {c.response ? <p className="mt-1">Response: {c.response}</p> : null}
            {c.outcome ? (
              <p className="mt-1 font-medium">
                HVEMS: {c.upheld ? "upheld" : "not upheld"}. {c.outcome}
              </p>
            ) : null}
            {c.status === "awaiting_response" && c.raised_by_side !== d.side ? (
              <div className="mt-2 flex items-center gap-3">
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={async () => {
                    const r = await promptDialog({
                      title: "Respond to the case",
                      input: { label: "Your response", required: true },
                      confirmLabel: "Send",
                    });
                    if (r) await go(respondCaseAction(c.id, r));
                  }}
                >
                  Respond
                </Button>
                {c.respondBy ? (
                  <span className="text-[12.5px] text-warn-ink">
                    Respond by {c.respondBy}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        ))}
      </CardBody>
    </Card>
  );
}

function ReviewCard({ d }: { d: PanelData }) {
  const { busy, go } = useRun();
  const [rating, setRating] = React.useState(0);
  const [comment, setComment] = React.useState("");
  if (!d.review && !d.canReview) return null;
  return (
    <Card>
      <CardHeader title="Review" />
      <CardBody className="flex flex-col gap-3 pt-0 text-[14px]">
        {d.review ? (
          <div>
            <p
              className="flex items-center gap-1"
              aria-label={`${d.review.rating} out of 5`}
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <Star
                  key={n}
                  className={cn(
                    "size-4",
                    n <= d.review!.rating
                      ? "fill-[var(--brand)] text-brand"
                      : "text-ink-subtle",
                  )}
                  aria-hidden
                />
              ))}
            </p>
            {d.review.comment ? (
              <p className="mt-1">{d.review.comment}</p>
            ) : null}
            {d.review.reply ? (
              <p className="mt-2 rounded-[8px] bg-surface-muted p-2.5 text-ink-muted">
                Provider&apos;s reply: {d.review.reply}
              </p>
            ) : null}
            {d.side === "provider" && !d.review.reply && d.canManage ? (
              <Button
                size="sm"
                variant="secondary"
                className="mt-2"
                disabled={busy}
                onClick={async () => {
                  const r = await promptDialog({
                    title: "Reply to the review",
                    description: "You can reply once.",
                    input: { label: "Reply", required: true },
                    confirmLabel: "Post reply",
                  });
                  if (r) await go(replyReviewAction(d.engagementId, r));
                }}
              >
                Reply
              </Button>
            ) : null}
          </div>
        ) : (
          <form
            className="flex flex-col gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!rating) return toast.error("Choose 1 to 5 stars");
              await go(reviewAction(d.engagementId, rating, comment));
            }}
          >
            <p className="text-ink-muted">
              How was {d.otherName}? You can leave one review within 14 days of
              completion.
            </p>
            <div className="flex gap-1" role="radiogroup" aria-label="Rating">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={rating === n}
                  aria-label={`${n} star${n === 1 ? "" : "s"}`}
                  onClick={() => setRating(n)}
                >
                  <Star
                    className={cn(
                      "size-6",
                      n <= rating
                        ? "fill-[var(--brand)] text-brand"
                        : "text-ink-subtle",
                    )}
                  />
                </button>
              ))}
            </div>
            <Textarea
              rows={2}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              maxLength={2000}
              placeholder="Comment (optional)"
              aria-label="Comment"
            />
            <Button type="submit" disabled={busy} className="self-start">
              Post review
            </Button>
          </form>
        )}
      </CardBody>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Payment, changes, cases and cancelling, kept together and out of the way
// ---------------------------------------------------------------------------

function MoreActions({ d }: { d: PanelData }) {
  const { busy, go } = useRun();
  const provider = d.side === "provider";
  const live = LIVE.includes(d.status);
  const canCancel = BEFORE_COMPLETION.includes(d.status) && d.canManage;
  return (
    <Card>
      <CardHeader title="Payment and other actions" />
      <CardBody className="flex flex-col gap-4 pt-0 text-[14px]">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-stroke p-3.5">
          <div className="flex min-w-0 items-start gap-3">
            <Receipt
              className="mt-0.5 size-5 shrink-0 text-ink-subtle"
              aria-hidden
            />
            <div>
              <p className="font-medium">Payment for the work</p>
              <p className="text-ink-muted">
                {d.payment.by
                  ? `Reported by ${d.payment.by === d.side ? "you" : d.payment.by === "poster" ? "the customer" : "the provider"} on ${d.payment.at}${d.payment.note ? `: ${d.payment.note}` : ""}. Not verified by HVEMS.`
                  : "Paid directly between you; HVEMS doesn't handle job payments."}
              </p>
            </div>
          </div>
          {d.status !== "cancelled" && d.canManage ? (
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={async () => {
                const note = await promptDialog({
                  title: provider ? "Mark as paid" : "Mark as paid",
                  description:
                    "Records that the job was paid. HVEMS doesn't check it.",
                  input: { label: "Note (invoice number, amount)" },
                  confirmLabel: "Mark as paid",
                });
                if (note !== null)
                  await go(reportPaymentAction(d.engagementId, note));
              }}
            >
              {d.payment.by ? "Update" : "Mark as paid"}
            </Button>
          ) : null}
        </div>

        <p className="flex items-center gap-2 text-[13px] text-ink-muted">
          <MoreHorizontal className="size-4" aria-hidden />
          Connection fee: {aud(d.feeCents)} each
          {d.feeStatus === "waived_follow_up"
            ? " · no fee (follow-up within 30 days)"
            : d.feeStatus === "not_live"
              ? " · recorded, not charged (fee payments are off)"
              : d.feeStatus === "collected"
                ? " · collected"
                : d.feeStatus === "refunded"
                  ? " · refunded"
                  : ""}
        </p>

        {d.status !== "cancelled" && d.canManage ? (
          <div className="flex flex-wrap gap-2 border-t border-stroke pt-4">
            {live ? (
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={async () => {
                  const desc = await promptDialog({
                    title: "Propose a change",
                    description:
                      'Describe the change. For a new price, start with it, e.g. "$2,100 seal kit also needed".',
                    input: { label: "Change", required: true },
                    confirmLabel: "Propose",
                  });
                  if (!desc) return;
                  const m = desc.match(/^\s*\$\s*([\d,]+(?:\.\d{1,2})?)/);
                  await go(
                    proposeVariationAction(
                      d.engagementId,
                      m ? "price" : "scope",
                      desc,
                      m?.[1] ? m[1].replace(/,/g, "") : undefined,
                    ),
                  );
                }}
              >
                <Repeat /> Propose a change
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={async () => {
                const desc = await promptDialog({
                  title: "Raise a case with HVEMS",
                  description:
                    'About conduct, a safety concern or a fee. Start with the topic, e.g. "Safety: no harness used". The other party has 48 hours to respond.',
                  input: { label: "What happened", required: true },
                  confirmLabel: "Raise case",
                });
                if (!desc) return;
                const lower = desc.toLowerCase();
                const cat = lower.startsWith("safety")
                  ? "safety"
                  : lower.startsWith("fee")
                    ? "fee"
                    : lower.startsWith("conduct")
                      ? "conduct"
                      : "other";
                await go(raiseCaseAction(d.engagementId, cat, desc));
              }}
            >
              <Flag /> Raise a case
            </Button>
            {canCancel ? (
              <Button
                size="sm"
                variant="ghost"
                className="text-danger-ink"
                disabled={busy}
                onClick={async () => {
                  const reason = await promptDialog({
                    title: "Cancel this engagement?",
                    description: provider
                      ? "A cancellation by the provider counts as a strike, and the job reopens for the customer."
                      : "The provider is told and the job can be reopened.",
                    input: { label: "Reason", required: true },
                    confirmLabel: "Cancel engagement",
                    danger: true,
                  });
                  if (reason)
                    await go(
                      cancelEngagementAction(
                        d.engagementId,
                        provider ? "cannot_attend" : "no_longer_needed",
                        reason,
                      ),
                    );
                }}
              >
                <XCircle /> Cancel engagement
              </Button>
            ) : null}
          </div>
        ) : null}
      </CardBody>
    </Card>
  );
}
