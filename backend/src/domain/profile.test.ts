import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateProfileInput } from "./profile.js";

describe("profile validation", () => {
  it("accepts a valid public profile", () => {
    assert.deepEqual(validateProfileInput({ displayName: "Ada Okafor", handle: "ada_okafor", bio: "Learner" }), {
      ok: true, value: { displayName: "Ada Okafor", handle: "ada_okafor", bio: "Learner" },
    });
  });
  it("normalizes a leading @ and surrounding whitespace", () => {
    assert.deepEqual(validateProfileInput({ displayName: " Ada ", handle: "@ada_01", bio: "  " }), {
      ok: true, value: { displayName: "Ada", handle: "ada_01", bio: "" },
    });
  });
  it("rejects invalid display names, usernames and long bios", () => {
    assert.equal(validateProfileInput({ displayName: "A", handle: "ada", bio: "" }).ok, false);
    assert.equal(validateProfileInput({ displayName: "Ada", handle: "a", bio: "" }).ok, false);
    assert.equal(validateProfileInput({ displayName: "Ada", handle: "bad handle", bio: "" }).ok, false);
    assert.equal(validateProfileInput({ displayName: "Ada", handle: "ada_01", bio: "x".repeat(281) }).ok, false);
  });
  it("rejects unknown/non-object payloads", () => {
    assert.equal(validateProfileInput(null).ok, false);
    assert.equal(validateProfileInput([]).ok, false);
  });
});
