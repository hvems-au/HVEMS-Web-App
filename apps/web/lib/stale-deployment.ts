/**
 * True when an error comes from a page built by an earlier release calling the
 * current one: a Server Action ID that no longer exists, or a script chunk that
 * was replaced. Reloading the page fixes both.
 */
export function isStaleDeploymentError(error: { name?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const text = `${error.name ?? ""} ${error.message ?? ""}`;
  return /UnrecognizedActionError|Failed to find Server Action|Server Action .* was not found|ChunkLoadError|Loading chunk [\w-]+ failed/i.test(text);
}
