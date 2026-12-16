#!/usr/bin/env node
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "../backend/src/firebase.js";
import { config } from "../backend/src/config.js";

const TARGET_SECONDS = 30;
const QUIZZES = [
  { id: "quiz_df9bedbaf64340fbb060966439220a3c", label: "Week 1 – The Clinical Challenge" },
  { id: "quiz_417a26c13ed041f3804811905822b72a", label: "Week 2 – The Therapeutics Challenge" },
  { id: "quiz_5a47974d66664eb4840a32d69e959f8e", label: "Week 3 – The Pharmacy Practice Challenge" },
  { id: "quiz_635d56ed97c0402a8d3111b382bbc413", label: "Week 4 – The Grand Finale" },
];
const apply = process.argv.includes("--apply");
const allowedStatuses = new Set(["APPROVED", "PUBLISHED", "REGISTRATION_OPEN", "REGISTRATION_CLOSED"]);

async function main() {
  if (config.projectId !== "quizare-prod" || config.firestoreDatabaseId !== "(default)") {
    throw new Error(`Refusing to run outside quizare-prod/(default). Resolved ${config.projectId}/${config.firestoreDatabaseId}.`);
  }
  if (config.nodeEnv !== "production") {
    throw new Error('Set NODE_ENV="production" for this one-off production operation.');
  }

  const adminUid = process.env.ADMIN_UID?.trim();
  if (!adminUid) throw new Error("ADMIN_UID is required to attribute the audit log to the acting administrator.");
  const admin = await adminAuth.getUser(adminUid);
  const claims = admin.customClaims ?? {};
  const roles = Array.isArray(claims.roles) ? claims.roles : [];
  if (claims.admin !== true && !roles.includes("ADMIN")) {
    throw new Error("ADMIN_UID does not have the required ADMIN custom claim.");
  }
  if (admin.disabled || !admin.emailVerified) {
    throw new Error("The acting administrator account must be active and email-verified.");
  }

  console.log(`Project: ${config.projectId}/(default)`);
  console.log(`Mode: ${apply ? "APPLY" : "DRY RUN"}`);
  console.log(`Target: ${TARGET_SECONDS} seconds per question`);

  const plans = [];
  for (const item of QUIZZES) {
    const quizRef = adminDb.collection("quizzes").doc(item.id);
    const [quizSnapshot, questionsSnapshot, attemptsSnapshot] = await Promise.all([
      quizRef.get(),
      quizRef.collection("questions").orderBy("orderIndex").get(),
      adminDb.collection("quiz_attempts").where("quizId", "==", item.id).limit(1).get(),
    ]);
    if (!quizSnapshot.exists) throw new Error(`${item.label}: quiz document not found.`);
    const quiz = quizSnapshot.data();
    if (!allowedStatuses.has(String(quiz.status))) {
      throw new Error(`${item.label}: status ${String(quiz.status)} is not eligible for a pre-start timer update.`);
    }
    if (!Number.isFinite(quiz.startTimeMs) || quiz.startTimeMs <= Date.now()) {
      throw new Error(`${item.label}: quiz has already reached its scheduled start time.`);
    }
    if (attemptsSnapshot.size > 0) {
      throw new Error(`${item.label}: an official attempt already exists; refusing to alter timing.`);
    }
    if (!Number.isSafeInteger(quiz.questionCount) || questionsSnapshot.size !== quiz.questionCount || questionsSnapshot.size < 1) {
      throw new Error(`${item.label}: question count mismatch (quiz says ${quiz.questionCount}, found ${questionsSnapshot.size}).`);
    }
    const overrideCount = questionsSnapshot.docs.filter((doc) => doc.data().timerSeconds !== undefined).length;
    const currentDefault = quiz.questionTimerSeconds ?? null;
    plans.push({ ...item, quizRef, quiz, questions: questionsSnapshot.docs, overrideCount, currentDefault });
    console.log(`\n${item.label}`);
    console.log(`  status: ${quiz.status} (will remain unchanged)`);
    console.log(`  questions: ${questionsSnapshot.size}`);
    console.log(`  current quiz default: ${currentDefault ?? "unset"} seconds`);
    console.log(`  questions with individual overrides: ${overrideCount}`);
    console.log(`  new effective timer: ${TARGET_SECONDS} seconds for all questions`);
  }

  if (!apply) {
    console.log("\nDRY RUN COMPLETE. No Firestore documents were changed.");
    console.log("Review the four records above, then rerun with --apply to commit the update.");
    return;
  }

  for (const plan of plans) {
    await adminDb.runTransaction(async (tx) => {
      const [quizSnapshot, questionsSnapshot, attemptsSnapshot] = await Promise.all([
        tx.get(plan.quizRef),
        tx.get(plan.quizRef.collection("questions").orderBy("orderIndex")),
        tx.get(adminDb.collection("quiz_attempts").where("quizId", "==", plan.id).limit(1)),
      ]);
      if (!quizSnapshot.exists) throw new Error(`${plan.label}: quiz disappeared before update.`);
      const quiz = quizSnapshot.data();
      if (quiz.status !== plan.quiz.status ||
          Number(quiz.questionSetRevision ?? 1) !== Number(plan.quiz.questionSetRevision ?? 1)) {
        throw new Error(`${plan.label}: status or question-set revision changed after preflight; rerun dry-run.`);
      }
      if (!allowedStatuses.has(String(quiz.status)) || Number(quiz.startTimeMs) <= Date.now() ||
          attemptsSnapshot.size > 0 || questionsSnapshot.size !== plan.questions.length) {
        throw new Error(`${plan.label}: eligibility changed after preflight; refusing update.`);
      }
      const nextRevision = Number(quiz.questionSetRevision ?? 1) + 1;
      for (const questionDoc of questionsSnapshot.docs) {
        tx.update(questionDoc.ref, { timerSeconds: TARGET_SECONDS, questionSetRevision: nextRevision });
      }
      tx.update(plan.quizRef, {
        questionTimerSeconds: TARGET_SECONDS,
        questionSetRevision: nextRevision,
        questionSetUpdatedAtMs: Date.now(),
        updatedAt: FieldValue.serverTimestamp(),
        updatedAtMs: Date.now(),
      });
      const auditRef = adminDb.collection("audit_logs").doc();
      tx.create(auditRef, {
        actorId: adminUid,
        actorName: admin.displayName || admin.email || "QUIZARE administrator",
        action: "QUIZ_QUESTION_TIMERS_UPDATED",
        targetId: plan.id,
        summary: `Set the quiz default and all ${questionsSnapshot.size} question timers to ${TARGET_SECONDS} seconds. Quiz status preserved as ${quiz.status}.`,
        createdAt: FieldValue.serverTimestamp(),
      });
    });
    console.log(`UPDATED ${plan.label}: ${plan.questions.length} questions at ${TARGET_SECONDS}s; status preserved.`);
  }
  console.log("\nAll four quiz timer updates committed. Verify the quiz defaults and every question override before proceeding.");
}

main().catch((error) => {
  console.error("\nTIMER UPDATE STOPPED:", error.message);
  process.exitCode = 1;
});
