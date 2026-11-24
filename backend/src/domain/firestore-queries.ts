export function isFirestoreIndexUnavailableError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const code = "code" in error ? (error as { code?: unknown }).code : undefined;
  const message = error instanceof Error
    ? error.message
    : "message" in error
      ? String((error as { message?: unknown }).message ?? "")
      : "";
  const lower = message.toLowerCase();
  const isIndexMessage =
    lower.includes("requires an index") ||
    lower.includes("index is currently building") ||
    lower.includes("create_composite");
  if (isIndexMessage) return true;
  return (code === 9 || code === "failed-precondition" || code === "FAILED_PRECONDITION") && lower.includes("index");
}

export async function runIndexedQueryWithFallback<T>(
  runPrimary: () => Promise<T>,
  runFallback: () => Promise<T>,
): Promise<T> {
  try {
    return await runPrimary();
  } catch (error) {
    if (isFirestoreIndexUnavailableError(error)) {
      return await runFallback();
    }
    throw error;
  }
}

export type UserResultRow = {
  attemptId: string;
  completedAtMs?: unknown;
  completionStatus?: unknown;
  finalized?: unknown;
  [key: string]: unknown;
};

export function normalizeResultsForUser<T extends UserResultRow>(
  items: T[],
  options: { verifiedOnly: boolean; limit: number },
): T[] {
  const filtered = options.verifiedOnly
    ? items.filter((item) => item.completionStatus === "VERIFIED" && item.finalized === true)
    : [...items];
  return filtered
    .sort((a, b) => {
      const diff = Number(b.completedAtMs ?? 0) - Number(a.completedAtMs ?? 0);
      if (diff !== 0) return diff;
      return b.attemptId.localeCompare(a.attemptId);
    })
    .slice(0, Math.max(0, options.limit));
}

export type TimestampedRow = {
  id: string;
  createdAtMs?: unknown;
  [key: string]: unknown;
};

export function normalizeCreatedItems<T extends TimestampedRow>(
  items: T[],
  limit: number,
): T[] {
  return [...items]
    .sort((a, b) => {
      const diff = Number(b.createdAtMs ?? 0) - Number(a.createdAtMs ?? 0);
      if (diff !== 0) return diff;
      return b.id.localeCompare(a.id);
    })
    .slice(0, Math.max(0, limit));
}
