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
  return { uid: user.uid, email, password };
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
    await expect(page.getByRole("heading", { name: "Turn your expertise into a marketable offer", level: 2 })).toBeVisible();
    await page.getByRole("button", { name: "Explore course" }).click();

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
      await adminAuth.deleteUser(actor.uid).catch(() => {});
    }
    await deleteApp(adminApp);
  }
});
