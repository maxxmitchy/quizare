import { expect, test, type Page } from "@playwright/test";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

const authEmulator = "http://127.0.0.1:9099";
const password = "UPSHIFT-Advancement-2026!";

type Actor = { uid: string; email: string; password: string };

async function createActor(
  adminAuth: ReturnType<typeof getAuth>,
  db: ReturnType<typeof getFirestore>,
  suffix: string,
): Promise<Actor> {
  const email = `upshift-${suffix}@quizare.test`;
  const user = await adminAuth.createUser({
    email, password, emailVerified: true, displayName: "UPSHIFT Test User",
  });
  await adminAuth.setCustomUserClaims(user.uid, { roles: [], admin: false });
  await db.collection("users").doc(user.uid).set({
    uid: user.uid,
    displayName: "UPSHIFT Test User",
    handle: `upshift_test_${suffix}`,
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
    // Opening the sign-in modal closes the mobile menu; reopen it to verify the authenticated state.
    await page.getByRole("button", { name: "Open navigation menu" }).click();
    await expect(page.getByRole("navigation", { name: "Mobile navigation" })
      .getByRole("button", { name: "Sign out" })).toBeVisible({ timeout: 20_000 });
  } else {
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible({ timeout: 20_000 });
  }
}

async function navigateTo(page: Page, destination: "Build" | "Today"): Promise<void> {
  if ((page.viewportSize()?.width ?? 1440) < 1280) {
    const menu = page.getByRole("button", { name: "Open navigation menu" });
    if (await menu.isVisible()) await menu.click();
    await page.getByRole("navigation", { name: "Mobile navigation" })
      .getByRole("button", { name: destination, exact: true }).click();
  } else {
    await page.getByRole("navigation", { name: "Primary navigation" })
      .getByRole("button", { name: destination, exact: true }).click();
  }
}

test("signed-out visitors receive a sign-in prompt on Today", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Sign in to see your Today." })).toBeVisible();
  if ((page.viewportSize()?.width ?? 1440) < 1280) {
    await page.getByRole("button", { name: "Open navigation menu" }).click();
    await page.getByRole("navigation", { name: "Mobile navigation" })
      .getByRole("button", { name: "Sign in / Register" }).click();
  } else {
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
  }
  await expect(page.getByLabel("Email Address")).toBeVisible();
});

test("an authenticated user can create a profile, activate a goal, approve a plan and complete evidenced work", async ({ page }) => {
  test.setTimeout(150_000);
  process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";
  process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";

  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`.replace(/[^a-zA-Z0-9_-]/g, "_");
  const adminApp = initializeApp({ projectId: "demo-quizare" }, `upshift-advancement-${suffix}`);
  const adminAuth = getAuth(adminApp);
  const db = getFirestore(adminApp);
  let actor: Actor | null = null;

  try {
    actor = await createActor(adminAuth, db, suffix);
    await signIn(page, actor);
    await navigateTo(page, "Build");

    await page.getByLabel("Profession").fill("Operations consultant");
    await page.getByLabel("Industry").fill("Professional services");
    await page.getByLabel("Skills you choose to identify").fill("process analysis, research, facilitation");
    await page.getByLabel("Interests").fill("operations improvement, small business");
    await page.getByLabel("What would you like to achieve?").fill("Develop a useful advisory service, test it with buyers");
    await page.getByLabel("Goal title").fill("Develop and test an operations advisory offer");
    await page.getByLabel("What is this goal about?").fill("Package existing operational experience into a scoped service and test buyer interest.");
    await page.getByLabel("Desired outcome").fill("A clearly scoped service and documented feedback from prospective buyers.");
    await page.getByRole("button", { name: "Save and activate goal" }).click();

    await expect(page.getByRole("button", { name: "Edit professional context" })).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: "Edit professional context" }).click();
    await page.getByLabel("Profession").fill("Operations strategist");
    await page.getByRole("button", { name: "Save professional context" }).click();
    await expect(page.getByText("Your professional context has been updated.")).toBeVisible();
    await page.getByRole("button", { name: "Edit goal details" }).click();
    await page.getByLabel("What is this goal about?").fill("Package operational experience into a scoped service, test buyer interest and refine from feedback.");
    await page.getByRole("button", { name: "Save goal details" }).click();
    await expect(page.getByText("Your primary goal has been updated.")).toBeVisible();

    await expect(page.getByRole("heading", { name: "Create a plan you can stand behind" })).toBeVisible({ timeout: 20_000 });
    await page.getByLabel("Strategy summary").fill("Interview prospective buyers, identify one repeated operational problem, then define a small and deliverable service.");
    await page.getByLabel("Assumptions to test").fill("The problem is frequent, buyers recognise its cost, buyers will consider outside help");
    await page.getByLabel("First milestone").fill("Complete three buyer discovery conversations");
    await page.getByLabel("Success criteria").fill("Three conversations are documented with the problem, current workaround and buyer response.");
    await page.getByLabel("This week's focus (comma-separated)").fill("Prepare interview guide, identify participants");
    await page.getByRole("button", { name: "Save plan draft" }).click();

    await expect(page.getByRole("heading", { name: /Plan draft · version 1/ })).toBeVisible();

    // A saved draft must survive a full browser reload before the user approves it.
    await page.reload();
    await expect(page.getByRole("heading", { name: "Build your advancement plan." })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Plan draft · version 1/ })).toBeVisible();

    await page.getByRole("button", { name: "Approve this plan" }).click();
    await expect(page.getByRole("heading", { name: "Add your first action" })).toBeVisible({ timeout: 20_000 });

    await page.getByLabel("Action title").fill("Prepare the buyer discovery guide");
    await page.getByLabel("What needs to be done?").fill("Write neutral questions about the buyer's current process, pain points and alternatives.");
    await page.getByRole("button", { name: "Add first action" }).click();
    await expect(page.getByText("Your next action is already on Today", { exact: false })).toBeVisible({ timeout: 20_000 });

    await navigateTo(page, "Today");
    await expect(page.getByRole("heading", { name: "Develop and test an operations advisory offer" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Prepare the buyer discovery guide" })).toBeVisible();
    await page.getByRole("button", { name: "Accept this action" }).click();
    await page.getByRole("button", { name: "Start working" }).click();
    await page.getByLabel("What did you complete?").fill("Buyer discovery guide drafted and reviewed.");
    await page.getByLabel("Evidence reference").fill(`test-evidence-${suffix}`);
    await page.getByRole("button", { name: "Record completion" }).click();

    await expect(page.getByRole("heading", { name: "Choose the first action" })).toBeVisible({ timeout: 20_000 });
    const profile = await db.collection("advancement_profiles").doc(actor.uid).get();
    const goals = await db.collection("advancement_goals").where("uid", "==", actor.uid).get();
    const plans = await db.collection("advancement_plans").where("uid", "==", actor.uid).get();
    const actions = await db.collection("advancement_actions").where("uid", "==", actor.uid).get();
    expect(profile.exists).toBe(true);
    expect(goals.docs[0]?.data().status).toBe("active");
    expect(plans.docs[0]?.data().approvalStatus).toBe("approved");
    expect(actions.docs[0]?.data().status).toBe("completed");
    expect(actions.docs[0]?.data().completionEvidenceRefs[0]?.provenance).toBe("user_reported");
  } finally {
    if (actor) {
      for (const collection of ["advancement_goals", "advancement_plans", "advancement_actions", "advancement_milestones"]) {
        const snapshot = await db.collection(collection).where("uid", "==", actor.uid).get();
        const batch = db.batch();
        snapshot.docs.forEach((document) => batch.delete(document.ref));
        if (!snapshot.empty) await batch.commit();
      }
      await db.collection("advancement_profiles").doc(actor.uid).delete().catch(() => {});
      await db.collection("users").doc(actor.uid).delete().catch(() => {});
      await adminAuth.deleteUser(actor.uid).catch(() => {});
    }
    await deleteApp(adminApp);
  }
});
