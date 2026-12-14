import { randomUUID } from "node:crypto";
import { Buffer } from "node:buffer";
import {
  buildLearnAssetKey,
  createR2PresignedUrl,
  deleteR2Object,
  getR2PublicUrl,
  readR2Config,
  verifyR2Object,
} from "../src/domain/r2-storage.js";

const config = readR2Config();
if (!config) throw new Error("Configure all R2_* variables before running the R2 smoke test.");

const key = buildLearnAssetKey("r2-smoke-test", randomUUID());
const payload = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x00,
]);
let uploaded = false;

try {
  const signed = createR2PresignedUrl("PUT", key, config, { contentType: "image/png" });
  const put = await fetch(signed.url, { method: "PUT", headers: signed.headers, body: payload });
  if (!put.ok) throw new Error("R2 presigned PUT failed with HTTP " + put.status + ".");
  uploaded = true;

  const verified = await verifyR2Object(key, config);
  if (!verified || verified.sizeBytes !== payload.byteLength || verified.contentType !== "image/png") {
    throw new Error("R2 server-side HEAD and image-signature verification failed.");
  }

  const publicResponse = await fetch(getR2PublicUrl(key, config));
  if (!publicResponse.ok) throw new Error("R2 public custom-domain read failed with HTTP " + publicResponse.status + ".");
  const publicBytes = Buffer.from(await publicResponse.arrayBuffer());
  if (!publicBytes.equals(payload)) throw new Error("R2 public read returned different object bytes.");

  await deleteR2Object(key, config);
  uploaded = false;
  const deleted = await fetch(getR2PublicUrl(key, config));
  if (deleted.status !== 404) throw new Error("R2 public object remained readable after deletion.");

  process.stdout.write("PASS: R2 presigned upload, server verification, public custom-domain read and deletion.\n");
} finally {
  if (uploaded) await deleteR2Object(key, config).catch(() => {});
}
