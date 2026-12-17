import assert from "node:assert/strict";
import test from "node:test";
import { createHash, randomUUID } from "node:crypto";
import { Pool } from "pg";
import type { SqlPool } from "./postgres-learning-progress.repository.js";
import { PostgresQuizRegistrationRepository } from "./postgres-quiz-registration.repository.js";
import { QuizRegistrationService } from "../services/quiz-registration.service.js";

const databaseUrl = process.env.QUIZARE_TEST_DATABASE_URL;

test("PostgreSQL registration enforces lifecycle checks and atomically records confirmed membership", { skip: !databaseUrl }, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 8 });
  const suffix = randomUUID().replace(/-/g, "");
  const quizId = `registration-quiz-${suffix}`;
  const creatorId = `registration-creator-${suffix}`;
  const userId = `registration-user-${suffix}`;
  const userName = "Registration participant";
  const nowMs = 1_800_000_000_000;
  const repository = new PostgresQuizRegistrationRepository(pool as unknown as SqlPool);
  const service = new QuizRegistrationService(repository);
  try {
    const schema = await pool.query(
      `SELECT to_regclass('public.quiz_registrations') IS NOT NULL
         AND to_regclass('public.quizzes') IS NOT NULL
         AND to_regclass('public.users') IS NOT NULL
         AND to_regclass('public.quiz_invitations') IS NOT NULL
         AND to_regclass('public.audit_logs') IS NOT NULL AS ready`,
    );
    assert.equal(schema.rows[0]?.ready, true, "The registration integration schema must be applied before tests.");
    await pool.query(
      `INSERT INTO quizzes
        (id,status,challenge_type,creator_id,visibility,start_time_ms,registration_deadline_ms,entry_fee_minor,registered_count,title)
       VALUES ($1,'REGISTRATION_OPEN','FREE',$2,'PUBLIC',$3,$4,0,0,'Registration test')`,
      [quizId, creatorId, nowMs + 3 * 86_400_000, nowMs + 2 * 86_400_000],
    );
    await pool.query(
      "INSERT INTO users (firebase_uid, display_name, suspended) VALUES ($1,$2,false)",
      [userId, userName],
    );

    const [first, duplicate] = await Promise.all([
      service.register({ quizId, userId, userName, emailVerified: true, nowMs }),
      service.register({ quizId, userId, userName, emailVerified: true, nowMs }),
    ]);
    assert.equal(first.registration.paymentStatus, "FREE_CONFIRMED");
    assert.equal(duplicate.registration.paymentStatus, "FREE_CONFIRMED");
    assert.equal([first.alreadyRegistered, duplicate.alreadyRegistered].filter(Boolean).length, 1);
    const stored = await pool.query(
      "SELECT id,payment_status,registered_at_ms FROM quiz_registrations WHERE quiz_id=$1 AND user_id=$2",
      [quizId,userId],
    );
    assert.equal(stored.rows.length, 1);
    assert.equal(stored.rows[0]?.id, `reg_${quizId}_${userId}`);
    assert.equal(stored.rows[0]?.payment_status, "FREE_CONFIRMED");
    const quiz = await pool.query("SELECT registered_count FROM quizzes WHERE id=$1", [quizId]);
    assert.equal(Number(quiz.rows[0]?.registered_count), 1);
    const audit = await pool.query("SELECT action FROM audit_logs WHERE target_id=$1 AND actor_id=$2", [quizId,userId]);
    assert.equal(audit.rows.length, 1);
    assert.equal(audit.rows[0]?.action, "REGISTRATION_CONFIRMED");

    await pool.query("INSERT INTO users (firebase_uid,display_name,suspended) VALUES ($1,'Host',false)", [creatorId]);
    await assert.rejects(() => service.register({ quizId, userId: creatorId, userName: "Host", emailVerified: true, nowMs }),
      (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === "HOST_CANNOT_REGISTER"));
    await pool.query("UPDATE quizzes SET entry_fee_minor=2500 WHERE id=$1", [quizId]);
    await pool.query("INSERT INTO users (firebase_uid,display_name,suspended) VALUES ($1,$2,false)", [`paid-${suffix}`,userName]);
    await assert.rejects(() => service.register({ quizId, userId: `paid-${suffix}`, userName, emailVerified: true, nowMs }),
      (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === "PAID_REGISTRATION_UNAVAILABLE"));

    await pool.query("UPDATE quizzes SET entry_fee_minor=0,visibility='PRIVATE' WHERE id=$1", [quizId]);
    await pool.query("INSERT INTO quiz_invitations (quiz_id,invite_code) VALUES ($1,'SECRET')", [quizId]);
    await pool.query("INSERT INTO users (firebase_uid,display_name,suspended) VALUES ($1,$2,false)", [`private-${suffix}`,userName]);
    await assert.rejects(() => service.register({ quizId, userId: `private-${suffix}`, userName, emailVerified: true, inviteCode:"wrong", nowMs }),
      (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === "INVITATION_INVALID"));
    const privateRegistration=await service.register({quizId,userId:`private-${suffix}`,userName,emailVerified:true,inviteCode:"secret",nowMs});
    assert.equal(privateRegistration.registration.paymentStatus,"FREE_CONFIRMED");

    // Force the final audit insert to fail after registration and counter writes.
    // The repository transaction must roll back both preceding writes.
    const rollbackQuizId = "rollback-quiz-" + suffix;
    const rollbackUserId = "rollback-user-" + suffix;
    const rollbackAuditId = "audit_registration_" + createHash("sha256")
      .update(rollbackQuizId + "\0" + rollbackUserId).digest("hex").slice(0, 40);
    await pool.query(
      "INSERT INTO quizzes (id,status,challenge_type,creator_id,visibility,start_time_ms,registration_deadline_ms,entry_fee_minor,registered_count,title) VALUES ($1,'REGISTRATION_OPEN','FREE',$2,'PUBLIC',$3,$4,0,0,'Rollback test')",
      [rollbackQuizId, creatorId, nowMs + 3 * 86_400_000, nowMs + 2 * 86_400_000],
    );
    await pool.query("INSERT INTO users (firebase_uid,display_name,suspended) VALUES ($1,'Rollback participant',false)", [rollbackUserId]);
    await pool.query(
      "INSERT INTO audit_logs (id,actor_id,actor_name,action,target_id,summary) VALUES ($1,$2,'Existing audit','PREEXISTING',$3,'Conflict fixture')",
      [rollbackAuditId, rollbackUserId, rollbackQuizId],
    );
    await assert.rejects(
      () => service.register({ quizId: rollbackQuizId, userId: rollbackUserId, userName: "Rollback participant", emailVerified: true, nowMs }),
      (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === "23505"),
    );
    const rolledBackRegistration = await pool.query("SELECT id FROM quiz_registrations WHERE quiz_id=$1", [rollbackQuizId]);
    const rolledBackQuiz = await pool.query("SELECT registered_count FROM quizzes WHERE id=$1", [rollbackQuizId]);
    const preservedAudit = await pool.query("SELECT action FROM audit_logs WHERE id=$1", [rollbackAuditId]);
    assert.equal(rolledBackRegistration.rows.length, 0);
    assert.equal(Number(rolledBackQuiz.rows[0]?.registered_count), 0);
    assert.equal(preservedAudit.rows[0]?.action, "PREEXISTING");

    await pool.query("UPDATE quizzes SET status='COMPLETED',visibility='PUBLIC' WHERE id=$1", [quizId]);
    await pool.query("INSERT INTO users (firebase_uid,display_name,suspended) VALUES ($1,$2,false)", [`closed-${suffix}`,userName]);
    await assert.rejects(() => service.register({ quizId, userId: `closed-${suffix}`, userName, emailVerified: true, nowMs }),
      (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === "REGISTRATION_CLOSED"));

    // Suspended members, invalid fees and an already-expired cutoff are
    // rejected independently of the earlier lifecycle scenarios.
    await pool.query(
      "UPDATE quizzes SET status='REGISTRATION_OPEN',visibility='PUBLIC',entry_fee_minor=0,start_time_ms=$2,registration_deadline_ms=$3 WHERE id=$1",
      [quizId, nowMs + 3 * 86_400_000, nowMs + 2 * 86_400_000],
    );
    await pool.query(
      "INSERT INTO users (firebase_uid,display_name,suspended) VALUES ($1,'Suspended participant',true)",
      [`suspended-${suffix}`],
    );
    await assert.rejects(
      () => service.register({ quizId, userId: `suspended-${suffix}`, userName, emailVerified: true, nowMs }),
      (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === "ACCOUNT_SUSPENDED"),
    );

    await pool.query("UPDATE quizzes SET entry_fee_minor=-1 WHERE id=$1", [quizId]);
    await pool.query(
      "INSERT INTO users (firebase_uid,display_name,suspended) VALUES ($1,'Invalid fee participant',false)",
      [`invalid-fee-${suffix}`],
    );
    await assert.rejects(
      () => service.register({ quizId, userId: `invalid-fee-${suffix}`, userName, emailVerified: true, nowMs }),
      (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === "INVALID_ENTRY_FEE"),
    );

    await pool.query("UPDATE quizzes SET entry_fee_minor=0,visibility='UNLISTED' WHERE id=$1", [quizId]);
    await pool.query(
      "INSERT INTO users (firebase_uid,display_name,suspended) VALUES ($1,'Invalid visibility participant',false)",
      [`invalid-visibility-${suffix}`],
    );
    await assert.rejects(
      () => service.register({ quizId, userId: `invalid-visibility-${suffix}`, userName, emailVerified: true, nowMs }),
      (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === "INVALID_QUIZ_VISIBILITY"),
    );

    await pool.query(
      "UPDATE quizzes SET entry_fee_minor=0,visibility='PUBLIC',registration_deadline_ms=$2 WHERE id=$1",
      [quizId, nowMs - 1],
    );
    await pool.query(
      "INSERT INTO users (firebase_uid,display_name,suspended) VALUES ($1,'Expired cutoff participant',false)",
      [`expired-${suffix}`],
    );
    await assert.rejects(
      () => service.register({ quizId, userId: `expired-${suffix}`, userName, emailVerified: true, nowMs }),
      (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === "REGISTRATION_CLOSED"),
    );
  } finally {
    await pool.query("DELETE FROM audit_logs WHERE target_id = ANY($1::text[])", [[quizId, "rollback-quiz-" + suffix]]);
    await pool.query("DELETE FROM quiz_registrations WHERE quiz_id = ANY($1::text[])", [[quizId, "rollback-quiz-" + suffix]]);
    await pool.query("DELETE FROM quiz_invitations WHERE quiz_id = ANY($1::text[])", [[quizId, "rollback-quiz-" + suffix]]);
    await pool.query("DELETE FROM quizzes WHERE id=$1", ["rollback-quiz-" + suffix]);
    await pool.query("DELETE FROM users WHERE firebase_uid=$1", ["rollback-user-" + suffix]);
    await pool.query("DELETE FROM quiz_invitations WHERE quiz_id=$1", [quizId]);
    await pool.query("DELETE FROM users WHERE firebase_uid = ANY($1::text[])", [[userId, creatorId, `paid-${suffix}`, `private-${suffix}`, `closed-${suffix}`, `suspended-${suffix}`, `invalid-fee-${suffix}`, `invalid-visibility-${suffix}`, `expired-${suffix}`]]);
    await pool.query("DELETE FROM quizzes WHERE id=$1", [quizId]);
    await pool.end();
  }
});


test("PostgreSQL registration history uses stable user-scoped cursor pages", { skip: !databaseUrl }, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 8 });
  const suffix = randomUUID().replace(/-/g, "");
  const userId = `registration-page-user-${suffix}`;
  const otherUserId = `registration-page-other-${suffix}`;
  const userName = "Registration page participant";
  const nowMs = 1_800_000_000_000;
  const quizIds = [`page-quiz-a-${suffix}`, `page-quiz-b-${suffix}`, `page-quiz-c-${suffix}`];
  const repository = new PostgresQuizRegistrationRepository(pool as unknown as SqlPool);
  const service = new QuizRegistrationService(repository);
  try {
    await pool.query(
      "INSERT INTO users (firebase_uid,display_name,suspended) VALUES ($1,$2,false),($3,'Other member',false)",
      [userId, userName, otherUserId],
    );
    for (const quizId of quizIds) {
      await pool.query(
        `INSERT INTO quizzes
          (id,status,challenge_type,creator_id,visibility,start_time_ms,registration_deadline_ms,entry_fee_minor,registered_count,title)
         VALUES ($1,'REGISTRATION_OPEN','FREE','registration-page-host','PUBLIC',$2,$3,0,0,'Registration page test')`,
        [quizId, nowMs + 3 * 86_400_000, nowMs + 2 * 86_400_000],
      );
      await service.register({ quizId, userId, userName, emailVerified: true, nowMs });
    }

    const first = await service.listMine({ userId, limit: 2 });
    assert.equal(first.registrations.length, 2);
    assert.ok(first.nextCursor);
    const second = await service.listMine({ userId, limit: 2, cursor: first.nextCursor! });
    assert.equal(second.registrations.length, 1);
    assert.equal(second.nextCursor, null);
    const allIds = [...first.registrations, ...second.registrations].map((item) => item.id);
    assert.equal(new Set(allIds).size, 3);
    assert.deepEqual(allIds, [...allIds].sort());
    assert.deepEqual(allIds, quizIds.map((quizId) => `reg_${quizId}_${userId}`).sort());

    await assert.rejects(
      () => service.listMine({ userId: otherUserId, limit: 2, cursor: first.nextCursor! }),
      (error: unknown) => Boolean(error && typeof error === "object" && "code" in error && error.code === "INVALID_REGISTRATION_CURSOR"),
    );
    const otherMemberPage = await service.listMine({ userId: otherUserId, limit: 2 });
    assert.equal(otherMemberPage.registrations.length, 0);
    assert.equal(otherMemberPage.nextCursor, null);
  } finally {
    await pool.query("DELETE FROM audit_logs WHERE target_id = ANY($1::text[])", [quizIds]);
    await pool.query("DELETE FROM quiz_registrations WHERE quiz_id = ANY($1::text[])", [quizIds]);
    await pool.query("DELETE FROM quizzes WHERE id = ANY($1::text[])", [quizIds]);
    await pool.query("DELETE FROM users WHERE firebase_uid = ANY($1::text[])", [[userId, otherUserId]]);
    await pool.end();
  }
});
