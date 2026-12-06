import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const authEmulator = 'http://127.0.0.1:9099';
const apiKey = 'demo-api-key';
const password = 'Quizare-Role-Acceptance-2026!';

type Actor = { uid: string; email: string; displayName: string; password: string };

async function createActor(
  adminAuth: ReturnType<typeof getAuth>,
  db: ReturnType<typeof getFirestore>,
  suffix: string,
  label: string,
): Promise<Actor> {
  const email = `${label}-${suffix}@quizare.test`;
  const user = await adminAuth.createUser({ email, password, emailVerified: true, displayName: label });
  await adminAuth.setCustomUserClaims(user.uid, { roles: [], admin: false });
  await db.collection('users').doc(user.uid).set({
    uid: user.uid,
    displayName: label,
    handle: `${label.toLowerCase()}_${suffix}`,
    bio: '',
    phoneNumber: '+2348012345678',
    quizzesPlayed: 0,
    quizzesWon: 0,
    suspended: false,
  });
  return { uid: user.uid, email, displayName: label, password };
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

async function navigate(page: Page, view: 'Create' | 'Review' | 'Discover' | 'Rankings' | 'Governance'): Promise<void> {
  const isMobile = (page.viewportSize()?.width ?? 1440) < 1280;

  if (view === 'Rankings') {
    const resultActions = [
      page.getByRole('button', { name: 'Review results', exact: true }),
      page.getByRole('button', { name: 'View your submitted result', exact: true }),
      page.getByRole('button', { name: 'View verified results', exact: true }),
    ];
    // Quiz details and the authorised result action hydrate asynchronously
    // after opening a challenge. Poll rather than taking a one-shot snapshot.
    await expect.poll(async () => {
      const visibility = await Promise.all(
        resultActions.map((action) => action.isVisible().catch(() => false)),
      );
      return visibility.some(Boolean);
    }, {
      timeout: 20_000,
      message: 'Expected an authorised result action to appear on challenge details.',
    }).toBe(true);

    for (const action of resultActions) {
      if (await action.isVisible().catch(() => false)) {
        await action.click();
        return;
      }
    }
    throw new Error('The authorised result action disappeared before it could be opened.');
  }

  if (view === 'Discover') {
    if (isMobile) {
      const openMenu = page.getByRole('button', { name: 'Open navigation menu' });
      if (await openMenu.isVisible()) await openMenu.click();
      await page.getByRole('navigation', { name: 'Mobile navigation' })
        .getByRole('button', { name: 'Challenges', exact: true }).click();
    } else {
      await page.getByRole('navigation', { name: 'Primary navigation' })
        .getByRole('button', { name: 'Challenges', exact: true }).click();
    }
    return;
  }

  const label = view === 'Create' ? 'Contribute' : view === 'Review' ? 'Quality & Review' : view;
  if (isMobile) {
    const openMenu = page.getByRole('button', { name: 'Open navigation menu' });
    if (await openMenu.isVisible()) await openMenu.click();
    await page.getByRole('navigation', { name: 'Mobile navigation' })
      .getByRole('button', { name: label, exact: true }).click();
  } else {
    const workspaceMenu = page.getByRole('menu', { name: 'Specialist workspaces' });
    if (!(await workspaceMenu.isVisible().catch(() => false))) {
      await page.getByRole('button', { name: 'Workspaces', exact: true }).click();
    }
    await workspaceMenu.getByRole('menuitem', { name: label, exact: true }).click();
  }
}

async function openRolePage(
  browser: Browser,
  actor: Actor,
  viewport: { width: number; height: number },
): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  await signIn(page, actor);
  return { context, page };
}

test('separate creator, reviewer, moderator and participant browser sessions complete the approval and registration journey', async ({
  browser, request,
}, testInfo) => {
  test.setTimeout(180_000);
  process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';

  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  const adminApp = initializeApp({ projectId: 'demo-quizare' }, `quizare-role-acceptance-${suffix}`);
  const adminAuth = getAuth(adminApp);
  const db = getFirestore(adminApp);
  const actors: Actor[] = [];
  const contexts: BrowserContext[] = [];
  const quizIdHolder: { value: string } = { value: '' };
  const masterQuestionFixture: { id?: string; fingerprint?: string } = {};
  const categoryId = `cat_role_acceptance_${suffix}`;
  const title = `Role Acceptance ${suffix}`;
  const viewport = testInfo.project.use.viewport ?? { width: 1440, height: 900 };

  try {
    const creator = await createActor(adminAuth, db, suffix, 'RoleCreator');
    await db.collection('billing_entitlements').doc(creator.uid).set({ status: 'ACTIVE', verificationStatus: 'VERIFIED', provider: 'PAYSTACK', planId: 'e2e-paid-plan', providerReference: `e2e-${creator.uid}`, expiresAtMs: Date.now() + 86_400_000 });
    const reviewer = await createActor(adminAuth, db, suffix, 'RoleReviewer');
    // This actor is also the independent canonical-question reviewer; grant the
    // platform REVIEWER claim before its browser session is created.
    await adminAuth.setCustomUserClaims(reviewer.uid, { roles: ['REVIEWER'], admin: false });
    const moderator = await createActor(adminAuth, db, suffix, 'RoleModerator');
    const participant = await createActor(adminAuth, db, suffix, 'RoleParticipant');
    const masterAdmin = await createActor(adminAuth, db, suffix, 'MasterPoolAdmin');
    await adminAuth.setCustomUserClaims(masterAdmin.uid, { roles: ['ADMIN'], admin: true });
    actors.push(creator, reviewer, moderator, participant, masterAdmin);

    await db.collection('categories').doc(categoryId).set({
      id: categoryId,
      name: 'Role acceptance category',
      moderationStatus: 'APPROVED',
      isOfficial: false,
    });

    const signInForApi = async (actor: Actor): Promise<string> => {
      const response = await fetch(
        `${authEmulator}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ email: actor.email, password: actor.password, returnSecureToken: true }),
        },
      );
      const body = await response.json() as { idToken?: string; error?: { message?: string } };
      if (!response.ok || !body.idToken) throw new Error(`Auth emulator sign-in failed: ${body.error?.message ?? response.status}`);
      return body.idToken;
    };

    const creatorToken = await signInForApi(creator);
    const created = await request.post('/v1/quizzes', {
      headers: { Authorization: `Bearer ${creatorToken}` },
      data: {
        title,
        description: 'A browser acceptance journey using separate authenticated role sessions.',
        categoryId,
        categoryName: 'Role acceptance category',
        difficulty: 'INTERMEDIATE',
        visibility: 'PUBLIC',
        startTimeMs: Date.now() + 48 * 60 * 60 * 1000,
        questionTimerSeconds: 10,
        entryFeeMinor: 0,
        currency: 'NGN',
        prizeSplit: { firstPercent: 60, secondPercent: 30, thirdPercent: 10 },
        scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: 'FASTEST_TOTAL_TIME' },
        tags: ['role-acceptance'],
        reviewerId: reviewer.uid,
        reviewerName: reviewer.displayName,
        moderatorId: moderator.uid,
        moderatorName: moderator.displayName,
        questions: [{
          id: `role_question_${suffix}`,
          prompt: 'Which option is the verified answer for this role acceptance journey?',
          options: ['Option A', 'Option B', 'Option C', 'Option D'],
          difficulty: 'INTERMEDIATE',
          timerSeconds: 10,
          correctOptionIndex: 1,
          explanation: 'Option B is the verified answer for this test.',
          sourceReference: 'QUIZARE role acceptance fixture',
          categoryTag: 'Integration',
          includeInPool: true,
        }, {
          id: `role_timeout_question_${suffix}`,
          prompt: 'Which question verifies automatic timeout handling?',
          options: ['Option A', 'Option B', 'Option C', 'Option D'],
          difficulty: 'INTERMEDIATE',
          timerSeconds: 10,
          correctOptionIndex: 2,
          explanation: 'This question is intentionally left unanswered by the browser test.',
          sourceReference: 'QUIZARE role acceptance timeout fixture',
          categoryTag: 'Integration',
          includeInPool: true,
        }],
        submitImmediately: false,
      },
    });
    expect(created.status(), await created.text()).toBe(201);
    const createdBody = await created.json() as { quiz: { id: string } };
    quizIdHolder.value = createdBody.quiz.id;

    const initialSubmission = await request.post(`/v1/quizzes/${quizIdHolder.value}/submit`, {
      headers: { Authorization: `Bearer ${creatorToken}` },
      data: {},
    });
    expect(initialSubmission.status(), await initialSubmission.text()).toBe(200);

    // Seed a canonical question through the trusted admin API so the reviewer
    // can exercise the new governance workspace end to end.
    const masterAdminToken = await signInForApi(masterAdmin);
    const masterSubjectId = `e2e_subject_${suffix}`;
    const masterTopicId = `e2e_topic_${suffix}`;
    await db.collection('question_taxonomy').doc(masterSubjectId).set({
      id: masterSubjectId, name: 'General Science', slug: `general-science-${suffix}`,
      level: 'SUBJECT', parentId: null, active: true, sortOrder: 1,
      createdAtMs: Date.now(), updatedAtMs: Date.now(),
    });
    await db.collection('question_taxonomy').doc(masterTopicId).set({
      id: masterTopicId, name: 'Human Biology', slug: `human-biology-${suffix}`,
      level: 'TOPIC', parentId: masterSubjectId, active: true, sortOrder: 1,
      createdAtMs: Date.now(), updatedAtMs: Date.now(),
    });
    const masterQuestionStem = `Which vitamin is synthesized in the skin after ultraviolet B exposure ${suffix}?`;
    const masterCreated = await request.post('/v1/master-questions', {
      headers: { Authorization: `Bearer ${masterAdminToken}` },
      data: {
        draft: {
          questionType: 'SINGLE_CHOICE',
          stem: masterQuestionStem,
          options: [
            { id: 'option_a', text: 'Vitamin D3' }, { id: 'option_b', text: 'Vitamin C' },
            { id: 'option_c', text: 'Vitamin B12' }, { id: 'option_d', text: 'Vitamin K' },
          ],
          explanation: 'Ultraviolet B exposure enables the skin to synthesize vitamin D3.',
          difficulty: 'FOUNDATIONAL',
          taxonomy: { subjectId: masterSubjectId, topicId: masterTopicId },
          tags: ['human-biology', 'vitamins'],
          provenance: { sourceTitle: 'QUIZARE original editorial fixture', sourceReference: 'Master question E2E', rightsState: 'ORIGINAL' },
        },
        correctOptionIds: ['option_a'],
        changeSummary: 'Initial master question browser acceptance fixture',
      },
    });
    expect(masterCreated.status(), await masterCreated.text()).toBe(201);
    const masterQuestionId = (await masterCreated.json() as { question: { id: string } }).question.id;
    masterQuestionFixture.id = masterQuestionId;
    const masterQuestionRef = db.collection('master_questions').doc(masterQuestionId);
    const masterQuestionSnapshot = await masterQuestionRef.get();
    masterQuestionFixture.fingerprint = masterQuestionSnapshot.data()?.contentFingerprint as string | undefined;
    const masterSubmitted = await request.post(`/v1/master-questions/${masterQuestionId}/submit-for-review`, {
      headers: { Authorization: `Bearer ${masterAdminToken}` }, data: { expectedVersion: 1 },
    });
    expect(masterSubmitted.status(), await masterSubmitted.text()).toBe(200);

    // Reviewer: exercise canonical master-question review from Governance.
    const reviewerSession = await openRolePage(browser, reviewer, viewport);
    contexts.push(reviewerSession.context);
    // Sign-out visibility only proves Firebase authentication. Wait for the
    // trusted custom-claim profile hydration before attempting protected nav.
    if ((viewport.width ?? 1440) < 1280) {
      const openMenu = reviewerSession.page.getByRole('button', { name: 'Open navigation menu' });
      if (await openMenu.isVisible()) await openMenu.click();
      await expect(reviewerSession.page.getByRole('navigation', { name: 'Mobile navigation' })
        .getByRole('button', { name: 'Governance', exact: true })).toBeVisible({ timeout: 20_000 });
    } else {
      await reviewerSession.page.getByRole('button', { name: 'Workspaces', exact: true }).click();
      await expect(reviewerSession.page.getByRole('menu', { name: 'Specialist workspaces' })
        .getByRole('menuitem', { name: 'Governance', exact: true })).toBeVisible({ timeout: 20_000 });
    }
    await navigate(reviewerSession.page, 'Governance');
    await expect(reviewerSession.page.getByRole('heading', { name: 'Canonical question operations' })).toBeVisible();
    // Other viewport projects share the Firestore emulator and can populate
    // the queue concurrently. Open this test's own row, never the first row.
    const ownMasterQuestionRow = reviewerSession.page.locator('article').filter({
      has: reviewerSession.page.getByText(masterQuestionStem, { exact: true }),
    });
    await expect(ownMasterQuestionRow).toHaveCount(1);
    await ownMasterQuestionRow.getByRole('button', { name: 'Open review', exact: true }).click();
    await expect(reviewerSession.page.getByText(masterQuestionStem, { exact: true })).toBeVisible();
    await expect(reviewerSession.page.getByRole('heading', { name: 'Your independent answer' })).toBeVisible();
    await reviewerSession.page.getByLabel('Select option A').check();
    await reviewerSession.page.getByLabel('Independent review note').fill('Verified factual accuracy, clarity and source provenance.');
    reviewerSession.page.once('dialog', (dialog) => void dialog.accept());
    await reviewerSession.page.getByRole('button', { name: 'Approve version', exact: true }).click();
    await expect.poll(async () => (await db.collection('master_questions').doc(masterQuestionId).get()).data()?.reviewState)
      .toBe('APPROVED');
    const masterPublished = await request.post(`/v1/master-questions/${masterQuestionId}/publish`, {
      headers: { Authorization: `Bearer ${masterAdminToken}` }, data: { expectedVersion: 1 },
    });
    expect(masterPublished.status(), await masterPublished.text()).toBe(200);
    const masterSearch = await request.get('/v1/master-questions/search', {
      params: { q: masterQuestionStem.slice(0, 40) },
      headers: { Authorization: `Bearer ${await signInForApi(participant)}` },
    });
    expect(masterSearch.status(), await masterSearch.text()).toBe(200);
    const masterSearchBody = await masterSearch.json() as { questions?: Array<{ id: string }> };
    expect(Array.isArray(masterSearchBody.questions), JSON.stringify(masterSearchBody)).toBe(true);
    expect(masterSearchBody.questions!.some((item) => item.id === masterQuestionId)).toBe(true);
    await navigate(reviewerSession.page, 'Review');
    await expect(reviewerSession.page.getByRole('heading', { name: 'Quality & Integrity Workbench' })).toBeVisible();
    await expect(reviewerSession.page.getByRole('heading', { name: title })).toBeVisible();
    await reviewerSession.page.getByRole('button', { name: 'Request Changes', exact: true }).click();
    await expect.poll(async () => (await db.collection('quizzes').doc(quizIdHolder.value).get()).data()?.status)
      .toBe('CHANGES_REQUESTED');

    // Creator: revise the saved question set and resubmit it.
    const creatorSession = await openRolePage(browser, creator, viewport);
    contexts.push(creatorSession.context);
    await navigate(creatorSession.page, 'Create');
    await creatorSession.page.getByRole('button', { name: /My challenges/ }).click();
    await expect(creatorSession.page.getByText(title, { exact: true })).toBeVisible();
    await creatorSession.page.getByRole('button', { name: 'Edit questions' }).click();
    await expect(creatorSession.page.getByRole('heading', { name: 'Edit question set' })).toBeVisible();
    const questionRow = creatorSession.page.getByRole('button', { name: /Which option is the verified answer/ });
    await expect(questionRow).toBeVisible();
    await questionRow.click();
    await creatorSession.page.getByLabel('Question prompt').fill('Which option is the updated verified answer for this role acceptance journey?');
    await creatorSession.page.getByRole('button', { name: 'Save question changes' }).click();
    await expect(creatorSession.page.getByText(title, { exact: true })).toBeVisible();
    await creatorSession.page.getByRole('button', { name: 'Submit for review', exact: true }).click();
    await expect.poll(async () => (await db.collection('quizzes').doc(quizIdHolder.value).get()).data()?.status)
      .toBe('SUBMITTED_FOR_REVIEW');

    // Reviewer: independently approve the corrected question set.
    await reviewerSession.page.reload();
    await navigate(reviewerSession.page, 'Review');
    await expect(reviewerSession.page.getByRole('heading', { name: title })).toBeVisible();
    await reviewerSession.page.getByRole('button', { name: 'Approve question set', exact: true }).click();
    await expect.poll(async () => (await db.collection('quizzes').doc(quizIdHolder.value).get()).data()?.status)
      .toBe('APPROVED');

    // Moderator: approve the independently reviewed competition and open registration.
    const moderatorSession = await openRolePage(browser, moderator, viewport);
    contexts.push(moderatorSession.context);
    await navigate(moderatorSession.page, 'Review');
    await expect(moderatorSession.page.getByRole('heading', { name: 'Quality & Integrity Workbench' })).toBeVisible();
    await moderatorSession.page.getByRole('button', { name: /Moderator \(/ }).click();
    await expect(moderatorSession.page.getByRole('heading', { name: title })).toBeVisible();
    await moderatorSession.page.getByRole('button', { name: 'Approve & open registration', exact: true }).click();
    await expect.poll(async () => (await db.collection('quizzes').doc(quizIdHolder.value).get()).data()?.status)
      .toBe('REGISTRATION_OPEN');

    // Participant: discover the public challenge and register through the UI.
    const participantSession = await openRolePage(browser, participant, viewport);
    contexts.push(participantSession.context);
    await navigate(participantSession.page, 'Discover');
    await participantSession.page.getByLabel('Search challenges').fill(title);
    await participantSession.page.getByRole('button', { name: `Open ${title}` }).click();
    await expect(participantSession.page.getByRole('heading', { name: title })).toBeVisible();
    await participantSession.page.getByRole('button', { name: 'Register for Free', exact: true }).click();
    await expect(participantSession.page.getByText('Registration confirmed', { exact: true })).toBeVisible();
    const registration = await db.collection('quiz_registrations')
      .where('quizId', '==', quizIdHolder.value).where('userId', '==', participant.uid).get();
    expect(registration.size).toBe(1);
    expect(registration.docs[0].data().paymentStatus).toBe('FREE_CONFIRMED');

    // Advance the approved fixture into its scheduled live window. The
    // participant still enters through the real details page and trusted API.
    await db.collection('quizzes').doc(quizIdHolder.value).update({
      startTimeMs: Date.now() - 1_000,
      registrationDeadlineMs: Date.now() - 24 * 60 * 60 * 1000,
      status: 'LIVE',
    });
    await expect.poll(async () => (await db.collection('quizzes').doc(quizIdHolder.value).get()).data()?.status)
      .toBe('LIVE');
    await expect(participantSession.page.getByRole('button', { name: 'Start live challenge', exact: true })).toBeVisible();
    await participantSession.page.getByRole('button', { name: 'Start live challenge', exact: true }).click();
    // The live arena deliberately presents a pre-start gate. Confirm the session
    // details, then start the attempt so the first server-timed question can load.
    const startGate = participantSession.page.getByRole('dialog');
    await expect(startGate.getByRole('heading', { name: 'Ready to participate?' })).toBeVisible();
    await startGate.getByRole('button', { name: 'Start challenge', exact: true }).click();
    // The "Get ready." transition is reserved for between-question movement.
    await expect(participantSession.page.getByRole('heading', {
      name: 'Which option is the updated verified answer for this role acceptance journey?',
    })).toBeVisible({ timeout: 20_000 });
    const activeAttempt = await db.collection('quiz_attempts')
      .where('quizId', '==', quizIdHolder.value).where('userId', '==', participant.uid).get();
    expect(activeAttempt.size).toBe(1);
    const activeAttemptId = activeAttempt.docs[0].id;
    const participantToken = await signInForApi(participant);
    for (let index = 0; index < 3; index += 1) {
      const focusLoss = await request.post(`/v1/attempts/${activeAttemptId}/focus-loss`, {
        headers: { Authorization: `Bearer ${participantToken}` },
      });
      expect(focusLoss.status(), await focusLoss.text()).toBe(204);
    }
    await participantSession.page.getByRole('button', { name: /Option B/ }).click();
    // The second question has a hard 10-second server timer. On slower tablet
    // runs it can time out before Playwright paints its heading, so assert the
    // durable timeout record after the arena reaches its completed state.
    await expect(participantSession.page.getByRole('heading', {
      name: 'You have completed the challenge.',
    })).toBeVisible({ timeout: 25_000 });

    const attempts = await db.collection('quiz_attempts')
      .where('quizId', '==', quizIdHolder.value).where('userId', '==', participant.uid).get();
    expect(attempts.size).toBe(1);
    const attemptId = attempts.docs[0].id;
    const savedAnswers = await db.collection('quiz_answers').where('attemptId', '==', attemptId).get();
    expect(savedAnswers.size).toBe(2);
    expect(savedAnswers.docs.some((doc) => doc.data().selectedOptionIndex === 1 && doc.data().timedOut === false)).toBe(true);
    expect(savedAnswers.docs.some((doc) => doc.data().selectedOptionIndex === -1 && doc.data().timedOut === true)).toBe(true);
    const savedResult = await db.collection('quiz_results').doc(attemptId).get();
    expect(savedResult.exists).toBe(true);
    expect(savedResult.data()?.score).toBe(10);
    expect(savedResult.data()?.completionStatus).toBe('UNDER_REVIEW');

    // Moderator: close the competition, verify the submitted result and publish.
    await navigate(moderatorSession.page, 'Discover');
    await moderatorSession.page.getByLabel('Search challenges').fill(title);
    await moderatorSession.page.getByRole('button', { name: `Open ${title}` }).click();
    await navigate(moderatorSession.page, 'Rankings');
    await expect(moderatorSession.page.getByRole('heading', { name: 'Result verification' })).toBeVisible();
    await moderatorSession.page.getByRole('button', { name: 'Close challenge', exact: true }).click();
    await expect.poll(async () => (await db.collection('quizzes').doc(quizIdHolder.value).get()).data()?.status)
      .toBe('COMPLETED');
    // The live arena deliberately hides global navigation. Leave through
    // its completion action before reopening the competition details page.
    await participantSession.page.getByRole('button', { name: 'Return to Discover', exact: true }).click();
    // Participant: submit context through the actual result appeal interface.
    await participantSession.page.getByLabel('Search challenges').fill(title);
    await participantSession.page.getByRole('button', { name: `Open ${title}` }).click();
    await navigate(participantSession.page, 'Rankings');
    await expect(participantSession.page.getByRole('heading', { name: 'Your challenge result' })).toBeVisible();
    await expect(participantSession.page.getByText(/human FairPlay review/i)).toBeVisible();
    const appealNote = participantSession.page.getByPlaceholder('Explain any circumstances the moderator should consider…');
    await appealNote.fill('I experienced an unstable connection during the timed attempt; please review the session context.');
    await participantSession.page.getByRole('button', { name: 'Submit appeal', exact: true }).click();
    await expect(participantSession.page.getByText('Your appeal has been submitted for moderator consideration.')).toBeVisible();
    await expect.poll(async () => (await db.collection('fairplay_cases').doc(`fp_${attemptId}`).get()).data()?.status)
      .toBe('APPEAL_SUBMITTED');

    // Moderator: inspect the participant's appeal and make a documented human decision.
    await navigate(moderatorSession.page, 'Review');
    await moderatorSession.page.getByRole('button', { name: /FairPlay/ }).click();
    await expect(moderatorSession.page.getByText('Participant appeal:', { exact: false })).toBeVisible();
    const fairPlayDecision = moderatorSession.page.getByLabel('Moderator FairPlay decision note for RoleParticipant');
    await fairPlayDecision.fill('Reviewed the appeal and session evidence; reinstate the participant result.');
    await moderatorSession.page.getByRole('button', { name: 'Clear & Reinstate', exact: true }).click();
    await expect.poll(async () => (await db.collection('quiz_results').doc(attemptId).get()).data()?.completionStatus)
      .toBe('VERIFIED');
    await expect.poll(async () => (await db.collection('fairplay_cases').doc(`fp_${attemptId}`).get()).data()?.status)
      .toBe('CLEARED_BY_MODERATOR');

    // Return to the trusted results workspace and publish the moderator-verified result.
    await navigate(moderatorSession.page, 'Discover');
    await moderatorSession.page.getByLabel('Search challenges').fill(title);
    await moderatorSession.page.getByRole('button', { name: `Open ${title}` }).click();
    await navigate(moderatorSession.page, 'Rankings');
    await moderatorSession.page.getByRole('button', { name: 'Finalize results', exact: true }).click();
    await expect.poll(async () => (await db.collection('quizzes').doc(quizIdHolder.value).get()).data()?.status)
      .toBe('RESULTS_FINALIZED');

    // Participant: reopen the competition after publication so the participant
    // session refreshes its quiz status and loads the official leaderboard view.
    await navigate(participantSession.page, 'Discover');
    await participantSession.page.getByLabel('Search challenges').fill(title);
    await participantSession.page.getByRole('button', { name: `Open ${title}` }).click();
    await navigate(participantSession.page, 'Rankings');
    await expect(participantSession.page.getByRole('heading', { name: 'Final standings' })).toBeVisible();
    await expect(participantSession.page.getByRole('region', { name: 'Your challenge placement' })).toBeVisible();

    // Administrator: exercise the participant preview through the actual browser UI.
    const adminPreviewSession = await openRolePage(browser, masterAdmin, viewport);
    contexts.push(adminPreviewSession.context);
    await navigate(adminPreviewSession.page, 'Discover');
    await adminPreviewSession.page.getByLabel('Search challenges').fill(title);
    await adminPreviewSession.page.getByRole('button', { name: `Open ${title}` }).click();
    await expect(adminPreviewSession.page.getByRole('button', { name: 'Preview as participant', exact: true })).toBeVisible();
    const adminProfileRef = db.collection('users').doc(masterAdmin.uid);
    const adminProfileBefore = (await adminProfileRef.get()).data()!;
    const quizBeforePreview = (await db.collection('quizzes').doc(quizIdHolder.value).get()).data()!;
    const adminAuditBefore = await db.collection('audit_logs')
      .where('targetId', '==', quizIdHolder.value).where('actorId', '==', masterAdmin.uid).get();

    await adminPreviewSession.page.getByRole('button', { name: 'Preview as participant', exact: true }).click();
    const adminPreviewGate = adminPreviewSession.page.getByRole('dialog');
    await expect(adminPreviewGate.getByRole('heading', { name: 'Ready to participate?' })).toBeVisible();
    await adminPreviewGate.getByRole('button', { name: 'Start challenge', exact: true }).click();
    await expect(adminPreviewSession.page.getByTestId('trusted-live-arena')).toBeVisible();
    await expect(adminPreviewSession.page.getByText('ADMIN PREVIEW · NOT RANKED', { exact: true })).toBeVisible();
    const previewQuestion = adminPreviewSession.page.locator('[data-testid="trusted-live-arena"] h2');
    await expect(previewQuestion).toBeVisible();
    await adminPreviewSession.page.getByRole('button', { name: /Option [A-D]/ }).first().click();

    const previewAttemptsRef = db.collection('quiz_preview_attempts');
    await expect.poll(async () => (await previewAttemptsRef
      .where('quizId', '==', quizIdHolder.value)
      .where('userId', '==', masterAdmin.uid).get()).size).toBe(1);
    const firstPreviewSnapshot = await previewAttemptsRef
      .where('quizId', '==', quizIdHolder.value)
      .where('userId', '==', masterAdmin.uid).get();
    const firstPreview = firstPreviewSnapshot.docs[0];
    await expect.poll(async () => (await firstPreview.ref.get()).data()?.currentQuestionIndex).toBe(1);
    const firstPreviewAnswers = await db.collection('quiz_preview_answers')
      .where('attemptId', '==', firstPreview.id).get();
    expect(firstPreviewAnswers.size).toBe(1);
    expect(firstPreview.data().isAdminPreview).toBe(true);

    // Browser-back exits this preview. Reopening creates a different session;
    // it must not inherit the first preview's answered question.
    await adminPreviewSession.page.goBack();
    await expect(adminPreviewSession.page.getByRole('heading', { name: title })).toBeVisible();
    await adminPreviewSession.page.getByRole('button', { name: 'Preview as participant', exact: true }).click();
    const adminPreviewGateSecond = adminPreviewSession.page.getByRole('dialog');
    await expect(adminPreviewGateSecond.getByRole('heading', { name: 'Ready to participate?' })).toBeVisible();
    await adminPreviewGateSecond.getByRole('button', { name: 'Start challenge', exact: true }).click();
    await expect(adminPreviewSession.page.getByTestId('trusted-live-arena')).toBeVisible();
    await expect(adminPreviewSession.page.getByText('ADMIN PREVIEW · NOT RANKED', { exact: true })).toBeVisible();

    await expect.poll(async () => (await previewAttemptsRef
      .where('quizId', '==', quizIdHolder.value)
      .where('userId', '==', masterAdmin.uid).get()).size).toBe(2);
    const allPreviewAttempts = await previewAttemptsRef
      .where('quizId', '==', quizIdHolder.value)
      .where('userId', '==', masterAdmin.uid).get();
    const secondPreview = allPreviewAttempts.docs.find((doc) => doc.id !== firstPreview.id)!;
    expect(secondPreview).toBeTruthy();
    expect(secondPreview.id).not.toBe(firstPreview.id);
    expect(secondPreview.id.startsWith('preview_att_')).toBe(true);
    expect(secondPreview.data().isAdminPreview).toBe(true);
    expect(secondPreview.data().currentQuestionIndex).toBe(0);
    expect((await db.collection('quiz_preview_answers').where('attemptId', '==', secondPreview.id).get()).size).toBe(0);

    // The only persisted preview data is in the dedicated preview collections.
    const allPreviewAnswers = await db.collection('quiz_preview_answers')
      .where('quizId', '==', quizIdHolder.value)
      .where('userId', '==', masterAdmin.uid).get();
    expect(allPreviewAnswers.size).toBe(1);
    expect(allPreviewAnswers.docs[0].data().attemptId).toBe(firstPreview.id);

    // No official contestant artifacts, standings, audit event, or member-stat change.
    expect((await db.collection('quiz_attempts')
      .where('quizId', '==', quizIdHolder.value)
      .where('userId', '==', masterAdmin.uid).get()).size).toBe(0);
    expect((await db.collection('quiz_answers')
      .where('quizId', '==', quizIdHolder.value)
      .where('userId', '==', masterAdmin.uid).get()).size).toBe(0);
    expect((await db.collection('quiz_results')
      .where('quizId', '==', quizIdHolder.value)
      .where('userId', '==', masterAdmin.uid).get()).size).toBe(0);
    expect((await db.collection('leaderboards')
      .where('quizId', '==', quizIdHolder.value)
      .where('userId', '==', masterAdmin.uid).get()).size).toBe(0);
    const adminProfileAfter = (await adminProfileRef.get()).data()!;
    expect(adminProfileAfter.quizzesPlayed ?? 0).toBe(adminProfileBefore.quizzesPlayed ?? 0);
    const quizAfterPreview = (await db.collection('quizzes').doc(quizIdHolder.value).get()).data()!;
    expect(quizAfterPreview.registeredCount).toBe(quizBeforePreview.registeredCount);
    const adminAuditAfter = await db.collection('audit_logs')
      .where('targetId', '==', quizIdHolder.value).where('actorId', '==', masterAdmin.uid).get();
    expect(adminAuditAfter.size).toBe(adminAuditBefore.size);
  } finally {
    await Promise.all(contexts.map((context) => context.close().catch(() => {})));
    const quizId = quizIdHolder.value;
    if (quizId) {
      const quizRef = db.collection('quizzes').doc(quizId);
      for (const subcollection of ['questions', 'answer_keys']) {
        const snapshot = await quizRef.collection(subcollection).get();
        await Promise.all(snapshot.docs.map((doc) => doc.ref.delete()));
      }
      await quizRef.delete().catch(() => {});
      for (const collectionName of [
        'quiz_registrations', 'quiz_attempts', 'quiz_answers', 'quiz_results',
        'quiz_preview_attempts', 'quiz_preview_answers',
        'fairplay_cases', 'leaderboards', 'quiz_reviews', 'quiz_moderation', 'audit_logs',
      ]) {
        const snapshot = await db.collection(collectionName).where('quizId', '==', quizId).get();
        await Promise.all(snapshot.docs.map((doc) => doc.ref.delete()));
      }
      const audit = await db.collection('audit_logs').where('targetId', '==', quizId).get();
      await Promise.all(audit.docs.map((doc) => doc.ref.delete()));
    }
    // Remove the canonical question fixture and its versioned evidence so
    // parallel viewport projects do not pollute one another's governance queue.
    const masterQuestionId = masterQuestionFixture.id;
    if (masterQuestionId) {
      const masterQuestionRef = db.collection('master_questions').doc(masterQuestionId);
      for (const subcollection of ['versions', 'answer_keys', 'reviews']) {
        const snapshot = await masterQuestionRef.collection(subcollection).get().catch(() => null);
        if (snapshot) await Promise.all(snapshot.docs.map((doc) => doc.ref.delete()));
      }
      await masterQuestionRef.delete().catch(() => {});
      const masterReviewAudit = await db.collection('audit_logs').where('targetId', '==', masterQuestionId).get().catch(() => null);
      if (masterReviewAudit) await Promise.all(masterReviewAudit.docs.map((doc) => doc.ref.delete()));
    }
    if (masterQuestionFixture.fingerprint) {
      await db.collection('master_question_fingerprints').doc(masterQuestionFixture.fingerprint).delete().catch(() => {});
    }
    await db.collection('question_taxonomy').doc(`e2e_subject_${suffix}`).delete().catch(() => {});
    await db.collection('question_taxonomy').doc(`e2e_topic_${suffix}`).delete().catch(() => {});
    await db.collection('categories').doc(categoryId).delete().catch(() => {});
    await Promise.all(actors.map(async (actor) => {
      await db.collection('users').doc(actor.uid).delete().catch(() => {});
      await db.collection('billing_entitlements').doc(actor.uid).delete().catch(() => {});
      await adminAuth.deleteUser(actor.uid).catch(() => {});
    }));
    await deleteApp(adminApp);
  }
});
