import { expect, test, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";



type Actor = { uid: string; email: string; password: string };

async function createActor(
  adminAuth: ReturnType<typeof getAuth>,
  db: ReturnType<typeof getFirestore>,
  suffix: string,
): Promise<Actor> {
  const email = `upshift-learn-${suffix}@quizare.test`;
  const password = `${randomUUID()}aA9!`;
  const user = await adminAuth.createUser({
    email, password, emailVerified: true, displayName: "UPSHIFT Learn Test User",
  });
  await adminAuth.setCustomUserClaims(user.uid, { roles: [], admin: false });
  await db.collection("users").doc(user.uid).set({
    uid: user.uid,
    displayName: "UPSHIFT Learn Test User",
    handle: `upshift_learn_${suffix}`,
    bio: "",
    phoneNumber: "+2348012345678",
    quizzesPlayed: 0,
    quizzesWon: 0,
    suspended: false,
  });
  await db.collection("billing_entitlements").doc(user.uid).set({
    status: "ACTIVE", verificationStatus: "VERIFIED", provider: "PAYSTACK",
    planId: "e2e-paid", providerReference: `e2e_${user.uid}`, expiresAtMs: Date.now() + 86_400_000,
  });
  return { uid: user.uid, email, password };
}

async function signOut(page: Page): Promise<void> {
  if ((page.viewportSize()?.width ?? 1440) < 1280) {
    const menuToggle = page.getByRole("button", { name: /navigation menu/i });
    const mobileNavigation = page.getByRole("navigation", { name: "Mobile navigation" });
    if (!(await mobileNavigation.isVisible())) await menuToggle.click();
    await mobileNavigation.getByRole("button", { name: "Sign out" }).click();
    await expect.poll(async () => {
      if (!(await mobileNavigation.isVisible())) await menuToggle.click();
      return mobileNavigation.getByRole("button", { name: "Sign in / Register" }).isVisible().catch(() => false);
    }, { timeout: 20_000 }).toBe(true);
  } else {
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible({ timeout: 20_000 });
  }
}

async function signIn(page: Page, actor: Actor): Promise<void> {
  await page.goto("/");
  if ((page.viewportSize()?.width ?? 1440) < 1280) {
    await page.getByRole("button", { name: /navigation menu/i }).click();
    await page.getByRole("navigation", { name: "Mobile navigation" })
      .getByRole("button", { name: "Sign in / Register" }).click();
  } else {
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
  }
  await page.getByLabel("Email Address").fill(actor.email);
  await page.getByLabel("Password").fill(actor.password);
  await page.getByRole("button", { name: "Sign in with Email" }).click();
  if ((page.viewportSize()?.width ?? 1440) < 1280) {
    const menuToggle = page.getByRole("button", { name: /navigation menu/i });
    const mobileNavigation = page.getByRole("navigation", { name: "Mobile navigation" });
    if (!(await mobileNavigation.isVisible())) await menuToggle.click();
    await expect(mobileNavigation.getByRole("button", { name: "Sign out" })).toBeVisible({ timeout: 20_000 });
    if (await mobileNavigation.isVisible()) await menuToggle.click();
  } else {
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible({ timeout: 20_000 });
  }
}

async function navigateToLearn(page: Page): Promise<void> {
  if ((page.viewportSize()?.width ?? 1440) < 1280) {
    const mobileNavigation = page.getByRole("navigation", { name: "Mobile navigation" });
    if (!(await mobileNavigation.isVisible())) {
      await page.getByRole("button", { name: /navigation menu/i }).click();
    }
    await mobileNavigation
      .getByRole("button", { name: "Learn", exact: true }).click();
  } else {
    await page.getByRole("navigation", { name: "Primary navigation" })
      .getByRole("button", { name: "Learn", exact: true }).click();
  }
}

test("a mobile learner can navigate course lessons as slides and resume the saved slide", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";
  process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";

  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`.replace(/[^a-zA-Z0-9_-]/g, "_");
  const adminApp = initializeApp({ projectId: "demo-quizare" }, `upshift-learning-${suffix}`);
  const adminAuth = getAuth(adminApp);
  const db = getFirestore(adminApp);
  let actor: Actor | null = null;

  try {
    actor = await createActor(adminAuth, db, suffix);
    await signIn(page, actor);
    await navigateToLearn(page);

    await expect(page.getByRole("heading", { name: "Your learning library." })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Turn your expertise into a marketable offer", level: 3 })).toBeVisible();
    await page.getByRole("article").filter({ hasText: "Turn your expertise into a marketable offer" }).getByRole("button", { name: "Open course", exact: true }).click();

    await expect(page.getByRole("heading", { name: "Course lessons" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Discover and validate" })).toBeVisible();
    const secondLessonRow = page.getByRole("button", { name: /Research the buyer before building, locked/ });
    await expect(secondLessonRow).toBeDisabled();
    await expect(secondLessonRow).toContainText("Locked");

    for (const width of [320, 390, 430, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const dimensions = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        content: document.documentElement.scrollWidth,
      }));
      expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport + 1);
      await expect(page.getByRole("heading", { name: "Course lessons" })).toBeVisible();
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: /Find a problem worth solving/ }).click();

    const lessonIntro = page.getByRole("dialog", { name: "Find a problem worth solving" });
    await expect(lessonIntro).toBeVisible();
    await expect(lessonIntro.getByText(/^\d+ min lesson$/)).toBeVisible();
    await expect(lessonIntro.getByText(/Describe one buyer, one recurring problem and the cost of leaving it unresolved/)).toBeVisible();
    // The intro is a required start gate: focus stays inside it and Escape cannot dismiss it.
    const startLessonButton = lessonIntro.getByRole("button", { name: "Start lesson" });
    await expect(startLessonButton).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(lessonIntro).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(startLessonButton).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(startLessonButton).toBeFocused();
    for (const width of [320, 390, 430, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const bounds = await lessonIntro.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width + 1);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await lessonIntro.getByRole("button", { name: "Start lesson" }).click();
    await expect(lessonIntro).toHaveCount(0);
    await expect(page.getByText("Course progress")).toHaveCount(0);
    await expect(page.getByText("Slide 1 of 3")).toBeVisible();
    await expect(page.getByRole("button", { name: "Next slide" })).toBeVisible();
    for (const width of [320, 390, 430, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const dimensions = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        content: document.documentElement.scrollWidth,
      }));
      expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport + 1);
      await expect(page.getByRole("button", { name: "Next slide" })).toBeVisible();
    }
    await page.setViewportSize({ width: 390, height: 844 });

    await page.getByRole("button", { name: "Next slide" }).click();
    await expect(page.getByText("Slide 2 of 3")).toBeVisible();

    // Slide position is saved to the authenticated learner record, not just component state.
    await page.reload();
    await navigateToLearn(page);
    await page.getByRole("button", { name: "Continue course" }).click();
    await page.getByRole("button", { name: /Find a problem worth solving/ }).click();
    const resumedIntro = page.getByRole("dialog", { name: "Find a problem worth solving" });
    await expect(resumedIntro).toBeVisible();
    await resumedIntro.getByRole("button", { name: "Start lesson" }).click();
    await expect(page.getByText("Course progress")).toHaveCount(0);
    await expect(page.getByText("Slide 2 of 3")).toBeVisible();

    await page.getByRole("button", { name: "Next slide" }).click();
    await expect(page.getByText("Slide 3 of 3")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Put it into practice" })).toBeVisible();
    await page.getByRole("button", { name: "Complete lesson" }).click();

    const nextLessonIntro = page.getByRole("dialog", { name: "Research the buyer before building" });
    await expect(nextLessonIntro).toBeVisible();
    await expect(nextLessonIntro.getByText("10 min lesson")).toBeVisible();
    await expect(nextLessonIntro.getByText(/Create a small, honest evidence log/)).toBeVisible();
    await nextLessonIntro.getByRole("button", { name: "Start lesson" }).click();
    await expect(page.getByText("Slide 1 of 3")).toBeVisible();

    await page.getByRole("button", { name: "Course overview" }).click();
    await expect(page.getByRole("heading", { name: "Course lessons" })).toBeVisible();
    await expect(page.getByText("1/5 complete")).toBeVisible();
    await expect(page.getByRole("button", { name: /Research the buyer before building/ })).toContainText("In progress");
    await expect(page.getByRole("button", { name: /Turn the problem into a clear offer, locked/ })).toBeDisabled();

    await page.reload();
    await navigateToLearn(page);
    await page.getByRole("button", { name: "Continue course" }).click();
    await page.getByRole("button", { name: /Research the buyer before building/ }).click();
    const resumedNextIntro = page.getByRole("dialog", { name: "Research the buyer before building" });
    await expect(resumedNextIntro).toBeVisible();
    await resumedNextIntro.getByRole("button", { name: "Start lesson" }).click();
    await expect(page.getByText("Slide 1 of 3")).toBeVisible();

    const progress = await db.collection("upshift_learning_progress")
      .doc(`${actor.uid}_find-a-real-problem`).get();
    expect(progress.exists).toBe(true);
    expect(progress.data()?.uid).toBe(actor.uid);
    expect(progress.data()?.status).toBe("completed");
    expect(progress.data()?.currentSlideIndex).toBe(2);
    const nextProgress = await db.collection("upshift_learning_progress")
      .doc(`${actor.uid}_research-buyer-demand`).get();
    expect(nextProgress.exists).toBe(true);
    expect(nextProgress.data()?.status).toBe("in_progress");
  } finally {
    if (actor) {
      const records = await db.collection("upshift_learning_progress").where("uid", "==", actor.uid).get();
      for (const record of records.docs) await record.ref.delete();
      await db.collection("users").doc(actor.uid).delete().catch(() => {});
      await db.collection("billing_entitlements").doc(actor.uid).delete().catch(() => {});
      await adminAuth.deleteUser(actor.uid).catch(() => {});
    }
    await deleteApp(adminApp);
  }
});


test("editorial studio supports sourced course authoring and remains responsive across screen sizes", async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 390, height: 844 });
  process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";
  process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";

  const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
  const adminApp = initializeApp({ projectId: "demo-quizare" }, "upshift-editorial-ui-" + suffix);
  const adminAuth = getAuth(adminApp);
  const db = getFirestore(adminApp);
  let actor: Actor | null = null;
  const courseId = "mobile-editorial-authoring-test-" + suffix;

  try {
    actor = await createActor(adminAuth, db, suffix);
    await adminAuth.setCustomUserClaims(actor.uid, { roles: ["ADMIN"], admin: false });
    await signIn(page, actor);
    await navigateToLearn(page);

    await page.getByRole("button", { name: /Editorial workspace/ }).click();
    await expect(page.getByRole("heading", { name: "Learning content studio" })).toBeVisible();
    await expect(page.getByRole("button", { name: "My courses" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Review queue" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Publish queue" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Feedback insights" })).toBeVisible();

    await page.getByRole("button", { name: "Feedback insights" }).click();
    await expect(page.getByRole("heading", { name: "Editorial feedback insights" })).toBeVisible();
    await page.getByRole("button", { name: "My courses" }).click();
    await page.getByRole("button", { name: "New course" }).click();

    await page.getByLabel("Course title").fill("Mobile editorial authoring test");
    await page.getByRole("textbox", { name: "Course ID", exact: true }).fill(courseId);
    await page.getByLabel("Course summary").fill("A short course used to verify the editorial authoring journey.");
    await page.getByLabel("Intended audience").fill("Verified QUIZARE learners");
    await page.getByLabel("Learning outcomes").fill("Create a sourced lesson with a practical exercise.");
    await page.getByLabel("Lesson title").fill("Create a well-sourced lesson");
    await page.getByLabel("Lesson summary").fill("A short lesson summary.");
    await page.getByLabel("Learning objective").fill("Create a lesson with an explicit learning objective.");
    await page.getByLabel("Heading").fill("Start with the learner outcome");
    await page.getByLabel("Teaching content").fill("Write teaching content that explains the idea, distinguishes evidence from assumptions and gives the learner a practical way to apply it.");
    await page.getByLabel("Key takeaways (one per line)").fill("State the outcome clearly.\nSupport the explanation with a source.");
    await page.getByLabel("Prompt").fill("Draft a short lesson outline and identify the evidence that supports it.");
    await page.getByLabel("Expected deliverable").fill("A sourced lesson outline.");
    await page.getByLabel("Source title").fill("Editorial authoring test reference");
    await page.getByLabel("Publisher").fill("QUIZARE test fixture");
    await page.getByLabel("HTTPS source URL").fill("https://example.org/mobile-editorial-reference");

    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText("Draft saved. It remains private until independently reviewed and published.", { exact: true })).toBeVisible();
    await expect(page.getByText("Mobile editorial authoring test", { exact: true }).first()).toBeVisible();
    await page.getByRole("button", { name: "Submit for review" }).click();
    await expect(page.getByText("Version submitted for independent review. This snapshot is now locked.", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Immutable version history" })).toBeVisible();
    await expect(page.getByText("Version 1", { exact: true })).toBeVisible();

    for (const width of [320, 360, 390, 430, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const dimensions = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        content: document.documentElement.scrollWidth,
      }));
      expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport + 1);
      await expect(page.getByRole("heading", { name: "Learning content studio" })).toBeVisible();
    }
  } finally {
    await db.collection("upshift_editorial_workflows").doc(courseId).delete().catch(() => {});
    for (const collection of ["upshift_editorial_versions", "upshift_editorial_events"]) {
      const records = await db.collection(collection).where("courseId", "==", courseId).get();
      for (const record of records.docs) await record.ref.delete();
    }
    if (actor) {
      await db.collection("users").doc(actor.uid).delete().catch(() => {});
      await adminAuth.deleteUser(actor.uid).catch(() => {});
    }
    await deleteApp(adminApp);
  }
});



test("editorial author, independent reviewer and separate publisher complete a responsive publication journey", async ({ page }) => {
  test.setTimeout(180_000);
  process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";
  process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";

  const suffix = randomUUID().replace(/-/g, "").slice(0, 12);
  const adminApp = initializeApp({ projectId: "demo-quizare" }, "upshift-editorial-governance-" + suffix);
  const adminAuth = getAuth(adminApp);
  const db = getFirestore(adminApp);
  const author = await createActor(adminAuth, db, suffix + "-author");
  const reviewer = await createActor(adminAuth, db, suffix + "-reviewer");
  const publisher = await createActor(adminAuth, db, suffix + "-publisher");
  const courseId = "community-pharmacy-governance-" + suffix;
  const courseTitle = "Run a safe and reliable community pharmacy";

  try {
    await adminAuth.setCustomUserClaims(reviewer.uid, { roles: ["REVIEWER"], admin: false });
    await adminAuth.setCustomUserClaims(publisher.uid, { roles: ["ADMIN"], admin: false });

    // Author: use a source-backed draft template, save it under a unique course ID,
    // and submit the immutable version without granting the author reviewer rights.
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, author);
    await navigateToLearn(page);
    await page.getByRole("button", { name: /Editorial workspace/ }).click();
    await expect(page.getByRole("heading", { name: "Learning content studio" })).toBeVisible();
    await page.getByRole("button", { name: "My courses" }).click();
    await page.locator("button").filter({ hasText: courseTitle }).filter({ hasText: "Use template" }).click();
    await page.getByRole("textbox", { name: "Course ID", exact: true }).fill(courseId);
    await page.getByRole("button", { name: "Save draft" }).click();
    await expect(page.getByText("Draft saved. It remains private until independently reviewed and published.", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Submit for review" }).click();
    await expect(page.getByText("Version submitted for independent review. This snapshot is now locked.", { exact: true })).toBeVisible();
    await expect(page.getByText("Version 1", { exact: true })).toBeVisible();

    // Sign out before changing identity: reviewer and publisher are distinct accounts.
    await signOut(page);

    // Reviewer: inspect the submitted snapshot, record a substantive assessment,
    // and approve it. The reviewer must not be the author or publisher.
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page, reviewer);
    await navigateToLearn(page);
    await page.getByRole("button", { name: /Editorial workspace/ }).click();
    await page.getByRole("button", { name: "Review queue" }).click();
    await page.getByRole("button", { name: courseId }).click();
    await expect(page.getByText(courseTitle, { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Immutable version history" })).toHaveCount(0);
    await page.getByLabel("Reviewer assessment").fill("The learning outcomes, ethical safeguards and cited guidance are clear and proportionate. The practical exercise supports the stated objectives.");
    for (const width of [320, 360, 390, 430, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const dimensions = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        content: document.documentElement.scrollWidth,
      }));
      expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport + 1);
      await expect(page.getByRole("button", { name: "Approve version" })).toBeVisible();
    }
    await page.getByRole("button", { name: "Approve version" }).click();
    await expect(page.getByText("Version approved. It is awaiting a separate publisher.", { exact: true })).toBeVisible();

    await signOut(page);

    // Publisher: a separate ADMIN identity publishes only the approved snapshot.
    await page.setViewportSize({ width: 1440, height: 900 });
    await signIn(page, publisher);
    await navigateToLearn(page);
    await page.getByRole("button", { name: /Editorial workspace/ }).click();
    await page.getByRole("button", { name: "Publish queue" }).click();
    await page.getByRole("button", { name: courseId }).click();
    await expect(page.getByText(courseTitle, { exact: true })).toBeVisible();
    await expect(page.getByText(/independent approval/i)).toBeVisible();
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const dimensions = await page.evaluate(() => ({
        viewport: document.documentElement.clientWidth,
        content: document.documentElement.scrollWidth,
      }));
      expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport + 1);
      await expect(page.getByRole("button", { name: "Publish approved version" })).toBeVisible();
    }
    await page.getByRole("button", { name: "Publish approved version" }).click();
    await expect(page.getByText("Approved version published. It is now available in the Learning Library for new learners; learners already in progress remain pinned to their original version.", { exact: true })).toBeVisible();

    const published = await db.collection("upshift_published_courses").doc(courseId).get();
    expect(published.exists).toBe(true);
    expect(published.data()?.content.title).toBe(courseTitle);
    expect(published.data()?.version).toBe(1);
    const workflow = await db.collection("upshift_editorial_workflows").doc(courseId).get();
    expect(workflow.data()?.editorUid).toBe(author.uid);
    expect(workflow.data()?.reviewerUid).toBe(reviewer.uid);
    expect(workflow.data()?.publishedVersionId).toBeTruthy();
    expect(publisher.uid).not.toBe(author.uid);
    expect(publisher.uid).not.toBe(reviewer.uid);
  } finally {
    await db.collection("upshift_editorial_workflows").doc(courseId).delete().catch(() => {});
    await db.collection("upshift_published_courses").doc(courseId).delete().catch(() => {});
    for (const collection of ["upshift_editorial_versions", "upshift_editorial_events"]) {
      const records = await db.collection(collection).where("courseId", "==", courseId).get();
      for (const record of records.docs) await record.ref.delete();
    }
    for (const actor of [author, reviewer, publisher]) {
      await db.collection("users").doc(actor.uid).delete().catch(() => {});
      await adminAuth.deleteUser(actor.uid).catch(() => {});
    }
    await deleteApp(adminApp);
  }
});
