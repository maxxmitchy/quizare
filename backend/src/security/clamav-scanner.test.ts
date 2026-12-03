import assert from "node:assert/strict";
import { createServer } from "node:net";
import { describe, it } from "node:test";
import { scanWithClamAv } from "./clamav-scanner.js";

async function withScanner(reply: string | null, run: (port: number, received: () => Buffer) => Promise<void>) {
  let received = Buffer.alloc(0);
  const server = createServer((socket) => {
    socket.on("data", (chunk) => { received = Buffer.concat([received, chunk]); });
    socket.on("end", () => { if (reply !== null) socket.end(Buffer.from(reply + "\0")); });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  try {
    await run(address.port, () => received);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

describe("ClamAV INSTREAM scanner", () => {
  it("streams the file using bounded INSTREAM framing and accepts a clean response", async () => {
    const bytes = Buffer.from("safe evidence file");
    await withScanner("stream: OK", async (port, received) => {
      const result = await scanWithClamAv(bytes, { host: "127.0.0.1", port, timeoutMs: 2_000 });
      assert.deepEqual(result, { status: "clean" });
      assert.equal(received().subarray(0, 10).toString("ascii"), "zINSTREAM\0");
      assert.ok(received().includes(bytes));
      assert.equal(received().subarray(-4).readUInt32BE(0), 0);
    });
  });

  it("rejects a file reported as infected without exposing scanner details to the route", async () => {
    await withScanner("stream: Eicar-Test-Signature FOUND", async (port) => {
      const result = await scanWithClamAv(Buffer.from("infected"), { host: "127.0.0.1", port, timeoutMs: 2_000 });
      assert.deepEqual(result, { status: "infected", signature: "Eicar-Test-Signature" });
    });
  });

  it("fails closed when the scanner is unreachable or returns an unknown response", async () => {
    const unavailable = await scanWithClamAv(Buffer.from("file"), { host: "127.0.0.1", port: 1, timeoutMs: 500 });
    assert.deepEqual(unavailable, { status: "unavailable" });
    await withScanner("stream: ERROR", async (port) => {
      const result = await scanWithClamAv(Buffer.from("file"), { host: "127.0.0.1", port, timeoutMs: 2_000 });
      assert.deepEqual(result, { status: "unavailable" });
    });
  });

  it("enforces a hard deadline when the scanner accepts but never responds", async () => {
    await withScanner(null, async (port) => {
      const started = Date.now();
      const result = await scanWithClamAv(Buffer.from("file"), { host: "127.0.0.1", port, timeoutMs: 500 });
      assert.deepEqual(result, { status: "unavailable" });
      assert.ok(Date.now() - started < 2_000);
    });
  });\n\n  it("rejects invalid scanner bounds", async () => {
    const result = await scanWithClamAv(Buffer.from("file"), { host: "", port: 0, timeoutMs: 1 });
    assert.deepEqual(result, { status: "unavailable" });
  });
});
