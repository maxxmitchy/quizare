import type { CanonicalQuestionContent, QuestionProvenance } from "./master-question.js";

const words = (value: unknown): string[] => typeof value === "string"
  ? value.normalize("NFKD").replace(/\p{M}/gu, "").toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  : [];

export function normalizeMasterQuestionSearchQuery(query: string): string[] {
  return [...new Set(words(query))];
}

/** Prefix tokens are stored on the trusted canonical record for indexed Firestore lookup. */
export function buildMasterQuestionSearchTokens(
  content: CanonicalQuestionContent,
  provenance: QuestionProvenance,
): string[] {
  const searchable = [
    content.stem,
    content.explanation,
    ...content.options.map((option) => option.text),
    ...content.tags,
    content.taxonomy.subjectId,
    content.taxonomy.topicId,
    content.taxonomy.subtopicId ?? "",
    provenance.sourceTitle,
    provenance.sourceReference ?? "",
    provenance.authorOrPublisher ?? "",
  ];
  const tokens = new Set<string>();
  for (const word of searchable.flatMap(words)) {
    if (word.length < 2) continue;
    for (let length = 2; length <= Math.min(word.length, 16); length += 1) {
      tokens.add(word.slice(0, length));
      if (tokens.size >= 1200) return [...tokens].sort();
    }
  }
  return [...tokens].sort();
}

/** All query terms must match a word prefix somewhere in the published content. */
export function matchesMasterQuestionSearch(
  content: CanonicalQuestionContent,
  provenance: QuestionProvenance,
  queryTerms: string[],
): boolean {
  if (queryTerms.length === 0) return true;
  const searchable = [
    content.stem, content.explanation,
    ...content.options.map((option) => option.text),
    ...content.tags, content.taxonomy.subjectId, content.taxonomy.topicId,
    content.taxonomy.subtopicId ?? "", provenance.sourceTitle,
    provenance.sourceReference ?? "", provenance.authorOrPublisher ?? "",
  ];
  const available = new Set(searchable.flatMap(words));
  return queryTerms.every((term) => [...available].some((word) => word.startsWith(term)));
}
