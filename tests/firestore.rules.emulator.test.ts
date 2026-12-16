import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, test } from 'node:test';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  serverTimestamp,
  setDoc,
  type Firestore,
} from 'firebase/firestore';

const projectId = 'demo-quizare';
let env: RulesTestEnvironment;

const quizFixture = (id: string, status: string, overrides: Record<string, unknown> = {}) => {
  const now = Date.now();
  return {
    id,
    title: 'Secure Pharmacy Knowledge Quiz',
    description: 'A sufficiently detailed fixture for Firestore rules tests.',
    categoryId: 'pharmacy',
    difficulty: 'INTERMEDIATE',
    visibility: 'PUBLIC',
    status,
    creatorId: 'quiz_creator',
    reviewerId: 'quiz_reviewer',
    moderatorId: 'quiz_moderator',
    startTimeMs: now + 48 * 60 * 60 * 1000,
    registrationDeadlineMs: now + 24 * 60 * 60 * 1000,
    questionTimerSeconds: 8,
    entryFeeMinor: 100000,
    currency: 'NGN',
    questionCount: 1,
    registeredCount: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
};

const userDb = (uid: string): Firestore =>
  env.authenticatedContext(uid, {
    email: `${uid}@example.com`,
    email_verified: true,
  }).firestore() as unknown as Firestore;

const seed = async () => {
  const now = Date.now();
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();

    await setDoc(doc(db, 'quizzes/quiz_public_draft'), quizFixture('quiz_public_draft', 'PUBLISHED'));
    await setDoc(doc(db, 'quizzes/quiz_private'), quizFixture('quiz_private', 'PUBLISHED', { visibility: 'PRIVATE' }));
    await setDoc(doc(db, 'quizzes/quiz_open_paid'), quizFixture('quiz_open_paid', 'REGISTRATION_OPEN'));
    await setDoc(
      doc(db, 'quizzes/quiz_open_free'),
      quizFixture('quiz_open_free', 'REGISTRATION_OPEN', { entryFeeMinor: 0 })
    );
    await setDoc(
      doc(db, 'quizzes/quiz_live'),
      quizFixture('quiz_live', 'LIVE', {
        startTimeMs: now - 60_000,
        registrationDeadlineMs: now - 24 * 60 * 60 * 1000,
        registeredCount: 4,
      })
    );

    await setDoc(doc(db, 'quizzes/quiz_public_draft/questions/q1'), {
      id: 'q1',
      quizId: 'quiz_public_draft',
      prompt: 'Which route avoids first-pass metabolism?',
      options: ['Oral', 'Sublingual', 'Rectal', 'Topical'],
      difficulty: 'INTERMEDIATE',
      timerSeconds: 8,
      orderIndex: 0,
    });
    await setDoc(doc(db, 'quizzes/quiz_live/questions/q1'), {
      id: 'q1',
      quizId: 'quiz_live',
      prompt: 'Which route avoids first-pass metabolism?',
      options: ['Oral', 'Sublingual', 'Rectal', 'Topical'],
      difficulty: 'INTERMEDIATE',
      timerSeconds: 8,
      orderIndex: 0,
    });
    await setDoc(doc(db, 'quizzes/quiz_live/answer_keys/q1'), {
      questionId: 'q1',
      quizId: 'quiz_live',
      correctOptionIndex: 1,
      explanation: 'Sublingual administration avoids first-pass metabolism.',
      sourceReference: 'Pharmacology reference',
    });

    for (const uid of ['participant_live', 'answer_user', 'victim_1', 'attacker_1']) {
      const id = `reg_quiz_live_${uid}`;
      await setDoc(doc(db, `quiz_registrations/${id}`), {
        id,
        quizId: 'quiz_live',
        userId: uid,
        paymentStatus: 'FREE_CONFIRMED',
        createdAt: new Date(),
      });
    }

    await setDoc(doc(db, 'quiz_attempts/attempt_victim'), {
      id: 'attempt_victim',
      quizId: 'quiz_live',
      userId: 'victim_1',
      status: 'SUBMITTED',
      score: 80,
      result: { score: 80, correctCount: 8, incorrectCount: 2 },
      focusLossCount: 0,
      startedAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(db, 'quiz_results/result_pending'), {
      attemptId: 'result_pending', quizId: 'quiz_live', userId: 'victim_1',
      score: 80, correctCount: 8, finalized: false,
    });
    await setDoc(doc(db, 'quiz_results/result_published'), {
      attemptId: 'result_published', quizId: 'quiz_live', userId: 'participant_live',
      score: 90, correctCount: 9, finalized: true,
    });
    await setDoc(doc(db, 'leaderboards/quiz_live'), {
      id: 'quiz_live', quizId: 'quiz_live', status: 'FINALIZED', participantCount: 1,
    });
    await setDoc(doc(db, 'leaderboards/quiz_live/entries/result_published'), {
      attemptId: 'result_published', quizId: 'quiz_live', userId: 'participant_live', rank: 1,
    });
    await setDoc(doc(db, 'result_finalization_jobs/quiz_live'), {
      quizId: 'quiz_live', status: 'COMPLETE', processedCount: 1, entryCount: 1,
    });
    await setDoc(doc(db, 'result_finalization_jobs/quiz_live/entries/result_published'), {
      attemptId: 'result_published', completionStatus: 'VERIFIED',
    });
    await setDoc(doc(db, 'users/victim_1'), {
      uid: 'victim_1',
      displayName: 'Victim One',
      handle: 'victim_one',
      phoneNumber: '+2348000000001',
      quizzesPlayed: 2,
      quizzesWon: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(db, 'users/victim_1/private/contact'), {
      uid: 'victim_1',
      email: 'victim@example.com',
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(db, 'achievements/ach_victim'), {
      id: 'ach_victim',
      userId: 'victim_1',
      code: 'FIRST_WIN',
      title: 'First Win',
      awardedAt: new Date(),
    });
    await setDoc(doc(db, 'prize_pools/quiz_private'), {
      quizId: 'quiz_private',
      grossPoolMinor: 50000,
      platformFeeMinor: 5000,
      processingFeeMinor: 1000,
      netDistributableMinor: 44000,
      currency: 'NGN',
      updatedAt: new Date(),
    });
  });
};

before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: await readFile('firestore.rules', 'utf8') },
  });
});

beforeEach(async () => {
  await env.clearFirestore();
  await seed();
});

after(async () => {
  await env?.cleanup();
});

test('signed-out visitors can list only public quizzes', async () => {
  const db = env.unauthenticatedContext().firestore();
  const snapshot = await assertSucceeds(
    getDocs(query(collection(db, 'quizzes'), where('visibility', '==', 'PUBLIC')))
  );
  assert.ok(snapshot.docs.length > 0);
  assert.ok(snapshot.docs.every((item) => item.data().visibility === 'PUBLIC'));
});

test('unverified signed-in members can discover public quizzes without gaining private quiz access', async () => {
  const db = env.authenticatedContext('unverified_member', {
    email: 'unverified@example.com',
    email_verified: false,
  }).firestore();
  const snapshot = await assertSucceeds(
    getDocs(query(collection(db, 'quizzes'), where('visibility', '==', 'PUBLIC')))
  );
  assert.ok(snapshot.docs.length > 0);
  assert.ok(snapshot.docs.every((item) => item.data().visibility === 'PUBLIC'));
  await assertFails(getDoc(doc(db, 'quizzes/quiz_private')));
});

test('unregistered participant cannot read public quiz questions before the live round', async () => {
  const db = userDb('stranger');
  await assertFails(getDoc(doc(db, 'quizzes/quiz_public_draft/questions/q1')));
});

test('unregistered participant cannot list public quiz questions before the live round', async () => {
  const db = userDb('stranger');
  await assertFails(getDocs(collection(db, 'quizzes/quiz_public_draft/questions')));
});

test('participant cannot read answer keys', async () => {
  const db = userDb('participant_live');
  await assertFails(getDoc(doc(db, 'quizzes/quiz_live/answer_keys/q1')));
});

test('participant cannot read embedded attempt scores or unpublished results', async () => {
  const db = userDb('victim_1');
  await assertFails(getDoc(doc(db, 'quiz_attempts/attempt_victim')));
  await assertFails(getDoc(doc(db, 'quiz_results/result_pending')));
});

test('participant can read their result only after official publication', async () => {
  const db = userDb('participant_live');
  const snapshot = await assertSucceeds(getDoc(doc(db, 'quiz_results/result_published')));
  assert.equal(snapshot.data()?.score, 90);
});

test('user cannot read another user profile, private profile data, or achievements directly', async () => {
  const attackerDb = userDb('attacker_1');
  const victimDb = userDb('victim_1');
  await assertFails(getDoc(doc(attackerDb, 'users/victim_1')));
  await assertSucceeds(getDoc(doc(victimDb, 'users/victim_1')));
  await assertFails(getDoc(doc(attackerDb, 'users/victim_1/private/contact')));
  await assertFails(getDoc(doc(attackerDb, 'achievements/ach_victim')));
  await assertSucceeds(getDoc(doc(victimDb, 'achievements/ach_victim')));
  await assertFails(getDoc(doc(attackerDb, 'prize_pools/quiz_private')));
});

test('participant cannot create a self-verified sandbox transaction', async () => {
  const db = userDb('payer_1');
  const tx = {
    id: 'tx_forged',
    quizId: 'quiz_open_paid',
    userId: 'payer_1',
    provider: 'SANDBOX',
    idempotencyKey: 'reg_quiz_open_paid_payer_1',
    amountMinor: 100000,
    currency: 'NGN',
    status: 'SANDBOX_VERIFIED',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await assertFails(setDoc(doc(db, 'transactions/tx_forged'), tx));
});

test('participant cannot claim free registration for a paid quiz', async () => {
  const db = userDb('free_claimant');
  const id = 'reg_quiz_open_paid_free_claimant';
  await assertFails(
    setDoc(doc(db, `quiz_registrations/${id}`), {
      id,
      quizId: 'quiz_open_paid',
      userId: 'free_claimant',
      paymentStatus: 'FREE_CONFIRMED',
      createdAt: serverTimestamp(),
    })
  );
});

test('participant cannot self-assert a paid registration', async () => {
  const db = userDb('paid_claimant');
  const id = 'reg_quiz_open_paid_paid_claimant';
  await assertFails(
    setDoc(doc(db, `quiz_registrations/${id}`), {
      id,
      quizId: 'quiz_open_paid',
      userId: 'paid_claimant',
      paymentStatus: 'SANDBOX_PAID',
      createdAt: serverTimestamp(),
    })
  );
});

test('participant cannot start an attempt without an eligible registration', async () => {
  const db = userDb('unregistered_attempt');
  const attempt = {
    id: 'attempt_unregistered',
    quizId: 'quiz_live',
    userId: 'unregistered_attempt',
    status: 'IN_PROGRESS',
    focusLossCount: 0,
    startedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await assertFails(setDoc(doc(db, 'quiz_attempts/attempt_unregistered'), attempt));
});

test('participant cannot submit an answer against another user attempt', async () => {
  const db = userDb('attacker_1');
  const answer = {
    id: 'attempt_victim_q1',
    quizId: 'quiz_live',
    attemptId: 'attempt_victim',
    questionId: 'q1',
    userId: 'attacker_1',
    selectedOptionIndex: 1,
    responseMs: 1200,
    submittedAt: serverTimestamp(),
  };
  await assertFails(setDoc(doc(db, 'quiz_answers/attempt_victim_q1'), answer));
});

test('ordinary participant cannot manufacture audit log entries', async () => {
  const db = userDb('attacker_1');
  await assertFails(
    setDoc(doc(db, 'audit_logs/fake_event'), {
      id: 'fake_event',
      actorId: 'attacker_1',
      action: 'ADMIN_APPROVED_PAYOUT',
      targetId: 'payout_1',
      summary: 'Forged audit event.',
      createdAt: serverTimestamp(),
    })
  );
});

test('participants cannot read or write dispute cases or decision history directly in Firestore', async () => {
  const db = userDb('attacker_1');
  await assertFails(getDoc(doc(db, 'reward_disputes/dispute_example')));
  await assertFails(setDoc(doc(db, 'reward_disputes/dispute_example'), {
    id: 'dispute_example',
    submittedBy: 'attacker_1',
    status: 'DECIDED',
    decision: { outcome: 'UPHELD' },
  }));
  await assertFails(getDoc(doc(db, 'reward_disputes/dispute_example/decisions/decision_1')));
  await assertFails(setDoc(doc(db, 'reward_disputes/dispute_example/decisions/decision_1'), {
    outcome: 'OVERTURNED',
    note: 'Forged participant decision.',
  }));
});

test('leaderboard entries and resumable finalization jobs are server-only', async () => {
  const db = userDb('participant_live');
  await assertSucceeds(getDoc(doc(db, 'leaderboards/quiz_live')));
  await assertFails(getDoc(doc(db, 'leaderboards/quiz_live/entries/result_published')));
  await assertFails(getDocs(collection(db, 'leaderboards/quiz_live/entries')));
  await assertFails(getDoc(doc(db, 'result_finalization_jobs/quiz_live')));
  await assertFails(getDoc(doc(db, 'result_finalization_jobs/quiz_live/entries/result_published')));
  await assertFails(getDocs(collection(db, 'result_finalization_jobs/quiz_live/entries')));
  await assertFails(setDoc(doc(db, 'result_finalization_jobs/quiz_live'), {
    quizId: 'quiz_live', status: 'COMPLETE', processedCount: 999,
  }));
});

test('registered participant cannot read live questions directly from Firestore', async () => {
  const db = userDb('participant_live');
  await assertFails(getDoc(doc(db, 'quizzes/quiz_live/questions/q1')));
});

test('registered participant cannot bulk-list live questions from Firestore', async () => {
  const db = userDb('participant_live');
  await assertFails(getDocs(collection(db, 'quizzes/quiz_live/questions')));
});

test('participant cannot create a free registration directly in Firestore', async () => {
  const db = userDb('free_user');
  const id = 'reg_quiz_open_free_free_user';
  await assertFails(
    setDoc(doc(db, `quiz_registrations/${id}`), {
      id,
      quizId: 'quiz_open_free',
      userId: 'free_user',
      paymentStatus: 'FREE_CONFIRMED',
      createdAt: serverTimestamp(),
    })
  );
});

test('participant cannot create or verify transactions directly in Firestore', async () => {
  const db = userDb('pending_payer');
  const tx = {
    id: 'tx_pending',
    quizId: 'quiz_open_paid',
    userId: 'pending_payer',
    provider: 'PAYSTACK',
    idempotencyKey: 'reg_quiz_open_paid_pending_payer',
    amountMinor: 100000,
    currency: 'NGN',
    status: 'PENDING_VERIFICATION',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  await assertFails(setDoc(doc(db, 'transactions/tx_pending'), tx));
  await assertFails(
    setDoc(doc(db, 'transactions/tx_pending'), { ...tx, status: 'VERIFIED' })
  );
});

test('registered participant cannot create attempts or answers directly in Firestore', async () => {
  const db = userDb('answer_user');
  const attemptId = 'attempt_live_answer_user';
  await assertFails(
    setDoc(doc(db, `quiz_attempts/${attemptId}`), {
      id: attemptId,
      quizId: 'quiz_live',
      userId: 'answer_user',
      status: 'IN_PROGRESS',
      focusLossCount: 0,
      startedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
  );

  const answerId = `${attemptId}_q1`;
  await assertFails(setDoc(doc(db, `quiz_answers/${answerId}`), {
    id: answerId,
    quizId: 'quiz_live',
    attemptId,
    questionId: 'q1',
    userId: 'answer_user',
    selectedOptionIndex: 1,
    responseMs: 1200,
    submittedAt: serverTimestamp(),
  }));
});


test('authenticated clients cannot create or mutate quiz lifecycle documents', async () => {
  const db = userDb('quiz_creator');
  await assertFails(setDoc(doc(db, 'quizzes/client_created'), quizFixture('client_created', 'DRAFT')));
  await assertFails(setDoc(doc(db, 'quiz_reviews/client_review'), {
    id: 'client_review', quizId: 'quiz_public_draft', reviewerId: 'quiz_reviewer',
    decision: 'APPROVED', summaryNote: 'Client-forged approval.', updatedAt: serverTimestamp(),
  }));
  await assertFails(setDoc(doc(db, 'quiz_moderation/client_moderation'), {
    id: 'client_moderation', quizId: 'quiz_public_draft', moderatorId: 'quiz_moderator',
    decision: 'APPROVED', notes: 'Client-forged publication.', updatedAt: serverTimestamp(),
  }));
});

test('authenticated clients cannot modify question pools, answer keys, or invitation secrets', async () => {
  const db = userDb('quiz_creator');
  await assertFails(setDoc(doc(db, 'quizzes/quiz_public_draft/questions/client_question'), {
    id: 'client_question', quizId: 'quiz_public_draft',
    prompt: 'Can a client insert a question?', options: ['Yes', 'No'],
    difficulty: 'INTERMEDIATE', timerSeconds: 8, orderIndex: 1,
  }));
  await assertFails(setDoc(doc(db, 'quizzes/quiz_live/answer_keys/client_key'), {
    questionId: 'client_key', quizId: 'quiz_live', correctOptionIndex: 0,
    explanation: 'Forged answer key.', sourceReference: 'None',
  }));
  await assertFails(setDoc(doc(db, 'quiz_invitations/client_invite'), {
    id: 'client_invite', quizId: 'quiz_public_draft', creatorId: 'quiz_creator',
    inviteCode: 'CLIENT1', createdAt: serverTimestamp(),
  }));
});


test('browser clients cannot read or mutate master questions, versions, protected answer keys or taxonomy', async () => {
  const db = userDb('quiz_creator');
  const adminDb = env.authenticatedContext('library_admin', {
    email: 'library_admin@example.com',
    email_verified: true,
    admin: true,
  }).firestore();

  await env.withSecurityRulesDisabled(async (context) => {
    const privileged = context.firestore();
    await setDoc(doc(privileged, 'question_taxonomy/pharmacy'), {
      id: 'pharmacy', name: 'Pharmacy', slug: 'pharmacy', level: 'SUBJECT',
      parentId: null, active: true, sortOrder: 0, createdAtMs: 1, updatedAtMs: 1,
    });
    await setDoc(doc(privileged, 'master_question_imports/import_batch'), {
      id: 'import_batch', actorId: 'library_admin', status: 'PREVIEWED',
    });
    await setDoc(doc(privileged, 'master_question_imports/import_batch/rows/0002'), {
      rowNumber: 2, status: 'READY', draft: { stem: 'Private staged question' },
    });
    await setDoc(doc(privileged, 'master_question_imports/import_batch/protected_answer_keys/0002'), {
      rowNumber: 2, correctOptionIds: ['option_a'],
    });
    await setDoc(doc(privileged, 'master_questions/q1'), {
      id: 'q1', version: 1, stem: 'Private canonical question',
      reviewState: 'DRAFT', publicationState: 'UNPUBLISHED',
    });
    await setDoc(doc(privileged, 'master_questions/q1/versions/1'), {
      questionId: 'q1', version: 1, content: { stem: 'Private canonical question' },
    });
    await setDoc(doc(privileged, 'master_questions/q1/answer_keys/1'), {
      questionId: 'q1', version: 1, correctOptionIds: ['b'],
    });
  });

  await assertFails(getDoc(doc(db, 'question_taxonomy/pharmacy')));
  await assertFails(getDocs(collection(db, 'question_taxonomy')));
  await assertFails(setDoc(doc(db, 'question_taxonomy/forged'), {
    id: 'forged', name: 'Forged', slug: 'forged', level: 'SUBJECT',
    parentId: null, active: true, sortOrder: 0, createdAtMs: 1, updatedAtMs: 1,
  }));

  await assertFails(getDoc(doc(db, 'master_question_imports/import_batch')));
  await assertFails(getDocs(collection(db, 'master_question_imports')));
  await assertFails(getDoc(doc(db, 'master_question_imports/import_batch/rows/0002')));
  await assertFails(getDoc(doc(db, 'master_question_imports/import_batch/protected_answer_keys/0002')));
  await assertFails(getDoc(doc(adminDb, 'master_question_imports/import_batch')));
  await assertFails(getDoc(doc(db, 'master_questions/q1')));
  await assertFails(getDocs(collection(db, 'master_questions')));
  await assertFails(getDoc(doc(db, 'master_questions/q1/versions/1')));
  await assertFails(getDocs(collection(db, 'master_questions/q1/versions')));
  await assertFails(getDoc(doc(db, 'master_questions/q1/answer_keys/1')));
  await assertFails(getDocs(collection(db, 'master_questions/q1/answer_keys')));

  await assertFails(setDoc(doc(db, 'master_questions/forged'), {
    id: 'forged', version: 1, stem: 'Client-forged question',
  }));
  await assertFails(setDoc(doc(db, 'master_questions/q1/versions/2'), {
    questionId: 'q1', version: 2,
  }));
  await assertFails(setDoc(doc(db, 'master_questions/q1/answer_keys/2'), {
    questionId: 'q1', version: 2, correctOptionIds: ['a'],
  }));

  // Even a client carrying an ADMIN custom claim cannot bypass the API boundary.
  await assertFails(getDoc(doc(adminDb, 'master_questions/q1')));
  await assertFails(getDoc(doc(adminDb, 'question_taxonomy/pharmacy')));
});
