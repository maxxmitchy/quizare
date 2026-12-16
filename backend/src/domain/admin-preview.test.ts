import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { attemptCollectionName, hasAdminPreviewAccess, isAdminPreviewAttemptId } from "./admin-preview.js";

describe("administrator quiz preview isolation", () => {
  it("grants preview access only from administrator custom claims", () => {
    assert.equal(hasAdminPreviewAccess({ admin: true }), true);
    assert.equal(hasAdminPreviewAccess({ roles: ["ADMIN"] }), true);
    assert.equal(hasAdminPreviewAccess({ roles: ["MODERATOR"] }), false);
    assert.equal(hasAdminPreviewAccess({ roles: ["PARTICIPANT", "CREATOR"] }), false);
    assert.equal(hasAdminPreviewAccess(undefined), false);
  });

  it("stores preview attempts separately from official contestant attempts", () => {
    assert.equal(isAdminPreviewAttemptId("preview_att_123"), true);
    assert.equal(attemptCollectionName("preview_att_123"), "quiz_preview_attempts");
    assert.equal(isAdminPreviewAttemptId("att_123"), false);
    assert.equal(attemptCollectionName("att_123"), "quiz_attempts");
  });
});
