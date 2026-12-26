import { expect, test } from '@playwright/test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const authEmulator = 'http://127.0.0.1:9099';
const apiKey = 'demo-api-key';

function makeQuestionCsv(count: number): string {
  const headers = [
    'prompt', 'option_a', 'option_b', 'option_c', 'option_d', 'option_e', 'option_f',
    'correct_option', 'explanation', 'source_reference', 'difficulty', 'topic_tag', 'timer_seconds',
  ];
  const rows = Array.from({ length: count }, (_, index) => [
    `"Which statement is correct for imported question ${index + 1}?"`,
    `Option A ${index + 1}`, `Option B ${index + 1}`, `Option C ${index + 1}`, `Option D ${index + 1}`,
    '', '', 'B', `"Option B is correct for question ${index + 1}."`,
    `"QA reference ${index + 1}"`, 'INTERMEDIATE', 'QA import', index % 5 === 0 ? '6' : '',
  ]);
  return [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
}

test('Creator Studio keeps a 100-question import compact and usable', async ({ page, request }) => {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`.replace(/[^a-zA-Z0-9_-]/g, '_');
  const email = `creator-${suffix}@quizare.test`;
  const password = 'Quizare-E2E-Password-2026!';

  const signup = await request.post(
    `${authEmulator}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=${apiKey}`,
    { data: { email, password, returnSecureToken: true } },
  );
  expect(signup.ok(), 'Firebase Auth emulator should create the test account').toBeTruthy();
  const account = await signup.json() as { localId: string; idToken: string };

  // The Identity Toolkit accounts:update endpoint does not administratively set
  // emailVerified. Use the Admin SDK against the Auth Emulator for test setup.
  process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
  process.env.METADATA_SERVER_DETECTION = 'none';
  const adminApp = initializeApp({ projectId: 'demo-quizare' }, `quizare-e2e-auth-${suffix}`);
  const adminAuth = getAuth(adminApp);
  const db = getFirestore(adminApp);

  try {
    const verifiedAccount = await adminAuth.updateUser(account.localId, { emailVerified: true });
    await db.collection('users').doc(account.localId).set({
      uid: account.localId,
      displayName: 'Creator Workspace E2E',
      handle: `creator_${suffix.replace(/[^a-zA-Z0-9_]/g, '').slice(-20)}`,
      bio: '',
      phoneNumber: '+2348012345678',
      quizzesPlayed: 0,
      quizzesWon: 0,
      suspended: false,
    });
    expect(
      verifiedAccount.emailVerified,
      'Auth Emulator Admin SDK must confirm the test account is verified before browser sign-in',
    ).toBe(true);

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

    const isMobile = (page.viewportSize()?.width ?? 1440) < 1280;
    let mobileNavigation = page.getByRole('navigation', { name: 'Mobile navigation' });
    if (isMobile) {
      await page.getByRole('button', { name: 'Open navigation menu' }).click();
      // The mobile menu is the authenticated-state signal at narrow viewports.
      await expect(mobileNavigation.getByRole('button', { name: 'Sign out' })).toBeVisible({ timeout: 20_000 });
      await mobileNavigation.getByRole('button', { name: /Create a challenge/ }).click();
    } else {
      // Wait for the auth listener and profile hydration, which may outlast the sign-in request.
      await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible({ timeout: 20_000 });
      await page.getByRole('button', { name: 'Open navigation menu' }).click();
      const workspaceNavigation = page.getByRole('navigation', { name: 'Workspace navigation' });
      const createAction = workspaceNavigation.getByRole('button', { name: /Create a challenge/ });
      await expect(createAction).toBeVisible({ timeout: 20_000 });
      await createAction.click();
    }

    // The Auth emulator marks the account verified through REST before browser sign-in.
    // Firebase's client User can still have a cached emailVerified=false until reload().
    const accountDialog = page.getByRole('dialog', { name: 'Account & Session' });
    if (await accountDialog.isVisible().catch(() => false)) {
      const refreshVerification = accountDialog.getByRole('button', { name: "I've verified — refresh" });
      if (await refreshVerification.isVisible().catch(() => false)) {
        await refreshVerification.click();
        await expect(accountDialog).toBeHidden();
      } else {
        await accountDialog.getByRole('button', { name: 'Close account modal' }).click();
      }
    }

    // Refreshing verification may route to the dashboard; enter Creator Studio from there.
    const stepsNavigation = page.getByRole('navigation', { name: 'Challenge creation steps' });
    if (!(await stepsNavigation.isVisible().catch(() => false))) {
      if (isMobile) {
        await page.getByRole('button', { name: 'Open navigation menu' }).click();
        mobileNavigation = page.getByRole('navigation', { name: 'Mobile navigation' });
        await mobileNavigation.getByRole('button', { name: /Create a challenge/ }).click();
      } else {
        await page.getByRole('button', { name: 'Open navigation menu' }).click();
        await page.getByRole('navigation', { name: 'Workspace navigation' }).getByRole('button', { name: /Create a challenge/ }).click();
      }
    }
    const competitionStep = stepsNavigation.getByRole('button', { name: /^Format/ });
    await expect(competitionStep).toBeDisabled();
    await page.getByLabel('Challenge title').fill('Creator Studio 100 Question QA');
    await page.getByLabel('Description and scope').fill('A browser-driven quality assurance challenge for validating large question imports and responsive editing.');
    await page.getByRole('button', { name: 'Continue to format' }).click();
    await expect(page.getByRole('heading', { name: 'Set the challenge format.' })).toBeVisible();
    await expect(competitionStep).toHaveAttribute('aria-current', 'step');
    // Step subtitles are intentionally hidden below desktop; the step title remains its accessible name.
    await expect(stepsNavigation.getByRole('button', { name: /^Questions/ })).toBeDisabled();
    await page.getByRole('button', { name: 'Continue to questions' }).click();
    await expect(page.getByRole('heading', { name: 'Build a great question set.' })).toBeVisible();

    await page.getByLabel('Upload question CSV').setInputFiles({
      name: 'creator-studio-100-questions.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(makeQuestionCsv(100)),
    });

    await expect(page.getByText('100 imported', { exact: true })).toBeVisible();
    await expect(page.getByText('100 questions added', { exact: true })).toBeVisible();
    await expect(page.getByText('Which statement is correct for imported question 100?', { exact: true })).toBeVisible();

    const collapsedEditor = await page.evaluate(() => ({
      horizontalOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      questionEditors: document.querySelectorAll('textarea').length,
    }));
    expect(collapsedEditor.horizontalOverflow, 'question editor should not widen the viewport').toBeLessThanOrEqual(1);
    expect(collapsedEditor.questionEditors, '100 imported questions should not render 100 expanded editors').toBe(0);

    await page.getByLabel('Find a question').fill('question 100');
    await expect(page.getByText('Showing 1 of 100')).toBeVisible();
    await expect(page.getByRole('button', { name: /Which statement is correct for imported question 100/ })).toBeVisible();
    await page.getByLabel('Find a question').clear();

    await page.getByRole('button', { name: /Which statement is correct for imported question 1\?/ }).first().click();
    await expect(page.getByLabel('Question prompt')).toBeVisible();
    await expect(page.getByLabel('Timer').first()).toHaveValue('6');

    // Re-importing an already-present prompt must fail atomically rather than append a duplicate.
    await page.getByLabel('Upload question CSV').setInputFiles({
      name: 'duplicate-question.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(makeQuestionCsv(1)),
    });
    await expect(page.getByText(/already exist in this quiz/)).toBeVisible();
    await expect(page.getByText('100 questions added', { exact: true })).toBeVisible();

    // Make the first question invalid so the validation summary has an item to link to.
    await page.getByLabel('Question prompt').fill('');

    // A validation summary entry should take the creator directly to the invalid question.
    await page.getByRole('button', { name: 'Continue to rewards' }).click();
    const validationLink = page.getByRole('button', { name: /Questions: item 1/ });
    await expect(validationLink).toBeVisible();
    await validationLink.click();
    await expect(page.getByLabel('Question prompt')).toBeVisible();
  } finally {
    await db.collection('users').doc(account.localId).delete().catch(() => {});
    await adminAuth.deleteUser(account.localId).catch(() => {});
    await deleteApp(adminApp).catch(() => {});
  }
});
