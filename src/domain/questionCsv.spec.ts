import { describe, expect, it } from 'vitest';
import { parseQuestionCsv, QUESTION_CSV_HEADERS } from './questionCsv';

const header = QUESTION_CSV_HEADERS.join(',');
const row = [
  '"Which option, if any, is correct?"',
  'Alpha', 'Beta', 'Gamma', 'Delta', '', '',
  'B', '"Beta is correct, because the rule applies."',
  '"Reference, chapter 2"', 'ADVANCED', 'Core concepts', '',
].join(',');

describe('AI question CSV import', () => {
  it('parses quoted commas and leaves the question timer inherited', () => {
    const result = parseQuestionCsv(`${header}\n${row}`);
    expect(result.errors).toEqual([]);
    expect(result.questions).toHaveLength(1);
    expect(result.questions[0]?.prompt).toBe('Which option, if any, is correct?');
    expect(result.questions[0]?.correctOptionIndex).toBe(1);
    expect(result.questions[0]?.timerSeconds).toBeUndefined();
    expect(result.questions[0]?.sourceReference).toBe('Reference, chapter 2');
  });

  it('accepts a valid explicit timer override', () => {
    const timed = row.replace(',Core concepts,', ',Core concepts,6');
    const result = parseQuestionCsv(`${header}\n${timed}`);
    expect(result.errors).toEqual([]);
    expect(result.questions[0]?.timerSeconds).toBe(6);
  });

  it('rejects a correct option that points to an empty option', () => {
    const invalid = row.replace(',B,', ',F,');
    const result = parseQuestionCsv(`${header}\n${invalid}`);
    expect(result.questions).toHaveLength(0);
    expect(result.errors.join(' ')).toContain('correct_option');
  });

  it('rejects an unclosed quoted field', () => {
    expect(() => parseQuestionCsv(`${header}\n"broken,Alpha,Beta,Gamma,Delta,,,A,explanation,source,ADVANCED,topic,`)).toThrow('unclosed quoted field');
  });
});
