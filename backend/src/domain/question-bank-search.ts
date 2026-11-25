const normalizeSearchWords = (value: unknown): string[] => {
  if (typeof value !== "string") return [];
  return value
    .normalize("NFKD")
    .replace(/\\p{M}/gu, "")
    .toLocaleLowerCase()
    .split(/[^\\p{L}\\p{N}]+/u)
    .filter(Boolean);
};

/**
 * Matches every query term against searchable editorial content.
 * Terms may appear in different fields and in any order; answer keys are
 * deliberately excluded from the searchable document.
 */
export function matchesQuestionBankSearch(
  data: Record<string, unknown>,
  query: string,
): boolean {
  const terms = normalizeSearchWords(query);
  if (terms.length === 0) return true;

  const searchableFields = [
    data.prompt,
    data.topicTag,
    data.categoryName,
    data.sourceReference,
    data.explanation,
    ...(Array.isArray(data.options) ? data.options : []),
  ];
  const words = new Set(searchableFields.flatMap(normalizeSearchWords));
  return terms.every((term) => [...words].some((word) => word.startsWith(term)));
}
