import { describe, expect, it } from "vitest";
import {
  clearStoredPreviewSessionId,
  createPreviewSessionId,
  persistPreviewSessionId,
  previewSessionStorageKey,
  readStoredPreviewSessionId,
} from "./admin-preview-session";

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe("admin preview session persistence", () => {
  it("persists and recovers an active preview session across browser reloads", () => {
    const storage = createMemoryStorage();
    const sessionId = createPreviewSessionId(1_700_000_000_000, "abc12345");
    persistPreviewSessionId("quiz-draft-1", sessionId, storage);
    expect(readStoredPreviewSessionId("quiz-draft-1", storage)).toBe(sessionId);
    expect(readStoredPreviewSessionId("quiz-other", storage)).toBeNull();
  });

  it("clears stored preview session on completion or explicit exit so re-entry starts fresh", () => {
    const storage = createMemoryStorage();
    const first = createPreviewSessionId(1_700_000_000_000, "first123");
    persistPreviewSessionId("quiz-live-1", first, storage);
    clearStoredPreviewSessionId("quiz-live-1", storage);
    expect(readStoredPreviewSessionId("quiz-live-1", storage)).toBeNull();
  });

  it("ignores malformed preview session values", () => {
    const storage = createMemoryStorage();
    storage.setItem(previewSessionStorageKey("quiz-1"), "bad!id");
    expect(readStoredPreviewSessionId("quiz-1", storage)).toBeNull();
  });
});
