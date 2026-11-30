import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normalizeNigerianPhoneNumber, validateProfileInput } from "./profile.js";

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
  it("normalizes valid Nigerian mobile numbers to E.164", () => {
    assert.equal(normalizeNigerianPhoneNumber("08012345678"), "+2348012345678");
    assert.equal(normalizeNigerianPhoneNumber("+234 801 234 5678"), "+2348012345678");
    assert.equal(normalizeNigerianPhoneNumber("2348012345678"), "+2348012345678");
    assert.equal(normalizeNigerianPhoneNumber("080-1234-5678"), "+2348012345678");
    assert.equal(normalizeNigerianPhoneNumber("07012345678"), "+2347012345678");
  });
  it("rejects invalid or non-Nigerian phone numbers", () => {
    for (const phone of ["0801234567", "+14155552671", "abc", "", null]) {
      assert.equal(normalizeNigerianPhoneNumber(phone), null);
    }
    assert.equal(validateProfileInput({ displayName: "Ada", handle: "ada_01", bio: "", phoneNumber: "123" }).ok, false);
  });
  it("preserves an existing phone number when profile updates omit it", () => {
    assert.deepEqual(validateProfileInput({ displayName: "Ada", handle: "ada_01", bio: "" }), {
      ok: true, value: { displayName: "Ada", handle: "ada_01", bio: "" },
    });
  });
  it("rejects unknown/non-object payloads", () => {
    assert.equal(validateProfileInput(null).ok, false);
    assert.equal(validateProfileInput([]).ok, false);
  });
});
