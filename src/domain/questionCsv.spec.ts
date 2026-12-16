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

  it('requires a supported difficulty value', () => {
    const missing = row.replace(',ADVANCED,', ',,');
    const invalid = row.replace(',ADVANCED,', ',MASTER,');
    expect(parseQuestionCsv(`${header}\n${missing}`).errors.join(' ')).toContain('difficulty is required');
    expect(parseQuestionCsv(`${header}\n${invalid}`).errors.join(' ')).toContain('difficulty is required');
  });

  it('rejects a correct option that points to an empty option', () => {
    const invalid = row.replace(',B,', ',F,');
    const result = parseQuestionCsv(`${header}\n${invalid}`);
    expect(result.questions).toHaveLength(0);
    expect(result.errors.join(' ')).toContain('correct_option');
  });

  it('rejects reordered, duplicated or additional columns', () => {
    const reordered = header.split(',').reverse().join(',');
    expect(parseQuestionCsv(`${reordered}\n${row}`).errors.join(' ')).toContain('schema and order exactly');
    const duplicated = `${header},prompt`;
    expect(parseQuestionCsv(`${duplicated}\n${row},duplicate`).errors.join(' ')).toContain('Duplicate CSV columns');
    const extra = `${header},unexpected\n${row},extra`;
    expect(parseQuestionCsv(extra).errors.join(' ')).toContain('schema and order exactly');
  });

  it('rejects gaps in answer option columns instead of shifting answer letters', () => {
    const invalid = row.replace('Alpha,Beta,Gamma,Delta', 'Alpha,,Gamma,Delta');
    const result = parseQuestionCsv(`${header}\n${invalid}`);
    expect(result.questions).toHaveLength(0);
    expect(result.errors.join(' ')).toContain('without gaps');
  });

  it('rejects rows with missing or extra columns', () => {
    const missing = row.split(',').slice(0, -1).join(',');
    const extra = `${row},unexpected`;
    expect(parseQuestionCsv(`${header}\n${missing}`).errors.join(' ')).toContain('expected exactly');
    expect(parseQuestionCsv(`${header}\n${extra}`).errors.join(' ')).toContain('expected exactly');
  });

  it('supports escaped quotes and multiline quoted fields', () => {
    const multiline = row.replace('"Which option, if any, is correct?"', '"Which ""quoted"" option\nis correct?"');
    const result = parseQuestionCsv(`${header}\r\n${multiline}`);
    expect(result.errors).toEqual([]);
    expect(result.questions[0]?.prompt).toBe('Which "quoted" option\nis correct?');
  });

  it('rejects quotes embedded in unquoted fields and text after a closing quote', () => {
    const embedded = row.replace('Alpha', 'Al"pha');
    const trailing = row.replace('"Which option, if any, is correct?"', '"Which option, if any, is correct?"oops');
    expect(() => parseQuestionCsv(`${header}\n${embedded}`)).toThrow('quote inside an unquoted field');
    expect(() => parseQuestionCsv(`${header}\n${trailing}`)).toThrow('after a closing quote');
  });

  it('rejects an unclosed quoted field', () => {
    expect(() => parseQuestionCsv(`${header}\n"broken,Alpha,Beta,Gamma,Delta,,,A,explanation,source,ADVANCED,topic,`)).toThrow('unclosed quoted field');
  });
});
