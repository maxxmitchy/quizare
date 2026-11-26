import {
  validateCanonicalQuestionDraft,
  type CanonicalQuestionDraft,
  type ValidationIssue,
} from "./master-question.js";

export const MASTER_QUESTION_IMPORT_MAX_BYTES = 1_000_000;
export const MASTER_QUESTION_IMPORT_MAX_ROWS = 200;
const OPTION_COLUMNS = ["optionA", "optionB", "optionC", "optionD", "optionE", "optionF", "optionG", "optionH"] as const;
const REQUIRED_HEADERS = [
  "questionType", "stem", ...OPTION_COLUMNS, "correctOptions", "explanation",
  "difficulty", "subjectId", "topicId", "subtopicId", "tags", "sourceTitle",
  "sourceUrl", "sourceReference", "authorOrPublisher", "rightsState", "licenceName",
  "licenceUrl", "attributionText", "permissionEvidenceRef",
] as const;

export interface ParsedMasterQuestionImportRow {
  rowNumber: number;
  draft: CanonicalQuestionDraft;
  correctOptionIds: string[];
  status: "READY" | "INVALID" | "DUPLICATE";
  issues: ValidationIssue[];
  libraryMatches?: {
    exact: Array<{ questionId: string; stem: string; publicationState: string }>;
    possible: Array<{ questionId: string; stem: string; publicationState: string; similarity: number; stemSimilarity: number }>;
  };
}
export interface MasterQuestionImportParseResult {
  validCsv: boolean;
  issues: ValidationIssue[];
  rows: ParsedMasterQuestionImportRow[];
  totalRows: number;
}

function parseCsvRecords(source: string): { records: string[][]; malformed: boolean } {
  const records: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  let closedQuote = false;
  let malformed = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i]!;
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') { field += '"'; i += 1; }
        else { quoted = false; closedQuote = true; }
      } else field += char;
      continue;
    }
    if (closedQuote && char !== "," && char !== "\r" && char !== "\n") {
      malformed = true;
      break;
    }
    if (char === '"') {
      if (field.length === 0 && !closedQuote) quoted = true;
      else { malformed = true; break; }
    } else if (char === ",") { row.push(field); field = ""; closedQuote = false; }
    else if (char === "\n" || char === "\r") {
      if (char === "\r" && source[i + 1] === "\n") i += 1;
      row.push(field);
      if (row.some((cell) => cell.length > 0)) records.push(row);
      row = []; field = ""; closedQuote = false;
    } else field += char;
  }
  if (quoted) malformed = true;
  if (!malformed) {
    row.push(field);
    if (row.some((cell) => cell.length > 0)) records.push(row);
  }
  return { records, malformed };
}

const normalize = (value: string) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
  .toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");

export function parseMasterQuestionCsv(source: unknown): MasterQuestionImportParseResult {
  if (typeof source !== "string") return { validCsv: false, issues: [{ path: "$", code: "CSV_REQUIRED", message: "Provide CSV text." }], rows: [], totalRows: 0 };
  if (Buffer.byteLength(source, "utf8") > MASTER_QUESTION_IMPORT_MAX_BYTES) {
    return { validCsv: false, issues: [{ path: "$", code: "CSV_TOO_LARGE", message: "CSV files must not exceed 1 MB." }], rows: [], totalRows: 0 };
  }
  const parsed = parseCsvRecords(source.replace(/^\uFEFF/, ""));
  if (parsed.malformed || parsed.records.length < 2) {
    return { validCsv: false, issues: [{ path: "$", code: "MALFORMED_CSV", message: "Provide a header row and at least one well-formed data row." }], rows: [], totalRows: 0 };
  }
  const headers = parsed.records[0]!.map((header, index) => index === 0 ? header.trim() : header.trim());
  if (headers.length !== REQUIRED_HEADERS.length || headers.some((header, position) => header !== REQUIRED_HEADERS[position])) {
    return { validCsv: false, issues: [{ path: "headers", code: "INVALID_HEADERS", message: "CSV headers must match the documented template exactly, with no missing, duplicate or unknown columns." }], rows: [], totalRows: parsed.records.length - 1 };
  }
  const data = parsed.records.slice(1);
  if (data.length > MASTER_QUESTION_IMPORT_MAX_ROWS) {
    return { validCsv: false, issues: [{ path: "$", code: "TOO_MANY_ROWS", message: `A single import may contain at most ${MASTER_QUESTION_IMPORT_MAX_ROWS} questions.` }], rows: [], totalRows: data.length };
  }
  const index = new Map(headers.map((header, position) => [header, position]));
  const seen = new Set<string>();
  const rows = data.map((cells, offset): ParsedMasterQuestionImportRow => {
    const rowNumber = offset + 2;
    const value = (key: string) => (cells[index.get(key)!] ?? "").trim();
    const options = OPTION_COLUMNS.flatMap((column, optionIndex) => {
      const text = value(column);
      return text ? [{ id: `option_${String.fromCharCode(97 + optionIndex)}`, text }] : [];
    });
    const correctOptionIds = value("correctOptions").split("|").map((letter) => letter.trim().toUpperCase())
      .filter(Boolean).map((letter) => {
        const optionIndex = letter.charCodeAt(0) - 65;
        return optionIndex >= 0 && optionIndex < 8 ? `option_${String.fromCharCode(97 + optionIndex)}` : `invalid_${letter}`;
      });
    const draft: CanonicalQuestionDraft = {
      questionType: value("questionType") as CanonicalQuestionDraft["questionType"],
      stem: value("stem"),
      options,
      explanation: value("explanation"),
      difficulty: value("difficulty") as CanonicalQuestionDraft["difficulty"],
      taxonomy: {
        subjectId: value("subjectId"),
        topicId: value("topicId"),
        ...(value("subtopicId") ? { subtopicId: value("subtopicId") } : {}),
      },
      tags: value("tags") ? value("tags").split("|").map((tag) => tag.trim()) : [],
      provenance: {
        sourceTitle: value("sourceTitle"),
        ...(value("sourceUrl") ? { sourceUrl: value("sourceUrl") } : {}),
        ...(value("sourceReference") ? { sourceReference: value("sourceReference") } : {}),
        ...(value("authorOrPublisher") ? { authorOrPublisher: value("authorOrPublisher") } : {}),
        rightsState: value("rightsState") as CanonicalQuestionDraft["provenance"]["rightsState"],
        ...(value("licenceName") ? { licenceName: value("licenceName") } : {}),
        ...(value("licenceUrl") ? { licenceUrl: value("licenceUrl") } : {}),
        ...(value("attributionText") ? { attributionText: value("attributionText") } : {}),
        ...(value("permissionEvidenceRef") ? { permissionEvidenceRef: value("permissionEvidenceRef") } : {}),
      },
    };
    const issues = validateCanonicalQuestionDraft(draft).issues;
    const answerSet = new Set(correctOptionIds);
    if (!correctOptionIds.length || answerSet.size !== correctOptionIds.length ||
        correctOptionIds.some((id) => !options.some((option) => option.id === id))) {
      issues.push({ path: "correctOptions", code: "INVALID_CORRECT_OPTIONS", message: "correctOptions must contain unique option letters (for example A or A|C) that exist in this row." });
    }
    // Option order is presentation, not identity: reordered answer choices must not
    // let the same question bypass duplicate detection during a bulk import.
    const signature = JSON.stringify([
      normalize(draft.questionType),
      normalize(draft.stem),
      ...options.map((option) => normalize(option.text)).sort(),
    ]);
    let status: ParsedMasterQuestionImportRow["status"] = issues.length ? "INVALID" : "READY";
    if (!issues.length && seen.has(signature)) {
      status = "DUPLICATE";
      issues.push({ path: "stem", code: "DUPLICATE_IN_IMPORT", message: "This question duplicates an earlier valid row in the same import." });
    } else if (!issues.length) seen.add(signature);
    if (cells.length !== headers.length) {
      status = "INVALID";
      issues.push({ path: "$", code: "COLUMN_COUNT_MISMATCH", message: "This row has a different number of columns from the header." });
    }
    return { rowNumber, draft, correctOptionIds, status, issues };
  });
  return { validCsv: true, issues: [], rows, totalRows: rows.length };
}
