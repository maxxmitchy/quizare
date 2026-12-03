import { createHash } from "node:crypto";
import express, { Router } from "express";
import { Readable } from "node:stream";
import rateLimit from "express-rate-limit";
import { requireAuth } from "../middleware/require-auth.js";
import { ARTIFACT_FILE_MAX_BYTES, validateArtifactFileContent, validateArtifactFileUploadInput } from "../domain/artifact-file.js";
import { adminDb } from "../firebase.js";
import { config } from "../config.js";
import { ArtifactFileStore, ArtifactFileStoreError } from "../repositories/artifact-file-store.js";
import { createPrivateObjectStorage } from "../storage/private-object-storage.js";
import type { ArtifactFileRecord } from "../domain/artifact-file.js";
import { scanWithClamAv } from "../security/clamav-scanner.js";

export const artifactFilesRouter = Router();
artifactFilesRouter.use(requireAuth);
const store = new ArtifactFileStore(adminDb);
const uploadLimit = rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: "draft-8", legacyHeaders: false });
type Actor = NonNullable<Express.Request["firebaseUser"]>;
const uid = (user: Actor) => user.uid;
const fail = (res: import("express").Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });
const publicFile = (file: ArtifactFileRecord) => ({
  id: file.id, opportunityId: file.opportunityId, artifactId: file.artifactId,
  fileName: file.fileName, contentType: file.contentType, sizeBytes: file.sizeBytes,
  status: file.status, createdAtMs: file.createdAtMs, uploadedAtMs: file.uploadedAtMs,
});
const privateStorage = () => {
  if (config.privateStorage.provider === "firebase" && !config.privateStorage.bucket) {
    throw Object.assign(new Error("Private artifact storage is not configured for this environment."), {
      status: 503, code: "STORAGE_NOT_CONFIGURED",
    });
  }
  return createPrivateObjectStorage(config.privateStorage);
};
const handleStoreError = (error: unknown, res: import("express").Response) => {
  if (error instanceof ArtifactFileStoreError) return fail(res, error.status, error.code, error.message);
  return false;
};

artifactFilesRouter.get("/opportunities/:opportunityId/artifacts/:artifactId/files", async (req, res, next) => {
  try {
    const files = await store.listOwned(uid(req.firebaseUser!), req.params.opportunityId, req.params.artifactId);
    return res.status(200).json({ files: files.map(publicFile) });
  } catch (error) {
    if (handleStoreError(error, res)) return;
    return next(error);
  }
});

artifactFilesRouter.post(
  "/opportunities/:opportunityId/artifacts/:artifactId/files",
  uploadLimit,
  express.raw({ type: "*/*", limit: ARTIFACT_FILE_MAX_BYTES }),
  async (req, res, next) => {
    let pending: ArtifactFileRecord | undefined;
    try {
      if (!Buffer.isBuffer(req.body)) return fail(res, 400, "FILE_BODY_REQUIRED", "Send the file bytes as the request body.");
      const contentType = (req.header("content-type") ?? "").split(";")[0]?.trim().toLowerCase();
      let fileName = req.header("x-file-name");
      if (fileName) { try { fileName = decodeURIComponent(fileName); } catch { return fail(res, 400, "INVALID_FILE_UPLOAD", "The filename encoding is invalid."); } }
      const validation = validateArtifactFileUploadInput({
        opportunityId: req.params.opportunityId,
        artifactId: req.params.artifactId,
        fileName,
        contentType,
        sizeBytes: req.body.byteLength,
      });
      if (!validation.ok) return fail(res, 400, validation.code, validation.message);
      const contentValidation = validateArtifactFileContent(validation.value.contentType, req.body);
      if (!contentValidation.ok) return fail(res, 400, contentValidation.code, contentValidation.message);
      if (!config.artifactMalwareScanner) {
        return fail(res, 503, "MALWARE_SCANNER_UNAVAILABLE", "Private file uploads are temporarily unavailable because malware scanning is not configured.");
      }
      const scan = await scanWithClamAv(req.body, config.artifactMalwareScanner);
      if (scan.status === "unavailable") {
        return fail(res, 503, "MALWARE_SCANNER_UNAVAILABLE", "Private file uploads are temporarily unavailable because malware scanning could not be completed.");
      }
      if (scan.status === "infected") {
        return fail(res, 422, "MALWARE_DETECTED", "The uploaded file did not pass the security scan.");
      }
      const storage = privateStorage();
      pending = await store.createPending(uid(req.firebaseUser!), validation.value);
      const checksum = createHash("sha256").update(req.body).digest("base64");
      await storage.putObject({
        key: pending.objectPath,
        body: Readable.from([req.body]),
        contentLength: req.body.byteLength,
        contentType: validation.value.contentType,
        checksumSha256: checksum,
        metadata: { ownerUid: pending.ownerUid, opportunityId: pending.opportunityId, artifactId: pending.artifactId, fileId: pending.id },
      });
      const file = await store.markAvailable(uid(req.firebaseUser!), pending.id, checksum);
      return res.status(201).json({ file: publicFile(file) });
    } catch (error) {
      if (pending) {
        try {
          await privateStorage().deleteObject(pending.objectPath);
        } catch { /* Keep the rejected/pending record for reconciliation if provider cleanup is unavailable. */ }
        await store.markRejected(uid(req.firebaseUser!), pending.id).catch(() => undefined);
      }
      if (handleStoreError(error, res)) return;
      return next(error);
    }
  },
);

artifactFilesRouter.get("/opportunities/:opportunityId/artifacts/:artifactId/files/:fileId", async (req, res, next) => {
  try {
    const file = await store.getOwned(uid(req.firebaseUser!), req.params.opportunityId, req.params.artifactId, req.params.fileId);
    if (file.status !== "available") return fail(res, 404, "ARTIFACT_FILE_NOT_FOUND", "Artifact file not found.");
    const object = await privateStorage().getObject(file.objectPath);
    if (!object) return fail(res, 404, "ARTIFACT_FILE_NOT_FOUND", "Artifact file not found.");
    if (object.metadata.contentLength !== file.sizeBytes || object.metadata.contentType !== file.contentType ||
        object.metadata.checksumSha256 !== file.sha256) {
      object.body.destroy();
      return fail(res, 409, "ARTIFACT_FILE_INTEGRITY_MISMATCH", "The stored file could not be verified.");
    }
    res.setHeader("Content-Type", file.contentType);
    res.setHeader("Content-Length", String(file.sizeBytes));
    res.setHeader("Content-Disposition", `attachment; filename="${file.fileName.replace(/["\\\\]/g, "_")}"`);
    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    res.setHeader("X-Content-Type-Options", "nosniff");
    object.body.on("error", () => res.destroy());
    object.body.pipe(res);
    return;
  } catch (error) {
    if (handleStoreError(error, res)) return;
    return next(error);
  }
});

artifactFilesRouter.delete("/opportunities/:opportunityId/artifacts/:artifactId/files/:fileId", async (req, res, next) => {
  try {
    const file = await store.beginDelete(uid(req.firebaseUser!), req.params.opportunityId, req.params.artifactId, req.params.fileId);
    if (file.status === "deleted") return res.status(200).json({ file: publicFile(file) });
    await privateStorage().deleteObject(file.objectPath);
    await store.finishDelete(uid(req.firebaseUser!), file.id);
    return res.status(200).json({ file: { ...publicFile(file), status: "deleted" } });
  } catch (error) {
    if (handleStoreError(error, res)) return;
    return next(error);
  }
});
