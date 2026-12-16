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
  assert.ok(rules.includes('request.auth.token.email_verified == true'));
  assert.ok(rules.includes("request.auth.token.roles.hasAny(['ADMIN'])"));
  assert.ok(rules.includes('match /user_roles/{userId}') && rules.includes('allow read, write: if false;'));
  assert.ok(!rules.includes('request.auth.token.email =='));
});

test('Dirty Dozen #3 & #4: PII subcollection and answer_keys strictly isolated from non-owners/participants', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  assert.match(rules, /match \/users\/\{userId\}[\s\S]*?match \/private\/\{docId\}/);
  assert.match(rules, /match \/answer_keys\/\{questionId\}/);
  assert.doesNotMatch(rules, /match \/answer_keys\/\{questionId\}[^}]*allow read: if isSignedIn\(\);/);
});

test('Competition publishing requires an independent reviewer and has no second moderator approval', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const api = fs.readFileSync(path.resolve(process.cwd(), 'backend/src/domain/quiz-lifecycle.ts'), 'utf8');
  const routes = fs.readFileSync(path.resolve(process.cwd(), 'backend/src/routes/quizzes.ts'), 'utf8');
  assert.match(api, /q\.reviewerId === creatorId/);
  assert.match(routes, /input\.reviewerId === user\.uid/);
  assert.match(routes, /resolveQuizReviewTransition\(/);
  assert.match(routes, /!\["SUSPENDED", "ESCALATED"\]\.includes\(decision\)/);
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


test('Member profiles are owner/admin-readable only and managed through the trusted API', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const usersBlock = rules.match(/match \/users\/\{userId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.match(usersBlock, /allow get: if isValidId\(userId\) && \(isOwner\(userId\) \|\| isAdmin\(\)\);/);
  assert.match(usersBlock, /allow create, update: if false;/);
  assert.match(usersBlock, /allow delete: if isValidId\(userId\) && isAdmin\(\);/);
  assert.match(usersBlock, /allow create: if isValidId\(userId\) && isValidId\(docId\)\s+&& isVerifiedUser\(\)/);
  assert.match(usersBlock, /allow update: if isValidId\(userId\) && isValidId\(docId\)\s+&& isVerifiedUser\(\)/);
});


test('Registration documents are written only by the trusted API', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const registrationsBlock = rules.match(/match \/quiz_registrations\/\{registrationId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.match(registrationsBlock, /allow create, update, delete: if false;/);
});


test('Attempt scoring data and answer submission remain server-authoritative', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const attemptsBlock = rules.match(/match \/quiz_attempts\/\{attemptId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  const answersBlock = rules.match(/match \/quiz_answers\/\{answerId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.match(attemptsBlock, /allow get, list: if isAdmin\(\);/);
  assert.match(attemptsBlock, /allow create, update, delete: if false;/);
  assert.match(answersBlock, /allow create, update, delete: if false;/);
});


test('Live participant question delivery is server-mediated and cannot bulk expose the round', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const questionsBlock = rules.match(/match \/questions\/\{questionId\} \{[\s\S]*?\n      \}/)?.[0] ?? '';
  assert.match(questionsBlock, /allow get: if[\s\S]*isQuizCreator\(quizId\) \|\| isQuizReviewer\(quizId\) \|\| isAdmin\(\)/);
  assert.doesNotMatch(questionsBlock, /hasQuizRegistration\(quizId, request\.auth\.uid\)/);
});


test('Participant result reads require official publication', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const resultsBlock = rules.match(/match \/quiz_results\/\{resultId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  const leaderboardBlock = rules.match(/match \/leaderboards\/\{quizId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.match(resultsBlock, /existing\(\)\.finalized == true \|\| isAdmin\(\)/);
  assert.match(resultsBlock, /resource\.data\.finalized == true \|\| isAdmin\(\)/);
  assert.doesNotMatch(resultsBlock, /isOwner\(/);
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
  assert.equal(hasIndex('audit_logs', ['actorId', 'createdAt', '__name__']), true);
  assert.equal(hasIndex('quiz_results', ['userId', 'completedAtMs']), true);
  assert.equal(hasIndex('quiz_results', ['userId', 'completionStatus', 'finalized', 'completedAtMs']), true);
  assert.equal(hasIndex('progression_ledger', ['uid', 'createdAt']), true);
  assert.equal(hasIndex('learn_practice_sessions', ['uid', 'createdAtMs', '__name__']), true);
  assert.equal(hasIndex('learn_practice_mistakes', ['uid', 'status', 'createdAtMs', '__name__']), true);
  assert.equal(hasIndex('question_bank', ['status', 'updatedAt', '__name__']), true);
  assert.equal(hasIndex('question_bank', ['createdBy', 'updatedAt', '__name__']), true);
  assert.equal(hasIndex('question_bank', ['status', 'categoryId', 'updatedAt', '__name__']), true);
});



test('Category documents are read-only to browser clients and proposals are server moderated', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const categories = rules.match(/match \/categories\/\{categoryId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.match(categories, /allow create, update, delete: if false;/);
});

test('Question bank documents and protected answer keys are server-only', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const bank = rules.match(/match \/question_bank\/\{questionId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.match(bank, /allow get, list: if isSignedIn\(\) && resource\.data\.status == 'APPROVED'/);
  assert.match(bank, /allow create, update, delete: if false/);
  assert.match(bank, /match \/answer_key\/\{keyId\}/);
  assert.match(bank, /allow get, list, create, update, delete: if false/);
});


test('Master question library and taxonomy are inaccessible to browser clients', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  assert.ok(rules.includes("match /question_taxonomy/{nodeId}"));
  assert.ok(rules.includes("match /master_questions/{questionId}"));
  assert.ok(rules.includes("match /{nestedCollection}/{nestedDocument}"));
  assert.equal((rules.match(/allow read, write: if false;/g) ?? []).length >= 3, true);
});


test('Master question import batches and protected row answer keys are server-only', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const imports = rules.match(/match \/master_question_imports\/\{batchId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.match(imports, /allow read, write: if false;/);
  assert.match(imports, /match \/\{nestedCollection\}\/\{nestedDocument\}/);
});


test('Reward Challenge funding, payout and refund ledgers are inaccessible to browser clients', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  for (const collection of ['reward_funding', 'reward_funding_idempotency', 'reward_payout_private', 'reward_payouts', 'reward_refunds']) {
    const start = rules.indexOf('match /' + collection + '/');
    assert.notEqual(start, -1);
    const next = rules.indexOf('\n    match /', start + 1);
    const block = rules.slice(start, next === -1 ? rules.length : next);
    assert.match(block, /allow read, write: if false;/);
  }
});

 
test('Dispute cases and immutable decision history are backend-only', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const disputeBlock = rules.match(/match \/reward_disputes\/\{disputeId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.match(disputeBlock, /allow read, write: if false;/);
  assert.match(disputeBlock, /match \/decisions\/\{decisionId\} \{\s*allow read, write: if false;/);
});

test('Transactions are backend-only, achievements are owner-scoped, prize pools require sign-in, and notifications require verified users for mutations', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const txBlock = rules.match(/match \/transactions\/\{txId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.match(txBlock, /allow create, update, delete: if false;/);

  const achievementsBlock = rules.match(/match \/achievements\/\{achievementId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.match(achievementsBlock, /allow get: if isValidId\(achievementId\) && isSignedIn\(\) && \(existing\(\)\.userId == request\.auth\.uid \|\| isAdmin\(\)\);/);

  const prizePoolBlock = rules.match(/match \/prize_pools\/\{quizId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.match(prizePoolBlock, /allow get: if isValidId\(quizId\) && isSignedIn\(\)/);
  assert.match(prizePoolBlock, /allow list: if isAdmin\(\);/);

  const notificationsBlock = rules.match(/match \/notifications\/\{notificationId\} \{[\s\S]*?\n    \}/)?.[0] ?? '';
  assert.match(notificationsBlock, /allow update: if isValidId\(notificationId\)\s+&& isVerifiedUser\(\)/);
  assert.match(notificationsBlock, /allow delete: if isValidId\(notificationId\) && isVerifiedUser\(\) && \(existing\(\)\.userId == request\.auth\.uid \|\| isAdmin\(\)\);/);
});

test('Active backend-only collections explicitly deny direct browser access', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  for (const collection of [
    'account_security_operations',
    'account_security_states',
    'assessment_periods',
    'category_proposals',
    'fairplay_cases',
    'learn_asset_uploads',
    'learn_assets',
    'learn_content_progress',
    'learn_courses',
    'learn_lessons',
    'progression_accounts',
    'progression_config',
    'progression_daily_totals',
    'progression_jobs',
    'progression_ledger',
    'progression_milestones',
    'progression_processed_events',
    'progression_rulesets',
    'reward_challenge_claims',
    'role_assignments',
    'upshift_learning_feedback',
    'upshift_learning_progress',
    'user_handles',
  ]) {
    const start = rules.indexOf('match /' + collection + '/');
    assert.notEqual(start, -1, `Expected explicit rule block for ${collection}`);
    const next = rules.indexOf('\n    match /', start + 1);
    const block = rules.slice(start, next === -1 ? rules.length : next);
    assert.match(block, /allow read, write: if false;/);
  }
});
