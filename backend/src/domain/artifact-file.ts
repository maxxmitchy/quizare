/**
 * Private UPSHIFT artifact attachment policy.
 *
 * This module validates metadata and lifecycle transitions only. Storage object
 * access must remain behind the authenticated API; browser clients must never
 * receive bucket-wide credentials or public object URLs.
 */
export const ARTIFACT_FILE_MAX_BYTES = 20 * 1024 * 1024;
export const ARTIFACT_FILE_ALLOWED_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/plain",
  "text/csv",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
] as const;

export type ArtifactFileStatus = "upload_pending" | "available" | "deleting" | "deleted" | "rejected";
export type ArtifactFileMimeType = typeof ARTIFACT_FILE_ALLOWED_TYPES[number];

export interface ArtifactFileUploadInput {
  opportunityId: string;
  artifactId: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}

export interface ArtifactFileRecord extends ArtifactFileUploadInput {
  id: string;
  ownerUid: string;
  objectPath: string;
  status: ArtifactFileStatus;
  createdAtMs: number;
  updatedAtMs: number;
  uploadedAtMs: number | null;
  sha256: string | null;
}

export type ArtifactFileValidation<T> =
  | { ok: true; value: T }
  | { ok: false; code: string; message: string };

const isId = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(value);
const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const onlyKeys = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).every((key) => keys.includes(key));

export function sanitizeArtifactFileName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const leaf = value.trim().replace(/\\/g, "/").split("/").pop() ?? "";
  const safe = leaf
    .normalize("NFKC")
    .replace(/[\\u0000-\\u001f\\u007f]/g, "")
    .replace(/[^A-Za-z0-9._() -]/g, "_")
    .replace(/\\s+/g, " ")
    .replace(/^\\.+/, "")
    .slice(0, 120)
    .trim();
  if (!safe || safe === "." || safe === "..") return null;
  return safe;
}

export function validateArtifactFileUploadInput(input: unknown): ArtifactFileValidation<ArtifactFileUploadInput> {
  if (!isPlainRecord(input) || !onlyKeys(input, ["opportunityId", "artifactId", "fileName", "contentType", "sizeBytes"])) {
    return { ok: false, code: "INVALID_FILE_UPLOAD", message: "Provide only the artifact file upload fields." };
  }
  const fileName = sanitizeArtifactFileName(input.fileName);
  if (!isId(input.opportunityId) || !isId(input.artifactId) || !fileName) {
    return { ok: false, code: "INVALID_FILE_UPLOAD", message: "The opportunity, artifact or filename is invalid." };
  }
  if (typeof input.contentType !== "string" ||
      !ARTIFACT_FILE_ALLOWED_TYPES.includes(input.contentType as ArtifactFileMimeType)) {
    return { ok: false, code: "UNSUPPORTED_FILE_TYPE", message: "This file type is not supported." };
  }
  if (!Number.isSafeInteger(input.sizeBytes) || (input.sizeBytes as number) < 1 ||
      (input.sizeBytes as number) > ARTIFACT_FILE_MAX_BYTES) {
    return { ok: false, code: "INVALID_FILE_SIZE", message: "Files must be between 1 byte and 20 MB." };
  }
  return {
    ok: true,
    value: {
      opportunityId: input.opportunityId,
      artifactId: input.artifactId,
      fileName,
      contentType: input.contentType,
      sizeBytes: input.sizeBytes as number,
    },
  };
}

export function canTransitionArtifactFile(
  current: ArtifactFileStatus,
  next: ArtifactFileStatus,
): boolean {
  const transitions: Record<ArtifactFileStatus, ArtifactFileStatus[]> = {
    upload_pending: ["available", "rejected", "deleting"],
    available: ["deleting"],
    deleting: ["deleted", "available"],
    deleted: [],
    rejected: ["deleting", "deleted"],
  };
  return Object.prototype.hasOwnProperty.call(transitions, current) && transitions[current].includes(next);
}

export function buildArtifactFileObjectPath(ownerUid: string, opportunityId: string, artifactId: string, fileId: string): string {
  if (![ownerUid, opportunityId, artifactId, fileId].every(isId)) {
    throw new Error("A valid owner and artifact file identity are required.");
  }
  return `upshift/private/${ownerUid}/${opportunityId}/${artifactId}/${fileId}`;
}
