/**
 * Security Rules Payload Specification Test Suite
 * Verifies the "Dirty Dozen" invariants against the blueprint and rule constraints.
 * Run with: npx tsx --test firestore.rules.test.ts
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');

test('firestore.rules exists and enforces rules_version 2 + default deny catch-all', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  assert.match(rules, /rules_version\s*=\s*'2'/);
  assert.match(rules, /match \/{document=\*\*\} \{\s+allow read, write: if false;/);
});

test('Privileged roles are custom-claim-only and legacy role documents are immutable', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  assert.match(rules, /request\\.auth\\.token\\.email_verified == true/);
  assert.match(rules, /request\\.auth\\.token\\.roles\\.hasAny\\(\\['ADMIN'\\]\\)/);
  assert.match(rules, /match \\/user_roles\\/\\{userId\\}[\\s\\S]*?allow read, write: if false;/);
  assert.doesNotMatch(rules, /request\\.auth\\.token\\.email ==/);
});

test('Dirty Dozen #3 & #4: PII subcollection and answer_keys strictly isolated from non-owners/participants', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  assert.match(rules, /match \/users\/\{userId\}[\s\S]*?match \/private\/\{docId\}/);
  assert.match(rules, /match \/answer_keys\/\{questionId\}/);
  assert.doesNotMatch(rules, /match \/answer_keys\/\{questionId\}[^}]*allow read: if isSignedIn\(\);/);
});

test('Dirty Dozen #5 & #6: Quiz creator cannot set reviewerId or moderatorId to self or shortcut approval', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const api = fs.readFileSync(path.resolve(process.cwd(), 'backend/src/domain/quiz-lifecycle.ts'), 'utf8');
  const routes = fs.readFileSync(path.resolve(process.cwd(), 'backend/src/routes/quizzes.ts'), 'utf8');
  assert.match(api, /q\.reviewerId === q\.moderatorId/);
  assert.match(routes, /input\.reviewerId === user\.uid \|\| input\.moderatorId === user\.uid/);
  assert.match(rules, /match \/quizzes\/\{quizId\}[\s\S]*?allow create, update, delete: if false;/);
});

test('Dirty Dozen #8, #9, #10, #12: Answers are immutable, payouts/allocations admin-only, audit logs immutable', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const answersBlock = rules.match(/match \/quiz_answers\/\{answerId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.match(answersBlock, /allow create, update, delete: if false;/);
  assert.match(rules, /match \/payouts\/\{payoutId\}[\s\S]*allow create, update, delete: if isAdmin\(\);/);
  assert.match(rules, /match \/audit_logs\/\{logId\}[\s\S]*allow create, update, delete: if false;/);
});


test('Production quiz governance is server-only: clients cannot write quizzes, questions, answer keys, reviews, moderation or invitations', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  assert.match(rules, /match \/quizzes\/\{quizId\}[\s\S]*?allow create, update, delete: if false;/);
  assert.match(rules, /match \/questions\/\{questionId\}[\s\S]*?allow create, update, delete: if false;/);
  assert.match(rules, /match \/answer_keys\/\{questionId\}[\s\S]*?allow create, update, delete: if false;/);
  assert.match(rules, /match \/quiz_reviews\/\{reviewId\}[\s\S]*?allow create, update, delete: if false;/);
  assert.match(rules, /match \/quiz_moderation\/\{moderationId\}[\s\S]*?allow create, update, delete: if false;/);
  assert.match(rules, /match \/quiz_invitations\/\{inviteId\}[\s\S]*?allow create, update, delete: if false;/);
});


test('Public member profiles are read-only to browser clients and managed through the trusted API', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const usersBlock = rules.match(/match \/users\/\{userId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.match(usersBlock, /allow get: if isValidId\(userId\) && isSignedIn\(\);/);
  assert.match(usersBlock, /allow create, update: if false;/);
  assert.match(usersBlock, /allow delete: if isValidId\(userId\) && isAdmin\(\);/);
});


test('Registration documents are written only by the trusted API', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const registrationsBlock = rules.match(/match \/quiz_registrations\/\{registrationId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.match(registrationsBlock, /allow create, update, delete: if false;/);
});


test('Attempt progression and answer submission are server-authoritative', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const attemptsBlock = rules.match(/match \/quiz_attempts\/\{attemptId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  const answersBlock = rules.match(/match \/quiz_answers\/\{answerId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.match(attemptsBlock, /allow create, update, delete: if false;/);
  assert.match(answersBlock, /allow create, update, delete: if false;/);
});


test('Live participant question delivery is server-mediated and cannot bulk expose the round', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const questionsBlock = rules.match(/match \/questions\/\{questionId\} \{[\s\S]*?\n      \}/)?.[0] ?? '';
  assert.match(questionsBlock, /allow get: if[\s\S]*isQuizCreator\(quizId\) \|\| isQuizReviewer\(quizId\) \|\| isAdmin\(\)/);
  assert.doesNotMatch(questionsBlock, /hasQuizRegistration\(quizId, request\.auth\.uid\)/);
});


test('Verified result and leaderboard reads are limited to owners or published records', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const resultsBlock = rules.match(/match \/quiz_results\/\{resultId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  const leaderboardBlock = rules.match(/match \/leaderboards\/\{quizId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.match(resultsBlock, /existing\(\)\.finalized == true \|\| isOwner\(existing\(\)\.userId\)/);
  assert.match(leaderboardBlock, /existing\(\)\.status == 'FINALIZED'/);
  assert.match(leaderboardBlock, /allow create, update, delete: if isAdmin\(\);/);
});


test('Trusted result lifecycle composite queries have declared Firestore indexes', () => {
  const indexes = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'firestore.indexes.json'), 'utf8')) as {
    indexes: { collectionGroup: string; fields: { fieldPath: string; order?: string }[] }[];
  };
  const hasIndex = (collectionGroup: string, fields: string[]) =>
    indexes.indexes.some((index) =>
      index.collectionGroup === collectionGroup &&
      fields.every((field) => index.fields.some((item) => item.fieldPath === field))
    );
  assert.equal(hasIndex('quiz_attempts', ['quizId', 'status']), true);
  assert.equal(hasIndex('transactions', ['quizId', 'status']), true);
});



test('Category documents are read-only to browser clients and proposals are server moderated', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const categories = rules.match(/match \/categories\/\{categoryId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.match(categories, /allow create, update, delete: if false;/);
});

test('Community discussions, comments and reports are server-written and immutable to browser clients', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const discussions = rules.match(/match \/discussions\/\{discussionId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  const comments = rules.match(/match \/discussion_comments\/\{commentId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  const reports = rules.match(/match \/reports\/\{reportId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  for (const [name, block] of [['discussions', discussions], ['comments', comments], ['reports', reports]]) {
    assert.match(block, /allow create, update, delete: if false;/, `${name} must be written through the trusted API`);
  }
});
