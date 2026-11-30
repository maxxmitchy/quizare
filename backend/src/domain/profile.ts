export interface ProfileInput {
  displayName: string;
  handle: string;
  bio: string;
  phoneNumber?: string;
}

export function normalizeNigerianPhoneNumber(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const compact = input.trim().replace(/[\\s().-]/g, "");
  const digits = compact.replace(/^\\+/, "");
  let national: string;
  if (/^0[789][01]\\d{8}$/.test(digits)) {
    national = digits.slice(1);
  } else if (/^(?:234)?[789][01]\\d{8}$/.test(digits)) {
    national = digits.startsWith("234") ? digits.slice(3) : digits;
  } else {
    return null;
  }
  return `+234${national}`;
}

const HANDLE_PATTERN = /^[a-zA-Z0-9_]+$/;

export function validateProfileInput(input: unknown):
  | { ok: true; value: ProfileInput }
  | { ok: false; message: string } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, message: "Profile details are required." };
  }
  const value = input as Record<string, unknown>;
  const displayName = typeof value.displayName === "string" ? value.displayName.trim() : "";
  const handle = typeof value.handle === "string" ? value.handle.trim().replace(/^@/, "").toLowerCase() : "";
  const bio = typeof value.bio === "string" ? value.bio.trim() : "";
  const hasPhoneNumber = Object.prototype.hasOwnProperty.call(value, "phoneNumber");
  const phoneNumber = hasPhoneNumber ? normalizeNigerianPhoneNumber(value.phoneNumber) : undefined;

  if (displayName.length < 2 || displayName.length > 80) {
    return { ok: false, message: "Display name must contain between 2 and 80 characters." };
  }
  if (handle.length < 3 || handle.length > 30 || !HANDLE_PATTERN.test(handle)) {
    return { ok: false, message: "Username must be 3–30 characters and use only letters, numbers, and underscores." };
  }
  if (bio.length > 280) {
    return { ok: false, message: "Bio must be 280 characters or fewer." };
  }
  if (hasPhoneNumber && !phoneNumber) {
    return { ok: false, message: "Enter a valid Nigerian mobile number, e.g. 08012345678 or +2348012345678." };
  }
  return { ok: true, value: { displayName, handle, bio, ...(phoneNumber ? { phoneNumber } : {}) } };
}
