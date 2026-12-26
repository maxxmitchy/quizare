import { BRAND_CONFIG } from '../config/brand';
import type { PrizeSplit, QuizAnswerKey, QuizQuestionPublic } from '../types/domain';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export function sanitizePlainText(input: string, maxLength: number): string {
  return input.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLength);
}

export function isValidDocumentId(id: string): boolean {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

export function validatePrizeSplit(split: PrizeSplit): ValidationResult {
  const errors: string[] = [];
  if (
    !Number.isInteger(split.firstPercent) ||
    !Number.isInteger(split.secondPercent) ||
    !Number.isInteger(split.thirdPercent)
  ) {
    errors.push('Prize percentages must be whole integers.');
  }
  if (split.firstPercent < 0 || split.secondPercent < 0 || split.thirdPercent < 0) {
    errors.push('Prize percentages cannot be negative.');
  }
  const sum = split.firstPercent + split.secondPercent + split.thirdPercent;
  if (sum !== 100) {
    errors.push(`Prize split must total 100% (currently ${sum}%).`);
  }
  if (split.firstPercent < split.secondPercent || split.secondPercent < split.thirdPercent) {
    errors.push('First place percentage must be >= second place >= third place.');
  }
  return { valid: errors.length === 0, errors };
}

export interface QuizDraftValidationInput {
  title: string;
  description: string;
  categoryId: string;
  creatorId: string;
  reviewerId: string;
  startTimeMs: number;
  closingTimeMs?: number;
  registrationDeadlineMs: number;
  questionTimerSeconds: number;
  entryFeeMinor: number;
  questionCount: number;
  prizeSplit: PrizeSplit;
  competitionMode?: 'STANDARD' | 'ADMIN_INSTANT_COMPETITION';
  zeroModeratorReviewAcknowledged?: boolean;
  nowMs?: number;
}

export function validateQuizDraft(input: QuizDraftValidationInput): ValidationResult {
  const errors: string[] = [];
  const now = input.nowMs ?? Date.now();
  const isInstant = input.competitionMode === 'ADMIN_INSTANT_COMPETITION';

  const title = input.title.trim();
  if (title.length < 5 || title.length > 120) {
    errors.push('Quiz title must be between 5 and 120 characters.');
  }

  const description = input.description.trim();
  if (description.length < 10 || description.length > 1200) {
    errors.push('Quiz description must be between 10 and 1,200 characters.');
  }

  if (!isValidDocumentId(input.categoryId)) {
    errors.push('A valid category is required.');
  }

  if (isInstant) {
    if (!input.zeroModeratorReviewAcknowledged) {
      errors.push('Confirm the zero-moderator-review acknowledgement before publishing an admin instant competition.');
    }
  } else if (!input.reviewerId || input.reviewerId === input.creatorId) {
    errors.push('An independent reviewer different from the creator must be appointed.');
  }

  if (
    !Number.isInteger(input.questionTimerSeconds) ||
    input.questionTimerSeconds < BRAND_CONFIG.platformRules.minQuestionTimerSeconds ||
    input.questionTimerSeconds > BRAND_CONFIG.platformRules.maxQuestionTimerSeconds
  ) {
    errors.push(
      `Question timer must be between ${BRAND_CONFIG.platformRules.minQuestionTimerSeconds} and ${BRAND_CONFIG.platformRules.maxQuestionTimerSeconds} seconds.`
    );
  }

  if (isInstant) {
    if (input.startTimeMs < now + 60_000) {
      errors.push('Scheduled start time must be at least 1 minute in the future.');
    }
    if (input.closingTimeMs !== undefined && input.closingTimeMs <= input.startTimeMs) {
      errors.push('Closing time must be after the scheduled start time.');
    }
    if (input.entryFeeMinor !== 0) {
      errors.push('Admin instant competitions must be free to enter.');
    }
  } else {
    const minLeadMs = BRAND_CONFIG.platformRules.registrationCutoffHoursBeforeStart * 60 * 60 * 1000;
    if (input.startTimeMs <= now + minLeadMs) {
      errors.push('Quiz start time must be more than 24 hours in the future.');
    }

    if (input.registrationDeadlineMs > input.startTimeMs - minLeadMs) {
      errors.push('Registration deadline must be at least 24 hours before quiz start time.');
    }
  }

  if (
    !Number.isInteger(input.entryFeeMinor) ||
    input.entryFeeMinor < BRAND_CONFIG.platformRules.minEntryFeeMinor ||
    input.entryFeeMinor > BRAND_CONFIG.platformRules.maxEntryFeeMinor
  ) {
    errors.push('Entry fee must be an integer minor currency unit within platform limits.');
  }

  if (!Number.isInteger(input.questionCount) || input.questionCount < 1 || input.questionCount > 200) {
    errors.push('Question count must be between 1 and 200.');
  }

  const splitValidation = validatePrizeSplit(input.prizeSplit);
  if (!splitValidation.valid) {
    errors.push(...splitValidation.errors);
  }

  return { valid: errors.length === 0, errors };
}

export function validateQuestionWithKey(
  question: QuizQuestionPublic,
  answerKey: QuizAnswerKey
): ValidationResult {
  const errors: string[] = [];

  const prompt = question.prompt.trim();
  if (prompt.length < 5 || prompt.length > 600) {
    errors.push('Question prompt must be between 5 and 600 characters.');
  }

  if (!Array.isArray(question.options) || question.options.length < 2 || question.options.length > 6) {
    errors.push('Questions must have between 2 and 6 answer options.');
  } else {
    const emptyOpt = question.options.some((opt) => !opt || opt.trim().length === 0);
    if (emptyOpt) {
      errors.push('All answer options must be non-empty.');
    }
    const normalized = question.options.map((o) => o.trim().toLowerCase());
    if (new Set(normalized).size !== normalized.length) {
      errors.push('Answer options must be distinct.');
    }
  }

  if (
    !Number.isInteger(answerKey.correctOptionIndex) ||
    answerKey.correctOptionIndex < 0 ||
    answerKey.correctOptionIndex >= question.options.length
  ) {
    errors.push('Correct answer index must reference a valid option.');
  }

  if (
    question.timerSeconds !== undefined &&
    (!Number.isInteger(question.timerSeconds) ||
      question.timerSeconds < BRAND_CONFIG.platformRules.minQuestionTimerSeconds ||
      question.timerSeconds > BRAND_CONFIG.platformRules.maxQuestionTimerSeconds)
  ) {
    errors.push('Question timer override must be between 5 and 60 seconds.');
  }

  if (answerKey.explanation.trim().length > 800) {
    errors.push('Question explanation must be 800 characters or fewer.');
  }

  if (answerKey.sourceReference.trim().length === 0) {
    errors.push('A source or reference citation is required for independent review.');
  }

  return { valid: errors.length === 0, errors };
}
