import type { QuizSponsor } from '../types/domain';

export const MAX_CHALLENGE_SPONSORS = 10;

export function isValidSponsorHttpsUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function normalizeSponsorWebsiteKey(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return null;
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}${parsed.search}`.toLocaleLowerCase();
  } catch {
    return null;
  }
}

export function normalizeSponsorNameKey(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

export interface SponsorListValidationResult {
  valid: boolean;
  errors: string[];
  perSponsorErrors: Record<string, string[]>;
}

export function validateSponsorList(sponsors: QuizSponsor[]): SponsorListValidationResult {
  const errors: string[] = [];
  const perSponsorErrors: Record<string, string[]> = {};

  if (sponsors.length > MAX_CHALLENGE_SPONSORS) {
    errors.push(`Add no more than ${MAX_CHALLENGE_SPONSORS} sponsors.`);
  }

  const seenNames = new Map<string, string>();
  const seenWebsites = new Map<string, string>();

  for (const sponsor of sponsors) {
    const itemErrors: string[] = [];
    const trimmedName = sponsor.name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 80) {
      itemErrors.push('Sponsor name must be between 2 and 80 characters.');
    }
    if (!isValidSponsorHttpsUrl(sponsor.websiteUrl)) {
      itemErrors.push('Enter a valid HTTPS website URL without embedded credentials.');
    }
    if (!sponsor.logoUrl || !isValidSponsorHttpsUrl(sponsor.logoUrl)) {
      itemErrors.push('A verified sponsor logo is required.');
    }

    const nameKey = normalizeSponsorNameKey(trimmedName);
    if (trimmedName.length >= 2) {
      if (seenNames.has(nameKey)) {
        itemErrors.push(`Duplicate sponsor name "${trimmedName}".`);
      } else {
        seenNames.set(nameKey, sponsor.id);
      }
    }

    const websiteKey = normalizeSponsorWebsiteKey(sponsor.websiteUrl);
    if (websiteKey) {
      if (seenWebsites.has(websiteKey)) {
        itemErrors.push('Duplicate sponsor website URL.');
      } else {
        seenWebsites.set(websiteKey, sponsor.id);
      }
    }

    if (itemErrors.length > 0) {
      perSponsorErrors[sponsor.id] = itemErrors;
      errors.push(...itemErrors);
    }
  }

  return {
    valid: errors.length === 0,
    errors: Array.from(new Set(errors)),
    perSponsorErrors,
  };
}
