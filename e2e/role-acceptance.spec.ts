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
  const isCompact = (page.viewportSize()?.width ?? 1440) < 1280;
  const signOutButton = isCompact
    ? page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('button', { name: 'Sign out', exact: true })
    : page.getByRole('button', { name: 'Sign out', exact: true });
  const signInButton = isCompact
    ? page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('button', { name: 'Sign in / Register', exact: true })
    : page.getByRole('button', { name: 'Sign in', exact: true });

  if (isCompact) {
    const menuButton = page.getByRole('button', { name: /navigation menu/ });
    if (await menuButton.getAttribute('aria-expanded') !== 'true') await menuButton.click();
  }

  // A fresh page can still be restoring Firebase Auth state. Wait until the
  // UI exposes one definitive state before deciding whether to sign out.
  await expect.poll(async () => (await signOutButton.isVisible()) || (await signInButton.isVisible()), {
    timeout: 20_000,
  }).toBe(true);

  if (await signOutButton.isVisible()) {
    await signOutButton.click();
    if (isCompact) {
      const openMenu = page.getByRole('button', { name: 'Open navigation menu' });
      await expect(openMenu).toBeVisible();
      await openMenu.click();
    }
    await expect(signInButton).toBeVisible({ timeout: 20_000 });
  }

  await signInButton.click();
  await page.getByLabel('Email Address').fill(actor.email);
  await page.getByLabel('Password').fill(actor.password);
  await page.getByRole('button', { name: 'Sign in with Email' }).click();
  if (isCompact) {
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await expect(page.getByRole('navigation', { name: 'Mobile navigation' })
      .getByRole('button', { name: 'Sign out' })).toBeVisible({ timeout: 20_000 });
  } else {
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible({ timeout: 20_000 });
  }
}

async function navigate(page: Page, view: 'Create' | 'Review' | 'Discover' | 'Rankings' | 'Admin & governance'): Promise<void> {
  if ((page.viewportSize()?.width ?? 1440) < 1280) {
    const openMenu = page.getByRole('button', { name: 'Open navigation menu' });
    if (await openMenu.isVisible()) await openMenu.click();
    await page.getByRole('navigation', { name: 'Mobile navigation' })
      .getByRole('button', { name: view === 'Create' ? 'Create a challenge' : view === 'Review' ? 'Review challenges' : view === 'Rankings' ? 'Results' : view, exact: true }).click();
  } else {
    const isWorkspace = view === 'Create' || view === 'Review' || view === 'Admin & governance';
    if (isWorkspace) {
      const openMenu = page.getByRole('button', { name: 'Open navigation menu' });
      if (await openMenu.isVisible()) await openMenu.click();
      await page.getByRole('navigation', { name: 'Workspace navigation' })
        .getByRole('button', { name: view === 'Create' ? 'Create a challenge' : view === 'Review' ? 'Review challenges' : 'Admin & governance', exact: true }).click();
    } else {
      const navigationLabel = view === 'Rankings' ? 'Results' : view;
      await page.getByRole('navigation', { name: 'Primary navigation' })
        .getByRole('button', { name: navigationLabel, exact: true }).click();
    }
  }
}

async function openDiscoveredChallenge(page: Page, title: string): Promise<void> {
  // The same challenge can appear as a featured hero or as a discovery card.
  // Their accessible button names differ, so locate the button that contains
  // the exact challenge heading instead of depending on presentation copy.
  const challengeHeading = page.getByRole('heading', { name: title, exact: true });
  // Discovery results are loaded asynchronously after navigation/search. Wait
  // for the exact challenge to enter the rendered page before deciding which
  // presentation (featured section or standard card) contains it.
  await expect(challengeHeading).toBeVisible({ timeout: 20_000 });
  const featuredSection = page.locator('section').filter({ has: challengeHeading })
    .filter({ has: page.getByRole('button', { name: 'View challenge', exact: true }) });
  if (await featuredSection.count()) {
    await featuredSection.getByRole('button', { name: 'View challenge', exact: true }).click();
  } else {
    const challengeCard = page.locator('article').filter({ has: challengeHeading });
    await expect(challengeCard).toHaveCount(1);
    await challengeCard.getByRole('button', { name: 'Open ' + title, exact: true }).click();
  }
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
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

test('creator and reviewer complete publishing while platform moderation remains separate', async ({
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
  const categoryId = `cat_role_acceptance_${suffix}`;
  const title = `Role Acceptance ${suffix}`;
  const viewport = testInfo.project.use.viewport ?? { width: 1440, height: 900 };

  try {
    const creator = await createActor(adminAuth, db, suffix, 'RoleCreator');
    const reviewer = await createActor(adminAuth, db, suffix, 'RoleReviewer');
    // This actor is also the independent canonical-question reviewer; grant the
    // platform REVIEWER claim before its browser session is created.
    await adminAuth.setCustomUserClaims(reviewer.uid, { roles: ['REVIEWER'], admin: false });
    await db.collection('role_assignments').doc(reviewer.uid).set({ uid: reviewer.uid, roles: ['REVIEWER'] });
    const moderator = await createActor(adminAuth, db, suffix, 'RoleModerator');
    // Moderator actions are authorised exclusively by trusted Firebase claims.
    await adminAuth.setCustomUserClaims(moderator.uid, { roles: ['MODERATOR'], admin: false });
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
        questionTimerSeconds: 30,
        entryFeeMinor: 0,
        currency: 'NGN',
        prizeSplit: { firstPercent: 60, secondPercent: 30, thirdPercent: 10 },
        scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: 'FASTEST_TOTAL_TIME' },
        tags: ['role-acceptance'],
        reviewerId: reviewer.uid,
        reviewerName: reviewer.displayName,
        questions: [{
          id: `role_question_${suffix}`,
          prompt: 'Which option is the verified answer for this role acceptance journey?',
          options: ['Option A', 'Option B', 'Option C', 'Option D'],
          difficulty: 'INTERMEDIATE',
          timerSeconds: 30,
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
          timerSeconds: 30,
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
    const masterSubmitted = await request.post(`/v1/master-questions/${masterQuestionId}/submit-for-review`, {
      headers: { Authorization: `Bearer ${masterAdminToken}` }, data: { expectedVersion: 1 },
    });
    expect(masterSubmitted.status(), await masterSubmitted.text()).toBe(200);

    // Reviewer: exercise canonical master-question review from Admin & governance.
    const reviewerSession = await openRolePage(browser, reviewer, viewport);
    contexts.push(reviewerSession.context);
    // Sign-out visibility only proves Firebase authentication. Wait for the
    // trusted custom-claim profile hydration before attempting protected nav.
    if ((viewport.width ?? 1440) < 1280) {
      const mobileMenu = reviewerSession.page.getByRole('button', { name: 'Open navigation menu' });
      if (await mobileMenu.isVisible()) await mobileMenu.click();
      const governanceEntry = reviewerSession.page.getByRole('navigation', { name: 'Mobile navigation' })
        .getByRole('button', { name: 'Admin & governance', exact: true });
      await expect(governanceEntry).toBeVisible({ timeout: 20_000 });
      await expect(governanceEntry).toHaveAccessibleDescription('Platform controls and oversight.');
    } else {
      await reviewerSession.page.getByRole('button', { name: 'Open navigation menu' }).click();
      const governanceEntry = reviewerSession.page.getByRole('navigation', { name: 'Workspace navigation' })
        .getByRole('button', { name: 'Admin & governance', exact: true });
      await expect(governanceEntry).toBeVisible({ timeout: 20_000 });
      await expect(governanceEntry).toHaveAccessibleDescription('Platform controls and oversight.');
    }
    await navigate(reviewerSession.page, 'Admin & governance');
    await expect(reviewerSession.page.getByRole('button', { name: 'Master question review', exact: true })).toBeVisible();
    await expect(reviewerSession.page.getByRole('button', { name: 'Master question pool', exact: true })).toHaveCount(0);
    await expect(reviewerSession.page.getByRole('button', { name: /Users/ })).toHaveCount(0);
    await expect(reviewerSession.page.getByRole('button', { name: /Reward overview/ })).toHaveCount(0);
    await expect(reviewerSession.page.getByRole('heading', { name: 'Canonical question operations' })).toBeVisible();
    await expect(reviewerSession.page.getByText(masterQuestionStem, { exact: true })).toBeVisible();
    await reviewerSession.page.getByRole('button', { name: 'Open review', exact: true }).first().click();
    await expect(reviewerSession.page.getByRole('heading', { name: masterQuestionStem })).toBeVisible();
    await reviewerSession.page.getByLabel('Select option A').check();
    await reviewerSession.page.getByLabel('Independent review note').fill('Verified factual accuracy, clarity and source provenance.');
    reviewerSession.page.once('dialog', (dialog) => void dialog.accept());
    await reviewerSession.page.getByRole('button', { name: 'Approve version', exact: true }).click();
    await expect.poll(async () => (await db.collection('master_questions').doc(masterQuestionId).get()).data()?.reviewState)
      .toBe('APPROVED');
    const masterPublished = await request.post(`/v1/master-questions/${masterQuestionId}/publish`, {
      headers: { Authorization: `Bearer ${masterAdminToken}` },
      data: { expectedVersion: 1, reason: 'Publish independently reviewed canonical question.' },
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
    await expect(reviewerSession.page.getByRole('button', { name: /Assigned reviews/ })).toBeVisible();
    await expect(reviewerSession.page.getByRole('button', { name: /Platform oversight/ })).toHaveCount(0);
    await expect(reviewerSession.page.getByRole('button', { name: /FairPlay/ })).toHaveCount(0);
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

    // Verify the trusted reviewer workspace has the resubmitted revision before
    // checking the browser UI. This distinguishes a backend assignment defect
    // from the asynchronous client workspace hydration after a full reload.
    const reviewerToken = await signInForApi(reviewer);
    const reviewerWorkspaceResponse = await request.get('/v1/quizzes/mine', {
      headers: { Authorization: `Bearer ${reviewerToken}` },
    });
    expect(reviewerWorkspaceResponse.status(), await reviewerWorkspaceResponse.text()).toBe(200);
    const reviewerWorkspace = await reviewerWorkspaceResponse.json() as {
      quizzes?: Array<{ id: string; status: string; reviewerId: string; questionSetRevision?: number }>;
    };
    expect(reviewerWorkspace.quizzes?.find((quiz) => quiz.id === quizIdHolder.value)).toMatchObject({
      id: quizIdHolder.value,
      status: 'SUBMITTED_FOR_REVIEW',
      reviewerId: reviewer.uid,
      questionSetRevision: 2,
    });
    const staleReviewerDecision = await request.post(`/v1/quizzes/${quizIdHolder.value}/review`, {
      headers: { Authorization: `Bearer ${reviewerToken}` },
      data: { decision: 'APPROVED', note: 'Must not approve a revision that was not reviewed.', expectedRevision: 1 },
    });
    expect(staleReviewerDecision.status(), await staleReviewerDecision.text()).toBe(409);
    expect((await staleReviewerDecision.json() as { error: { code: string } }).error.code)
      .toBe('QUESTION_SET_REVISION_CONFLICT');
    expect((await db.collection('quizzes').doc(quizIdHolder.value).get()).data()?.status)
      .toBe('SUBMITTED_FOR_REVIEW');

    // Reviewer: independently approve the corrected question set. Reload only
    // after the API confirms assignment, then wait for the async workspace data.
    await reviewerSession.page.reload();
    await navigate(reviewerSession.page, 'Review');
    await expect(reviewerSession.page.getByRole('button', { name: 'Assigned reviews (1)', exact: true }))
      .toBeVisible({ timeout: 20_000 });
    await expect(reviewerSession.page.getByRole('heading', { name: title })).toBeVisible({ timeout: 20_000 });
    await reviewerSession.page.getByRole('button', { name: /Approve question set/i }).click();
    await expect.poll(async () => (await db.collection('quizzes').doc(quizIdHolder.value).get()).data()?.status)
      .toBe('REGISTRATION_OPEN');

    const revokeReviewer = await request.patch(`/v1/admin/users/${reviewer.uid}/roles`, {
      headers: { Authorization: `Bearer ${masterAdminToken}` },
      data: { roles: [], reason: 'Reviewer assignment is no longer required.' },
    });
    expect(revokeReviewer.status(), await revokeReviewer.text()).toBe(200);
    await reviewerSession.page.reload();
    await signIn(reviewerSession.page, reviewer);
    if ((viewport.width ?? 1440) < 1280) {
      const navigation = reviewerSession.page.getByRole('navigation', { name: 'Mobile navigation' });
      await expect(navigation.getByRole('button', { name: 'Review challenges', exact: true })).toBeVisible({ timeout: 20_000 });
      await expect(navigation.getByRole('button', { name: 'Admin & governance', exact: true })).toHaveCount(0);
    } else {
      await reviewerSession.page.getByRole('button', { name: 'Open navigation menu' }).click();
      const navigation = reviewerSession.page.getByRole('navigation', { name: 'Workspace navigation' });
      await expect(navigation.getByRole('button', { name: 'Review challenges', exact: true })).toBeVisible({ timeout: 20_000 });
      await expect(navigation.getByRole('button', { name: 'Admin & governance', exact: true })).toHaveCount(0);
    }

    // Platform moderator remains available for result integrity and FairPlay, not publication approval.
    const moderatorSession = await openRolePage(browser, moderator, viewport);
    contexts.push(moderatorSession.context);
    await navigate(moderatorSession.page, 'Review');
    await expect(moderatorSession.page.getByRole('heading', { name: 'Quality & Integrity Workbench' })).toBeVisible();
    await moderatorSession.page.getByRole('button', { name: /Platform oversight \(/ }).click();
    // Participant: discover the public challenge and register through the UI.
    const participantSession = await openRolePage(browser, participant, viewport);
    contexts.push(participantSession.context);
    if ((viewport.width ?? 1440) < 1280) {
      const mobileNavigation = participantSession.page.getByRole('navigation', { name: 'Mobile navigation' });
      if (!(await mobileNavigation.isVisible())) {
        await participantSession.page.getByRole('button', { name: 'Open navigation menu' }).click();
      }
      await expect(mobileNavigation.getByRole('button', { name: 'Review challenges' })).toHaveCount(0);
      await expect(mobileNavigation.getByRole('button', { name: 'Admin & governance' })).toHaveCount(0);
    } else {
      await participantSession.page.getByRole('button', { name: 'Open navigation menu' }).click();
      const workspaceNavigation = participantSession.page.getByRole('navigation', { name: 'Workspace navigation' });
      await expect(workspaceNavigation.getByRole('button', { name: 'Review challenges' })).toHaveCount(0);
      await expect(workspaceNavigation.getByRole('button', { name: 'Admin & governance' })).toHaveCount(0);
    }
    await navigate(participantSession.page, 'Discover');
    await participantSession.page.getByLabel('Search challenges').fill(title);
    await openDiscoveredChallenge(participantSession.page, title);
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
    // The challenge details page loads its quiz snapshot through the trusted
    // API on navigation; a direct emulator mutation does not push a live
    // update into the already-open page. Reload to observe the LIVE state.
    await participantSession.page.reload();
    await expect(participantSession.page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(participantSession.page.getByRole('button', { name: 'Start live challenge', exact: true })).toBeVisible();
    await participantSession.page.getByRole('button', { name: 'Start live challenge', exact: true }).click();
    // The details-page action opens the live-arena entry gate. The participant
    // explicitly confirms there before the trusted API creates/resumes an attempt.
    await expect(participantSession.page.getByTestId('trusted-live-arena-start-gate')).toBeVisible();
    await participantSession.page.getByRole('button', { name: 'Start challenge', exact: true }).click();
    // Entry loads the first server-timed question directly; the "Get ready." transition
    // is shown only between questions after an answer has been submitted.
    // The trusted API deliberately shuffles the question order per attempt.
    // Either fixture question can therefore be first; assert the rendered
    // question is one of the approved questions instead of assuming an order.
    await expect(participantSession.page.getByRole('heading', {
      name: /Which option is the updated verified answer for this role acceptance journey\?|Which question verifies automatic timeout handling\?/,
    })).toBeVisible({ timeout: 20_000 });
    const activeAttempt = await db.collection('quiz_attempts')
      .where('quizId', '==', quizIdHolder.value).where('userId', '==', participant.uid).get();
    expect(activeAttempt.size).toBe(1);
    const activeAttemptId = activeAttempt.docs[0].id;
    const originalQuestionStartedAtMs = activeAttempt.docs[0].data().questionStartedAtMs;
    const firstQuestionHeading = participantSession.page.getByRole('heading', {
      name: /Which option is the updated verified answer for this role acceptance journey\?|Which question verifies automatic timeout handling\?/,
    });
    await participantSession.page.reload();
    await expect(participantSession.page.getByTestId('trusted-live-arena-start-gate')).toBeVisible({ timeout: 20_000 });
    await participantSession.page.getByRole('button', { name: 'Start challenge', exact: true }).click();
    await expect(firstQuestionHeading).toBeVisible({ timeout: 20_000 });
    const resumedAttempt = await db.collection('quiz_attempts').doc(activeAttemptId).get();
    expect(resumedAttempt.data()?.questionStartedAtMs).toBe(originalQuestionStartedAtMs);
    expect(resumedAttempt.data()?.currentQuestionIndex).toBe(0);
    const firstQuestionPrompt = await firstQuestionHeading.innerText();
    // Browser-back navigation must ask before leaving the active timed attempt.
    await participantSession.page.evaluate(() => window.history.back());
    const exitDialog = participantSession.page.getByRole('dialog', { name: 'Leave this challenge?' });
    const continueChallenge = participantSession.page.getByRole('button', { name: 'Continue challenge', exact: true });
    const leaveChallenge = participantSession.page.getByRole('button', { name: 'Leave challenge', exact: true });
    await expect(exitDialog).toBeVisible();
    await expect(continueChallenge).toBeFocused();
    await participantSession.page.keyboard.press('Tab');
    await expect(leaveChallenge).toBeFocused();
    await participantSession.page.keyboard.press('Shift+Tab');
    await expect(continueChallenge).toBeFocused();
    await participantSession.page.keyboard.press('Escape');
    await expect(exitDialog).toBeHidden();
    await participantSession.page.evaluate(() => window.history.back());
    await expect(exitDialog).toBeVisible();
    await leaveChallenge.click();
    await expect(participantSession.page.getByRole('button', { name: 'Start live challenge', exact: true })).toBeVisible({ timeout: 15_000 });
    await participantSession.page.getByRole('button', { name: 'Start live challenge', exact: true }).click();
    await expect(participantSession.page.getByTestId('trusted-live-arena-start-gate')).toBeVisible();
    await participantSession.page.getByRole('button', { name: 'Start challenge', exact: true }).click();
    await expect(firstQuestionHeading).toBeVisible({ timeout: 20_000 });
    const afterExitResume = await db.collection('quiz_attempts').doc(activeAttemptId).get();
    expect(afterExitResume.data()?.questionStartedAtMs).toBe(originalQuestionStartedAtMs);
    // The trusted API randomizes question order. Answer the first question
    // correctly, whichever fixture appears first, then let the other question
    // time out. This preserves both scoring and timeout coverage without
    // spending the competition's fixed overall time window waiting for a
    // randomly ordered first-question timeout.
    const firstQuestionIsTimeoutFixture = firstQuestionPrompt.includes('automatic timeout');
    const firstQuestionCorrectOption = firstQuestionIsTimeoutFixture ? 'Option C' : 'Option B';
    const answeredQuestionId = firstQuestionIsTimeoutFixture
      ? `role_timeout_question_${suffix}`
      : `role_question_${suffix}`;
    const firstQuestionCorrectOptionIndex = firstQuestionIsTimeoutFixture ? 2 : 1;
    const correctAnswerButton = participantSession.page.getByRole('button', { name: firstQuestionCorrectOption, exact: true });
    await expect(correctAnswerButton).toHaveAccessibleName(firstQuestionCorrectOption);
    // Force a real transport failure while the answer is being submitted.
    // The server timer must continue, and reconnect must restore the same
    // unanswered question rather than advancing or resetting the timer.
    await participantSession.page.context().setOffline(true);
    await expect(participantSession.page.getByText(/Your device is offline/i)).toBeVisible();
    await correctAnswerButton.click();
    await expect(participantSession.page.getByRole('heading', { name: 'Unable to continue' })).toBeVisible({ timeout: 15_000 });
    await participantSession.page.context().setOffline(false);
    await expect(correctAnswerButton).toBeEnabled({ timeout: 15_000 });
    await expect(firstQuestionHeading).toBeVisible();
    await correctAnswerButton.click();

    // Record the three authenticated focus-loss signals while the second
    // question is active. Doing this before the first answer would consume
    // its server-authoritative timer while the test performs API setup.
    const participantToken = await signInForApi(participant);
    for (let index = 0; index < 3; index += 1) {
      const focusLoss = await request.post(`/v1/attempts/${activeAttemptId}/focus-loss`, {
        headers: { Authorization: `Bearer ${participantToken}` },
      });
      expect(focusLoss.status(), await focusLoss.text()).toBe(204);
    }

    // The second question has a hard 30-second server timer. On slower tablet
    // runs it can time out before Playwright paints its heading, so assert the
    // durable timeout record after the arena reaches its completed state.
    await expect(participantSession.page.getByRole('heading', {
      name: 'You have completed the challenge.',
    })).toBeVisible({ timeout: 40_000 });

    const attempts = await db.collection('quiz_attempts')
      .where('quizId', '==', quizIdHolder.value).where('userId', '==', participant.uid).get();
    expect(attempts.size).toBe(1);
    const attemptId = attempts.docs[0].id;
    const savedAnswers = await db.collection('quiz_answers').where('attemptId', '==', attemptId).get();
    expect(savedAnswers.size).toBe(2);
    expect(savedAnswers.docs.some((doc) => doc.data().questionId === answeredQuestionId && doc.data().selectedOptionIndex === firstQuestionCorrectOptionIndex && doc.data().timedOut === false)).toBe(true);
    expect(savedAnswers.docs.some((doc) => doc.data().selectedOptionIndex === -1 && doc.data().timedOut === true)).toBe(true);
    const savedResult = await db.collection('quiz_results').doc(attemptId).get();
    expect(savedResult.exists).toBe(true);
    expect(savedResult.data()?.score).toBe(10);
    expect(savedResult.data()?.completionStatus).toBe('UNDER_REVIEW');

    // Moderator: close the competition, verify the submitted result and publish.
    await navigate(moderatorSession.page, 'Discover');
    await moderatorSession.page.getByLabel('Search challenges').fill(title);
    await openDiscoveredChallenge(moderatorSession.page, title);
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
    await openDiscoveredChallenge(participantSession.page, title);
    await navigate(participantSession.page, 'Rankings');
    await expect(participantSession.page.getByRole('heading', { name: 'Your challenge result', exact: true })).toBeVisible();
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
    await participantSession.page.getByRole('button', { name: 'View verified results', exact: true }).click();
    await expect(participantSession.page.getByRole('heading', { name: 'Final standings', exact: true })).toBeVisible();
    await expect(participantSession.page.getByRole('region', { name: 'Your challenge placement' })).toBeVisible();

    // Administrator: exercise the participant preview through the actual browser UI.
    const adminPreviewSession = await openRolePage(browser, masterAdmin, viewport);
    contexts.push(adminPreviewSession.context);
    // The sign-out control appears as soon as Firebase Auth resolves, before
    // the forced ID-token refresh and trusted profile request have hydrated
    // privileged claims. Wait for the admin-only navigation entry before
    // entering discovery so the preview controls are not checked too early.
    const adminOpenMenu = adminPreviewSession.page.getByRole('button', { name: 'Open navigation menu' });
    if (await adminOpenMenu.isVisible()) await adminOpenMenu.click();
    const adminNavigation = adminPreviewSession.page.getByRole('navigation', {
      name: (viewport.width ?? 1440) < 1280 ? 'Mobile navigation' : 'Workspace navigation',
    });
    await expect(adminNavigation.getByRole('button', { name: 'Admin & governance', exact: true }))
      .toBeVisible({ timeout: 20_000 });
    await adminPreviewSession.page.getByRole('button', { name: 'Close navigation menu' }).click();
    await navigate(adminPreviewSession.page, 'Discover');
    await adminPreviewSession.page.getByLabel('Search challenges').fill(title);
    await openDiscoveredChallenge(adminPreviewSession.page, title);
    await expect(adminPreviewSession.page.getByRole('button', { name: 'Preview as participant', exact: true })).toBeVisible();
    const adminProfileRef = db.collection('users').doc(masterAdmin.uid);
    const adminProfileBefore = (await adminProfileRef.get()).data()!;
    const quizBeforePreview = (await db.collection('quizzes').doc(quizIdHolder.value).get()).data()!;
    const adminAuditBefore = await db.collection('audit_logs')
      .where('targetId', '==', quizIdHolder.value).where('actorId', '==', masterAdmin.uid).get();

    await adminPreviewSession.page.getByRole('button', { name: 'Preview as participant', exact: true }).click();
    await expect(adminPreviewSession.page.getByTestId('trusted-live-arena-start-gate')).toBeVisible();
    await expect(adminPreviewSession.page.getByRole('heading', { name: 'Ready to preview?' })).toBeVisible();
    await adminPreviewSession.page.getByRole('button', { name: 'Start preview', exact: true }).click();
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
    // The arena intentionally guards browser-back with an explicit exit
    // confirmation. Confirm the exit instead of treating the still-visible
    // preview heading as proof that navigation has completed.
    await expect(adminPreviewSession.page.getByRole('dialog', { name: 'Leave this challenge?' })).toBeVisible();
    await adminPreviewSession.page.getByRole('button', { name: 'Leave challenge', exact: true }).click();
    await expect(adminPreviewSession.page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(adminPreviewSession.page).toHaveURL(new RegExp(`/quizzes/${quizIdHolder.value}import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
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
  const isCompact = (page.viewportSize()?.width ?? 1440) < 1280;
  const signOutButton = isCompact
    ? page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('button', { name: 'Sign out', exact: true })
    : page.getByRole('button', { name: 'Sign out', exact: true });
  const signInButton = isCompact
    ? page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('button', { name: 'Sign in / Register', exact: true })
    : page.getByRole('button', { name: 'Sign in', exact: true });

  if (isCompact) {
    const menuButton = page.getByRole('button', { name: /navigation menu/ });
    if (await menuButton.getAttribute('aria-expanded') !== 'true') await menuButton.click();
  }

  // A fresh page can still be restoring Firebase Auth state. Wait until the
  // UI exposes one definitive state before deciding whether to sign out.
  await expect.poll(async () => (await signOutButton.isVisible()) || (await signInButton.isVisible()), {
    timeout: 20_000,
  }).toBe(true);

  if (await signOutButton.isVisible()) {
    await signOutButton.click();
    if (isCompact) {
      const openMenu = page.getByRole('button', { name: 'Open navigation menu' });
      await expect(openMenu).toBeVisible();
      await openMenu.click();
    }
    await expect(signInButton).toBeVisible({ timeout: 20_000 });
  }

  await signInButton.click();
  await page.getByLabel('Email Address').fill(actor.email);
  await page.getByLabel('Password').fill(actor.password);
  await page.getByRole('button', { name: 'Sign in with Email' }).click();
  if (isCompact) {
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await expect(page.getByRole('navigation', { name: 'Mobile navigation' })
      .getByRole('button', { name: 'Sign out' })).toBeVisible({ timeout: 20_000 });
  } else {
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible({ timeout: 20_000 });
  }
}

async function navigate(page: Page, view: 'Create' | 'Review' | 'Discover' | 'Rankings' | 'Admin & governance'): Promise<void> {
  if ((page.viewportSize()?.width ?? 1440) < 1280) {
    const openMenu = page.getByRole('button', { name: 'Open navigation menu' });
    if (await openMenu.isVisible()) await openMenu.click();
    await page.getByRole('navigation', { name: 'Mobile navigation' })
      .getByRole('button', { name: view === 'Create' ? 'Create a challenge' : view === 'Review' ? 'Review challenges' : view === 'Rankings' ? 'Results' : view, exact: true }).click();
  } else {
    const isWorkspace = view === 'Create' || view === 'Review' || view === 'Admin & governance';
    if (isWorkspace) {
      const openMenu = page.getByRole('button', { name: 'Open navigation menu' });
      if (await openMenu.isVisible()) await openMenu.click();
      await page.getByRole('navigation', { name: 'Workspace navigation' })
        .getByRole('button', { name: view === 'Create' ? 'Create a challenge' : view === 'Review' ? 'Review challenges' : 'Admin & governance', exact: true }).click();
    } else {
      const navigationLabel = view === 'Rankings' ? 'Results' : view;
      await page.getByRole('navigation', { name: 'Primary navigation' })
        .getByRole('button', { name: navigationLabel, exact: true }).click();
    }
  }
}

async function openDiscoveredChallenge(page: Page, title: string): Promise<void> {
  // The same challenge can appear as a featured hero or as a discovery card.
  // Their accessible button names differ, so locate the button that contains
  // the exact challenge heading instead of depending on presentation copy.
  const challengeHeading = page.getByRole('heading', { name: title, exact: true });
  // Discovery results are loaded asynchronously after navigation/search. Wait
  // for the exact challenge to enter the rendered page before deciding which
  // presentation (featured section or standard card) contains it.
  await expect(challengeHeading).toBeVisible({ timeout: 20_000 });
  const featuredSection = page.locator('section').filter({ has: challengeHeading })
    .filter({ has: page.getByRole('button', { name: 'View challenge', exact: true }) });
  if (await featuredSection.count()) {
    await featuredSection.getByRole('button', { name: 'View challenge', exact: true }).click();
  } else {
    const challengeCard = page.locator('article').filter({ has: challengeHeading });
    await expect(challengeCard).toHaveCount(1);
    await challengeCard.getByRole('button', { name: 'Open ' + title, exact: true }).click();
  }
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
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

test('creator and reviewer complete publishing while platform moderation remains separate', async ({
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
  const categoryId = `cat_role_acceptance_${suffix}`;
  const title = `Role Acceptance ${suffix}`;
  const viewport = testInfo.project.use.viewport ?? { width: 1440, height: 900 };

  try {
    const creator = await createActor(adminAuth, db, suffix, 'RoleCreator');
    const reviewer = await createActor(adminAuth, db, suffix, 'RoleReviewer');
    // This actor is also the independent canonical-question reviewer; grant the
    // platform REVIEWER claim before its browser session is created.
    await adminAuth.setCustomUserClaims(reviewer.uid, { roles: ['REVIEWER'], admin: false });
    await db.collection('role_assignments').doc(reviewer.uid).set({ uid: reviewer.uid, roles: ['REVIEWER'] });
    const moderator = await createActor(adminAuth, db, suffix, 'RoleModerator');
    // Moderator actions are authorised exclusively by trusted Firebase claims.
    await adminAuth.setCustomUserClaims(moderator.uid, { roles: ['MODERATOR'], admin: false });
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
        questionTimerSeconds: 30,
        entryFeeMinor: 0,
        currency: 'NGN',
        prizeSplit: { firstPercent: 60, secondPercent: 30, thirdPercent: 10 },
        scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: 'FASTEST_TOTAL_TIME' },
        tags: ['role-acceptance'],
        reviewerId: reviewer.uid,
        reviewerName: reviewer.displayName,
        questions: [{
          id: `role_question_${suffix}`,
          prompt: 'Which option is the verified answer for this role acceptance journey?',
          options: ['Option A', 'Option B', 'Option C', 'Option D'],
          difficulty: 'INTERMEDIATE',
          timerSeconds: 30,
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
          timerSeconds: 30,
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
    const masterSubmitted = await request.post(`/v1/master-questions/${masterQuestionId}/submit-for-review`, {
      headers: { Authorization: `Bearer ${masterAdminToken}` }, data: { expectedVersion: 1 },
    });
    expect(masterSubmitted.status(), await masterSubmitted.text()).toBe(200);

    // Reviewer: exercise canonical master-question review from Admin & governance.
    const reviewerSession = await openRolePage(browser, reviewer, viewport);
    contexts.push(reviewerSession.context);
    // Sign-out visibility only proves Firebase authentication. Wait for the
    // trusted custom-claim profile hydration before attempting protected nav.
    if ((viewport.width ?? 1440) < 1280) {
      const mobileMenu = reviewerSession.page.getByRole('button', { name: 'Open navigation menu' });
      if (await mobileMenu.isVisible()) await mobileMenu.click();
      const governanceEntry = reviewerSession.page.getByRole('navigation', { name: 'Mobile navigation' })
        .getByRole('button', { name: 'Admin & governance', exact: true });
      await expect(governanceEntry).toBeVisible({ timeout: 20_000 });
      await expect(governanceEntry).toHaveAccessibleDescription('Platform controls and oversight.');
    } else {
      await reviewerSession.page.getByRole('button', { name: 'Open navigation menu' }).click();
      const governanceEntry = reviewerSession.page.getByRole('navigation', { name: 'Workspace navigation' })
        .getByRole('button', { name: 'Admin & governance', exact: true });
      await expect(governanceEntry).toBeVisible({ timeout: 20_000 });
      await expect(governanceEntry).toHaveAccessibleDescription('Platform controls and oversight.');
    }
    await navigate(reviewerSession.page, 'Admin & governance');
    await expect(reviewerSession.page.getByRole('button', { name: 'Master question review', exact: true })).toBeVisible();
    await expect(reviewerSession.page.getByRole('button', { name: 'Master question pool', exact: true })).toHaveCount(0);
    await expect(reviewerSession.page.getByRole('button', { name: /Users/ })).toHaveCount(0);
    await expect(reviewerSession.page.getByRole('button', { name: /Reward overview/ })).toHaveCount(0);
    await expect(reviewerSession.page.getByRole('heading', { name: 'Canonical question operations' })).toBeVisible();
    await expect(reviewerSession.page.getByText(masterQuestionStem, { exact: true })).toBeVisible();
    await reviewerSession.page.getByRole('button', { name: 'Open review', exact: true }).first().click();
    await expect(reviewerSession.page.getByRole('heading', { name: masterQuestionStem })).toBeVisible();
    await reviewerSession.page.getByLabel('Select option A').check();
    await reviewerSession.page.getByLabel('Independent review note').fill('Verified factual accuracy, clarity and source provenance.');
    reviewerSession.page.once('dialog', (dialog) => void dialog.accept());
    await reviewerSession.page.getByRole('button', { name: 'Approve version', exact: true }).click();
    await expect.poll(async () => (await db.collection('master_questions').doc(masterQuestionId).get()).data()?.reviewState)
      .toBe('APPROVED');
    const masterPublished = await request.post(`/v1/master-questions/${masterQuestionId}/publish`, {
      headers: { Authorization: `Bearer ${masterAdminToken}` },
      data: { expectedVersion: 1, reason: 'Publish independently reviewed canonical question.' },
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
    await expect(reviewerSession.page.getByRole('button', { name: /Assigned reviews/ })).toBeVisible();
    await expect(reviewerSession.page.getByRole('button', { name: /Platform oversight/ })).toHaveCount(0);
    await expect(reviewerSession.page.getByRole('button', { name: /FairPlay/ })).toHaveCount(0);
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

    // Verify the trusted reviewer workspace has the resubmitted revision before
    // checking the browser UI. This distinguishes a backend assignment defect
    // from the asynchronous client workspace hydration after a full reload.
    const reviewerToken = await signInForApi(reviewer);
    const reviewerWorkspaceResponse = await request.get('/v1/quizzes/mine', {
      headers: { Authorization: `Bearer ${reviewerToken}` },
    });
    expect(reviewerWorkspaceResponse.status(), await reviewerWorkspaceResponse.text()).toBe(200);
    const reviewerWorkspace = await reviewerWorkspaceResponse.json() as {
      quizzes?: Array<{ id: string; status: string; reviewerId: string; questionSetRevision?: number }>;
    };
    expect(reviewerWorkspace.quizzes?.find((quiz) => quiz.id === quizIdHolder.value)).toMatchObject({
      id: quizIdHolder.value,
      status: 'SUBMITTED_FOR_REVIEW',
      reviewerId: reviewer.uid,
      questionSetRevision: 2,
    });
    const staleReviewerDecision = await request.post(`/v1/quizzes/${quizIdHolder.value}/review`, {
      headers: { Authorization: `Bearer ${reviewerToken}` },
      data: { decision: 'APPROVED', note: 'Must not approve a revision that was not reviewed.', expectedRevision: 1 },
    });
    expect(staleReviewerDecision.status(), await staleReviewerDecision.text()).toBe(409);
    expect((await staleReviewerDecision.json() as { error: { code: string } }).error.code)
      .toBe('QUESTION_SET_REVISION_CONFLICT');
    expect((await db.collection('quizzes').doc(quizIdHolder.value).get()).data()?.status)
      .toBe('SUBMITTED_FOR_REVIEW');

    // Reviewer: independently approve the corrected question set. Reload only
    // after the API confirms assignment, then wait for the async workspace data.
    await reviewerSession.page.reload();
    await navigate(reviewerSession.page, 'Review');
    await expect(reviewerSession.page.getByRole('button', { name: 'Assigned reviews (1)', exact: true }))
      .toBeVisible({ timeout: 20_000 });
    await expect(reviewerSession.page.getByRole('heading', { name: title })).toBeVisible({ timeout: 20_000 });
    await reviewerSession.page.getByRole('button', { name: /Approve question set/i }).click();
    await expect.poll(async () => (await db.collection('quizzes').doc(quizIdHolder.value).get()).data()?.status)
      .toBe('REGISTRATION_OPEN');

    const revokeReviewer = await request.patch(`/v1/admin/users/${reviewer.uid}/roles`, {
      headers: { Authorization: `Bearer ${masterAdminToken}` },
      data: { roles: [], reason: 'Reviewer assignment is no longer required.' },
    });
    expect(revokeReviewer.status(), await revokeReviewer.text()).toBe(200);
    await reviewerSession.page.reload();
    await signIn(reviewerSession.page, reviewer);
    if ((viewport.width ?? 1440) < 1280) {
      const navigation = reviewerSession.page.getByRole('navigation', { name: 'Mobile navigation' });
      await expect(navigation.getByRole('button', { name: 'Review challenges', exact: true })).toBeVisible({ timeout: 20_000 });
      await expect(navigation.getByRole('button', { name: 'Admin & governance', exact: true })).toHaveCount(0);
    } else {
      await reviewerSession.page.getByRole('button', { name: 'Open navigation menu' }).click();
      const navigation = reviewerSession.page.getByRole('navigation', { name: 'Workspace navigation' });
      await expect(navigation.getByRole('button', { name: 'Review challenges', exact: true })).toBeVisible({ timeout: 20_000 });
      await expect(navigation.getByRole('button', { name: 'Admin & governance', exact: true })).toHaveCount(0);
    }

    // Platform moderator remains available for result integrity and FairPlay, not publication approval.
    const moderatorSession = await openRolePage(browser, moderator, viewport);
    contexts.push(moderatorSession.context);
    await navigate(moderatorSession.page, 'Review');
    await expect(moderatorSession.page.getByRole('heading', { name: 'Quality & Integrity Workbench' })).toBeVisible();
    await moderatorSession.page.getByRole('button', { name: /Platform oversight \(/ }).click();
    // Participant: discover the public challenge and register through the UI.
    const participantSession = await openRolePage(browser, participant, viewport);
    contexts.push(participantSession.context);
    if ((viewport.width ?? 1440) < 1280) {
      const mobileNavigation = participantSession.page.getByRole('navigation', { name: 'Mobile navigation' });
      if (!(await mobileNavigation.isVisible())) {
        await participantSession.page.getByRole('button', { name: 'Open navigation menu' }).click();
      }
      await expect(mobileNavigation.getByRole('button', { name: 'Review challenges' })).toHaveCount(0);
      await expect(mobileNavigation.getByRole('button', { name: 'Admin & governance' })).toHaveCount(0);
    } else {
      await participantSession.page.getByRole('button', { name: 'Open navigation menu' }).click();
      const workspaceNavigation = participantSession.page.getByRole('navigation', { name: 'Workspace navigation' });
      await expect(workspaceNavigation.getByRole('button', { name: 'Review challenges' })).toHaveCount(0);
      await expect(workspaceNavigation.getByRole('button', { name: 'Admin & governance' })).toHaveCount(0);
    }
    await navigate(participantSession.page, 'Discover');
    await participantSession.page.getByLabel('Search challenges').fill(title);
    await openDiscoveredChallenge(participantSession.page, title);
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
    // The challenge details page loads its quiz snapshot through the trusted
    // API on navigation; a direct emulator mutation does not push a live
    // update into the already-open page. Reload to observe the LIVE state.
    await participantSession.page.reload();
    await expect(participantSession.page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(participantSession.page.getByRole('button', { name: 'Start live challenge', exact: true })).toBeVisible();
    await participantSession.page.getByRole('button', { name: 'Start live challenge', exact: true }).click();
    // The details-page action opens the live-arena entry gate. The participant
    // explicitly confirms there before the trusted API creates/resumes an attempt.
    await expect(participantSession.page.getByTestId('trusted-live-arena-start-gate')).toBeVisible();
    await participantSession.page.getByRole('button', { name: 'Start challenge', exact: true }).click();
    // Entry loads the first server-timed question directly; the "Get ready." transition
    // is shown only between questions after an answer has been submitted.
    // The trusted API deliberately shuffles the question order per attempt.
    // Either fixture question can therefore be first; assert the rendered
    // question is one of the approved questions instead of assuming an order.
    await expect(participantSession.page.getByRole('heading', {
      name: /Which option is the updated verified answer for this role acceptance journey\?|Which question verifies automatic timeout handling\?/,
    })).toBeVisible({ timeout: 20_000 });
    const activeAttempt = await db.collection('quiz_attempts')
      .where('quizId', '==', quizIdHolder.value).where('userId', '==', participant.uid).get();
    expect(activeAttempt.size).toBe(1);
    const activeAttemptId = activeAttempt.docs[0].id;
    const originalQuestionStartedAtMs = activeAttempt.docs[0].data().questionStartedAtMs;
    const firstQuestionHeading = participantSession.page.getByRole('heading', {
      name: /Which option is the updated verified answer for this role acceptance journey\?|Which question verifies automatic timeout handling\?/,
    });
    await participantSession.page.reload();
    await expect(participantSession.page.getByTestId('trusted-live-arena-start-gate')).toBeVisible({ timeout: 20_000 });
    await participantSession.page.getByRole('button', { name: 'Start challenge', exact: true }).click();
    await expect(firstQuestionHeading).toBeVisible({ timeout: 20_000 });
    const resumedAttempt = await db.collection('quiz_attempts').doc(activeAttemptId).get();
    expect(resumedAttempt.data()?.questionStartedAtMs).toBe(originalQuestionStartedAtMs);
    expect(resumedAttempt.data()?.currentQuestionIndex).toBe(0);
    const firstQuestionPrompt = await firstQuestionHeading.innerText();
    // Browser-back navigation must ask before leaving the active timed attempt.
    await participantSession.page.evaluate(() => window.history.back());
    const exitDialog = participantSession.page.getByRole('dialog', { name: 'Leave this challenge?' });
    const continueChallenge = participantSession.page.getByRole('button', { name: 'Continue challenge', exact: true });
    const leaveChallenge = participantSession.page.getByRole('button', { name: 'Leave challenge', exact: true });
    await expect(exitDialog).toBeVisible();
    await expect(continueChallenge).toBeFocused();
    await participantSession.page.keyboard.press('Tab');
    await expect(leaveChallenge).toBeFocused();
    await participantSession.page.keyboard.press('Shift+Tab');
    await expect(continueChallenge).toBeFocused();
    await participantSession.page.keyboard.press('Escape');
    await expect(exitDialog).toBeHidden();
    await participantSession.page.evaluate(() => window.history.back());
    await expect(exitDialog).toBeVisible();
    await leaveChallenge.click();
    await expect(participantSession.page.getByRole('button', { name: 'Start live challenge', exact: true })).toBeVisible({ timeout: 15_000 });
    await participantSession.page.getByRole('button', { name: 'Start live challenge', exact: true }).click();
    await expect(participantSession.page.getByTestId('trusted-live-arena-start-gate')).toBeVisible();
    await participantSession.page.getByRole('button', { name: 'Start challenge', exact: true }).click();
    await expect(firstQuestionHeading).toBeVisible({ timeout: 20_000 });
    const afterExitResume = await db.collection('quiz_attempts').doc(activeAttemptId).get();
    expect(afterExitResume.data()?.questionStartedAtMs).toBe(originalQuestionStartedAtMs);
    // The trusted API randomizes question order. Answer the first question
    // correctly, whichever fixture appears first, then let the other question
    // time out. This preserves both scoring and timeout coverage without
    // spending the competition's fixed overall time window waiting for a
    // randomly ordered first-question timeout.
    const firstQuestionIsTimeoutFixture = firstQuestionPrompt.includes('automatic timeout');
    const firstQuestionCorrectOption = firstQuestionIsTimeoutFixture ? 'Option C' : 'Option B';
    const answeredQuestionId = firstQuestionIsTimeoutFixture
      ? `role_timeout_question_${suffix}`
      : `role_question_${suffix}`;
    const firstQuestionCorrectOptionIndex = firstQuestionIsTimeoutFixture ? 2 : 1;
    const correctAnswerButton = participantSession.page.getByRole('button', { name: firstQuestionCorrectOption, exact: true });
    await expect(correctAnswerButton).toHaveAccessibleName(firstQuestionCorrectOption);
    // Force a real transport failure while the answer is being submitted.
    // The server timer must continue, and reconnect must restore the same
    // unanswered question rather than advancing or resetting the timer.
    await participantSession.page.context().setOffline(true);
    await expect(participantSession.page.getByText(/Your device is offline/i)).toBeVisible();
    await correctAnswerButton.click();
    await expect(participantSession.page.getByRole('heading', { name: 'Unable to continue' })).toBeVisible({ timeout: 15_000 });
    await participantSession.page.context().setOffline(false);
    await expect(correctAnswerButton).toBeEnabled({ timeout: 15_000 });
    await expect(firstQuestionHeading).toBeVisible();
    await correctAnswerButton.click();

    // Record the three authenticated focus-loss signals while the second
    // question is active. Doing this before the first answer would consume
    // its server-authoritative timer while the test performs API setup.
    const participantToken = await signInForApi(participant);
    for (let index = 0; index < 3; index += 1) {
      const focusLoss = await request.post(`/v1/attempts/${activeAttemptId}/focus-loss`, {
        headers: { Authorization: `Bearer ${participantToken}` },
      });
      expect(focusLoss.status(), await focusLoss.text()).toBe(204);
    }

    // The second question has a hard 30-second server timer. On slower tablet
    // runs it can time out before Playwright paints its heading, so assert the
    // durable timeout record after the arena reaches its completed state.
    await expect(participantSession.page.getByRole('heading', {
      name: 'You have completed the challenge.',
    })).toBeVisible({ timeout: 40_000 });

    const attempts = await db.collection('quiz_attempts')
      .where('quizId', '==', quizIdHolder.value).where('userId', '==', participant.uid).get();
    expect(attempts.size).toBe(1);
    const attemptId = attempts.docs[0].id;
    const savedAnswers = await db.collection('quiz_answers').where('attemptId', '==', attemptId).get();
    expect(savedAnswers.size).toBe(2);
    expect(savedAnswers.docs.some((doc) => doc.data().questionId === answeredQuestionId && doc.data().selectedOptionIndex === firstQuestionCorrectOptionIndex && doc.data().timedOut === false)).toBe(true);
    expect(savedAnswers.docs.some((doc) => doc.data().selectedOptionIndex === -1 && doc.data().timedOut === true)).toBe(true);
    const savedResult = await db.collection('quiz_results').doc(attemptId).get();
    expect(savedResult.exists).toBe(true);
    expect(savedResult.data()?.score).toBe(10);
    expect(savedResult.data()?.completionStatus).toBe('UNDER_REVIEW');

    // Moderator: close the competition, verify the submitted result and publish.
    await navigate(moderatorSession.page, 'Discover');
    await moderatorSession.page.getByLabel('Search challenges').fill(title);
    await openDiscoveredChallenge(moderatorSession.page, title);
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
    await openDiscoveredChallenge(participantSession.page, title);
    await navigate(participantSession.page, 'Rankings');
    await expect(participantSession.page.getByRole('heading', { name: 'Your challenge result', exact: true })).toBeVisible();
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
    await participantSession.page.getByRole('button', { name: 'View verified results', exact: true }).click();
    await expect(participantSession.page.getByRole('heading', { name: 'Final standings', exact: true })).toBeVisible();
    await expect(participantSession.page.getByRole('region', { name: 'Your challenge placement' })).toBeVisible();

    // Administrator: exercise the participant preview through the actual browser UI.
    const adminPreviewSession = await openRolePage(browser, masterAdmin, viewport);
    contexts.push(adminPreviewSession.context);
    // The sign-out control appears as soon as Firebase Auth resolves, before
    // the forced ID-token refresh and trusted profile request have hydrated
    // privileged claims. Wait for the admin-only navigation entry before
    // entering discovery so the preview controls are not checked too early.
    const adminOpenMenu = adminPreviewSession.page.getByRole('button', { name: 'Open navigation menu' });
    if (await adminOpenMenu.isVisible()) await adminOpenMenu.click();
    const adminNavigation = adminPreviewSession.page.getByRole('navigation', {
      name: (viewport.width ?? 1440) < 1280 ? 'Mobile navigation' : 'Workspace navigation',
    });
    await expect(adminNavigation.getByRole('button', { name: 'Admin & governance', exact: true }))
      .toBeVisible({ timeout: 20_000 });
    await adminPreviewSession.page.getByRole('button', { name: 'Close navigation menu' }).click();
    await navigate(adminPreviewSession.page, 'Discover');
    await adminPreviewSession.page.getByLabel('Search challenges').fill(title);
    await openDiscoveredChallenge(adminPreviewSession.page, title);
    await expect(adminPreviewSession.page.getByRole('button', { name: 'Preview as participant', exact: true })).toBeVisible();
    const adminProfileRef = db.collection('users').doc(masterAdmin.uid);
    const adminProfileBefore = (await adminProfileRef.get()).data()!;
    const quizBeforePreview = (await db.collection('quizzes').doc(quizIdHolder.value).get()).data()!;
    const adminAuditBefore = await db.collection('audit_logs')
      .where('targetId', '==', quizIdHolder.value).where('actorId', '==', masterAdmin.uid).get();

    await adminPreviewSession.page.getByRole('button', { name: 'Preview as participant', exact: true }).click();
    await expect(adminPreviewSession.page.getByTestId('trusted-live-arena-start-gate')).toBeVisible();
    await expect(adminPreviewSession.page.getByRole('heading', { name: 'Ready to preview?' })).toBeVisible();
    await adminPreviewSession.page.getByRole('button', { name: 'Start preview', exact: true }).click();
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
    // The arena intentionally guards browser-back with an explicit exit
    // confirmation. Confirm the exit instead of treating the still-visible
    // preview heading as proof that navigation has completed.
    await expect(adminPreviewSession.page.getByRole('dialog', { name: 'Leave this challenge?' })).toBeVisible();
    await adminPreviewSession.page.getByRole('button', { name: 'Leave challenge', exact: true }).click();
));
    await expect(adminPreviewSession.page.getByRole('dialog', { name: 'Leave this challenge?' })).toHaveCount(0);
    // Browser history can restore the details page from BFCache with its
    // pre-preview React snapshot. Reload the returned details route so the
    // trusted admin profile and challenge actions are rehydrated before the
    // second independent preview session is started.
    await adminPreviewSession.page.reload();
    await expect(adminPreviewSession.page.getByRole('heading', { name: title })).toBeVisible();
    // A public challenge heading can render before the persisted Firebase
    // session has refreshed its trusted claims and profile. Reconfirm the
    // admin-only navigation gate after reload before asserting challenge actions.
    const rehydratedAdminMenu = adminPreviewSession.page.getByRole('button', { name: 'Open navigation menu' });
    if (await rehydratedAdminMenu.isVisible()) await rehydratedAdminMenu.click();
    const rehydratedAdminNavigation = adminPreviewSession.page.getByRole('navigation', {
      name: (viewport.width ?? 1440) < 1280 ? 'Mobile navigation' : 'Workspace navigation',
    });
    // A public details heading can render while Firebase Auth/profile hydration
    // is still in flight. Confirm the restored session is authenticated before
    // diagnosing the privileged navigation entry.
    const rehydratedSignOut = (viewport.width ?? 1440) < 1280
      ? rehydratedAdminNavigation.getByRole('button', { name: 'Sign out', exact: true })
      : adminPreviewSession.page.getByRole('button', { name: 'Sign out', exact: true });
    await expect(rehydratedSignOut).toBeVisible({ timeout: 30_000 });
    await expect(rehydratedAdminNavigation.getByRole('button', { name: 'Admin & governance', exact: true }))
      .toBeVisible({ timeout: 20_000 });
    const closeRehydratedAdminMenu = adminPreviewSession.page.getByRole('button', { name: 'Close navigation menu' });
    if (await closeRehydratedAdminMenu.isVisible()) await closeRehydratedAdminMenu.click();
    // The details route is public and can render before the authenticated
    // profile finishes hydrating. The admin navigation assertion above proves
    // that trusted role hydration has completed before this action is checked.
    const rehydratedPreviewButton = adminPreviewSession.page.getByRole('button', {
      name: 'Preview as participant',
      exact: true,
    });
    await expect(rehydratedPreviewButton).toBeVisible({ timeout: 20_000 });
    await rehydratedPreviewButton.click();
    // Every independent preview starts behind the same explicit consent gate.
    await expect(adminPreviewSession.page.getByTestId('trusted-live-arena-start-gate')).toBeVisible();
    await adminPreviewSession.page.getByRole('button', { name: 'Start preview', exact: true }).click();
    await expect(adminPreviewSession.page.getByTestId('trusted-live-arena')).toBeVisible();
    await expect(adminPreviewSession.page.getByText(/ADMIN PREVIEW · NOT RANKED/)).toBeVisible();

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

    await db.collection('users').doc(participant.uid).update({ suspended: true });
    await participantSession.page.reload();
    await expect(participantSession.page.getByRole('heading', { name: 'Account access is restricted' })).toBeVisible({ timeout: 20_000 });
    await expect(participantSession.page.getByText('This account is currently suspended. Contact QUIZARE support for assistance.')).toBeVisible();
    await participantSession.page.getByRole('button', { name: 'Sign out', exact: true }).click();
    if ((viewport.width ?? 1440) < 1280) {
      await participantSession.page.getByRole('button', { name: 'Open navigation menu' }).click();
      await expect(participantSession.page.getByRole('navigation', { name: 'Mobile navigation' })
        .getByRole('button', { name: 'Sign in / Register', exact: true })).toBeVisible({ timeout: 20_000 });
    } else {
      await expect(participantSession.page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible({ timeout: 20_000 });
    }
    const suspendParticipant = await request.patch(`/v1/admin/users/${participant.uid}/suspension`, {
      headers: { Authorization: `Bearer ${masterAdminToken}` },
      data: { suspended: true, reason: 'Browser acceptance suspension lifecycle.' },
    });
    expect(suspendParticipant.status(), await suspendParticipant.text()).toBe(200);
    await openAuth(participantSession.page);
    await participantSession.page.getByLabel('Email Address').fill(participant.email);
    await participantSession.page.getByLabel('Password').fill(participant.password);
    await participantSession.page.getByRole('button', { name: 'Sign in with Email' }).click();
    await expect(participantSession.page.getByText(
      'This account is currently suspended or disabled. Contact QUIZARE support for assistance.'
    )).toBeVisible();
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
    await db.collection('categories').doc(categoryId).delete().catch(() => {});
    await Promise.all(actors.map(async (actor) => {
      await db.collection('users').doc(actor.uid).delete().catch(() => {});
      await db.collection('role_assignments').doc(actor.uid).delete().catch(() => {});
      const actorAudit = await db.collection('audit_logs').where('targetId', '==', actor.uid).get();
      await Promise.all(actorAudit.docs.map((doc) => doc.ref.delete()));
      await db.collection('account_security_states').doc(actor.uid).delete().catch(() => {});
      const securityOperations = await db.collection('account_security_operations').where('uid', '==', actor.uid).get();
      await Promise.all(securityOperations.docs.map((doc) => doc.ref.delete()));
      await adminAuth.deleteUser(actor.uid).catch(() => {});
    }));
    await deleteApp(adminApp);
  }
});


test('participant result disputes and appeals retain attempt linkage in the browser', async ({
  browser,
}, testInfo) => {
  test.setTimeout(180_000);
  process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';

  const suffix = `phase5_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  const adminApp = initializeApp({ projectId: 'demo-quizare' }, `quizare-phase5-disputes-${suffix}`);
  const adminAuth = getAuth(adminApp);
  const db = getFirestore(adminApp);
  const actors: Actor[] = [];
  const contexts: BrowserContext[] = [];
  const createdDisputeIds: string[] = [];
  const quizId = `phase5_dispute_${suffix}`;
  const attemptId = `phase5_attempt_${suffix}`;
  const title = `Phase 5 Result Dispute ${suffix}`;
  const categoryId = `cat_phase5_${suffix}`;
  const viewport = testInfo.project.use.viewport ?? { width: 1440, height: 900 };
  const quizRef = db.collection('quizzes').doc(quizId);

  try {
    const creator = await createActor(adminAuth, db, suffix, 'Phase5Creator');
    const reviewer = await createActor(adminAuth, db, suffix, 'Phase5Reviewer');
    const moderator = await createActor(adminAuth, db, suffix, 'Phase5Moderator');
    const participant = await createActor(adminAuth, db, suffix, 'Phase5Participant');
    const independentAdmin = await createActor(adminAuth, db, suffix, 'Phase5IndependentAdmin');
    await adminAuth.setCustomUserClaims(independentAdmin.uid, { roles: ['ADMIN'], admin: true });
    await db.collection('role_assignments').doc(independentAdmin.uid).set({
      uid: independentAdmin.uid, roles: ['ADMIN'],
    });
    actors.push(creator, reviewer, moderator, participant, independentAdmin);

    const now = Date.now();
    await db.collection('categories').doc(categoryId).set({
      id: categoryId, name: 'Phase 5 acceptance', moderationStatus: 'APPROVED', isOfficial: false,
    });
    await quizRef.set({
      id: quizId,
      title,
      description: 'A finalized challenge fixture for the Phase 5 dispute and appeal browser journey.',
      categoryId,
      categoryName: 'Phase 5 acceptance',
      difficulty: 'INTERMEDIATE',
      visibility: 'PUBLIC',
      status: 'RESULTS_FINALIZED',
      challengeType: 'STANDARD',
      creatorId: creator.uid,
      reviewerId: reviewer.uid,
      moderatorId: moderator.uid,
      reviewerName: reviewer.displayName,
      moderatorName: moderator.displayName,
      reviewerApproved: true,
      moderatorApproved: true,
      startTimeMs: now - 3_600_000,
      registrationDeadlineMs: now - 7_200_000,
      completedAtMs: now - 60_000,
      finalizedAtMs: now - 30_000,
      questionTimerSeconds: 30,
      entryFeeMinor: 0,
      currency: 'NGN',
      prizeSplit: { firstPercent: 60, secondPercent: 30, thirdPercent: 10 },
      scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: 'FASTEST_TOTAL_TIME' },
      questionCount: 1,
      registeredCount: 60,
      resultReviewVersion: 1,
      questionSetRevision: 1,
      createdAtMs: now - 86_400_000,
      updatedAtMs: now,
    });
    await db.collection('quiz_registrations').doc(`reg_${quizId}_${participant.uid}`).set({
      id: `reg_${quizId}_${participant.uid}`,
      quizId,
      userId: participant.uid,
      paymentStatus: 'FREE_CONFIRMED',
      status: 'CONFIRMED',
      registeredAtMs: now - 86_400_000,
    });
    await db.collection('quiz_attempts').doc(attemptId).set({
      id: attemptId,
      quizId,
      userId: participant.uid,
      status: 'VERIFIED',
      score: 10,
      correctCount: 1,
      totalQuestions: 1,
      submittedAtMs: now - 120_000,
      completedAtMs: now - 120_000,
      finalized: true,
    });
    await db.collection('quiz_results').doc(attemptId).set({
      id: attemptId,
      attemptId,
      quizId,
      userId: participant.uid,
      userName: participant.displayName,
      handle: `phase5_participant_${suffix}`,
      score: 10,
      rank: 51,
      completionStatus: 'VERIFIED',
      finalized: true,
      correctCount: 1,
      totalQuestions: 1,
      completedAtMs: now - 120_000,
    });
    const leaderboardRef = db.collection('leaderboards').doc(quizId);
    await leaderboardRef.set({
      quizId,
      status: 'FINALIZED',
      participantCount: 60,
      prizePoolMinor: 0,
      currency: 'NGN',
      finalizedAt: new Date(now - 30_000),
    });
    const leaderboardBatch = db.batch();
    for (let rank = 1; rank <= 60; rank += 1) {
      const isParticipant = rank === 51;
      const entryAttemptId = isParticipant ? attemptId : `phase5_entry_${rank}_${suffix}`;
      leaderboardBatch.set(leaderboardRef.collection('entries').doc(entryAttemptId), {
        attemptId: entryAttemptId,
        userId: isParticipant ? participant.uid : `phase5_user_${rank}_${suffix}`,
        userName: isParticipant ? participant.displayName : `Phase 5 Participant ${rank}`,
        handle: isParticipant ? `phase5_participant_${suffix}` : `phase5_user_${rank}_${suffix}`,
        score: 100 - rank,
        correctCount: isParticipant ? 1 : 0,
        totalQuestions: 1,
        rank,
        completionStatus: 'VERIFIED',
        completedAtMs: now - rank * 1000,
        prizeAmountMinor: 0,
      });
    }
    await leaderboardBatch.commit();

    const participantSession = await openRolePage(browser, participant, viewport);
    contexts.push(participantSession.context);
    await participantSession.page.goto(`/quizzes/${quizId}`);
    await expect(participantSession.page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await participantSession.page.getByRole('button', { name: 'View verified results', exact: true }).click();
    await expect(participantSession.page.getByRole('heading', { name: 'Final standings', exact: true })).toBeVisible();
    const ownPlacement = participantSession.page.getByRole('region', { name: 'Your challenge placement' });
    await expect(ownPlacement).toBeVisible();
    await expect(ownPlacement.getByText('#51', { exact: true })).toBeVisible();
    await expect(participantSession.page.getByRole('button', { name: 'Load more participants', exact: true })).toBeVisible();
    await participantSession.page.getByRole('button', { name: 'Load more participants', exact: true }).click();
    await expect(participantSession.page.getByText('#60', { exact: true })).toBeVisible();

    const disputeReason = `The published result for attempt ${attemptId} does not reflect the submitted answer evidence.`;
    await participantSession.page.locator('select').first().selectOption('RESULT');
    await participantSession.page.getByPlaceholder(/Explain what you are disputing/).fill(disputeReason);
    await participantSession.page.getByRole('button', { name: 'Submit dispute', exact: true }).click();
    await expect(participantSession.page.getByText('Your dispute has been recorded for independent review.')).toBeVisible();
    await expect.poll(async () => (await db.collection('reward_disputes')
      .where('quizId', '==', quizId).where('submittedBy', '==', participant.uid).get()).size).toBe(1);
    const originalDisputeSnapshot = await db.collection('reward_disputes')
      .where('quizId', '==', quizId).where('submittedBy', '==', participant.uid).get();
    const originalDispute = originalDisputeSnapshot.docs[0];
    createdDisputeIds.push(originalDispute.id);
    expect(originalDispute.data().attemptId).toBe(attemptId);

    const adminSession = await openRolePage(browser, independentAdmin, viewport);
    contexts.push(adminSession.context);
    await navigate(adminSession.page, 'Admin & governance');
    await adminSession.page.getByRole('button', { name: /Disputes & appeals/ }).click();
    const disputeArticle = adminSession.page.locator('article').filter({ hasText: disputeReason });
    await expect(disputeArticle).toHaveCount(1);
    await disputeArticle.getByPlaceholder('Independent decision rationale (minimum 12 characters)')
      .fill('Reviewed the original attempt and published result evidence independently.');
    adminSession.page.once('dialog', (dialog) => dialog.accept());
    await disputeArticle.getByRole('button', { name: 'UPHELD', exact: true }).click();
    await expect.poll(async () => (await db.collection('reward_disputes').doc(originalDispute.id).get()).data()?.status)
      .toBe('DECIDED');

    await participantSession.page.goto(`/quizzes/${quizId}`);
    await expect(participantSession.page.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await participantSession.page.getByRole('button', { name: 'View verified results', exact: true }).click();
    await expect(participantSession.page.getByText('UPHELD', { exact: true })).toBeVisible();
    const appealReason = 'I am appealing because the original answer evidence was not fully considered.';
    await participantSession.page.getByPlaceholder(/Explain why you are appealing this decision/).fill(appealReason);
    await participantSession.page.getByRole('button', { name: 'Appeal this decision', exact: true }).click();
    await expect(participantSession.page.getByText('Your appeal has been submitted for independent review.')).toBeVisible();
    await expect.poll(async () => (await db.collection('reward_disputes')
      .where('quizId', '==', quizId).where('submittedBy', '==', participant.uid).get()).size).toBe(2);
    const finalDisputes = await db.collection('reward_disputes')
      .where('quizId', '==', quizId).where('submittedBy', '==', participant.uid).get();
    const appealDispute = finalDisputes.docs.find((doc) => doc.data().appealOf === originalDispute.id);
    expect(appealDispute).toBeTruthy();
    expect(appealDispute?.data().attemptId).toBe(attemptId);
    if (appealDispute) createdDisputeIds.push(appealDispute.id);
  } finally {
    await Promise.all(contexts.map((context) => context.close().catch(() => {})));
    const disputes = await db.collection('reward_disputes').where('quizId', '==', quizId).get();
    for (const dispute of disputes.docs) {
      const decisions = await dispute.ref.collection('decisions').get();
      await Promise.all(decisions.docs.map((doc) => doc.ref.delete()));
      await dispute.ref.delete();
    }
    for (const disputeId of createdDisputeIds) {
      const audit = await db.collection('audit_logs').where('targetId', '==', disputeId).get();
      await Promise.all(audit.docs.map((doc) => doc.ref.delete()));
    }
    for (const collectionName of ['quiz_registrations', 'quiz_attempts', 'quiz_results', 'audit_logs']) {
      const snapshot = await db.collection(collectionName).where('quizId', '==', quizId).get();
      await Promise.all(snapshot.docs.map((doc) => doc.ref.delete()));
    }
    const leaderboardEntries = await db.collection('leaderboards').doc(quizId).collection('entries').get();
    await Promise.all(leaderboardEntries.docs.map((doc) => doc.ref.delete()));
    await db.collection('leaderboards').doc(quizId).delete().catch(() => {});
    const quizAudit = await db.collection('audit_logs').where('targetId', '==', quizId).get();
    await Promise.all(quizAudit.docs.map((doc) => doc.ref.delete()));
    await quizRef.delete().catch(() => {});
    await db.collection('categories').doc(categoryId).delete().catch(() => {});
    await Promise.all(actors.map(async (actor) => {
      await db.collection('users').doc(actor.uid).delete().catch(() => {});
      await db.collection('role_assignments').doc(actor.uid).delete().catch(() => {});
      const actorAudit = await db.collection('audit_logs').where('actorId', '==', actor.uid).get();
      await Promise.all(actorAudit.docs.map((doc) => doc.ref.delete()));
      await db.collection('account_security_states').doc(actor.uid).delete().catch(() => {});
      const securityOperations = await db.collection('account_security_operations').where('uid', '==', actor.uid).get();
      await Promise.all(securityOperations.docs.map((doc) => doc.ref.delete()));
      await adminAuth.deleteUser(actor.uid).catch(() => {});
    }));
    await deleteApp(adminApp);
  }
});
