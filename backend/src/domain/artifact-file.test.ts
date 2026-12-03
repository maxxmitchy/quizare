import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ARTIFACT_FILE_MAX_BYTES,
  buildArtifactFileObjectPath,
  canTransitionArtifactFile,
  sanitizeArtifactFileName,
  validateArtifactFileUploadInput,
} from "./artifact-file.js";

describe("private artifact file policy", () => {
  it("accepts an allowlisted file and returns only validated fields", () => {
    const result = validateArtifactFileUploadInput({
      opportunityId: "opportunity_1",
      artifactId: "artifact_1",
      fileName: "diagnostic report.pdf",
      contentType: "application/pdf",
      sizeBytes: 1024,
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.deepEqual(result.value, {
        opportunityId: "opportunity_1",
        artifactId: "artifact_1",
        fileName: "diagnostic report.pdf",
        contentType: "application/pdf",
        sizeBytes: 1024,
      });
    }
  });

  it("strips path components and unsafe filename characters", () => {
    assert.equal(sanitizeArtifactFileName("../../private\\report final.pdf"), "report final.pdf");
    assert.equal(sanitizeArtifactFileName("résumé.pdf"), "r_sum_.pdf");
    assert.equal(sanitizeArtifactFileName("..."), null);
    assert.equal(sanitizeArtifactFileName(""), null);
  });

  it("rejects system fields and unapproved MIME types", () => {
    const base = {
      opportunityId: "opportunity_1", artifactId: "artifact_1",
      fileName: "payload.exe", contentType: "application/x-msdownload", sizeBytes: 100,
    };
    assert.equal(validateArtifactFileUploadInput({ ...base, ownerUid: "attacker" }).ok, false);
    const invalidType = validateArtifactFileUploadInput(base);
    assert.equal(invalidType.ok, false);
    if (!invalidType.ok) assert.equal(invalidType.code, "UNSUPPORTED_FILE_TYPE");
  });

  it("enforces positive safe sizes and the 20 MB ceiling", () => {
    const base = {
      opportunityId: "opportunity_1", artifactId: "artifact_1",
      fileName: "report.pdf", contentType: "application/pdf",
    };
    assert.equal(validateArtifactFileUploadInput({ ...base, sizeBytes: 0 }).ok, false);
    assert.equal(validateArtifactFileUploadInput({ ...base, sizeBytes: Number.MAX_SAFE_INTEGER + 1 }).ok, false);
    assert.equal(validateArtifactFileUploadInput({ ...base, sizeBytes: ARTIFACT_FILE_MAX_BYTES + 1 }).ok, false);
    assert.equal(validateArtifactFileUploadInput({ ...base, sizeBytes: ARTIFACT_FILE_MAX_BYTES }).ok, true);
  });

  it("allows only forward-safe lifecycle transitions", () => {
    assert.equal(canTransitionArtifactFile("upload_pending", "available"), true);
    assert.equal(canTransitionArtifactFile("available", "deleting"), true);
    assert.equal(canTransitionArtifactFile("deleting", "available"), true);
    assert.equal(canTransitionArtifactFile("deleted", "available"), false);
    assert.equal(canTransitionArtifactFile("available", "upload_pending"), false);
  });

  it("builds owner-scoped private object paths and rejects invalid identities", () => {
    assert.equal(
      buildArtifactFileObjectPath("user_1", "opportunity_1", "artifact_1", "file_1"),
      "upshift/private/user_1/opportunity_1/artifact_1/file_1",
    );
    assert.throws(() => buildArtifactFileObjectPath("../user", "opportunity_1", "artifact_1", "file_1"));
  });
});
