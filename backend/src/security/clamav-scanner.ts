import { createConnection } from "node:net";

export type MalwareScanResult =
  | { status: "clean" }
  | { status: "infected"; signature: string }
  | { status: "unavailable" };

export type ClamAvConfig = {
  host: string;
  port: number;
  timeoutMs: number;
};

const CHUNK_BYTES = 64 * 1024;
const MAX_RESPONSE_BYTES = 4096;

/** Sends a bounded buffer to a private clamd TCP endpoint using INSTREAM. */
export async function scanWithClamAv(
  bytes: Buffer,
  config: ClamAvConfig,
): Promise<MalwareScanResult> {
  if (!config.host || !Number.isInteger(config.port) || config.port < 1 || config.port > 65_535 ||
      !Number.isInteger(config.timeoutMs) || config.timeoutMs < 500 || config.timeoutMs > 30_000) {
    return { status: "unavailable" };
  }

  return new Promise((resolve) => {
    let response = Buffer.alloc(0);
    let settled = false;
    let deadline: NodeJS.Timeout | undefined;
    const finish = (result: MalwareScanResult) => {
      if (settled) return;
      settled = true;
      if (deadline) clearTimeout(deadline);
      socket.destroy();
      resolve(result);
    };
    const socket = createConnection({ host: config.host, port: config.port });
    deadline = setTimeout(() => finish({ status: "unavailable" }), config.timeoutMs);
    socket.setTimeout(config.timeoutMs);
    socket.once("connect", () => {
      socket.write(Buffer.from("zINSTREAM\0", "ascii"));
      for (let offset = 0; offset < bytes.length; offset += CHUNK_BYTES) {
        const chunk = bytes.subarray(offset, Math.min(offset + CHUNK_BYTES, bytes.length));
        const length = Buffer.allocUnsafe(4);
        length.writeUInt32BE(chunk.length, 0);
        socket.write(length);
        socket.write(chunk);
      }
      const terminator = Buffer.alloc(4);
      terminator.writeUInt32BE(0, 0);
      socket.end(terminator);
    });
    socket.on("data", (chunk: Buffer) => {
      response = Buffer.concat([response, chunk]);
      if (response.length > MAX_RESPONSE_BYTES) {
        finish({ status: "unavailable" });
        return;
      }
    });
    socket.once("end", () => {
      const message = response.toString("utf8").replace(/\0+$/, "").trim();
      if (/^stream:\s*OK$/i.test(message)) finish({ status: "clean" });
      else {
        const infected = message.match(/^stream:\s*(.+?)\s+FOUND$/i);
        if (infected) finish({ status: "infected", signature: infected[1] ?? "unknown" });
        else finish({ status: "unavailable" });
      }
    });
    socket.once("error", () => finish({ status: "unavailable" }));
    socket.once("timeout", () => finish({ status: "unavailable" }));
  });
}
