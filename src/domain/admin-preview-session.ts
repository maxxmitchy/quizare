const PREVIEW_SESSION_KEY_PREFIX = "quizare:preview-session:";
const PREVIEW_SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{8,80}$/;

export function previewSessionStorageKey(quizId: string): string {
  return `${PREVIEW_SESSION_KEY_PREFIX}${quizId}`;
}

export function createPreviewSessionId(nowMs = Date.now(), randomSuffix?: string): string {
  const suffix = randomSuffix ?? Math.random().toString(36).slice(2, 12);
  return `preview_${nowMs}_${suffix}`.slice(0, 80);
}

export function readStoredPreviewSessionId(
  quizId: string,
  storage: Pick<Storage, "getItem"> | null | undefined = typeof window !== "undefined" ? window.sessionStorage : undefined,
): string | null {
  if (!quizId || !storage) return null;
  try {
    const value = storage.getItem(previewSessionStorageKey(quizId));
    return typeof value === "string" && PREVIEW_SESSION_ID_PATTERN.test(value) ? value : null;
  } catch {
    return null;
  }
}

export function persistPreviewSessionId(
  quizId: string,
  sessionId: string,
  storage: Pick<Storage, "setItem"> | null | undefined = typeof window !== "undefined" ? window.sessionStorage : undefined,
): void {
  if (!quizId || !PREVIEW_SESSION_ID_PATTERN.test(sessionId) || !storage) return;
  try {
    storage.setItem(previewSessionStorageKey(quizId), sessionId);
  } catch {
    // Storage may be unavailable in restricted browser contexts.
  }
}

export function clearStoredPreviewSessionId(
  quizId: string,
  storage: Pick<Storage, "removeItem"> | null | undefined = typeof window !== "undefined" ? window.sessionStorage : undefined,
): void {
  if (!quizId || !storage) return;
  try {
    storage.removeItem(previewSessionStorageKey(quizId));
  } catch {
    // Storage may be unavailable in restricted browser contexts.
  }
}
