import { describe, expect, it } from 'vitest';
import {
  calculateAttemptProgressPercent,
  formatArenaCountdown,
  formatKeyboardShortcutHint,
  getTimerUrgencyLevel,
  resolveKeyboardChoiceIndex,
} from './arena-ux';

describe('arena-ux helpers', () => {
  it('formats countdowns cleanly in MM:SS and HH:MM:SS', () => {
    expect(formatArenaCountdown(0)).toBe('00:00');
    expect(formatArenaCountdown(5_200)).toBe('00:06');
    expect(formatArenaCountdown(125_000)).toBe('02:05');
    expect(formatArenaCountdown(3_661_000)).toBe('01:01:01');
  });

  it('classifies question timer urgency accurately', () => {
    expect(getTimerUrgencyLevel(25_000, 30_000)).toBe('normal');
    expect(getTimerUrgencyLevel(8_000, 30_000)).toBe('warning');
    expect(getTimerUrgencyLevel(4_500, 30_000)).toBe('urgent');
    expect(getTimerUrgencyLevel(0, 30_000)).toBe('urgent');
  });

  it('computes bounded challenge progress percentages', () => {
    expect(calculateAttemptProgressPercent(0, 10)).toBe(10);
    expect(calculateAttemptProgressPercent(4, 10)).toBe(50);
    expect(calculateAttemptProgressPercent(9, 10)).toBe(100);
    expect(calculateAttemptProgressPercent(0, 0)).toBe(0);
  });

  it('maps letter and number keys to valid option indices only', () => {
    expect(resolveKeyboardChoiceIndex('a', 4)).toBe(0);
    expect(resolveKeyboardChoiceIndex('D', 4)).toBe(3);
    expect(resolveKeyboardChoiceIndex('E', 4)).toBeNull();
    expect(resolveKeyboardChoiceIndex('1', 4)).toBe(0);
    expect(resolveKeyboardChoiceIndex('4', 4)).toBe(3);
    expect(resolveKeyboardChoiceIndex('5', 4)).toBeNull();
    expect(resolveKeyboardChoiceIndex('Enter', 4)).toBeNull();
  });

  it('formats readable keyboard shortcut hints', () => {
    expect(formatKeyboardShortcutHint(4)).toBe('Press A–D or 1–4 to answer');
    expect(formatKeyboardShortcutHint(2)).toBe('Press A–B or 1–2 to answer');
    expect(formatKeyboardShortcutHint(1)).toBe('');
  });
});
