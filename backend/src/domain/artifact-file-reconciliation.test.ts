import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ArtifactFileRecord } from "./artifact-file.js";
import { classifyArtifactFileForReconciliation } from "./artifact-file-reconciliation.js";

const file: ArtifactFileRecord = {
  id: "file_123",
  ownerUid: "owner_123",
  opportunityId: "opportunity_123",
  artifactId: "artifact_123",
  objectPath: "upshift/private/owner_123/opportunity_123/artifact_123/file_123",
  fileName: "evidence.pdf",
  contentType: "application/pdf",
  sizeBytes: 128,
  status: "upload_pending",
  createdAtMs: 1,
  updatedAtMs: 1,
  uploadedAtMs: null,
  sha256: null,
};
const checksum = Buffer.alloc(32, 7).toString("base64");
const metadata = {
  contentLength: 128,
  contentType: "application/pdf",
  checksumSha256: checksum,
  customMetadata: {
    ownerUid: "owner_123",
    opportunityId: "opportunity_123",
    artifactId: "artifact_123",
    fileId: "file_123",
    checksumSha256: checksum,
  },
};

describe("private artifact reconciliation policy", () => {
  it("recovers only a pending object whose size, MIME, checksum and ownership metadata match", () => {
    assert.equal(classifyArtifactFileForReconciliation(file, metadata), "recover_available");
  });

  it("normalizes provider metadata key casing and separators", () => {
    assert.equal(classifyArtifactFileForReconciliation(file, {
      ...metadata,
      customMetadata: {
        owneruid: "owner_123",
        opportunityid: "opportunity_123",
        artifactid: "artifact_123",
        fileid: "file_123",
        checksumsha256: checksum,
      },
    }), "recover_available");
  });

  it("deletes a stale pending record when the object is missing", () => {
    assert.equal(classifyArtifactFileForReconciliation(file, null), "delete_invalid_or_stale");
  });

  it("rejects mismatched ownership, size, MIME or checksum metadata", () => {
    assert.equal(classifyArtifactFileForReconciliation(file, { ...metadata, contentLength: 127 }), "delete_invalid_or_stale");
    assert.equal(classifyArtifactFileForReconciliation(file, { ...metadata, contentType: "text/plain" }), "delete_invalid_or_stale");
    assert.equal(classifyArtifactFileForReconciliation(file, {
      ...metadata,
      customMetadata: { ...metadata.customMetadata, ownerUid: "another_owner" },
    }), "delete_invalid_or_stale");
    assert.equal(classifyArtifactFileForReconciliation(file, { ...metadata, checksumSha256: "invalid" }), "delete_invalid_or_stale");
  });

  it("retries rejected and deleting records but never touches available or deleted files", () => {
    assert.equal(classifyArtifactFileForReconciliation({ ...file, status: "rejected" }, null), "retry_delete");
    assert.equal(classifyArtifactFileForReconciliation({ ...file, status: "deleting" }, null), "retry_delete");
    assert.equal(classifyArtifactFileForReconciliation({ ...file, status: "available" }, metadata), "ignore");
    assert.equal(classifyArtifactFileForReconciliation({ ...file, status: "deleted" }, null), "ignore");
  });
});
