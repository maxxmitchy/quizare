import { expect, test } from '@playwright/test';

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
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `creator-${suffix}@quizare.test`;
  const password = 'Quizare-E2E-Password-2026!';

  const signup = await request.post(
    `${authEmulator}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=${apiKey}`,
    { data: { email, password, returnSecureToken: true } },
  );
  expect(signup.ok(), 'Firebase Auth emulator should create the test account').toBeTruthy();
  const account = await signup.json() as { localId: string; idToken: string };

  const verified = await request.post(
    `${authEmulator}/identitytoolkit.googleapis.com/v1/accounts:update?key=${apiKey}`,
    { data: { idToken: account.idToken, emailVerified: true, returnSecureToken: true } },
  );
  expect(verified.ok(), 'Firebase Auth emulator should verify the test account').toBeTruthy();

  await page.goto('/');
  if ((page.viewportSize()?.width ?? 1440) < 768) {
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    await page.getByRole('button', { name: 'Sign in / Register' }).click();
  } else {
    await page.getByRole('button', { name: 'Sign in' }).click();
  }
  await page.getByLabel('Email Address').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in with Email' }).click();
  if ((page.viewportSize()?.width ?? 1440) < 768) {
    await page.getByRole('button', { name: 'Open navigation menu' }).click();
    const mobileNavigation = page.getByRole('navigation', { name: 'Mobile navigation' });
    // Sign out is rendered only after the auth listener has hydrated the signed-in user.
    await expect(mobileNavigation.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await mobileNavigation.getByRole('button', { name: 'Create', exact: true }).click();
  } else {
    // Wait for the authenticated navbar state, not just the Firebase sign-in request.
    await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Create', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Create', exact: true }).click();
  }

  const stepsNavigation = page.getByRole('navigation', { name: 'Challenge creation steps' });
  const competitionStep = stepsNavigation.getByRole('button', { name: /^Competition/ });
  await expect(competitionStep).toBeDisabled();
  await page.getByLabel('Challenge title').fill('Creator Studio 100 Question QA');
  await page.getByLabel('Description and scope').fill('A browser-driven quality assurance challenge for validating large question imports and responsive editing.');
  await page.getByRole('button', { name: 'Continue to competition' }).click();
  await expect(page.getByRole('heading', { name: 'Set the competition rules.' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Questions Build the quiz/ })).toBeDisabled();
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

  await page.getByRole('button', { name: /Which statement is correct for imported question 1/ }).click();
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

  // A validation summary entry should take the creator directly to the invalid question.
  await page.getByRole('button', { name: 'Continue to rewards' }).click();
  const validationLink = page.getByRole('button', { name: /Questions: item 1/ });
  await expect(validationLink).toBeVisible();
  await validationLink.click();
  await expect(page.getByLabel('Question prompt')).toBeVisible();
});
