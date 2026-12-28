import { describe, expect, it } from 'vitest';
import {
  HERO_PREVIEW_QUESTIONS,
  HERO_PREVIEW_ROUND_SIZE,
  getPreviewSummaryMessage,
  selectPreviewRound,
} from './hero-preview-quiz';

describe('hero preview quiz helpers', () => {
  it('selects distinct questions for consecutive rounds', () => {
    const roundZero = selectPreviewRound(0);
    const roundOne = selectPreviewRound(1);

    expect(roundZero).toHaveLength(HERO_PREVIEW_ROUND_SIZE);
    expect(roundOne).toHaveLength(HERO_PREVIEW_ROUND_SIZE);
    expect(new Set(roundZero.map((q) => q.id)).size).toBe(HERO_PREVIEW_ROUND_SIZE);
    expect(new Set(roundOne.map((q) => q.id)).size).toBe(HERO_PREVIEW_ROUND_SIZE);
    expect(roundZero.map((q) => q.id)).not.toEqual(roundOne.map((q) => q.id));
  });

  it('has valid answer indices and rationales for every sample question', () => {
    for (const question of HERO_PREVIEW_QUESTIONS) {
      expect(question.options).toHaveLength(3);
      expect(question.correctIndex).toBeGreaterThanOrEqual(0);
      expect(question.correctIndex).toBeLessThan(question.options.length);
      expect(question.rationale.trim().length).toBeGreaterThan(10);
    }
  });

  it('returns tailored summary copy by accuracy tier', () => {
    expect(getPreviewSummaryMessage(3, 3)).toMatch(/Clean sweep/i);
    expect(getPreviewSummaryMessage(2, 3)).toMatch(/Solid warm-up/i);
    expect(getPreviewSummaryMessage(0, 3)).toMatch(/Great first run/i);
  });
});
