import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateCommunityCommentInput, validateCommunityPostInput, validateCommunityReportInput } from "./community.js";

describe("UPSHIFT Community content validation", () => {
  it("accepts member discussions and private drafts", () => {
    const post = { title: "Share a pharmacy workflow lesson", body: "What practical process has helped your team reduce avoidable expiry risk?", visibility: "members", tags: ["pharmacy", "operations"] };
    assert.equal(validateCommunityPostInput(post).ok, true);
    assert.equal(validateCommunityPostInput({ ...post, visibility: "private" }).ok, true);
  });
  it("rejects invalid visibility, oversized content and uncontrolled fields", () => {
    const post = { title: "Share a pharmacy workflow lesson", body: "What practical process has helped your team reduce avoidable expiry risk?", visibility: "public", tags: [] };
    assert.equal(validateCommunityPostInput(post).ok, false);
    assert.equal(validateCommunityPostInput({ ...post, visibility: "members", ownerUid: "forged" }).ok, false);
    assert.equal(validateCommunityPostInput({ ...post, visibility: "members", body: "x".repeat(5001) }).ok, false);
  });
  it("bounds comments and reports", () => {
    assert.equal(validateCommunityCommentInput({ body: "Useful comment" }).ok, true);
    assert.equal(validateCommunityCommentInput({ body: "x" }).ok, false);
    assert.equal(validateCommunityReportInput({ targetType: "post", targetId: "0123456789012345", reason: "privacy", details: "This appears to expose private contact information." }).ok, true);
    assert.equal(validateCommunityReportInput({ targetType: "post", targetId: "short", reason: "spam", details: "" }).ok, false);
  });
});
