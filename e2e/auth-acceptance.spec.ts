import { expect, test, type Locator, type Page } from "@playwright/test";

const authEmulator = "http://127.0.0.1:9099";
const projectId = "demo-quizare";
const apiKey = "demo-api-key";
const initialPassword = "Quizare-Auth-Acceptance-2026!";
const resetPassword = "Quizare-Reset-Acceptance-2026!";

type OobCode = { email: string; oobCode: string; oobLink: string; requestType: string };

async function openAuth(page: Page): Promise<void> {
  await page.goto("/");
  if ((page.viewportSize()?.width ?? 1440) < 1280) {
    await page.getByRole("button", { name: "Open navigation menu" }).click();
    await page.getByRole("navigation", { name: "Mobile navigation" })
      .getByRole("button", { name: "Sign in / Register" }).click();
  } else {
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
  }
  await expect(page.getByRole("dialog")).toBeVisible();
}

async function expectSignedIn(page: Page): Promise<void> {
  if ((page.viewportSize()?.width ?? 1440) < 1280) {
    const navigation = page.getByRole("navigation", { name: "Mobile navigation" });
    if (!(await navigation.isVisible())) await page.getByRole("button", { name: "Open navigation menu" }).click();
    await expect(navigation.getByRole("button", { name: "Sign out", exact: true })).toBeVisible({ timeout: 20_000 });
  } else {
    await expect(page.getByRole("button", { name: "Sign out", exact: true })).toBeVisible({ timeout: 20_000 });
  }
}

async function signOut(page: Page): Promise<void> {
  if ((page.viewportSize()?.width ?? 1440) < 1280) {
    const navigation = page.getByRole("navigation", { name: "Mobile navigation" });
    if (!(await navigation.isVisible())) await page.getByRole("button", { name: "Open navigation menu" }).click();
    await navigation.getByRole("button", { name: "Sign out", exact: true }).click();
    await expect(page.getByRole("button", { name: "Open navigation menu" })).toBeVisible();
    await page.getByRole("button", { name: "Open navigation menu" }).click();
    await expect(page.getByRole("navigation", { name: "Mobile navigation" })
      .getByRole("button", { name: "Sign in / Register" })).toBeVisible({ timeout: 20_000 });
  } else {
    await page.getByRole("button", { name: "Sign out", exact: true }).last().click();
    await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible({ timeout: 20_000 });
  }
}

async function lookupEmailVerified(page: Page, idToken: string): Promise<boolean> {
  const response = await page.request.post(
    `${authEmulator}/identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`,
    { data: { idToken } },
  );
  const payload = await response.json() as { users?: Array<{ emailVerified?: boolean }> };
  expect(response.ok(), JSON.stringify(payload)).toBeTruthy();
  return payload.users?.[0]?.emailVerified === true;
}

async function waitForOobCode(page: Page, email: string, requestType: string): Promise<OobCode> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const response = await page.request.get(`${authEmulator}/emulator/v1/projects/${projectId}/oobCodes`);
    const payload = await response.json() as { oobCodes?: OobCode[] };
    expect(response.ok(), JSON.stringify(payload)).toBeTruthy();
    const match = payload.oobCodes?.find((item) =>
      item.email.toLowerCase() === email.toLowerCase() && item.requestType === requestType
    );
    if (match) return match;
    await page.waitForTimeout(200);
  }
  throw new Error(`Timed out waiting for Firebase Auth emulator ${requestType} code for ${email}.`);
}

async function applyOobLink(page: Page, code: OobCode, newPassword?: string): Promise<void> {
  const actionUrl = new URL(code.oobLink);
  if (newPassword) actionUrl.searchParams.set("newPassword", newPassword);
  const response = await page.request.get(actionUrl.toString());
  const payload = await response.json() as { authEmulator?: { success?: string }; error?: unknown };
  expect(response.ok(), JSON.stringify(payload)).toBeTruthy();
  expect(payload.authEmulator?.success).toBeTruthy();
}

async function signInWithPassword(page: Page, email: string, password: string): Promise<void> {
  await openAuth(page);
  await page.getByLabel("Email Address").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in with Email" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expectSignedIn(page);
}

test("account dialog traps keyboard focus and restores its opener", async ({ page }) => {
  await page.goto("/");
  let returnFocus: Locator;
  if ((page.viewportSize()?.width ?? 1440) < 1280) {
    const menuButton = page.getByRole("button", { name: "Open navigation menu" });
    await menuButton.click();
    await page.getByRole("navigation", { name: "Mobile navigation" })
      .getByRole("button", { name: "Sign in / Register", exact: true }).click();
    returnFocus = menuButton;
  } else {
    returnFocus = page.getByRole("button", { name: "Sign in", exact: true });
    await returnFocus.click();
  }

  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const closeButton = dialog.getByRole("button", { name: "Close account modal" });
  await expect(closeButton).toBeFocused();

  const focusable = page.locator(
    '[role="dialog"] button:not([disabled]):visible, [role="dialog"] input:not([disabled]):visible, [role="dialog"] select:not([disabled]):visible, [role="dialog"] textarea:not([disabled]):visible, [role="dialog"] a[href]:visible, [role="dialog"] [tabindex]:not([tabindex="-1"]):visible'
  );
  await expect(focusable.last()).toBeVisible();
  await page.keyboard.press("Shift+Tab");
  await expect(focusable.last()).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(closeButton).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(returnFocus).toBeFocused();
});

test("email registration, verification gate, login and password recovery complete end to end", async ({ page, request }, testInfo) => {
  test.setTimeout(90_000);
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`.replace(/[^a-zA-Z0-9_-]/g, "_");
  const email = `auth-acceptance-${suffix}@quizare.test`;
  const displayName = `Auth Acceptance ${suffix}`;

  await openAuth(page);
  await page.getByRole("button", { name: "Register", exact: true }).click();
  await page.getByLabel("Full Name").fill(displayName);
  await page.getByLabel("Phone Number").fill("08012345678");
  await page.getByLabel("Email Address").fill(email);
  await page.getByLabel("Password").fill(initialPassword);
  await page.getByRole("button", { name: "Create Account" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expectSignedIn(page);

  await page.goto("/creator");
  await expect(page.getByRole("heading", { name: "Verify your email to continue" })).toBeVisible();

  // Registration must not silently grant access to verified-only workflows.
  const signInResponse = await page.request.post(
    `${authEmulator}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`,
    { data: { email, password: initialPassword, returnSecureToken: true } },
  );
  const credentials = await signInResponse.json() as { idToken: string; emailVerified: boolean };
  expect(signInResponse.ok(), JSON.stringify(credentials)).toBeTruthy();
  expect(await lookupEmailVerified(page, credentials.idToken)).toBe(false);
  const protectedAttempt = await request.post("/v1/quizzes", {
    headers: { Authorization: `Bearer ${credentials.idToken}` },
    data: {},
  });
  expect(protectedAttempt.status()).toBe(403);
  expect((await protectedAttempt.json()).error.code).toBe("EMAIL_VERIFICATION_REQUIRED");

  const verificationCode = await waitForOobCode(page, email, "VERIFY_EMAIL");
  await applyOobLink(page, verificationCode);
  await page.getByRole("button", { name: "Verify email", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "I've verified — refresh", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL((url) => url.pathname === "/creator");
  await expect(page.getByRole("heading", { name: "Verify your email to continue" })).toHaveCount(0);
  await signOut(page);
  await signInWithPassword(page, email, initialPassword);
  const verifiedLogin = await page.request.post(
    `${authEmulator}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${apiKey}`,
    { data: { email, password: initialPassword, returnSecureToken: true } },
  );
  const verifiedCredentials = await verifiedLogin.json() as { idToken: string };
  expect(verifiedLogin.ok(), JSON.stringify(verifiedCredentials)).toBeTruthy();
  expect(await lookupEmailVerified(page, verifiedCredentials.idToken)).toBe(true);
  const verifiedProtectedAttempt = await request.post("/v1/quizzes", {
    headers: { Authorization: `Bearer ${verifiedCredentials.idToken}` },
    data: {},
  });
  expect(verifiedProtectedAttempt.status()).not.toBe(403);
  expect((await verifiedProtectedAttempt.json().catch(() => ({}))).error?.code).not.toBe("EMAIL_VERIFICATION_REQUIRED");

  await signOut(page);
  await openAuth(page);
  await page.getByRole("button", { name: "Recover", exact: true }).click();
  await page.getByLabel("Email Address").fill(email);
  await page.getByRole("button", { name: "Send Recovery Email" }).click();
  await expect(page.getByText("Password reset link sent if an account matches that address.")).toBeVisible();
  const resetCode = await waitForOobCode(page, email, "PASSWORD_RESET");
  await applyOobLink(page, resetCode, resetPassword);

  await signInWithPassword(page, email, resetPassword);
  await expectSignedIn(page);
  await testInfo.attach("auth-acceptance-summary.txt", {
    body: Buffer.from("Passed: email registration, unverified-account restriction, email verification, email/password login, password reset and login with the reset password. Google OAuth is covered by the separate popup test."),
    contentType: "text/plain",
  });
});

test("Google sign-in completes through the Firebase Auth emulator mock OAuth provider", async ({ page }) => {
  test.setTimeout(90_000);

  await openAuth(page);
  const popupPromise = page.waitForEvent("popup");
  await page.getByRole("button", { name: /Continue with Google/ }).click();
  const popup = await popupPromise;
  await popup.waitForLoadState("domcontentloaded");
  await popup.bringToFront();
  await expect(popup.locator("body")).toContainText(/Google/i, { timeout: 15_000 });

  // The Auth emulator first presents its mock account list. Add one account,
  // then submit the provider-specific mock sign-in action.
  const addAccount = popup.locator("#add-account-button");
  await addAccount.scrollIntoViewIfNeeded();
  await addAccount.click();
  const emailInput = popup.locator("#email-input");
  await expect(emailInput).toBeVisible({ timeout: 15_000 });
  await emailInput.fill(`google-auth-${Date.now()}@quizare.test`);
  await popup.locator("#display-name-input").fill("QUIZARE Google Acceptance");
  const finish = popup.getByRole("button", { name: "Sign in with Google.com", exact: true });
  await finish.scrollIntoViewIfNeeded();
  await expect(finish).toBeEnabled();
  const popupClose = popup.waitForEvent("close", { timeout: 10_000 });
  await finish.click();
  await popupClose;

  await expect(page.getByRole("dialog")).toHaveCount(0, { timeout: 20_000 });
  await expectSignedIn(page);
});
