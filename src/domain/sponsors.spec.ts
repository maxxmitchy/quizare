import { describe, expect, it } from 'vitest';
import type { QuizSponsor } from '../types/domain';
import {
  MAX_CHALLENGE_SPONSORS,
  isValidSponsorHttpsUrl,
  validateSponsorList,
} from './sponsors';

function makeSponsor(index: number, overrides: Partial<QuizSponsor> = {}): QuizSponsor {
  return {
    id: `sp-${index}`,
    name: `Sponsor ${index}`,
    websiteUrl: `https://sponsor${index}.example.com`,
    logoUrl: `https://cdn.example.com/sponsor-${index}.png`,
    logoAssetId: `00000000-0000-4000-8000-00000000000${index}`.slice(0, 36),
    logoStoragePath: `sponsors/quiz-1/logo-${index}.png`,
    logoProvider: 'R2',
    ...overrides,
  };
}

describe('sponsor validation domain', () => {
  it('accepts valid HTTPS websites and rejects HTTP, javascript:, and credential-bearing URLs', () => {
    expect(isValidSponsorHttpsUrl('https://acme.example.com/partners')).toBe(true);
    expect(isValidSponsorHttpsUrl('http://acme.example.com')).toBe(false);
    expect(isValidSponsorHttpsUrl('javascript:alert(1)')).toBe(false);
    expect(isValidSponsorHttpsUrl('https://user:pass@acme.example.com')).toBe(false);
    expect(isValidSponsorHttpsUrl('not-a-url')).toBe(false);
  });

  it('allows empty sponsor lists and up to 10 unique valid sponsors', () => {
    expect(validateSponsorList([]).valid).toBe(true);
    const ten = Array.from({ length: MAX_CHALLENGE_SPONSORS }, (_, i) => makeSponsor(i + 1));
    expect(validateSponsorList(ten).valid).toBe(true);
  });

  it('rejects duplicate sponsor names, duplicate websites, invalid inline edits, and >10 sponsors', () => {
    const dupName = validateSponsorList([
      makeSponsor(1, { name: 'Acme Health', websiteUrl: 'https://acme-a.example.com' }),
      makeSponsor(2, { name: ' acme health ', websiteUrl: 'https://acme-b.example.com' }),
    ]);
    expect(dupName.valid).toBe(false);
    expect(dupName.perSponsorErrors['sp-2']?.some((e) => /duplicate sponsor name/i.test(e))).toBe(true);

    const dupUrl = validateSponsorList([
      makeSponsor(1, { name: 'Acme One', websiteUrl: 'https://acme.example.com/' }),
      makeSponsor(2, { name: 'Acme Two', websiteUrl: 'https://ACME.example.com' }),
    ]);
    expect(dupUrl.valid).toBe(false);
    expect(dupUrl.perSponsorErrors['sp-2']?.some((e) => /duplicate sponsor website/i.test(e))).toBe(true);

    const eleven = Array.from({ length: 11 }, (_, i) => makeSponsor(i + 1));
    const overLimit = validateSponsorList(eleven);
    expect(overLimit.valid).toBe(false);
    expect(overLimit.errors.some((e) => /no more than 10/i.test(e))).toBe(true);

    const brokenEdit = validateSponsorList([
      makeSponsor(1, { name: 'A', websiteUrl: 'http://insecure.example.com', logoUrl: '' }),
    ]);
    expect(brokenEdit.valid).toBe(false);
    expect(brokenEdit.perSponsorErrors['sp-1']?.length).toBe(3);
  });
});
