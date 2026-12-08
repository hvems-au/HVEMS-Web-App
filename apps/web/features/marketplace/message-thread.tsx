"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Send, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import { sendMessageAction } from "./actions";
import { AttachmentGallery } from "./attachment-gallery";
import { AttachmentPicker, type PickedFile } from "./attachment-picker";

export type ThreadMessage = { id: string; mine: boolean; who: string; body: string; when: string; masked: boolean; clarification: boolean; files?: string[] };

/** A private question thread between the poster and one provider (MKT-08). */
export function MessageThread({
  jobId,
  providerId,
  messages,
  portalPath,
  canSend,
  placeholder = "Ask a question about the job",
  engaged = false,
  uploadOrgId,
  fileLinks,
}: {
  jobId: string;
  providerId: string;
  messages: ThreadMessage[];
  portalPath: string;
  canSend: boolean;
  placeholder?: string;
  /** On a confirmed engagement nothing is masked any more. */
  engaged?: boolean;
  /** The sender's organisation folder for photos; without it the thread is text only. */
  uploadOrgId?: string;
  /** Signed links for the photos in the thread. */
  fileLinks?: Record<string, string>;
}) {
  const router = useRouter();
  const [body, setBody] = React.useState("");
  const [files, setFiles] = React.useState<PickedFile[]>([]);
  const [uploading, setUploading] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const empty = !body.trim() && files.length === 0;
  return (
    <div className="flex flex-col gap-3">
      {messages.length === 0 ? <p className="text-[13.5px] text-ink-muted">No messages yet.</p> : null}
      <ul className="flex flex-col gap-2.5">
        {messages.map((m) => (
          <li key={m.id} className={cn("max-w-[85%] rounded-[12px] px-3.5 py-2.5 text-[14px]", m.mine ? "self-end bg-brand-soft text-ink" : "self-start bg-surface-muted text-ink")}>
            <p className="mb-0.5 text-[12px] text-ink-subtle">
              {m.clarification ? "Clarification to everyone · " : ""}
              {m.who} · {m.when}
            </p>
            <p className="whitespace-pre-wrap">{m.body}</p>
            {m.files?.length ? <AttachmentGallery files={m.files.map((path) => ({ path }))} links={fileLinks} size="sm" className="mt-2" /> : null}
            {m.masked ? (
              <p className="mt-1 flex items-center gap-1 text-[12px] text-ink-subtle">
                <ShieldAlert className="size-3.5" aria-hidden /> Contact details are hidden until an engagement is confirmed.
              </p>
            ) : null}
          </li>
        ))}
      </ul>
      {canSend ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (empty) return;
            setBusy(true);
            const res = await sendMessageAction(jobId, providerId, body, portalPath, files.map((f) => f.path));
            setBusy(false);
            if (res.status === "error") return toast.error(res.message);
            setBody("");
            setFiles([]);
            router.refresh();
          }}
        >
          <Textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} maxLength={4000} placeholder={placeholder} aria-label="Message" />
          {uploadOrgId ? <AttachmentPicker orgId={uploadOrgId} files={files} onChange={setFiles} max={6} compact onUploadingChange={setUploading} /> : null}
          <div className="flex items-center justify-between gap-3">
            <p className="text-[12px] text-ink-subtle">{engaged ? "Both of you are told about new messages." : "Phone numbers, emails and links are hidden until an engagement is confirmed."}</p>
            <Button type="submit" size="sm" disabled={busy || uploading || empty}>
              {busy ? <Loader2 className="animate-spin" /> : <Send />} Send
            </Button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
