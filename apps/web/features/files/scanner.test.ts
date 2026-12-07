import net from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { clamdScan, parseClamdReply, scannerFromEnv } = await import("./scanner");

describe("clamd replies", () => {
  it("reads clean, infected and error replies", () => {
    expect(parseClamdReply("stream: OK\0")).toEqual({ status: "clean" });
    expect(parseClamdReply("stream: Win.Test.EICAR_HDB-1 FOUND\0")).toEqual({ status: "infected", signature: "Win.Test.EICAR_HDB-1" });
    expect(parseClamdReply("INSTREAM size limit exceeded. ERROR\0").status).toBe("error");
    expect(parseClamdReply("").status).toBe("error");
  });
});

describe("clamd INSTREAM", () => {
  let server: net.Server | null = null;
  afterEach(() => server?.close());

  /** A fake clamd: checks the framing, rebuilds the file and replies like ClamAV. */
  function fakeClamd(): Promise<number> {
    server = net.createServer((sock) => {
      let buf = Buffer.alloc(0);
      sock.on("data", (d) => {
        buf = Buffer.concat([buf, d]);
        const cmd = "zINSTREAM\0";
        if (buf.length < cmd.length) return;
        if (buf.subarray(0, cmd.length).toString() !== cmd) return sock.end("UNKNOWN COMMAND\0");
        let i = cmd.length;
        const parts: Buffer[] = [];
        while (i + 4 <= buf.length) {
          const len = buf.readUInt32BE(i);
          if (len === 0) {
            const file = Buffer.concat(parts).toString();
            return sock.end(file.includes("EICAR-STANDARD-ANTIVIRUS-TEST-FILE") ? "stream: Eicar-Signature FOUND\0" : "stream: OK\0");
          }
          if (i + 4 + len > buf.length) return;
          parts.push(buf.subarray(i + 4, i + 4 + len));
          i += 4 + len;
        }
      });
    });
    return new Promise((resolve) => server!.listen(0, "127.0.0.1", () => resolve((server!.address() as net.AddressInfo).port)));
  }

  it("streams a large file in chunks and gets a clean result", async () => {
    const port = await fakeClamd();
    const big = new Uint8Array(200_000).fill(65);
    expect(await clamdScan(big, "127.0.0.1", port)).toEqual({ status: "clean" });
  });

  it("detects the EICAR test file", async () => {
    const port = await fakeClamd();
    const eicar = new TextEncoder().encode("X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*");
    expect(await clamdScan(eicar, "127.0.0.1", port)).toEqual({ status: "infected", signature: "Eicar-Signature" });
  });

  it("reports an unreachable scanner as an error, not clean", async () => {
    const r = await clamdScan(new Uint8Array([1]), "127.0.0.1", 1, 2000);
    expect(r.status).toBe("error");
  });
});

describe("choosing a scanner", () => {
  it("is off unless configured", () => {
    expect(scannerFromEnv({})).toBeNull();
    expect(scannerFromEnv({ MALWARE_SCANNER: "clamd" })).toBeNull();
    expect(scannerFromEnv({ MALWARE_SCANNER: "clamd", CLAMD_HOST: "scan.internal" })?.engine).toBe("clamd");
    expect(scannerFromEnv({ MALWARE_SCANNER: "cloudmersive", CLOUDMERSIVE_API_KEY: "k" })?.engine).toBe("cloudmersive");
  });
});
