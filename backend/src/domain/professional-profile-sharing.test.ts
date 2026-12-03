import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_PROFESSIONAL_PROFILE_SHARING,
  validateProfessionalProfileSharing,
} from "./professional-profile-sharing.js";

describe("professional profile sharing", () => {
  it("defaults every profile section to private and disabled", () => {
    assert.deepEqual(DEFAULT_PROFESSIONAL_PROFILE_SHARING, {
      visibility: "private",
      fields: {
        professionalIdentity: false,
        selfReportedSkills: false,
        interests: false,
        ambitions: false,
        completedWork: false,
        verifiedCapabilities: false,
        independentReviews: false,
      },
    });
  });

  it("accepts an explicit public profile with only selected fields enabled", () => {
    const result = validateProfessionalProfileSharing({
      visibility: "public",
      fields: { professionalIdentity: true, completedWork: true },
    });
    assert.deepEqual(result, {
      ok: true,
      value: {
        visibility: "public",
        fields: {
          ...DEFAULT_PROFESSIONAL_PROFILE_SHARING.fields,
          professionalIdentity: true,
          completedWork: true,
        },
      },
    });
  });

  it("rejects attempts to include private identity, account or arbitrary fields", () => {
    assert.equal(validateProfessionalProfileSharing({ visibility: "public", uid: "other" }).ok, false);
    assert.equal(validateProfessionalProfileSharing({
      visibility: "public", fields: { email: true },
    }).ok, false);
    assert.equal(validateProfessionalProfileSharing({
      visibility: "public", fields: { selfReportedSkills: "yes" },
    }).ok, false);
    assert.equal(validateProfessionalProfileSharing({ visibility: "unlisted", fields: {} }).ok, false);
  });

  it("supports revoking public visibility without losing field preferences", () => {
    const result = validateProfessionalProfileSharing({
      visibility: "private",
      fields: { selfReportedSkills: true, verifiedCapabilities: true },
    });
    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.value.visibility, "private");
      assert.equal(result.value.fields.selfReportedSkills, true);
      assert.equal(result.value.fields.verifiedCapabilities, true);
    }
  });
});
