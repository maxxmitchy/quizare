import type { DifficultyLevel } from '../types/domain';

export interface ImportedCsvQuestion {
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  explanation: string;
  sourceReference: string;
  difficulty: DifficultyLevel;
  categoryTag: string;
  timerSeconds?: number;
}

export interface CsvImportResult {
  questions: ImportedCsvQuestion[];
  errors: string[];
}

export const QUESTION_CSV_HEADERS = [
  'prompt', 'option_a', 'option_b', 'option_c', 'option_d',
  'option_e', 'option_f', 'correct_option', 'explanation',
  'source_reference', 'difficulty', 'topic_tag', 'timer_seconds',
] as const;

export const QUESTION_AI_PROMPT = `You are an expert assessment-question author and CSV data formatter for QUIZARE.

Create a high-quality multiple-choice question set for the quiz details I provide below. Return ONLY valid CSV text, with one header row and one question per row. Do not wrap the CSV in Markdown fences and do not add commentary.

Required header columns, in this exact order:
prompt,option_a,option_b,option_c,option_d,option_e,option_f,correct_option,explanation,source_reference,difficulty,topic_tag,timer_seconds

Rules:
- Create 4 distinct answer options (A-D) per question. Leave option_e and option_f empty unless the question genuinely needs 5 or 6 options.
- correct_option must be one letter A, B, C, D, E or F and must point to exactly one supplied option.
- Every question must have a clear, unambiguous prompt and exactly one best answer.
- Include a concise explanation of why the correct answer is right (maximum 800 characters).
- source_reference is required. Give a real, checkable textbook, guideline, official publication, DOI, URL or named source. Never invent citations. If you cannot verify a precise page/DOI, provide the reputable source title and edition/organization without fabricating page numbers.
- difficulty must be one of FOUNDATIONAL, INTERMEDIATE, ADVANCED, EXPERT.
- topic_tag should be a concise topic label.
- timer_seconds is optional. Leave it empty to inherit the competition's default timer. If specified, use only 5, 6, 7, 8, 9 or 10.
- Do not include question numbers in the prompt.
- Escape CSV correctly: quote fields containing commas, double quotes or line breaks, and double any quote inside a quoted field.
- Avoid duplicates, trick wording, unsupported claims, and clues that reveal the answer.
- Keep all rows within the exact header schema. Do not add extra columns.

Quiz brief:
[PASTE QUIZ TITLE, SUBJECT, DESCRIPTION, TARGET AUDIENCE, DIFFICULTY, NUMBER OF QUESTIONS, TOPICS AND ANY SOURCE MATERIAL HERE]

Before producing the CSV, silently check that every correct_option maps to the correct option text, all options are distinct, all required fields are populated, and the CSV has the exact header above.`;

function parseCsvRows(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let quoteClosed = false;
  const source = input.replace(/^\uFEFF/, '');

  const finishRow = () => {
    row.push(field);
    if (row.some((value) => value.trim())) rows.push(row);
    row = [];
    field = '';
    quoteClosed = false;
  };

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i]!;
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') { field += '"'; i += 1; }
        else { quoted = false; quoteClosed = true; }
      } else field += char;
      continue;
    }

    if (quoteClosed && char !== ',' && char !== '\n' && char !== '\r') {
      throw new Error('CSV contains unexpected characters after a closing quote.');
    }
    if (char === '"') {
      if (field.length !== 0 || quoteClosed) {
        throw new Error('CSV contains a quote inside an unquoted field.');
      }
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
      quoteClosed = false;
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      finishRow();
    } else field += char;
  }

  if (quoted) throw new Error('CSV contains an unclosed quoted field.');
  finishRow();
  return rows;
}
export function parseQuestionCsv(input: string): CsvImportResult {
  const rows = parseCsvRows(input);
  if (rows.length < 2) return { questions: [], errors: ['The CSV must contain a header and at least one question row.'] };
  const headers = rows[0]!.map((header) => header.trim().toLowerCase());
  const duplicateHeaders = headers.filter((header, headerIndex) => headers.indexOf(header) !== headerIndex);
  if (duplicateHeaders.length) return { questions: [], errors: [`Duplicate CSV columns: ${[...new Set(duplicateHeaders)].join(', ')}.`] };
  const expectedHeaders = [...QUESTION_CSV_HEADERS];
  const headersMatch = headers.length === expectedHeaders.length && expectedHeaders.every((header, index) => headers[index] === header);
  if (!headersMatch) return { questions: [], errors: [`CSV columns must match the required schema and order exactly: ${expectedHeaders.join(', ')}.`] };
  const index = (name: string) => headers.indexOf(name);
  const questions: ImportedCsvQuestion[] = [];
  const errors: string[] = [];
  rows.slice(1).forEach((cells, rowIndex) => {
    const line = rowIndex + 2;
    const value = (name: string) => (cells[index(name)] ?? '').trim();
    const rowErrors: string[] = [];
    if (cells.length !== expectedHeaders.length) rowErrors.push(`expected exactly ${expectedHeaders.length} columns but found ${cells.length}`);
    const prompt = value('prompt');
    const optionCells = ['option_a', 'option_b', 'option_c', 'option_d', 'option_e', 'option_f'].map(value);
    const lastPopulatedOption = optionCells.reduce((last, option, optionIndex) => option ? optionIndex : last, -1);
    if (optionCells.slice(0, lastPopulatedOption + 1).some((option) => !option)) rowErrors.push('answer options must be populated in order without gaps');
    const options = optionCells.slice(0, lastPopulatedOption + 1);
    const correct = value('correct_option').toUpperCase();
    const correctOptionIndex = 'ABCDEF'.indexOf(correct);
    const rawDifficulty = value('difficulty').toUpperCase();
    const difficulty = (['FOUNDATIONAL', 'INTERMEDIATE', 'ADVANCED', 'EXPERT'].includes(rawDifficulty) ? rawDifficulty : 'INTERMEDIATE') as DifficultyLevel;
    const rawTimer = value('timer_seconds');
    const timerSeconds = rawTimer ? Number(rawTimer) : undefined;
    if (prompt.length < 5 || prompt.length > 600) rowErrors.push('prompt must be 5–600 characters');
    if (options.length < 2 || options.length > 6 || options.some((option) => option.length > 240)) rowErrors.push('provide 2–6 options of at most 240 characters each');
    if (new Set(options.map((option) => option.toLowerCase())).size !== options.length) rowErrors.push('options must be distinct');
    if (correctOptionIndex < 0 || correctOptionIndex >= options.length) rowErrors.push('correct_option must be A–F and match a populated option');
    if (!value('explanation') || value('explanation').length > 800) rowErrors.push('explanation is required (maximum 800 characters)');
    if (!value('source_reference') || value('source_reference').length > 280) rowErrors.push('source_reference is required (maximum 280 characters)');
    if (!rawDifficulty || !['FOUNDATIONAL', 'INTERMEDIATE', 'ADVANCED', 'EXPERT'].includes(rawDifficulty)) rowErrors.push('difficulty is required and must be FOUNDATIONAL, INTERMEDIATE, ADVANCED or EXPERT');
    if (rawTimer && (!Number.isInteger(timerSeconds) || timerSeconds! < 5 || timerSeconds! > 10)) rowErrors.push('timer_seconds must be blank or an integer from 5 to 10');
    if (rowErrors.length) errors.push(`Row ${line}: ${rowErrors.join('; ')}.`);
    else questions.push({
      prompt, options, correctOptionIndex, explanation: value('explanation'),
      sourceReference: value('source_reference'), difficulty,
      categoryTag: value('topic_tag') || 'General',
      ...(timerSeconds !== undefined ? { timerSeconds } : {}),
    });
  });
  if (questions.length > 200) errors.push('A quiz can contain no more than 200 questions.');
  return { questions, errors };
}
