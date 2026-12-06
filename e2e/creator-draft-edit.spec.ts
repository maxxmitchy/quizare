import { expect, test, type Page } from '@playwright/test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const authEmulator = 'http://127.0.0.1:9099';
const apiKey = 'demo-api-key';

async function enterCreatorStudio(page: Page): Promise<void> {
  const isMobile = (page.viewportSize()?.width ?? 1440) < 1280;
  if (isMobile) {
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    const mobileNavigation = page.getByRole('navigation', { name: 'Mobile navigation' });
    await expect(mobileNavigation.getByRole('button', { name: 'Sign out' })).toBeVisible({ timeout: 20_000 });
    await mobileNavigation.getByRole('button', { name: 'Contribute', exact: true }).click();
  } else {
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Workspaces', exact: true }).click();
    await page.getByRole('menu', { name: 'Specialist workspaces' })
      .getByRole('menuitem', { name: 'Contribute', exact: true }).click();
  }
  // Creator Studio can preserve the last selected tab in the URL. Enter the
  // actual Create tab before asserting the creation wizard is visible.
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'What knowledge will this challenge explore?' })).toBeVisible();
}

test('Creator Studio reopens, saves and reloads an existing question-set revision', async ({ page }) => {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `draft-editor-${suffix}@quizare.test`;
  const password = 'Quizare-E2E-Password-2026!';
  process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';

  const adminApp = initializeApp({ projectId: 'demo-quizare' }, `quizare-e2e-draft-${suffix}`);
  const adminAuth = getAuth(adminApp);
  const db = getFirestore(adminApp);
  const createdUids: string[] = [];
  const normalizedSuffix = suffix.replace(/[^a-zA-Z0-9_-]/g, '_');
  const quizId = `quiz_e2e_draft_${normalizedSuffix}`;
  const categoryId = `cat_e2e_draft_${normalizedSuffix}`;
  const quizRef = db.collection('quizzes').doc(quizId);

  try {
    const creator = await adminAuth.createUser({ email, password, emailVerified: true, displayName: 'Draft Editor E2E' });
    createdUids.push(creator.uid);
    await adminAuth.setCustomUserClaims(creator.uid, { roles: [], admin: false });
    await db.collection('billing_entitlements').doc(creator.uid).set({ status: 'ACTIVE', verificationStatus: 'VERIFIED', provider: 'PAYSTACK', planId: 'e2e-paid-plan', providerReference: `e2e-${creator.uid}`, expiresAtMs: Date.now() + 86_400_000 });
    await db.collection('users').doc(creator.uid).set({
      uid: creator.uid,
      displayName: 'Draft Editor E2E',
      handle: `draft_editor_${normalizedSuffix.slice(-16)}`,
      bio: '',
      phoneNumber: '+2348012345678',
      quizzesPlayed: 0,
      quizzesWon: 0,
      suspended: false,
    });

    // Seed two eligible members so the authenticated workspace has a realistic
    // independent-review/moderation directory while the creator edits a draft.
    for (const role of ['reviewer', 'moderator']) {
      const assigned = await adminAuth.createUser({
        email: `${role}-${suffix}@quizare.test`,
        password,
        emailVerified: true,
        displayName: `E2E ${role}`,
      });
      createdUids.push(assigned.uid);
      await adminAuth.setCustomUserClaims(assigned.uid, { roles: [], admin: false });
      await db.collection('users').doc(assigned.uid).set({
        uid: assigned.uid,
        displayName: `E2E ${role}`,
        handle: `${role}_${normalizedSuffix.slice(-16)}`,
        bio: '',
        phoneNumber: '+2348012345678',
        quizzesPlayed: 0,
        quizzesWon: 0,
        suspended: false,
      });
    }

    await db.collection('categories').doc(categoryId).set({
      id: categoryId,
      name: 'Draft Editor E2E',
      moderationStatus: 'APPROVED',
      isOfficial: false,
    });

    const questionId = `question_e2e_${normalizedSuffix}`;
    await quizRef.set({
      id: quizId,
      title: 'Saved Draft Editing E2E',
      description: 'A seeded saved draft for testing the real Creator Studio edit interface.',
      categoryId,
      categoryName: 'Draft Editor E2E',
      difficulty: 'INTERMEDIATE',
      visibility: 'PUBLIC',
      status: 'DRAFT',
      creatorId: creator.uid,
      creatorName: 'Draft Editor E2E',
      reviewerId: 'unused-reviewer',
      reviewerName: 'E2E reviewer',
      moderatorId: 'unused-moderator',
      moderatorName: 'E2E moderator',
      startTimeMs: Date.now() + 72 * 60 * 60 * 1000,
      registrationDeadlineMs: Date.now() + 48 * 60 * 60 * 1000,
      questionTimerSeconds: 8,
      entryFeeMinor: 0,
      currency: 'NGN',
      questionCount: 1,
      registeredCount: 0,
      prizeSplit: { firstPercent: 60, secondPercent: 30, thirdPercent: 10 },
      scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: 'FASTEST_TOTAL_TIME' },
      tags: ['e2e'],
      reviewerApproved: false,
      moderatorApproved: false,
      questionFlags: [],
      questionSetRevision: 1,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    });
    await quizRef.collection('questions').doc(questionId).set({
      id: questionId,
      quizId,
      prompt: 'Original saved draft question prompt?',
      options: ['Option A', 'Option B', 'Option C', 'Option D'],
      difficulty: 'INTERMEDIATE',
      orderIndex: 0,
      categoryTag: 'E2E',
      includeInPool: true,
    });
    await quizRef.collection('answer_keys').doc(questionId).set({
      questionId,
      quizId,
      correctOptionIndex: 1,
      explanation: 'The original protected answer explanation.',
      sourceReference: 'Draft editor E2E reference',
    });

    await page.goto('/');
    if ((page.viewportSize()?.width ?? 1440) < 1280) {
      await page.getByRole('button', { name: 'Open navigation menu' }).click();
      await page.getByRole('button', { name: 'Sign in / Register' }).click();
    } else {
      await page.getByRole('button', { name: 'Sign in' }).click();
    }
    await page.getByLabel('Email Address').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: 'Sign in with Email' }).click();

    await enterCreatorStudio(page);
    await page.getByRole('button', { name: /My challenges/ }).click();
    await expect(page.getByText('Saved Draft Editing E2E', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Edit questions' }).click();
    await expect(page.getByRole('heading', { name: 'Edit question set' })).toBeVisible();

    const originalQuestion = page.getByRole('button', { name: /Original saved draft question prompt/ });
    await expect(originalQuestion).toBeVisible();
    await originalQuestion.click();
    const prompt = page.getByLabel('Question prompt');
    await expect(prompt).toHaveValue('Original saved draft question prompt?');
    await prompt.fill('Updated saved draft question prompt for browser acceptance?');
    await page.getByRole('button', { name: 'Save question changes' }).click();

    await expect(page.getByText('Saved Draft Editing E2E', { exact: true })).toBeVisible();
    const savedQuestion = await quizRef.collection('questions').doc(questionId).get();
    const savedQuiz = await quizRef.get();
    expect(savedQuestion.data()?.prompt).toBe('Updated saved draft question prompt for browser acceptance?');
    expect(savedQuiz.data()?.questionSetRevision).toBe(2);

    // Reload the page, re-enter Creator Studio and verify the trusted workspace
    // hydrates the same saved revision from Firestore.
    await page.reload();
    await enterCreatorStudio(page);
    await page.getByRole('button', { name: /My challenges/ }).click();
    await page.getByRole('button', { name: 'Edit questions' }).click();
    const savedQuestionRow = page.getByRole('button', { name: /Updated saved draft question prompt/ });
    await expect(savedQuestionRow).toBeVisible();
    await savedQuestionRow.click();
    await expect(page.getByLabel('Question prompt')).toHaveValue('Updated saved draft question prompt for browser acceptance?');
  } finally {
    await quizRef.collection('questions').get().then((snapshot) => Promise.all(snapshot.docs.map((doc) => doc.ref.delete())));
    await quizRef.collection('answer_keys').get().then((snapshot) => Promise.all(snapshot.docs.map((doc) => doc.ref.delete())));
    await quizRef.delete().catch(() => {});
    await db.collection('categories').doc(categoryId).delete().catch(() => {});
    await Promise.all(createdUids.map(async (uid) => {
      await db.collection('users').doc(uid).delete().catch(() => {});
      await db.collection('billing_entitlements').doc(uid).delete().catch(() => {});
      await adminAuth.deleteUser(uid).catch(() => {});
    }));
    await deleteApp(adminApp);
  }
});
