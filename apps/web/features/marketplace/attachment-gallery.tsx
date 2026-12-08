import { FileText, ImageOff } from "lucide-react";
import { cn } from "../../lib/utils";

/** Browsers can show these inline; HEIC and PDFs show as a file chip. */
const SHOWABLE_IMAGE = /\.(jpe?g|png|webp|gif)$/i;

export const isShowableImage = (name: string) => SHOWABLE_IMAGE.test(name);

/** The name a person gave the file: uploads are stored as `<org>/<uuid>-<name>`. */
export function attachmentName(path: string): string {
  const last = path.split("/").pop() ?? path;
  return last.replace(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-/i, "");
}

type Links = Map<string, string> | Record<string, string> | undefined;
const linkFor = (links: Links, path: string) => (links instanceof Map ? links.get(path) : links?.[path]);

/**
 * Photos as thumbnails that open full size, other files as chips. A file without a link was removed
 * (for example quarantined by the malware scan) or can't be seen by this person.
 */
export function AttachmentGallery({
  files,
  links,
  size = "md",
  className,
}: {
  files: { path: string; file_name?: string }[];
  links: Links;
  size?: "sm" | "md";
  className?: string;
}) {
  if (!files.length) return null;
  const photos = files.filter((f) => isShowableImage(f.file_name ?? f.path));
  const others = files.filter((f) => !isShowableImage(f.file_name ?? f.path));
  const box = size === "sm" ? "size-20" : "size-28";
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {photos.length ? (
        <ul className="flex flex-wrap gap-2" aria-label="Photos">
          {photos.map((f) => {
            const href = linkFor(links, f.path);
            const name = f.file_name ?? attachmentName(f.path);
            return (
              <li key={f.path}>
                {href ? (
                  <a href={href} target="_blank" rel="noreferrer" className={cn("block overflow-hidden rounded-[10px] border border-stroke bg-surface-muted", box)} title={name}>
                    {/* Signed, short-lived storage links: next/image can't optimise them. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={href} alt={name} className="size-full object-cover" loading="lazy" />
                  </a>
                ) : (
                  <span className={cn("flex flex-col items-center justify-center gap-1 rounded-[10px] border border-dashed border-stroke-strong p-2 text-center text-[11px] text-ink-subtle", box)}>
                    <ImageOff className="size-4" aria-hidden /> Not available
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
      {others.length ? (
        <ul className="flex flex-wrap gap-2" aria-label="Files">
          {others.map((f) => {
            const href = linkFor(links, f.path);
            const name = f.file_name ?? attachmentName(f.path);
            return (
              <li key={f.path}>
                {href ? (
                  <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-full border border-stroke-strong px-3 py-1 text-[13px] text-link hover:underline">
                    <FileText className="size-3.5" aria-hidden /> {name}
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-stroke-strong px-3 py-1 text-[13px] text-ink-muted">
                    <FileText className="size-3.5" aria-hidden /> {name}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
