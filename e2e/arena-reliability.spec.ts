import { expect, test, type Page } from '@playwright/test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const authEmulator = 'http://127.0.0.1:9099';
const password = 'Quizare-Arena-Reliability-2026!';

type Actor = { uid: string; email: string; password: string };

async function createActor(
  adminAuth: ReturnType<typeof getAuth>,
  db: ReturnType<typeof getFirestore>,
  suffix: string,
): Promise<Actor> {
  const email = `arena-reliability-${suffix}@quizare.test`;
  const user = await adminAuth.createUser({ email, password, emailVerified: true, displayName: 'Arena Reliability' });
  await adminAuth.setCustomUserClaims(user.uid, { roles: [], admin: false });
  await db.collection('users').doc(user.uid).set({
    uid: user.uid,
    displayName: 'Arena Reliability',
    handle: `arena_reliability_${suffix}`,
    bio: '',
    phoneNumber: '+2348012345678',
    quizzesPlayed: 0,
    quizzesWon: 0,
    suspended: false,
  });
  return { uid: user.uid, email, password };
}

async function signIn(page: Page, actor: Actor): Promise<void> {
  await page.goto('/');
  if ((page.viewportSize()?.width ?? 1440) < 1280) {
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await page.getByRole('navigation', { name: 'Mobile navigation' })
      .getByRole('button', { name: 'Sign in / Register' }).click();
  } else {
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  }
  await page.getByLabel('Email Address').fill(actor.email);
  await page.getByLabel('Password').fill(actor.password);
  await page.getByRole('button', { name: 'Sign in with Email' }).click();
  if ((page.viewportSize()?.width ?? 1440) < 1280) {
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await expect(page.getByRole('navigation', { name: 'Mobile navigation' })
      .getByRole('button', { name: 'Sign out' })).toBeVisible({ timeout: 20_000 });
  } else {
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible({ timeout: 20_000 });
  }
}

test('live arena preserves one server-timed attempt across reload, exit and network recovery', async ({
  browser,
}, testInfo) => {
  test.setTimeout(180_000);
  process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';

  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  const adminApp = initializeApp({ projectId: 'demo-quizare' }, `quizare-arena-reliability-${suffix}`);
  const adminAuth = getAuth(adminApp);
  const db = getFirestore(adminApp);
  const quizId = `arena_reliability_${suffix}`;
  const questionIds = [`arena_question_a_${suffix}`, `arena_question_b_${suffix}`];
  const startTimeMs = Date.now() - 1_000;
  const questionTimerSeconds = 30;
  const durationSeconds = questionTimerSeconds * 2 + 4;
  const quizEndsAtMs = startTimeMs + durationSeconds * 1000;
  let actor: Actor | null = null;
  let context: Awaited<ReturnType<typeof browser.newContext>> | null = null;

  try {
    actor = await createActor(adminAuth, db, suffix);
    await db.collection('quizzes').doc(quizId).set({
      id: quizId,
      title: `Arena Reliability ${suffix}`,
      description: 'Independent end-to-end arena recovery fixture.',
      categoryId: 'cat-general',
      categoryName: 'General Knowledge',
      difficulty: 'INTERMEDIATE',
      visibility: 'PUBLIC',
      status: 'LIVE',
      challengeType: 'STANDARD',
      creatorId: 'arena-reliability-system',
      creatorName: 'QUIZARE',
      reviewerId: 'arena-reliability-reviewer',
      reviewerName: 'Independent Reviewer',
      startTimeMs,
      registrationDeadlineMs: startTimeMs - 86_400_000,
      durationSeconds,
      endTimeMs: quizEndsAtMs,
      questionTimerSeconds,
      questionCount: questionIds.length,
      questionSetRevision: 1,
      questionDocumentIds: questionIds,
      registeredCount: 1,
      entryFeeMinor: 0,
      currency: 'NGN',
      prizeSplit: { firstPercent: 60, secondPercent: 25, thirdPercent: 15 },
      scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: 'FASTEST_TOTAL_TIME' },
      tags: ['arena-reliability'],
      reviewerApproved: true,
      questionFlags: [],
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    });
    for (const [index, questionId] of questionIds.entries()) {
      await db.collection('quizzes').doc(quizId).collection('questions').doc(questionId).set({
        id: questionId,
        quizId,
        orderIndex: index,
        prompt: `Arena reliability question ${index + 1}: select any response to continue.`,
        options: ['Option A', 'Option B', 'Option C', 'Option D'],
        difficulty: 'INTERMEDIATE',
        categoryTag: 'Reliability',
        timerSeconds: questionTimerSeconds,
      });
      await db.collection('quizzes').doc(quizId).collection('answer_keys').doc(questionId).set({
        questionId,
        correctOptionIndex: 1,
      });
    }
    await db.collection('quiz_registrations').doc(`reg_${quizId}_${actor.uid}`).set({
      id: `reg_${quizId}_${actor.uid}`,
      quizId,
      userId: actor.uid,
      paymentStatus: 'FREE_CONFIRMED',
      registeredAtMs: Date.now(),
    });

    context = await browser.newContext({
      viewport: testInfo.project.use.viewport ?? { width: 1440, height: 900 },
    });
    const page = await context.newPage();
    await signIn(page, actor);
    const arenaUrl = `/quizzes/${quizId}/live`;
    await page.goto(arenaUrl);
    await expect(page.getByTestId('trusted-live-arena-start-gate')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Start challenge', exact: true }).click();

    const arena = page.getByTestId('trusted-live-arena');
    const questionHeading = arena.locator('h2');
    await expect(questionHeading).toBeVisible({ timeout: 20_000 });
    const firstPrompt = await questionHeading.innerText();
    const attemptQuery = await db.collection('quiz_attempts')
      .where('quizId', '==', quizId).where('userId', '==', actor.uid).get();
    expect(attemptQuery.size).toBe(1);
    const attemptId = attemptQuery.docs[0].id;
    const attemptRef = db.collection('quiz_attempts').doc(attemptId);
    const originalQuestionStartedAtMs = attemptQuery.docs[0].data().questionStartedAtMs;

    // A full page refresh returns to the start gate, then resumes the same
    // persisted question timer rather than creating a fresh attempt.
    await page.reload();
    await expect(page.getByTestId('trusted-live-arena-start-gate')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Start challenge', exact: true }).click();
    await expect(questionHeading).toHaveText(firstPrompt, { timeout: 20_000 });
    expect((await attemptRef.get()).data()?.questionStartedAtMs).toBe(originalQuestionStartedAtMs);

    // Browser-back navigation asks for confirmation, traps keyboard focus,
    // supports Escape, and resumes the same attempt after an explicit leave.
    const requestBrowserExit = () => page.evaluate(() => {
      // Model a same-document browser-history transition from the arena to
      // another app route, so the arena's popstate guard receives the event.
      window.history.pushState({ quizare: true }, '', '/discover');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    await requestBrowserExit();
    const exitDialog = page.getByRole('dialog', { name: 'Leave this challenge?' });
    const continueButton = page.getByRole('button', { name: 'Continue challenge', exact: true });
    const leaveButton = page.getByRole('button', { name: 'Leave challenge', exact: true });
    await expect(exitDialog).toBeVisible();
    await expect(continueButton).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(leaveButton).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(continueButton).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(exitDialog).toBeHidden();
    await requestBrowserExit();
    await expect(exitDialog).toBeVisible();
    await leaveButton.click();
    await expect(page.getByTestId('trusted-live-arena')).toHaveCount(0);
    await page.goto(arenaUrl);
    await expect(page.getByTestId('trusted-live-arena-start-gate')).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Start challenge', exact: true }).click();
    await expect(questionHeading).toHaveText(firstPrompt, { timeout: 20_000 });
    expect((await attemptRef.get()).data()?.questionStartedAtMs).toBe(originalQuestionStartedAtMs);

    // Force a transport failure during answer submission. Reconnect must
    // restore the unanswered question with its original server timer.
    const firstOption = arena.getByRole('button').first();
    await page.context().setOffline(true);
    await expect(page.getByText(/Your device is offline/i)).toBeVisible();
    await firstOption.click();
    await expect(page.getByRole('heading', { name: 'Unable to continue' })).toBeVisible({ timeout: 15_000 });
    await page.context().setOffline(false);
    await expect(firstOption).toBeEnabled({ timeout: 15_000 });
    await expect(questionHeading).toHaveText(firstPrompt);
    expect((await attemptRef.get()).data()?.questionStartedAtMs).toBe(originalQuestionStartedAtMs);

    await firstOption.click();
    await expect(page.getByRole('heading', { name: /Arena reliability question [12]/ })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('heading', { name: 'You have completed the challenge.' })).toBeVisible({ timeout: 40_000 });

    const completedAttempt = (await attemptRef.get()).data();
    expect(completedAttempt?.status).toBe('SUBMITTED');
    const answers = await db.collection('quiz_answers').where('attemptId', '==', attemptId).get();
    expect(answers.size).toBe(2);
    expect(answers.docs.filter((item) => item.data().timedOut === true)).toHaveLength(1);
    expect(answers.docs.filter((item) => item.data().timedOut === false)).toHaveLength(1);
    const result = await db.collection('quiz_results').doc(attemptId).get();
    expect(result.exists).toBe(true);
  } finally {
    await context?.close();
    if (actor) {
      const attemptSnapshots = await db.collection('quiz_attempts').where('quizId', '==', quizId).get();
      for (const attempt of attemptSnapshots.docs) {
        await db.collection('quiz_answers').where('attemptId', '==', attempt.id).get()
          .then((answers) => Promise.all(answers.docs.map((item) => item.ref.delete())));
        await db.collection('quiz_results').doc(attempt.id).delete().catch(() => {});
        await attempt.ref.delete().catch(() => {});
      }
      const quizRef = db.collection('quizzes').doc(quizId);
      for (const subcollection of ['questions', 'answer_keys']) {
        const snapshot = await quizRef.collection(subcollection).get();
        await Promise.all(snapshot.docs.map((item) => item.ref.delete()));
      }
      await quizRef.delete().catch(() => {});
      await db.collection('quiz_registrations').doc(`reg_${quizId}_${actor.uid}`).delete().catch(() => {});
      await db.collection('users').doc(actor.uid).delete().catch(() => {});
      await db.collection('role_assignments').doc(actor.uid).delete().catch(() => {});
      await adminAuth.deleteUser(actor.uid).catch(() => {});
    }
    await deleteApp(adminApp);
  }
});
