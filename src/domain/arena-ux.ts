export type TimerUrgencyLevel = 'normal' | 'warning' | 'urgent';

/**
 * Formats a remaining duration in milliseconds as MM:SS or HH:MM:SS.
 */
export function formatArenaCountdown(milliseconds: number): string {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0
    ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Classifies remaining question time into calm, warning, or urgent visual states.
 */
export function getTimerUrgencyLevel(remainingMs: number, totalDurationMs: number): TimerUrgencyLevel {
  const secondsLeft = Math.max(0, Math.ceil(remainingMs / 1000));
  if (secondsLeft <= 5) return 'urgent';
  if (totalDurationMs > 0 && remainingMs / totalDurationMs <= 0.3) return 'warning';
  if (secondsLeft <= 8) return 'warning';
  return 'normal';
}

/**
 * Computes percentage progress through the challenge (0-100) for a 0-based question index.
 */
export function calculateAttemptProgressPercent(questionIndex: number, questionCount: number): number {
  if (!Number.isFinite(questionCount) || questionCount <= 0) return 0;
  const completedOrCurrent = Math.max(0, Math.min(questionCount, questionIndex + 1));
  return Math.round((completedOrCurrent / questionCount) * 100);
}

/**
 * Maps a keyboard key press (1-9 or A-Z) to a 0-based option index, or null if unsupported/out of bounds.
 */
export function resolveKeyboardChoiceIndex(key: string, optionCount: number): number | null {
  if (!key || optionCount <= 0) return null;
  const trimmed = key.trim();
  if (trimmed.length !== 1) return null;

  if (/^[1-9]$/.test(trimmed)) {
    const index = Number(trimmed) - 1;
    return index >= 0 && index < optionCount ? index : null;
  }

  const upper = trimmed.toUpperCase();
  const code = upper.charCodeAt(0);
  if (code >= 65 && code <= 90) {
    const index = code - 65;
    return index >= 0 && index < optionCount ? index : null;
  }

  return null;
}

/**
 * Builds a concise desktop keyboard shortcut hint string for the current option count.
 */
export function formatKeyboardShortcutHint(optionCount: number): string {
  if (optionCount <= 1) return '';
  const clamped = Math.min(optionCount, 9);
  const lastLetter = String.fromCharCode(64 + clamped);
  return `Press A–${lastLetter} or 1–${clamped} to answer`;
}
