import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import type { SqlPool } from "./postgres-learning-progress.repository.js";
import { PostgresResultDisputeRepository } from "./postgres-result-dispute.repository.js";
import { ResultDisputeService } from "../services/result-dispute.service.js";

const databaseUrl = process.env.QUIZARE_TEST_DATABASE_URL;

test("PostgreSQL dispute repository submits idempotently, decides independently and permits one appeal", { skip: !databaseUrl }, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 4 });
  const suffix = randomUUID().replace(/-/g, "");
  const quizId = `dispute-repo-quiz-${suffix}`;
  const attemptId = `dispute-repo-attempt-${suffix}`;
  const submitter = `dispute-repo-user-${suffix}`;
  const creator = `dispute-repo-creator-${suffix}`;
  const reviewer = `dispute-repo-reviewer-${suffix}`;
  const moderator = `dispute-repo-moderator-${suffix}`;
  const firstAdmin = `dispute-repo-admin-a-${suffix}`;
  const appealAdmin = `dispute-repo-admin-b-${suffix}`;
  const service = new ResultDisputeService(new PostgresResultDisputeRepository(pool as unknown as SqlPool));
  const submission = {
    quizId, submittedBy: submitter, type: "FAIRPLAY" as const, attemptId,
    reason: "I dispute the FairPlay flag because the submitted evidence omits relevant session context.",
    evidenceReferences: ["case:evidence-1"],
  };
  try {
    const ready = await pool.query("SELECT to_regclass('public.result_disputes') IS NOT NULL AS ready");
    assert.equal(ready.rows[0]?.ready, true, "Numbered migrations must run before adapter integration tests.");
    await pool.query(
      "INSERT INTO quizzes (id,status,challenge_type,creator_id,reviewer_id,moderator_id) VALUES ($1,'COMPLETED','FREE',$2,$3,$4)",
      [quizId, creator, reviewer, moderator],
    );
    await pool.query(
      "INSERT INTO quiz_attempts (id,quiz_id,user_id,status,question_order,current_question_index) VALUES ($1,$2,$3,'SUBMITTED',ARRAY['q1']::text[],1)",
      [attemptId, quizId, submitter],
    );

    const [created, retry] = await Promise.all([
      service.submit(submission), service.submit(submission),
    ]);
    assert.notEqual(created.alreadyApplied, retry.alreadyApplied);
    assert.equal(retry.dispute.id, created.dispute.id);
    const openQueue = await service.listForReview({ isAdministrator: true, isVerifiedEmail: true });
    assert.equal(openQueue.disputes.some((row) => row.id === created.dispute.id), true);
    assert.equal((await service.listMine(quizId, submitter)).length, 1);

    await assert.rejects(() => service.decide({
      disputeId: created.dispute.id, actorId: creator, actorName: "Challenge Creator",
      outcome: "UPHELD", note: "Creator cannot independently review this participant dispute.",
    }, { isAdministrator: true, isVerifiedEmail: true }), /independent|conflict/i);

    const decided = await service.decide({
      disputeId: created.dispute.id, actorId: firstAdmin, actorName: "Independent Admin",
      outcome: "UPHELD", note: "The original evidence supports the FairPlay decision.",
    }, { isAdministrator: true, isVerifiedEmail: true });
    assert.equal(decided.alreadyApplied, false);
    const decisionRetry = await service.decide({
      disputeId: created.dispute.id, actorId: firstAdmin, actorName: "Independent Admin",
      outcome: "UPHELD", note: "The original evidence supports the FairPlay decision.",
    }, { isAdministrator: true, isVerifiedEmail: true });
    assert.equal(decisionRetry.alreadyApplied, true);

    const appealCommand = {
      ...submission, reason: "I appeal the original decision because additional session context was not considered.",
      appealOf: created.dispute.id, attemptId: undefined,
    };
    const [appeal, appealRetry] = await Promise.all([
      service.submit(appealCommand), service.submit(appealCommand),
    ]);
    assert.equal(appeal.dispute.attemptId, attemptId);
    assert.notEqual(appeal.alreadyApplied, appealRetry.alreadyApplied);

    await assert.rejects(() => service.decide({
      disputeId: appeal.dispute.id, actorId: firstAdmin, actorName: "Original Admin",
      outcome: "OVERTURNED", note: "This reviewer cannot decide their own original decision.",
    }, { isAdministrator: true, isVerifiedEmail: true }), /independent|conflict/i);

    const appealDecision = await service.decide({
      disputeId: appeal.dispute.id, actorId: appealAdmin, actorName: "Appeal Admin",
      outcome: "OVERTURNED", note: "The appeal adds material context and is upheld.",
    }, { isAdministrator: true, isVerifiedEmail: true });
    assert.equal(appealDecision.status, "DECIDED");

    await assert.rejects(() => service.submit({
      ...submission, reason: "A second appeal must be rejected because the parent already has an appeal.",
      appealOf: created.dispute.id, attemptId: undefined,
    }), /appeal|already/i);

    const rows = await service.listMine(quizId, submitter);
    assert.equal(rows.length, 2);
    assert.equal(rows.find((row) => row.id === appeal.dispute.id)?.decision?.reviewedBy, appealAdmin);
    const published = await pool.query("SELECT count(*)::int AS count FROM leaderboard_entries WHERE quiz_id=$1", [quizId]);
    assert.equal(published.rows[0]?.count, 0);
  } finally {
    await pool.end();
  }
});


test("PostgreSQL dispute participation accepts only confirmed registration states", { skip: !databaseUrl }, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 4 });
  const suffix = randomUUID().replace(/-/g, "");
  const quizId = `registration-dispute-quiz-${suffix}`;
  const creator = `registration-dispute-creator-${suffix}`;
  const service = new ResultDisputeService(new PostgresResultDisputeRepository(pool as unknown as SqlPool));
  const submit = (submittedBy: string) => service.submit({
    quizId, submittedBy, type: "PAYOUT",
    reason: "I am requesting a review of the reward payout eligibility and recorded settlement status.",
    evidenceReferences: ["payment:case-opaque-1"],
  });
  try {
    const ready = await pool.query("SELECT to_regclass('public.quiz_registrations') IS NOT NULL AS ready");
    assert.equal(ready.rows[0]?.ready, true, "Migration 0008 must run before registration participation tests.");
    await pool.query(
      "INSERT INTO quizzes (id,status,challenge_type,creator_id) VALUES ($1,'COMPLETED','REWARD',$2)",
      [quizId, creator],
    );

    for (const [index, paymentStatus] of ["FREE_CONFIRMED", "VERIFIED_PAID"].entries()) {
      const userId = `confirmed-registration-${index}-${suffix}`;
      await pool.query(
        `INSERT INTO quiz_registrations (id,quiz_id,user_id,payment_status,registered_at_ms)
         VALUES ($1,$2,$3,$4,$5)`,
        [`reg_${quizId}_${userId}`, quizId, userId, paymentStatus, Date.now()],
      );
      const outcome = await submit(userId);
      assert.equal(outcome.dispute.submittedBy, userId);
      assert.equal(outcome.dispute.attemptId, null);
      assert.equal(outcome.alreadyApplied, false);
    }

    for (const [index, paymentStatus] of ["REFUNDED", "PENDING", "PAYMENT_FAILED"].entries()) {
      const userId = `ineligible-registration-${index}-${suffix}`;
      await pool.query(
        `INSERT INTO quiz_registrations (id,quiz_id,user_id,payment_status,registered_at_ms)
         VALUES ($1,$2,$3,$4,$5)`,
        [`reg_${quizId}_${userId}`, quizId, userId, paymentStatus, Date.now()],
      );
      await assert.rejects(
        () => submit(userId),
        (error: unknown) => Boolean(error && typeof error === "object"
          && "code" in error && error.code === "DISPUTE_PARTICIPATION_REQUIRED"),
      );
    }

    const creatorOutcome = await submit(creator);
    assert.equal(creatorOutcome.dispute.submittedBy, creator);

    await assert.rejects(
      () => pool.query(
        `INSERT INTO quiz_registrations (id,quiz_id,user_id,payment_status,registered_at_ms)
         VALUES ($1,$2,$3,'FREE_CONFIRMED',$4)`,
        [`reg-duplicate-${suffix}`, quizId, `confirmed-registration-0-${suffix}`, Date.now()],
      ),
      /quiz_registrations_quiz_id_user_id_key|duplicate key/i,
    );
  } finally {
    await pool.end();
  }
});
