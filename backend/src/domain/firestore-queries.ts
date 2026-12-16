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

/**
 * Reads every page from a single-field/equality fallback query.
 * The caller must use a stable cursor (normally the last document snapshot)
 * and return null when the final page is reached. No partial result is returned.
 */
export async function collectAllQueryPages<TItem, TCursor>(
  fetchPage: (cursor: TCursor | null) => Promise<{ items: TItem[]; nextCursor: TCursor | null }>,
): Promise<TItem[]> {
  const collected: TItem[] = [];
  let cursor: TCursor | null = null;
  while (true) {
    const page = await fetchPage(cursor);
    collected.push(...page.items);
    if (page.items.length === 0 || page.nextCursor === null) return collected;
    cursor = page.nextCursor;
  }
}

export async function collectBoundedQueryPages<TItem, TCursor>(
  fetchPage: (cursor: TCursor | null, pageSize: number) => Promise<{
    items: TItem[];
    nextCursor: TCursor | null;
  }>,
  maxItems: number,
  pageSize: number,
): Promise<TItem[]> {
  const maximum = Math.max(0, Math.floor(maxItems));
  const requestedPageSize = Math.max(1, Math.floor(pageSize));
  const collected: TItem[] = [];
  let cursor: TCursor | null = null;

  // Read at most maxItems + 1 records. The extra record is an overflow
  // sentinel that lets callers reject oversized work without scanning it all.
  while (collected.length <= maximum) {
    const limit = Math.min(requestedPageSize, maximum + 1 - collected.length);
    const page = await fetchPage(cursor, limit);
    collected.push(...page.items.slice(0, limit));
    if (page.items.length === 0 || page.nextCursor === null) return collected;
    cursor = page.nextCursor;
  }
  return collected;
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

/**
 * Financial fallback is deliberately bounded. If the complete matching set
 * cannot be proven to fit, callers must abort finalization rather than
 * calculate a prize pool from a truncated query.
 */
export function requireCompleteFinancialFallback<T>(items: T[], maxItems: number): T[] {
  if (items.length > maxItems) {
    throw Object.assign(
      new Error("The verified transaction set exceeds the safe fallback limit. Wait for the Firestore index to finish building and retry."),
      { status: 503, code: "FINANCIAL_INDEX_REQUIRED" },
    );
  }
  return items;
}

/**
 * Reads document references in bounded batches while preserving input order.
 * Firestore getAll accepts multiple references per RPC; chunking prevents an
 * unbounded fan-out when a record contains a large question set.
 */
export async function readInBatches<TItem, TResult>(
  items: readonly TItem[],
  readBatch: (batch: readonly TItem[]) => Promise<readonly TResult[]>,
  batchSize = 100,
): Promise<TResult[]> {
  const size = Math.max(1, Math.floor(batchSize));
  const results: TResult[] = [];
  for (let offset = 0; offset < items.length; offset += size) {
    results.push(...await readBatch(items.slice(offset, offset + size)));
  }
  return results;
}
