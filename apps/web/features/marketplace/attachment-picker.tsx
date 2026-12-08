"use client";
import * as React from "react";
import { toast } from "sonner";
import { Camera, FileText, Loader2, X } from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { isShowableImage } from "./attachment-gallery";

export type PickedFile = { path: string; file_name: string; content_type: string; shared?: boolean; preview?: string };

const MAX_BYTES = 25 * 1024 * 1024;

/** Uploads to marketplace-files under the organisation's folder; storage policies check the folder. */
export async function uploadMarketplaceFile(orgId: string, file: File): Promise<PickedFile | null> {
  if (file.size > MAX_BYTES) {
    toast.error(`${file.name} is larger than 25 MB`);
    return null;
  }
  const path = `${orgId}/${crypto.randomUUID()}-${file.name.replace(/[^\w.\-]+/g, "_").slice(-80)}`;
  const { error } = await getSupabaseBrowserClient().storage.from("marketplace-files").upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (error) {
    toast.error(`${file.name} didn't upload. Use a photo (JPG, PNG, WebP, HEIC) or a PDF.`);
    return null;
  }
  return { path, file_name: file.name, content_type: file.type, shared: true, preview: file.type.startsWith("image/") ? URL.createObjectURL(file) : undefined };
}

/**
 * Add photos and documents. On a phone the button offers the camera. Files are scanned for malware
 * after upload and removed if infected.
 */
export function AttachmentPicker({
  orgId,
  files,
  onChange,
  max,
  showShare = false,
  compact = false,
  id,
  disabled = false,
  onUploadingChange,
}: {
  orgId: string;
  files: PickedFile[];
  onChange: (next: PickedFile[] | ((cur: PickedFile[]) => PickedFile[])) => void;
  max: number;
  /** Job posts only: unshared files stay private until engagement. */
  showShare?: boolean;
  compact?: boolean;
  id?: string;
  disabled?: boolean;
  onUploadingChange?: (uploading: boolean) => void;
}) {
  const [uploading, setUploading] = React.useState(false);
  const input = React.useRef<HTMLInputElement>(null);
  const full = files.length >= max;

  async function add(list: FileList | null) {
    if (!list?.length) return;
    setUploading(true);
    onUploadingChange?.(true);
    for (const file of Array.from(list).slice(0, Math.max(0, max - files.length))) {
      const picked = await uploadMarketplaceFile(orgId, file);
      if (picked) onChange((cur) => [...cur, picked]);
    }
    if (list.length > max - files.length) toast.message(`Up to ${max} files`);
    setUploading(false);
    onUploadingChange?.(false);
    if (input.current) input.current.value = "";
  }

  const box = compact ? "size-16" : "size-24";
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-wrap gap-2">
        {files.map((f) => (
          <li key={f.path} className="flex flex-col items-center gap-1">
            <div className={cn("relative overflow-hidden rounded-[10px] border border-stroke bg-surface-muted", box)}>
              {f.preview && isShowableImage(f.file_name) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={f.preview} alt={f.file_name} className="size-full object-cover" />
              ) : (
                <span className="flex size-full flex-col items-center justify-center gap-1 p-1 text-center text-[10.5px] break-all text-ink-muted">
                  <FileText className="size-4" aria-hidden />
                  <span className="line-clamp-2">{f.file_name}</span>
                </span>
              )}
              <button
                type="button"
                aria-label={`Remove ${f.file_name}`}
                onClick={() => onChange((cur) => cur.filter((y) => y.path !== f.path))}
                className="absolute top-1 right-1 rounded-full bg-black/60 p-0.5 text-white hover:bg-black/80"
              >
                <X className="size-3.5" />
              </button>
            </div>
            {showShare ? (
              <label className="flex items-center gap-1 text-[12px] text-ink-muted">
                <input
                  type="checkbox"
                  checked={f.shared !== false}
                  onChange={(e) => onChange((cur) => cur.map((y) => (y.path === f.path ? { ...y, shared: e.target.checked } : y)))}
                  className="size-3.5 accent-[var(--brand)]"
                />
                Share
              </label>
            ) : null}
          </li>
        ))}
        {full ? null : (
          <li>
            <button
              type="button"
              onClick={() => input.current?.click()}
              disabled={uploading || disabled}
              className={cn(
                "flex flex-col items-center justify-center gap-1 rounded-[10px] border border-dashed border-stroke-strong text-[12px] text-ink-muted hover:border-brand hover:text-brand-ink disabled:opacity-60",
                box,
              )}
            >
              {uploading ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Camera className="size-5" aria-hidden />}
              {uploading ? "Uploading" : "Add photos"}
            </button>
          </li>
        )}
      </ul>
      <input
        ref={input}
        id={id}
        type="file"
        multiple
        accept="image/*,.heic,.heif,.pdf"
        className="sr-only"
        tabIndex={-1}
        aria-label="Add photos or documents"
        onChange={(e) => add(e.target.files)}
      />
    </div>
  );
}
