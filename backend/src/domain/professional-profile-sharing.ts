export type ProfessionalProfileVisibility = "private" | "public";

export interface ProfessionalProfileShareFields {
  professionalIdentity: boolean;
  selfReportedSkills: boolean;
  interests: boolean;
  ambitions: boolean;
  completedWork: boolean;
  verifiedCapabilities: boolean;
  independentReviews: boolean;
}

export interface ProfessionalProfileSharing {
  visibility: ProfessionalProfileVisibility;
  fields: ProfessionalProfileShareFields;
}

export const DEFAULT_PROFESSIONAL_PROFILE_SHARING: ProfessionalProfileSharing = {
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
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const FIELD_NAMES = Object.keys(DEFAULT_PROFESSIONAL_PROFILE_SHARING.fields) as Array<keyof ProfessionalProfileShareFields>;

/** Strict allowlist: sharing settings cannot smuggle identity, role or account data into the profile. */
export function validateProfessionalProfileSharing(input: unknown):
  | { ok: true; value: ProfessionalProfileSharing }
  | { ok: false; message: string } {
  if (!isRecord(input) || Object.keys(input).some((key) => !["visibility", "fields"].includes(key))) {
    return { ok: false, message: "Provide only profile visibility and field-sharing settings." };
  }
  if (input.visibility !== "private" && input.visibility !== "public") {
    return { ok: false, message: "Profile visibility must be private or public." };
  }
  if (!isRecord(input.fields) || Object.keys(input.fields).some((key) => !FIELD_NAMES.includes(key as keyof ProfessionalProfileShareFields))) {
    return { ok: false, message: "Profile sharing contains an unsupported field." };
  }
  const fields = { ...DEFAULT_PROFESSIONAL_PROFILE_SHARING.fields };
  for (const name of FIELD_NAMES) {
    const value = input.fields[name];
    if (value !== undefined && typeof value !== "boolean") {
      return { ok: false, message: "Each profile-sharing option must be true or false." };
    }
    if (value !== undefined) fields[name] = value;
  }
  return { ok: true, value: { visibility: input.visibility, fields } };
}
