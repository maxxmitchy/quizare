import type { ArtifactFileRecord } from "./artifact-file.js";
import type { StoredObjectMetadata } from "../storage/object-storage.js";

export type ArtifactFileReconciliationAction =
  | "recover_available"
  | "delete_invalid_or_stale"
  | "retry_delete"
  | "ignore";

const normalizedMetadata = (metadata: Record<string, string> | undefined) => {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(metadata ?? {})) {
    result[key.toLowerCase().replace(/[-_]/g, "")] = value;
  }
  return result;
};

const isSha256Base64 = (value: unknown): value is string => {
  if (typeof value !== "string") return false;
  const bytes = Buffer.from(value, "base64");
  return bytes.length === 32 && bytes.toString("base64") === value;
};

/** Classifies only aged, non-terminal records. Available files are never candidates. */
export function classifyArtifactFileForReconciliation(
  file: ArtifactFileRecord,
  object: StoredObjectMetadata | null,
): ArtifactFileReconciliationAction {
  if (file.status === "deleting" || file.status === "rejected") return "retry_delete";
  if (file.status !== "upload_pending") return "ignore";
  if (!object) return "delete_invalid_or_stale";

  const metadata = normalizedMetadata(object.customMetadata);
  const ownershipMatches =
    metadata.owneruid === file.ownerUid &&
    metadata.opportunityid === file.opportunityId &&
    metadata.artifactid === file.artifactId &&
    metadata.fileid === file.id;

  return object.contentLength === file.sizeBytes &&
    object.contentType === file.contentType &&
    isSha256Base64(object.checksumSha256) &&
    metadata.checksumsha256 === object.checksumSha256 &&
    ownershipMatches
    ? "recover_available"
    : "delete_invalid_or_stale";
}
