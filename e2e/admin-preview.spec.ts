import { expect, test, type Page } from "@playwright/test";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const password = "Quizare-Admin-Preview-2026!";

type Actor = { uid: string; email: string; password: string };

async function createActor(
  adminAuth: ReturnType<typeof getAuth>,
  db: ReturnType<typeof getFirestore>,
  suffix: string,
  isAdmin: boolean,
): Promise<Actor> {
  const email = `${isAdmin ? "admin" : "member"}-preview-${suffix}@quizare.test`;
  const user = await adminAuth.createUser({
    email,
    password,
    emailVerified: true,
    displayName: isAdmin ? "Admin Preview Tester" : "Regular Member Tester",
  });
  await adminAuth.setCustomUserClaims(user.uid, isAdmin ? { admin: true, roles: ["ADMIN"] } : { admin: false, roles: [] });
  await db.collection("users").doc(user.uid).set({
    uid: user.uid,
    displayName: isAdmin ? "Admin Preview Tester" : "Regular Member Tester",
    handle: `${isAdmin ? "admin" : "member"}_preview_${suffix}`.slice(0, 28),
    bio: "",
    phoneNumber: "+2348012345678",
    quizzesPlayed: 0,
    quizzesWon: 0,
    suspended: false,
  });
  return { uid: user.uid, email, password };
}

async function signIn(page: Page, actor: Actor): Promise<void> {
  await page.goto("/");
  if ((page.viewportSize()?.width ?? 1440) < 1280) {
    await page.getByRole("button", { name: "Open navigation menu" }).click();
    await page.getByRole("navigation", { name: "Mobile navigation" })
      .getByRole("button", { name: "Sign in / Register" }).click();
  } else {
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
  }
  await page.getByLabel("Email Address").fill(actor.email);
  await page.getByLabel("Password").fill(actor.password);
  await page.getByRole("button", { name: "Sign in with Email" }).click();
  if ((page.viewportSize()?.width ?? 1440) < 1280) {
    const menuButton = page.getByRole("button", { name: "Open navigation menu" });
    await expect(menuButton).toBeVisible();
    await menuButton.click();
    await expect(page.getByRole("navigation", { name: "Mobile navigation" })
      .getByRole("button", { name: "Sign out", exact: true })).toBeVisible({ timeout: 30_000 });
  } else {
    await expect(page.getByRole("button", { name: "Sign out", exact: true })).toBeVisible({ timeout: 30_000 });
  }
}

test("admin can preview a draft quiz, recover across reload, complete cleanly, and leave official records untouched", async ({
  browser,
}, testInfo) => {
  test.setTimeout(180_000);
  process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";
  process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
  process.env.METADATA_SERVER_DETECTION = "none";

  const contextOptions = {
    viewport: testInfo.project.use.viewport,
    isMobile: testInfo.project.use.isMobile,
    hasTouch: testInfo.project.use.hasTouch,
  };
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`.replace(/[^a-zA-Z0-9_-]/g, "_");
  const adminApp = initializeApp({ projectId: "demo-quizare" }, `quizare-admin-preview-${suffix}`);
  const adminAuth = getAuth(adminApp);
  const db = getFirestore(adminApp);
  const quizId = `admin_preview_draft_${suffix}`;
  const questionIds = [`ap_q1_${suffix}`, `ap_q2_${suffix}`];
  const now = Date.now();
  let adminActor: Actor | null = null;
  let memberActor: Actor | null = null;
  let adminContext: Awaited<ReturnType<typeof browser.newContext>> | null = null;
  let memberContext: Awaited<ReturnType<typeof browser.newContext>> | null = null;

  try {
    adminActor = await createActor(adminAuth, db, suffix, true);
    memberActor = await createActor(adminAuth, db, suffix, false);

    await db.collection("quizzes").doc(quizId).set({
      id: quizId,
      title: `Admin Preview Draft ${suffix}`,
      description: "Draft quiz to validate isolated administrator participant preview.",
      categoryId: "cat-general",
      categoryName: "General Knowledge",
      difficulty: "INTERMEDIATE",
      visibility: "PUBLIC",
      status: "DRAFT",
      challengeType: "STANDARD",
      creatorId: adminActor.uid,
      creatorName: "Admin Preview Tester",
      reviewerId: "reviewer-system",
      reviewerName: "Independent Reviewer",
      startTimeMs: now + 72 * 60 * 60_000,
      registrationDeadlineMs: now + 48 * 60 * 60_000,
      durationSeconds: 70,
      questionTimerSeconds: 30,
      questionCount: questionIds.length,
      questionSetRevision: 1,
      questionDocumentIds: questionIds,
      registeredCount: 0,
      entryFeeMinor: 0,
      currency: "NGN",
      prizeSplit: { firstPercent: 60, secondPercent: 30, thirdPercent: 10 },
      scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: "FASTEST_TOTAL_TIME" },
      tags: ["preview"],
      reviewerApproved: false,
      questionFlags: [],
      createdAtMs: now,
      updatedAtMs: now,
    });
    for (const [index, questionId] of questionIds.entries()) {
      await db.collection("quizzes").doc(quizId).collection("questions").doc(questionId).set({
        id: questionId,
        quizId,
        orderIndex: index,
        prompt: `Preview question ${index + 1}: select Option A to proceed.`,
        options: ["Option A", "Option B", "Option C", "Option D"],
        difficulty: "INTERMEDIATE",
        categoryTag: "Preview",
        timerSeconds: 30,
      });
      await db.collection("quizzes").doc(quizId).collection("answer_keys").doc(questionId).set({
        questionId,
        quizId,
        correctOptionIndex: 0,
        explanation: "Option A is correct for preview verification.",
        sourceReference: "Admin preview E2E fixture",
      });
    }

    // Admin signs in, opens preview, answers Q1, reloads, completes Q2, and exits cleanly.
    adminContext = await browser.newContext(contextOptions);
    const adminPage = await adminContext.newPage();
    await signIn(adminPage, adminActor);
    await adminPage.goto(`/quizzes/${quizId}`);

    const previewBtn = adminPage.getByTestId("admin-preview-button");
    await expect(previewBtn).toBeVisible({ timeout: 20_000 });
    await previewBtn.click();

    // Entering the arena presents a deliberate confirmation screen. Start the
    // isolated preview explicitly before asserting the in-session banner.
    await expect(adminPage.getByRole("heading", { name: "Ready to preview?" })).toBeVisible({ timeout: 20_000 });
    await adminPage.getByTestId("arena-start-button").click();
    await expect(adminPage.getByTestId("admin-preview-banner")).toBeVisible({ timeout: 20_000 });

    // The server intentionally shuffles question order for every attempt (including
    // admin previews), so capture whichever preview question is served first and
    // verify the remaining question loads and survives reload.
    const questionHeading = adminPage.locator('[data-testid="trusted-live-arena"] h2');
    await expect(questionHeading).toHaveText(/Preview question [12]: select Option A to proceed\./i, { timeout: 20_000 });
    const firstPrompt = await questionHeading.innerText();
    const firstMatch = firstPrompt.match(/Preview question ([12])/i);
    expect(firstMatch).toBeTruthy();
    const secondQuestionNumber = firstMatch![1] === "1" ? "2" : "1";
    const secondQuestionPattern = new RegExp(`Preview question ${secondQuestionNumber}: select Option A to proceed\\.`, "i");

    await adminPage.getByRole("button", { name: /Option A/i }).click();

    // Reload mid-preview and confirm session recovery resumes at the remaining question
    await expect(questionHeading).toHaveText(secondQuestionPattern, { timeout: 20_000 });
    await adminPage.reload();
    await expect(adminPage.getByTestId("admin-preview-banner")).toBeVisible({ timeout: 20_000 });
    await expect(questionHeading).toHaveText(secondQuestionPattern, { timeout: 20_000 });

    await adminPage.getByRole("button", { name: /Option A/i }).click();
    await expect(adminPage.getByText(/Preview complete/i)).toBeVisible({ timeout: 20_000 });
    await adminContext.close();
    adminContext = null;

    // Verify strict isolation: zero official attempts, answers, or results were created.
    const [officialAttempts, officialResults, quizSnap] = await Promise.all([
      db.collection("quiz_attempts").where("quizId", "==", quizId).get(),
      db.collection("quiz_results").where("quizId", "==", quizId).get(),
      db.collection("quizzes").doc(quizId).get(),
    ]);
    expect(officialAttempts.size).toBe(0);
    expect(officialResults.size).toBe(0);
    expect(quizSnap.data()?.status).toBe("DRAFT");

    // Non-admin member cannot see preview button on a live quiz
    await db.collection("quizzes").doc(quizId).update({ status: "REGISTRATION_OPEN" });
    memberContext = await browser.newContext(contextOptions);
    const memberPage = await memberContext.newPage();
    await signIn(memberPage, memberActor);
    await memberPage.goto(`/quizzes/${quizId}`);
    await expect(memberPage.getByRole("heading", { name: `Admin Preview Draft ${suffix}` })).toBeVisible({ timeout: 20_000 });
    await expect(memberPage.getByTestId("admin-preview-button")).toHaveCount(0);
    await memberContext.close();
    memberContext = null;
  } finally {
    if (adminContext) await adminContext.close().catch(() => {});
    if (memberContext) await memberContext.close().catch(() => {});
    const quizRef = db.collection("quizzes").doc(quizId);
    for (const subcollection of ["questions", "answer_keys"]) {
      const snapshot = await quizRef.collection(subcollection).get().catch(() => null);
      if (snapshot) await Promise.all(snapshot.docs.map((doc) => doc.ref.delete().catch(() => {})));
    }
    await quizRef.delete().catch(() => {});
    for (const collectionName of ["quiz_preview_attempts", "quiz_preview_answers"]) {
      const snapshot = await db.collection(collectionName).where("quizId", "==", quizId).get().catch(() => null);
      if (snapshot) await Promise.all(snapshot.docs.map((doc) => doc.ref.delete().catch(() => {})));
    }
    for (const actor of [adminActor, memberActor]) {
      if (!actor) continue;
      await db.collection("users").doc(actor.uid).delete().catch(() => {});
      await adminAuth.deleteUser(actor.uid).catch(() => {});
    }
    await deleteApp(adminApp).catch(() => {});
  }
});
