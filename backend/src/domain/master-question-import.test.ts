import assert from "node:assert/strict";
import { test } from "node:test";
import { parseMasterQuestionCsv } from "./master-question-import.js";

const headers = ["questionType","stem","optionA","optionB","optionC","optionD","optionE","optionF","optionG","optionH","correctOptions","explanation","difficulty","subjectId","topicId","subtopicId","tags","sourceTitle","sourceUrl","sourceReference","authorOrPublisher","rightsState","licenceName","licenceUrl","attributionText","permissionEvidenceRef"];
const row = ["SINGLE_CHOICE","Which medicine is commonly used to relieve mild pain?","Paracetamol","Amoxicillin","Metformin","Insulin","","","","","A","Paracetamol is an analgesic used for mild to moderate pain.","FOUNDATIONAL","pharmacology","analgesics","","pain|analgesia","WHO Model Formulary","","Chapter 1","WHO","PUBLIC_DOMAIN","","","",""];
const csv = (rows: string[][]) => [headers, ...rows].map((cells) => cells.map((cell) => /[",\r\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell).join(",")).join("\r\n");

test("parses quoted commas and escaped quotes into a valid draft", () => {
  const input = csv([[...row.slice(0, 1), 'Which medicine, "if any", relieves mild pain?', ...row.slice(2)]]);
  const result = parseMasterQuestionCsv(input);
  assert.equal(result.validCsv, true);
  assert.equal(result.rows[0]?.status, "READY");
  assert.equal(result.rows[0]?.draft.stem, 'Which medicine, "if any", relieves mild pain?');
  assert.deepEqual(result.rows[0]?.correctOptionIds, ["option_a"]);
});

test("marks invalid answer keys and invalid canonical content", () => {
  const result = parseMasterQuestionCsv(csv([[...row.slice(0, 10), "Z", ...row.slice(11)]]));
  assert.equal(result.rows[0]?.status, "INVALID");
  assert.ok(result.rows[0]?.issues.some((issue) => issue.code === "INVALID_CORRECT_OPTIONS"));
});

test("detects exact normalized duplicates within an import", () => {
  const duplicate = [...row]; duplicate[1] = "WHICH medicine is commonly used to relieve mild pain?";
  const result = parseMasterQuestionCsv(csv([row, duplicate]));
  assert.equal(result.rows[0]?.status, "READY");
  assert.equal(result.rows[1]?.status, "DUPLICATE");
});

test("detects duplicates when answer options are reordered", () => {
  const reordered = [...row];
  reordered[2] = row[3]!;
  reordered[3] = row[2]!;
  reordered[4] = row[5]!;
  reordered[5] = row[4]!;
  const result = parseMasterQuestionCsv(csv([row, reordered]));
  assert.equal(result.rows[0]?.status, "READY");
  assert.equal(result.rows[1]?.status, "DUPLICATE");
  assert.ok(result.rows[1]?.issues.some((issue) => issue.code === "DUPLICATE_IN_IMPORT"));
});

test("rejects malformed CSV, unknown headers and excessive row counts", () => {
  assert.equal(parseMasterQuestionCsv('"unterminated').validCsv, false);
  assert.equal(parseMasterQuestionCsv("bad\"quote\nvalue").validCsv, false);
  assert.equal(parseMasterQuestionCsv("wrong,headers\na,b").issues[0]?.code, "INVALID_HEADERS");
  const tooMany = [headers, ...Array.from({ length: 201 }, () => row)].map((cells) => cells.join(",")).join("\n");
  assert.equal(parseMasterQuestionCsv(tooMany).issues[0]?.code, "TOO_MANY_ROWS");
});

test("requires a header and at least one row and enforces the byte limit", () => {
  assert.equal(parseMasterQuestionCsv(headers.join(",")).validCsv, false);
  assert.equal(parseMasterQuestionCsv("x".repeat(1_000_001)).issues[0]?.code, "CSV_TOO_LARGE");
});
