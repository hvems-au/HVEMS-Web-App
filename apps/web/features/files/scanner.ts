import "server-only";
import net from "node:net";

/**
 * Virus scanners for uploaded files (DOC-02). Chosen by environment:
 *   MALWARE_SCANNER=clamd         CLAMD_HOST, CLAMD_PORT (default 3310): a ClamAV daemon
 *   MALWARE_SCANNER=cloudmersive  CLOUDMERSIVE_API_KEY: Cloudmersive's hosted virus scan API
 * Unset: no scanner, uploads stay queued (nothing is blocked or deleted).
 */
export type ScanResult = { status: "clean" } | { status: "infected"; signature: string } | { status: "error"; error: string };

export interface Scanner {
  engine: string;
  scan(data: Uint8Array, fileName: string): Promise<ScanResult>;
}

/** clamd's reply to INSTREAM, e.g. "stream: OK" or "stream: Eicar-Signature FOUND". */
export function parseClamdReply(reply: string): ScanResult {
  const text = reply.replace(/\0/g, "").trim();
  if (/:\s*OK$/.test(text)) return { status: "clean" };
  const found = /:\s*(.+?)\s+FOUND$/.exec(text);
  if (found) return { status: "infected", signature: found[1]! };
  return { status: "error", error: text || "Empty reply from the scanner" };
}

/** Streams a file to clamd (INSTREAM: 4-byte big-endian length before each chunk, zero length to finish). */
export function clamdScan(data: Uint8Array, host: string, port: number, timeoutMs = 30_000): Promise<ScanResult> {
  return new Promise((resolve) => {
    let reply = "";
    let done = false;
    const finish = (r: ScanResult) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve(r);
    };
    const socket = net.createConnection({ host, port }, () => {
      socket.write("zINSTREAM\0");
      const CHUNK = 64 * 1024;
      for (let i = 0; i < data.length; i += CHUNK) {
        const part = data.subarray(i, i + CHUNK);
        const len = Buffer.alloc(4);
        len.writeUInt32BE(part.length, 0);
        socket.write(len);
        socket.write(part);
      }
      socket.write(Buffer.alloc(4));
    });
    socket.setTimeout(timeoutMs, () => finish({ status: "error", error: "The scanner timed out" }));
    socket.on("data", (chunk) => {
      reply += chunk.toString("utf8");
      if (reply.includes("\0")) finish(parseClamdReply(reply));
    });
    socket.on("end", () => finish(parseClamdReply(reply)));
    socket.on("error", (e) => finish({ status: "error", error: `Scanner unreachable: ${e.message}` }));
  });
}

async function cloudmersiveScan(data: Uint8Array, fileName: string, apiKey: string): Promise<ScanResult> {
  const form = new FormData();
  form.append("inputFile", new Blob([new Uint8Array(data)]), fileName);
  const res = await fetch("https://api.cloudmersive.com/virus/scan/file", { method: "POST", headers: { Apikey: apiKey }, body: form, signal: AbortSignal.timeout(45_000) }).catch(
    (e: Error) => ({ ok: false, status: 0, statusText: e.message }) as Response,
  );
  if (!res.ok) return { status: "error", error: `Scanner returned ${res.status} ${res.statusText}` };
  const body = (await res.json().catch(() => null)) as { CleanResult?: boolean; FoundViruses?: { VirusName?: string }[] | null } | null;
  if (body?.CleanResult === true) return { status: "clean" };
  if (body?.CleanResult === false) return { status: "infected", signature: body.FoundViruses?.map((v) => v.VirusName).filter(Boolean).join(", ") || "malware" };
  return { status: "error", error: "Unexpected reply from the scanner" };
}

export function scannerFromEnv(env: Record<string, string | undefined> = process.env): Scanner | null {
  const kind = (env.MALWARE_SCANNER ?? "").toLowerCase();
  if (kind === "clamd" && env.CLAMD_HOST) {
    const port = Number(env.CLAMD_PORT || 3310);
    return { engine: "clamd", scan: (data) => clamdScan(data, env.CLAMD_HOST!, port) };
  }
  if (kind === "cloudmersive" && env.CLOUDMERSIVE_API_KEY) {
    const key = env.CLOUDMERSIVE_API_KEY;
    return { engine: "cloudmersive", scan: (data, name) => cloudmersiveScan(data, name, key) };
  }
  return null;
}
