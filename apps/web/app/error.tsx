"use client";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { isStaleDeploymentError } from "@/lib/stale-deployment";

const RELOAD_KEY = "hvems.stale-reload";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // A page left open across a new release calls actions the new release no longer
  // has ("Failed to find Server Action"). A reload fixes it; do it once, not in a loop.
  const stale = isStaleDeploymentError(error);
  React.useEffect(() => {
    if (!stale) return;
    let last = 0;
    try {
      last = Number(sessionStorage.getItem(RELOAD_KEY) ?? 0);
      sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    } catch {
      // Storage blocked: still reload once.
    }
    if (Date.now() - last > 30_000) window.location.reload();
  }, [stale]);

  if (stale) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-4 text-center">
        <h1 className="text-h3 font-semibold text-ink">HVEMS has been updated</h1>
        <p className="max-w-md text-[14px] text-ink-subtle">This page was opened before the update. Reload it and try again; nothing you had saved is lost.</p>
        <Button onClick={() => window.location.reload()}>Reload the page</Button>
      </div>
    );
  }
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="text-h3 font-semibold text-ink">Something went wrong</h1>
      <p className="max-w-md text-[14px] text-ink-subtle">The error has been recorded. Try again, and contact HVEMS support if it keeps happening.</p>
      <Button onClick={reset}>Try again</Button>
    </div>
  );
}
