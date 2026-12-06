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

test("public professional profile links open without requiring an account", async ({ page }) => {
  await page.goto("/p/profile_that_does_not_exist");
  await expect(page.getByRole("heading", { name: "This profile is not available" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Explore UPSHIFT/ })).toBeVisible();
});

test("signed-out visitors can open sign-in from the public home page", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Where professional knowledge becomes/ })).toBeVisible();
  await page.getByRole("button", { name: "Join QUIZARE", exact: true }).click();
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

    // A new member should have useful next steps before completing profile/goal setup.
    await expect(page.getByRole("heading", { name: "You don't need a complete plan to make a start." })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: /Set a direction/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Learn something useful/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /Test your knowledge/ })).toBeVisible();

    await navigateTo(page, "Build");
    await expect(page.getByRole("navigation", { name: "Build workspace sections" })).toBeVisible();
    await page.getByRole("button", { name: "Portfolio", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Professional portfolio" })).toBeVisible();
    await page.getByRole("button", { name: "My work", exact: true }).click();
    await expect(page.getByRole("heading", { name: "A little about your experience" })).toBeVisible();

    const experienceForm = page.locator("form").filter({ hasText: "A little about your experience" });
    await experienceForm.getByRole("textbox", { name: "Profession", exact: true }).fill("Operations consultant");
    await experienceForm.getByLabel("Industry").fill("Professional services");
    await experienceForm.getByLabel("Skills you choose to identify").fill("process analysis, research, facilitation");
    await experienceForm.getByLabel("Interests").fill("operations improvement, small business");
    await experienceForm.getByLabel("What would you like to achieve?").fill("Develop a useful advisory service, test it with buyers");
    await page.getByRole("button", { name: "Continue to your goal" }).click();
    await expect(page.getByRole("heading", { name: "Choose one meaningful goal" })).toBeVisible();
    await page.getByLabel("Goal title").fill("Develop and test an operations advisory offer");
    await page.getByLabel("What is this goal about?").fill("Package existing operational experience into a scoped service and test buyer interest.");
    const goalForm = page.locator("form").filter({ hasText: "Choose one meaningful goal" });
    await goalForm.getByLabel("Desired outcome").fill("A clearly scoped service and documented feedback from prospective buyers.");
    await page.getByRole("button", { name: "Save and activate goal" }).click();

    await expect(page.getByRole("button", { name: "Edit professional context" })).toBeVisible({ timeout: 20_000 });
    await page.getByRole("button", { name: "Edit professional context" }).click();
    await page.getByRole("textbox", { name: "Profession", exact: true }).fill("Operations strategist");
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
    await expect(page.getByText("Active primary goal", { exact: true })).toBeVisible();
    await expect(page.getByText("Interview prospective buyers, identify one repeated operational problem, then define a small and deliverable service.", { exact: true })).toBeVisible();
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
    expect(profile.data()?.professionalIdentity.profession).toBe("Operations strategist");
    expect(goals.docs[0]?.data().status).toBe("active");
    expect(goals.docs[0]?.data().description).toBe("Package operational experience into a scoped service, test buyer interest and refine from feedback.");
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


test("an authenticated user can take an opportunity through research, offer, sample review, market feedback and Advancement evidence", async ({ page }) => {
  test.setTimeout(180_000);
  process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";
  process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";

  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`.replace(/[^a-zA-Z0-9_-]/g, "_");
  const adminApp = initializeApp({ projectId: "demo-quizare" }, `upshift-opportunity-${suffix}`);
  const adminAuth = getAuth(adminApp);
  const db = getFirestore(adminApp);
  let actor: Actor | null = null;

  try {
    actor = await createActor(adminAuth, db, suffix);
    const now = Date.now();
    const goalId = `opportunity_goal_${suffix}`;
    const planId = `opportunity_plan_${suffix}`;
    await db.collection("advancement_profiles").doc(actor.uid).set({
      uid: actor.uid, schemaVersion: 1,
      professionalIdentity: { profession: "Pharmacist", industry: "Community pharmacy" },
      selfReportedSkills: ["research"], interests: ["operations"], ambitions: ["build a service"],
      resourceConstraints: [], communicationPreferences: [], verifiedCapabilities: [],
      currentPrimaryGoalId: goalId, profileCompleteness: 100, lastReviewedAtMs: null,
      createdAtMs: now, updatedAtMs: now,
    });
    await db.collection("advancement_goals").doc(goalId).set({
      id: goalId, uid: actor.uid, title: "Develop a pharmacy operations service",
      description: "Create and test a bounded operational service with prospective buyers.",
      category: "Professional opportunity", desiredOutcome: "A tested offer with documented work and feedback.",
      constraints: [], priority: "normal", status: "active", source: "user_created",
      isPrimary: true, planVersionCounter: 1, approvedPlanId: planId,
      createdAtMs: now, updatedAtMs: now,
    });
    await db.collection("advancement_plans").doc(planId).set({
      id: planId, uid: actor.uid, goalId, version: 1,
      strategySummary: "Research a buyer problem, build a scoped sample and test it.",
      assumptions: [], milestones: [], weeklyFocus: ["Research and build"],
      recommendedLearningRefs: [], recommendedProjectRefs: [], recommendedChallengeRefs: [],
      approvalStatus: "approved", approvedAtMs: now, supersedesPlanId: null,
      createdAtMs: now, updatedAtMs: now,
    });

    await signIn(page, actor);
    await navigateTo(page, "Build");
    await page.getByRole("button", { name: "Opportunities", exact: true }).click();
    const workspace = page.getByRole("region", { name: "Turn an idea into evidence." });
    await expect(workspace.getByRole("heading", { name: "Turn an idea into evidence." })).toBeVisible();

    await workspace.getByLabel("Opportunity title").fill("Pharmacy stock reliability sprint");
    await workspace.getByLabel("Who has this problem?").fill("Independent community pharmacy owners");
    await workspace.getByLabel("Problem", { exact: true }).fill("Expiry and replenishment risks are difficult to prioritise.");
    await workspace.getByLabel("Desired outcome").fill("A reliable baseline and practical action plan.");
    await workspace.getByRole("button", { name: "Save opportunity" }).click();
    await expect(workspace.getByText("Opportunity saved.", { exact: false })).toBeVisible();

    await workspace.getByLabel("Source title").fill("Discovery conversation 01");
    await workspace.getByLabel("Summary", { exact: true }).fill("A pharmacy owner described manual expiry reviews and late replenishment decisions.");
    await workspace.getByLabel("Findings (comma-separated)").fill("Expiry review is manual,Replenishment decisions are often reactive");
    await workspace.getByLabel("Limitations (comma-separated)").fill("One conversation only,No independent sales data");
    await workspace.getByRole("button", { name: "Save research" }).click();
    await expect(workspace.getByText("Research record saved", { exact: false })).toBeVisible();

    await workspace.getByRole("button", { name: "Offer", exact: true }).click();
    await workspace.getByLabel("Buyer problem").fill("Expiry exposure is difficult to see early.");
    await workspace.getByLabel("Outcome", { exact: true }).fill("A clear baseline and prioritised action plan.");
    await workspace.getByLabel("Scope").fill("Review consented SKU-level inventory and sales data.");
    await workspace.getByLabel("Method").fill("Review data, identify exceptions and present findings.");
    await workspace.getByRole("button", { name: "Save new offer version" }).click();
    await expect(workspace.getByText("Offer version 1 saved", { exact: false })).toBeVisible();

    await workspace.getByRole("button", { name: "Samples & review" }).click();
    await workspace.getByLabel("Artifact title").fill("Synthetic sample stock report");
    await workspace.getByLabel("Summary", { exact: true }).fill("A representative report built from invented sample data.");
    await workspace.getByLabel("Sample content").fill("SAMPLE DATA ONLY\nSKU-A: expiry in 30 days; proposed action: review stock rotation.\nSKU-B: low movement; proposed action: assess replenishment quantity.");
    await workspace.getByRole("button", { name: "Save private sample" }).click();
    await expect(workspace.getByText("Sample content saved privately", { exact: false })).toBeVisible();

    await workspace.getByRole("combobox", { name: "Sample", exact: true }).selectOption({ label: "Synthetic sample stock report" });
    await workspace.getByLabel("Review summary").fill("The report is clear, but the proposed impact needs evidence.");
    await workspace.getByLabel("Notes").fill("The example uses synthetic data and must not imply measured savings.");
    await workspace.getByLabel("Unsupported claims to remove or prove (comma-separated)").fill("Guaranteed reduction in expiry losses");
    await workspace.getByRole("button", { name: "Save self-review" }).click();
    await expect(workspace.getByText("Self-review saved", { exact: false })).toBeVisible();

    await workspace.getByRole("button", { name: "Market test" }).click();
    await workspace.getByLabel("Hypothesis").fill("Independent pharmacy owners will agree to review a sample report.");
    await workspace.getByRole("button", { name: "Save market test" }).click();
    await expect(workspace.getByText("Market test plan saved", { exact: false })).toBeVisible();
    await workspace.getByRole("button", { name: "Start test" }).click();
    await workspace.getByLabel("What happened?").fill("One owner reviewed the sample and requested a follow-up discussion.");
    await workspace.getByRole("button", { name: "Save feedback" }).click();
    await expect(workspace.getByText("Feedback recorded as user-reported evidence", { exact: false })).toBeVisible();

    await workspace.getByRole("button", { name: "Evidence" }).click();
    const artifactEvidence = workspace.locator("article").filter({ hasText: "Synthetic sample stock report" }).last();
    await artifactEvidence.getByRole("button", { name: "Add to my Advancement record" }).click();
    await expect(workspace.getByRole("status").filter({ hasText: "Evidence linked to a completed Advancement action" })).toBeVisible({ timeout: 20_000 });

    const opportunities = await db.collection("upshift_opportunities").where("uid", "==", actor.uid).get();
    const research = await db.collection("upshift_research_evidence").where("uid", "==", actor.uid).get();
    const offers = await db.collection("upshift_offer_versions").where("uid", "==", actor.uid).get();
    const artifacts = await db.collection("upshift_sample_artifacts").where("uid", "==", actor.uid).get();
    const reviews = await db.collection("upshift_artifact_reviews").where("uid", "==", actor.uid).get();
    const tests = await db.collection("upshift_market_tests").where("uid", "==", actor.uid).get();
    const feedback = await db.collection("upshift_market_feedback").where("uid", "==", actor.uid).get();
    const actions = await db.collection("advancement_actions").where("uid", "==", actor.uid).get();
    expect(opportunities.size).toBe(1);
    expect(opportunities.docs[0]?.data().linkedGoalId).toBe(goalId);
    expect(research.size).toBe(1);
    expect(offers.size).toBe(1);
    expect(artifacts.size).toBe(1);
    expect(artifacts.docs[0]?.data().reviewStatus).toBe("changes_requested");
    expect(reviews.size).toBe(1);
    expect(tests.docs[0]?.data().status).toBe("in_progress");
    expect(feedback.size).toBe(1);
    expect(actions.docs.some((doc) => doc.data().status === "completed" &&
      doc.data().completionEvidenceRefs?.some((ref: { resourceId: string }) => ref.resourceId === artifacts.docs[0]?.id))).toBe(true);
  } finally {
    if (actor) {
      const collections = [
        "upshift_opportunities", "upshift_research_evidence", "upshift_offer_versions",
        "upshift_sample_artifacts", "upshift_artifact_reviews", "upshift_market_tests",
        "upshift_market_feedback", "advancement_goals", "advancement_plans",
        "advancement_actions", "advancement_milestones",
      ];
      for (const collection of collections) {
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

test("an artifact owner can invite an independent reviewer and receive version-bound feedback", async ({ page, browser }) => {
  test.setTimeout(180_000);
  process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";
  process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";

  const suffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`.replace(/[^a-zA-Z0-9_]/g, "_");
  const adminApp = initializeApp({ projectId: "demo-quizare" }, `upshift-peer-review-${suffix}`);
  const adminAuth = getAuth(adminApp);
  const db = getFirestore(adminApp);
  const reviewerPage = await browser.newPage();
  let owner: Actor | null = null;
  let reviewer: Actor | null = null;

  try {
    owner = await createActor(adminAuth, db, suffix + "_owner");
    reviewer = await createActor(adminAuth, db, suffix + "_reviewer");

    await signIn(page, owner);
    await navigateTo(page, "Build");
    await page.getByRole("button", { name: "Opportunities", exact: true }).click();
    const workspace = page.getByRole("region", { name: "Turn an idea into evidence." });
    await expect(workspace.getByRole("heading", { name: "Turn an idea into evidence." })).toBeVisible();

    await workspace.getByLabel("Opportunity title").fill("Independent peer review acceptance test");
    await workspace.getByLabel("Who has this problem?").fill("Professional service buyers");
    await workspace.getByLabel("Problem", { exact: true }).fill("A sample deliverable needs an independent quality assessment.");
    await workspace.getByLabel("Desired outcome").fill("Receive version-bound feedback from another member.");
    await workspace.getByRole("button", { name: "Save opportunity" }).click();
    await expect(workspace.getByText("Opportunity saved.", { exact: false })).toBeVisible();

    await workspace.getByRole("button", { name: "Offer", exact: true }).click();
    await workspace.getByLabel("Buyer problem").fill("The buyer needs a clear and reviewable sample deliverable.");
    await workspace.getByLabel("Outcome", { exact: true }).fill("A documented assessment of one defined sample.");
    await workspace.getByLabel("Scope").fill("Review one synthetic demonstration artifact.");
    await workspace.getByLabel("Method").fill("Inspect the sample against evidence quality and clarity criteria.");
    await workspace.getByRole("button", { name: "Save new offer version" }).click();
    await expect(workspace.getByText("Offer version 1 saved", { exact: false })).toBeVisible();

    await workspace.getByRole("button", { name: "Samples & review" }).click();
    await workspace.getByLabel("Artifact title").fill("Peer review demonstration sample");
    await workspace.getByLabel("Summary", { exact: true }).fill("A synthetic sample created only to verify independent review.");
    await workspace.getByLabel("Sample content").fill("DEMONSTRATION ONLY\nThis artifact contains synthetic content and no client or patient information.");
    await workspace.getByRole("button", { name: "Save private sample" }).click();
    await expect(workspace.getByText("Sample content saved privately", { exact: false })).toBeVisible();

    // The local emulator has no malware scanner: uploads must fail closed before a file record is created.
    await workspace.locator('input[type="file"]').setInputFiles({
      name: "synthetic-proof.txt", mimeType: "text/plain",
      buffer: Buffer.from("Synthetic attachment used only for the fail-closed browser check."),
    });
    await expect(workspace.getByRole("alert").filter({ hasText: "malware scanning is not configured" })).toBeVisible();
    expect((await db.collection("upshift_artifact_files").where("ownerUid", "==", owner.uid).get()).size).toBe(0);

    await workspace.getByLabel("QUIZARE reviewer handle").fill(`upshift_test_${suffix}_reviewer`);
    await workspace.getByRole("button", { name: "Find reviewer" }).click();
    await expect(workspace.getByText("@upshift_test_" + suffix + "_reviewer", { exact: true })).toBeVisible();
    await workspace.getByRole("checkbox").check();
    await workspace.getByRole("button", { name: "Invite for 7 days" }).click();
    await expect(workspace.getByRole("status").filter({ hasText: "seven-day invitation is now available" })).toBeVisible();

    await signIn(reviewerPage, reviewer);
    await navigateTo(reviewerPage, "Build");
    await reviewerPage.getByRole("button", { name: "Opportunities", exact: true }).click();
    const inbox = reviewerPage.getByRole("region", { name: "Independent review invitations" });
    await expect(inbox.getByRole("heading", { name: "Reviews shared with you" })).toBeVisible();
    await inbox.getByRole("button", { name: "Accept & review" }).click();
    await expect(inbox.getByRole("heading", { name: "Peer review demonstration sample" })).toBeVisible();
    await expect(inbox.getByText(/DEMONSTRATION ONLY/)).toBeVisible();
    await inbox.getByLabel("Decision").selectOption("accepted");
    await inbox.getByLabel("Summary").fill("The sample is clearly labelled, uses synthetic content and stays within its stated scope.");
    await inbox.getByLabel("Criterion").fill("Evidence quality and safe presentation");
    await inbox.getByLabel("Result").selectOption("pass");
    await inbox.getByLabel("Notes").fill("No client or patient information is present.");
    await inbox.getByLabel("Unsupported claims (comma-separated)").fill("None identified");
    await inbox.getByRole("button", { name: "Submit independent review" }).click();
    await expect(inbox.getByRole("status").filter({ hasText: "Independent review submitted to the artifact owner." })).toBeVisible();

    await page.reload();
    await navigateTo(page, "Build");
    await page.getByRole("button", { name: "Opportunities", exact: true }).click();
    const ownerWorkspace = page.getByRole("region", { name: "Turn an idea into evidence." });
    await expect(ownerWorkspace.getByRole("heading", { name: "Independent feedback received" })).toBeVisible();
    await expect(ownerWorkspace.getByText("The sample is clearly labelled, uses synthetic content and stays within its stated scope.")).toBeVisible();

    const assignments = await db.collection("upshift_peer_review_assignments").where("ownerUid", "==", owner.uid).get();
    const submissions = await db.collection("upshift_peer_review_submissions").where("ownerUid", "==", owner.uid).get();
    expect(assignments.size).toBe(1);
    expect(assignments.docs[0]?.data().status).toBe("submitted");
    expect(assignments.docs[0]?.data().reviewerUid).toBe(reviewer.uid);
    expect(submissions.size).toBe(1);
    expect(submissions.docs[0]?.data().provenance).toBe("independent_reviewer");
    expect(submissions.docs[0]?.data().reviewerUid).toBe(reviewer.uid);
  } finally {
    const ownerUid = owner?.uid;
    const reviewerUid = reviewer?.uid;
    if (ownerUid) {
      for (const collection of ["upshift_peer_review_assignments", "upshift_peer_review_submissions"]) {
        const rows = await db.collection(collection).where("ownerUid", "==", ownerUid).get();
        const batch = db.batch();
        rows.docs.forEach((doc) => batch.delete(doc.ref));
        if (!rows.empty) await batch.commit();
      }
      for (const collection of ["upshift_opportunities", "upshift_research_evidence", "upshift_offer_versions", "upshift_sample_artifacts", "upshift_artifact_reviews", "upshift_market_tests", "upshift_market_feedback"]) {
        const rows = await db.collection(collection).where("uid", "==", ownerUid).get();
        const batch = db.batch();
        rows.docs.forEach((doc) => batch.delete(doc.ref));
        if (!rows.empty) await batch.commit();
      }
      await db.collection("users").doc(ownerUid).delete().catch(() => {});
      await adminAuth.deleteUser(ownerUid).catch(() => {});
    }
    if (reviewerUid) {
      await db.collection("users").doc(reviewerUid).delete().catch(() => {});
      await adminAuth.deleteUser(reviewerUid).catch(() => {});
    }
    await reviewerPage.close().catch(() => {});
    await deleteApp(adminApp);
  }
});

test("Personal Coach and bounded AI workers expose real unavailable states without simulated output", async ({ page }) => {
  test.setTimeout(120_000);
  process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";
  process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
  const suffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const adminApp = initializeApp({ projectId: "demo-quizare" }, `upshift-coach-${suffix}`);
  const adminAuth = getAuth(adminApp);
  const db = getFirestore(adminApp);
  let actor: Actor | null = null;

  type MockCoachConversation = {
    id: string; title: string;
    messages: Array<{ id: string; role: "user" | "coach"; content: string; mode: "ask" | "plan" | "learn" | "review"; createdAtMs: number }>;
    createdAtMs: number; updatedAtMs: number; lastMode: "ask" | "plan" | "learn" | "review";
  };
  const mockConversations = new Map<string, MockCoachConversation>();
  let allowCoachResponse = false;
  let coachMessageNumber = 0;
  await page.route("**/v1/coach/conversations**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace(/^\/v1\/coach\/conversations/, "");
    if (path === "" && request.method() === "GET") {
      const conversations = [...mockConversations.values()].sort((a, b) => b.updatedAtMs - a.updatedAtMs)
        .map(({ id, title, createdAtMs, updatedAtMs, lastMode }) => ({ id, title, createdAtMs, updatedAtMs, lastMode }));
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ conversations }) });
    }
    if (path === "" && request.method() === "POST") {
      const now = Date.now();
      const conversation: MockCoachConversation = {
        id: "coach_" + suffix, title: "New conversation", messages: [],
        createdAtMs: now, updatedAtMs: now, lastMode: "ask",
      };
      mockConversations.set(conversation.id, conversation);
      return route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ conversation }) });
    }
    const match = path.match(/^\/([^/]+)(?:\/(messages))?$/);
    if (!match) return route.fulfill({ status: 404, body: "Not found" });
    const conversation = mockConversations.get(match[1]!);
    if (!conversation) return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: { code: "COACH_CONVERSATION_NOT_FOUND", message: "Conversation not found." } }) });
    if (!match[2] && request.method() === "GET") {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ conversation }) });
    }
    if (!match[2] && request.method() === "DELETE") {
      mockConversations.delete(conversation.id);
      return route.fulfill({ status: 204 });
    }
    if (match[2] === "messages" && request.method() === "POST") {
      if (!allowCoachResponse) return route.fulfill({
        status: 503, contentType: "application/json",
        body: JSON.stringify({ error: { code: "COACH_NOT_CONFIGURED", message: "Coach generation is not configured in this environment. No simulated response was created." } }),
      });
      const body = request.postDataJSON() as { mode: MockCoachConversation["lastMode"]; message: string };
      const now = Date.now();
      conversation.title = conversation.title === "New conversation" ? body.message.slice(0, 80) : conversation.title;
      conversation.messages.push(
        { id: "user_" + (++coachMessageNumber), role: "user", content: body.message, mode: body.mode, createdAtMs: now },
        { id: "coach_" + (++coachMessageNumber), role: "coach", content: "Synthetic persisted Coach reply.", mode: body.mode, createdAtMs: now },
      );
      conversation.updatedAtMs = now;
      conversation.lastMode = body.mode;
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
        conversation, reply: "Synthetic persisted Coach reply.", mode: body.mode, model: "test-model",
        usage: { inputTokens: 20, outputTokens: 12 }, contextIncluded: { advancement: false, learning: false, build: false },
        persisted: true, actionsExecuted: false,
      }) });
    }
    return route.fulfill({ status: 404, body: "Not found" });
  });
  await page.route("**/v1/ai-workforce/work-items", (route) => route.request().method() === "GET"
    ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ workItems: [] }) })
    : route.fulfill({
      status: 503, contentType: "application/json",
      body: JSON.stringify({ error: { code: "AI_WORKFORCE_NOT_CONFIGURED", message: "AI worker generation is not configured in this environment. No simulated work item was created." } }),
    }));

  try {
    actor = await createActor(adminAuth, db, suffix);
    await signIn(page, actor);
    if ((page.viewportSize()?.width ?? 1440) < 1280) {
      const toggle = page.getByRole("button", { name: /navigation menu/ });
      if (await toggle.getAttribute("aria-expanded") !== "true") await toggle.click();
      await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("button", { name: "Coach", exact: true }).click();
    } else {
      await page.getByRole("button", { name: "Coach", exact: true }).first().click();
    }

    await expect(page.getByRole("heading", { name: "A thinking partner for your next move." })).toBeVisible();
    const modes = page.getByRole("group", { name: "Coach mode" });
    for (const label of ["Ask", "Plan", "Learn", "Review"]) await expect(modes.getByRole("button", { name: new RegExp(label) })).toBeVisible();
    await modes.getByRole("button", { name: /Plan/ }).click();
    await expect(modes.getByRole("button", { name: /Plan/ })).toHaveAttribute("aria-pressed", "true");

    const contextCheckboxes = page.getByRole("checkbox");
    await expect(contextCheckboxes).toHaveCount(6);
    await contextCheckboxes.first().check();
    await page.getByLabel("Your question or task").fill("Help me choose one realistic next step for this week.");
    await page.getByRole("button", { name: "Send to Coach" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "No simulated response was created" })).toBeVisible();
    await expect(contextCheckboxes.first()).not.toBeChecked();

    allowCoachResponse = true;
    await page.getByRole("button", { name: "Send to Coach" }).click();
    await expect(page.getByText("Synthetic persisted Coach reply.")).toBeVisible();
    await page.reload();
    if ((page.viewportSize()?.width ?? 1440) < 1280) {
      const toggle = page.getByRole("button", { name: /navigation menu/ });
      if (await toggle.getAttribute("aria-expanded") !== "true") await toggle.click();
      await page.getByRole("navigation", { name: "Mobile navigation" }).getByRole("button", { name: "Coach", exact: true }).click();
    } else {
      await page.getByRole("button", { name: "Coach", exact: true }).first().click();
    }
    await expect(page.getByRole("paragraph").filter({ hasText: "Help me choose one realistic next step for this week." })).toBeVisible();
    await expect(page.getByText("Synthetic persisted Coach reply.")).toBeVisible();
    await page.getByRole("button", { name: "Delete" }).click();
    await expect(page.getByRole("option", { name: "No saved conversations yet" })).toBeAttached();

    await expect(page.getByRole("heading", { name: "AI Workforce" })).toBeVisible();
    await expect(page.getByText("No worker tasks yet.")).toBeVisible();
    await page.getByLabel("Task objective").fill("Draft a short, scoped proposal from the supplied synthetic notes.");
    await page.getByLabel(/Source material or draft to examine/).fill("Synthetic test notes only.");
    await page.getByRole("button", { name: "Start research task" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "No simulated work item was created" })).toBeVisible();
    await expect(page.getByText("No worker tasks yet.")).toBeVisible();
    await expect(page.getByText("Review generated draft")).toHaveCount(0);
  } finally {
    if (actor) {
      await db.collection("users").doc(actor.uid).delete().catch(() => {});
      await adminAuth.deleteUser(actor.uid).catch(() => {});
    }
    await deleteApp(adminApp);
  }
});

test("Community discussions, replies, reports and moderator decisions complete end to end", async ({ page }) => {
  test.setTimeout(180_000);
  process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";
  process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
  const suffix = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const adminApp = initializeApp({ projectId: "demo-quizare" }, `upshift-community-${suffix}`);
  const adminAuth = getAuth(adminApp);
  const db = getFirestore(adminApp);
  let owner: Actor | null = null;
  let member: Actor | null = null;
  let moderator: Actor | null = null;
  const postTitle = "A community workflow lesson " + suffix;
  const replyBody = "We review short-dated stock together every Monday.";
  const reportDetails = "This post contains a personal detail that should not be visible to members.";

  const isMobile = (page.viewportSize()?.width ?? 1440) < 1280;
  const navigateCommunity = async () => {
    if (isMobile) {
      const mobileNav = page.getByRole("navigation", { name: "Mobile navigation" });
      if (!(await mobileNav.isVisible())) await page.getByRole("button", { name: "Open navigation menu" }).click();
      await mobileNav.getByRole("button", { name: "Community", exact: true }).click();
    } else {
      await page.getByRole("navigation", { name: "Primary navigation" })
        .getByRole("button", { name: "Community", exact: true }).click();
    }
    await expect(page.getByRole("heading", { name: "Learn with other professionals." })).toBeVisible();
  };
  const signOut = async () => {
    if (isMobile) {
      const mobileNav = page.getByRole("navigation", { name: "Mobile navigation" });
      if (!(await mobileNav.isVisible())) await page.getByRole("button", { name: "Open navigation menu" }).click();
      await mobileNav.getByRole("button", { name: "Sign out" }).click();
      if (!(await mobileNav.isVisible())) await page.getByRole("button", { name: "Open navigation menu" }).click();
      await expect(mobileNav.getByRole("button", { name: "Sign in / Register" })).toBeVisible();
    } else {
      await page.getByRole("button", { name: "Sign out" }).click();
      await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
    }
  };

  try {
    owner = await createActor(adminAuth, db, suffix + "_owner");
    member = await createActor(adminAuth, db, suffix + "_member");
    moderator = await createActor(adminAuth, db, suffix + "_mod");
    await adminAuth.setCustomUserClaims(moderator.uid, { roles: ["MODERATOR"], admin: false });

    await signIn(page, owner);
    await navigateCommunity();
    await page.getByLabel("Title").fill(postTitle);
    await page.getByLabel("Your discussion").fill("What practical workflow has helped your team reduce avoidable expiry risk?");
    await page.getByRole("button", { name: "Save discussion" }).click();
    await expect(page.getByRole("status").filter({ hasText: "submitted for moderator review" })).toBeVisible();
    await expect(page.getByText("pending review", { exact: true })).toBeVisible();

    await page.getByLabel("Visibility").selectOption("private");
    await page.getByLabel("Title").fill("Private reflection " + suffix);
    await page.getByLabel("Your discussion").fill("This private reflection must remain visible only to its author.");
    await page.getByRole("button", { name: "Save discussion" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Private draft saved" })).toBeVisible();
    await signOut();

    await signIn(page, member);
    await navigateCommunity();
    await expect(page.getByText(postTitle, { exact: true })).toHaveCount(0);
    await expect(page.getByText("Private reflection " + suffix, { exact: true })).toHaveCount(0);
    await signOut();

    await signIn(page, moderator);
    await navigateCommunity();
    await expect(page.getByRole("heading", { name: "Moderation queue" })).toBeVisible();
    await expect(page.getByText(postTitle, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(page.getByText(postTitle, { exact: true })).toBeVisible();
    await signOut();

    await signIn(page, member);
    await navigateCommunity();
    await expect(page.getByText(postTitle, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "View replies" }).click();
    await page.getByPlaceholder("Add a thoughtful reply…").fill(replyBody);
    await page.getByRole("button", { name: "Reply", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: "Reply submitted for moderator review" })).toBeVisible();
    await signOut();

    await signIn(page, owner);
    await navigateCommunity();
    await page.getByRole("button", { name: "View replies" }).click();
    await expect(page.getByText(replyBody, { exact: true })).toHaveCount(0);
    await signOut();

    await signIn(page, moderator);
    await navigateCommunity();
    await expect(page.getByText(replyBody, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Approve reply" }).click();
    await signOut();

    const commentReportDetails = "A personal detail appears in this reply and should be removed.";
    await signIn(page, owner);
    await navigateCommunity();
    await page.getByRole("button", { name: "View replies" }).click();
    await expect(page.getByText(replyBody, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Report reply", exact: true }).click();
    await page.getByLabel("Reason").last().selectOption("privacy");
    await page.getByPlaceholder("Describe your concern…").last().fill(commentReportDetails);
    await page.getByRole("button", { name: "Send report" }).last().click();
    await expect(page.getByRole("status").filter({ hasText: "Report sent to the moderation team" })).toBeVisible();
    await signOut();

    await signIn(page, moderator);
    await navigateCommunity();
    await expect(page.getByText(commentReportDetails, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Mark action taken" }).click();
    await expect(page.getByText(commentReportDetails, { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Restore reply" }).click();
    await signOut();

    await signIn(page, member);
    await navigateCommunity();
    await page.getByRole("button", { name: "View replies" }).click();
    await expect(page.getByText(replyBody, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Report", exact: true }).click();
    await page.getByLabel("Reason").selectOption("privacy");
    await page.getByPlaceholder("Describe your concern…").fill(reportDetails);
    await page.getByRole("button", { name: "Send report" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Report sent to the moderation team" })).toBeVisible();
    await signOut();

    await signIn(page, moderator);
    await navigateCommunity();
    await expect(page.getByText(reportDetails, { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Mark action taken" }).click();
    await expect(page.getByText(reportDetails, { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Restore", exact: true }).click();
    await signOut();

    await signIn(page, member);
    await navigateCommunity();
    await expect(page.getByText(postTitle, { exact: true })).toBeVisible();
    await expect(page.getByText("Private reflection " + suffix, { exact: true })).toHaveCount(0);
  } finally {
    for (const actor of [owner, member, moderator]) {
      if (!actor) continue;
      for (const [collection, field] of [
        ["upshift_community_posts", "ownerUid"],
        ["upshift_community_comments", "ownerUid"],
        ["upshift_community_reports", "reporterUid"],
        ["upshift_community_moderation_events", "actorUid"],
      ] as const) {
        const rows = await db.collection(collection).where(field, "==", actor.uid).get();
        await Promise.all(rows.docs.map((doc) => doc.ref.delete()));
      }
      await db.collection("users").doc(actor.uid).delete().catch(() => {});
      await adminAuth.deleteUser(actor.uid).catch(() => {});
    }
    await deleteApp(adminApp);
  }
});
