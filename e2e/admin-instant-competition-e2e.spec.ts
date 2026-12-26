import { expect, test, type Page } from "@playwright/test";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const password = "Quizare-Instant-Comp-2026!";

type Actor = { uid: string; email: string; password: string };

async function createActor(
  adminAuth: ReturnType<typeof getAuth>,
  db: ReturnType<typeof getFirestore>,
  suffix: string,
  role: "admin" | "participant",
): Promise<Actor> {
  const email = `${role}-instant-${suffix}@quizare.test`;
  const user = await adminAuth.createUser({
    email,
    password,
    emailVerified: true,
    displayName: role === "admin" ? "Instant Admin" : "Instant Participant",
  });
  await adminAuth.setCustomUserClaims(
    user.uid,
    role === "admin" ? { admin: true, roles: ["ADMIN"] } : { admin: false, roles: [] },
  );
  await db.collection("users").doc(user.uid).set({
    uid: user.uid,
    displayName: role === "admin" ? "Instant Admin" : "Instant Participant",
    handle: `${role}_instant_${suffix}`.slice(0, 28),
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

test("admin creates instant competition with zero-review acknowledgement, non-admin cannot see instant mode, and participant wins on first perfect completion", async ({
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
  const adminApp = initializeApp({ projectId: "demo-quizare" }, `quizare-instant-e2e-${suffix}`);
  const adminAuth = getAuth(adminApp);
  const db = getFirestore(adminApp);
  let adminActor: Actor | null = null;
  let participantActor: Actor | null = null;
  let createdQuizId: string | null = null;
  let adminContext: Awaited<ReturnType<typeof browser.newContext>> | null = null;
  let participantContext: Awaited<ReturnType<typeof browser.newContext>> | null = null;

  try {
    adminActor = await createActor(adminAuth, db, suffix, "admin");
    participantActor = await createActor(adminAuth, db, suffix, "participant");
    // Ensure the default official category selected by Creator Studio exists and is approved
    // in the fresh Firestore emulator (merge so concurrent tests are never disturbed).
    await db.collection("categories").doc("cat-medical").set({
      id: "cat-medical",
      name: "Medicine & Clinical Sciences",
      moderationStatus: "APPROVED",
      isOfficial: true,
    }, { merge: true });

    // 1. Admin opens Creator Studio and publishes an Admin Instant Competition
    adminContext = await browser.newContext(contextOptions);
    const adminPage = await adminContext.newPage();
    await signIn(adminPage, adminActor);
    await adminPage.goto("/creator");

    const title = `Instant Competition ${suffix}`;
    const titleInput = adminPage.getByLabel(/Challenge title/i);
    await expect(titleInput).toBeVisible({ timeout: 20_000 });
    await titleInput.fill(title);
    await adminPage.getByLabel(/Description and scope/i).fill("Scheduled admin competition with zero moderator review and first perfect score wins.");
    await adminPage.getByRole("button", { name: /Continue to format/i }).click();

    await expect(adminPage.getByTestId("competition-mode-selector")).toBeVisible({ timeout: 20_000 });
    await adminPage.getByTestId("select-admin-instant-mode").click();
    await expect(adminPage.getByTestId("zero-review-warning")).toBeVisible();
    await adminPage.getByTestId("zero-review-ack").check();

    // Schedule 10 minutes ahead in local datetime format
    const soon = new Date(Date.now() + 10 * 60_000);
    const pad = (v: number) => String(v).padStart(2, "0");
    const localStart = `${soon.getFullYear()}-${pad(soon.getMonth() + 1)}-${pad(soon.getDate())}T${pad(soon.getHours())}:${pad(soon.getMinutes())}`;
    await adminPage.getByTestId("start-datetime-input").fill(localStart);
    await adminPage.getByRole("button", { name: /Continue to questions/i }).click();

    // Fill question 1
    await adminPage.getByLabel(/Question prompt/i).fill("Which rule decides an Admin Instant Competition?");
    await adminPage.getByLabel("Question 1 option 1").fill("First 100% perfect completion");
    await adminPage.getByLabel("Question 1 option 2").fill("Random draw");
    await adminPage.getByLabel("Question 1 option 3").fill("Longest response");
    await adminPage.getByLabel("Question 1 option 4").fill("Manual vote");
    await adminPage.getByLabel(/Verified source/i).fill("QUIZARE Official Rules");
    await adminPage.getByLabel(/Post-quiz explanation/i).fill("The first eligible participant with 100% accuracy wins.");
    await adminPage.getByRole("button", { name: /Continue to rewards/i }).click();

    // Step 4 skips Step 5 straight to Step 6
    await adminPage.getByRole("button", { name: /Review & publish/i }).click();
    await adminPage.getByTestId("publish-instant-competition-btn").click();

    const confirmation = adminPage.getByTestId("instant-publish-confirmation");
    await expect(confirmation).toBeVisible({ timeout: 20_000 });
    const shareUrlText = (await adminPage.getByTestId("instant-share-url").textContent()) ?? "";
    const match = shareUrlText.match(/\/quizzes\/([^/?#]+)/);
    expect(match).toBeTruthy();
    const quizId = match![1]!;
    createdQuizId = quizId;
    await adminContext.close();
    adminContext = null;

    // 2. Non-admin participant opens Creator Studio -> cannot see instant mode
    participantContext = await browser.newContext(contextOptions);
    const participantPage = await participantContext.newPage();
    await signIn(participantPage, participantActor);
    await participantPage.goto("/creator");
    const memberTitleInput = participantPage.getByLabel(/Challenge title/i);
    await expect(memberTitleInput).toBeVisible({ timeout: 20_000 });
    await memberTitleInput.fill("Ordinary Member Challenge");
    await participantPage.getByLabel(/Description and scope/i).fill("Ordinary member quizzes always require independent review.");
    await participantPage.getByRole("button", { name: /Continue to format/i }).click();
    await expect(participantPage.getByRole("heading", { name: "Set the challenge format." })).toBeVisible({ timeout: 15_000 });
    await expect(participantPage.getByTestId("competition-mode-selector")).toHaveCount(0);

    // 3. Participant opens shared link BEFORE start -> can register, sees waiting notice, cannot play yet
    await participantPage.goto(`/quizzes/${quizId}`);
    await expect(participantPage.getByRole("heading", { name: title })).toBeVisible({ timeout: 20_000 });
    await participantPage.getByRole("button", { name: /Register for Free/i }).click();
    await expect(participantPage.getByTestId("scheduled-waiting-notice")).toBeVisible({ timeout: 20_000 });

    // 4. Advance scheduled start to now in Firestore (server clock authority) -> participant reloads, plays, and wins!
    await db.collection("quizzes").doc(quizId).update({
      startTimeMs: Date.now() - 2_000,
    });
    await participantPage.reload();
    await expect(participantPage.getByTestId("start-live-challenge-button")).toBeVisible({ timeout: 20_000 });
    await participantPage.getByTestId("start-live-challenge-button").click();

    // Entering the live arena presents the start confirmation screen before loading Question 1.
    const arenaStartButton = participantPage.getByTestId("arena-start-button");
    await expect(arenaStartButton).toBeVisible({ timeout: 20_000 });
    await arenaStartButton.click();

    await expect(participantPage.getByText(/Which rule decides an Admin Instant Competition/i)).toBeVisible({ timeout: 20_000 });
    await participantPage.getByRole("button", { name: /First 100% perfect completion/i }).click();
    await expect(participantPage.getByRole("heading", { name: "You have completed the challenge." })).toBeVisible({ timeout: 20_000 });

    // Verify winner persisted atomically in quiz_competition_winners and renders on QuizDetailsView & Results
    await expect.poll(async () => {
      const winnerDoc = await db.collection("quiz_competition_winners").doc(quizId).get();
      return winnerDoc.exists ? winnerDoc.data()?.userId : null;
    }, { timeout: 20_000 }).toBe(participantActor.uid);

    await participantPage.goto(`/quizzes/${quizId}`);
    await expect(participantPage.getByTestId("instant-competition-winner-card")).toBeVisible({ timeout: 20_000 });
    await expect(participantPage.getByTestId("instant-competition-winner-card")).toContainText("Instant Participant");
    await participantContext.close();
    participantContext = null;
  } finally {
    if (adminContext) await adminContext.close().catch(() => {});
    if (participantContext) await participantContext.close().catch(() => {});
    if (createdQuizId) {
      const quizRef = db.collection("quizzes").doc(createdQuizId);
      for (const subcollection of ["questions", "answer_keys"]) {
        const snapshot = await quizRef.collection(subcollection).get().catch(() => null);
        if (snapshot) await Promise.all(snapshot.docs.map((doc) => doc.ref.delete().catch(() => {})));
      }
      await quizRef.delete().catch(() => {});
      await db.collection("quiz_competition_winners").doc(createdQuizId).delete().catch(() => {});
      const leaderboardEntries = await db.collection("leaderboards").doc(createdQuizId).collection("entries").get().catch(() => null);
      if (leaderboardEntries) await Promise.all(leaderboardEntries.docs.map((doc) => doc.ref.delete().catch(() => {})));
      await db.collection("leaderboards").doc(createdQuizId).delete().catch(() => {});
      for (const collectionName of ["quiz_registrations", "quiz_attempts", "quiz_answers", "quiz_results"]) {
        const snapshot = await db.collection(collectionName).where("quizId", "==", createdQuizId).get().catch(() => null);
        if (snapshot) await Promise.all(snapshot.docs.map((doc) => doc.ref.delete().catch(() => {})));
      }
      const quizAudit = await db.collection("audit_logs").where("targetId", "==", createdQuizId).get().catch(() => null);
      if (quizAudit) await Promise.all(quizAudit.docs.map((doc) => doc.ref.delete().catch(() => {})));
    }
    for (const actor of [adminActor, participantActor]) {
      if (!actor) continue;
      await db.collection("users").doc(actor.uid).delete().catch(() => {});
      await adminAuth.deleteUser(actor.uid).catch(() => {});
    }
    await deleteApp(adminApp).catch(() => {});
  }
});
