export interface ProfileInput {
  displayName: string;
  handle: string;
  bio: string;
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

  if (displayName.length < 2 || displayName.length > 80) {
    return { ok: false, message: "Display name must contain between 2 and 80 characters." };
  }
  if (handle.length < 3 || handle.length > 30 || !HANDLE_PATTERN.test(handle)) {
    return { ok: false, message: "Username must be 3–30 characters and use only letters, numbers, and underscores." };
  }
  if (bio.length > 280) {
    return { ok: false, message: "Bio must be 280 characters or fewer." };
  }
  return { ok: true, value: { displayName, handle, bio } };
}
