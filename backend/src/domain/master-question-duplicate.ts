import { createHash } from "node:crypto";
import type { CanonicalQuestionContent, CanonicalQuestionDraft } from "./master-question.js";

/**
 * Duplicate identity deliberately ignores option order, option IDs, taxonomy,
 * explanation, difficulty and provenance. Those fields can change without
 * changing the underlying question. Correct answers remain protected and are
 * not part of the identity calculation.
 */
export function normalizeQuestionDuplicateText(value: string): string {
  return value.normalize("NFKD")
    .replace(/\\p{M}/gu, "")
    .toLocaleLowerCase()
    .replace(/[^\\p{L}\\p{N}]+/gu, " ")
    .trim()
    .replace(/\\s+/g, " ");
}

export function buildQuestionDuplicateSignature(
  content: Pick<CanonicalQuestionContent, "questionType" | "stem" | "options"> | CanonicalQuestionDraft,
): string {
  const options = content.options.map((option) => normalizeQuestionDuplicateText(option.text)).sort();
  return JSON.stringify({
    questionType: content.questionType,
    stem: normalizeQuestionDuplicateText(content.stem),
    options,
  });
}

export function buildQuestionDuplicateFingerprint(
  content: Pick<CanonicalQuestionContent, "questionType" | "stem" | "options"> | CanonicalQuestionDraft,
): string {
  return createHash("sha256").update(buildQuestionDuplicateSignature(content)).digest("hex");
}

export function buildQuestionDuplicateCandidateTokens(stem: string): string[] {
  return [...new Set(normalizeQuestionDuplicateText(stem).split(" ").filter((token) => token.length >= 3))]
    .sort((a, b) => b.length - a.length).slice(0, 3).map((token) => token.slice(0, 32));
}

function tokenSet(value: string): Set<string> {
  return new Set(normalizeQuestionDuplicateText(value).split(" ").filter((token) => token.length > 1));
}

function diceCoefficient(left: Set<string>, right: Set<string>): number {
  if (left.size === 0 || right.size === 0) return 0;
  let overlap = 0;
  for (const item of left) if (right.has(item)) overlap += 1;
  return (2 * overlap) / (left.size + right.size);
}

export interface QuestionDuplicateSimilarity {
  score: number;
  stemScore: number;
  optionScore: number;
}

/**
 * Conservative advisory score. This never decides publication by itself:
 * exact duplicates are enforced by the fingerprint registry; likely matches
 * are shown to an administrator for editorial judgement.
 */
export function scoreQuestionDuplicateSimilarity(
  candidate: Pick<CanonicalQuestionContent, "questionType" | "stem" | "options">,
  incoming: Pick<CanonicalQuestionContent, "questionType" | "stem" | "options">,
): QuestionDuplicateSimilarity {
  if (candidate.questionType !== incoming.questionType) {
    return { score: 0, stemScore: 0, optionScore: 0 };
  }
  const stemScore = diceCoefficient(tokenSet(candidate.stem), tokenSet(incoming.stem));
  const optionTexts = (items: typeof incoming.options) => items.map((item) => item.text).join(" ");
  const optionScore = diceCoefficient(tokenSet(optionTexts(candidate.options)), tokenSet(optionTexts(incoming.options)));
  return {
    score: Math.round((stemScore * 0.75 + optionScore * 0.25) * 1000) / 1000,
    stemScore: Math.round(stemScore * 1000) / 1000,
    optionScore: Math.round(optionScore * 1000) / 1000,
  };
}
