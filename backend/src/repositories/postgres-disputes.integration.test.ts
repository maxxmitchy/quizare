import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { randomUUID, createHash } from "node:crypto";
import { Pool } from "pg";

const databaseUrl = process.env.QUIZARE_TEST_DATABASE_URL;
const disputeId = (value: string) => `dispute_${createHash("sha256").update(value).digest("hex").slice(0, 48)}`;

test("PostgreSQL disputes preserve immutable submissions and require independent appeal reviewers", { skip: !databaseUrl }, async () => {
  const pool = new Pool({ connectionString: databaseUrl, max: 2 });
  const suffix = randomUUID().replace(/-/g, "");
  const quizId = `appeal-quiz-${suffix}`;
  const attemptId = `appeal-attempt-${suffix}`;
  const submitter = `appeal-user-${suffix}`;
  const creator = `appeal-creator-${suffix}`;
  const reviewer = `appeal-reviewer-${suffix}`;
  const moderator = `appeal-moderator-${suffix}`;
  const firstDecisionMaker = `appeal-decision-maker-${suffix}`;
  const independentReviewer = `appeal-independent-${suffix}`;
  const parentId = disputeId(`parent:${suffix}`);
  const appealId = disputeId(`appeal:${suffix}`);
  try {
    for (const path of ["0004_quiz_attempts.sql", "0005_results_publication.sql", "0006_result_governance.sql", "0007_fairplay_disputes.sql"]) {
      await pool.query(await readFile(new URL(`../../migrations/${path}`, import.meta.url), "utf8"));
    }
    await pool.query(
      "INSERT INTO quizzes (id,status,challenge_type,creator_id,reviewer_id,moderator_id) VALUES ($1,'COMPLETED','FREE',$2,$3,$4)",
      [quizId, creator, reviewer, moderator],
    );
    await pool.query(
      "INSERT INTO quiz_attempts (id,quiz_id,user_id,status,question_order,current_question_index) VALUES ($1,$2,$3,'SUBMITTED',ARRAY['q1']::text[],1)",
      [attemptId, quizId, submitter],
    );
    await pool.query(
      `INSERT INTO result_disputes (id,quiz_id,attempt_id,submitted_by,type,reason,evidence_references)
       VALUES ($1,$2,$3,$4,'FAIRPLAY',$5,'["evidence:opaque-1"]'::jsonb)`,
      [parentId, quizId, attemptId, submitter, "I am disputing the FairPlay flag because the session evidence is incomplete."],
    );
    await pool.query(
      "UPDATE result_disputes SET status='DECIDED',decision_outcome='UPHELD',decision_note=$2,reviewed_by=$3,reviewed_at=now() WHERE id=$1",
      [parentId, "The original evidence supports the flag.", firstDecisionMaker],
    );
    await pool.query(
      "INSERT INTO result_dispute_decisions (id,dispute_id,outcome,note,reviewed_by) VALUES ($1,$2,'UPHELD',$3,$4)",
      [`decision-parent-${suffix}`, parentId, "The original evidence supports the flag.", firstDecisionMaker],
    );

    await pool.query(
      `INSERT INTO result_disputes (id,quiz_id,attempt_id,submitted_by,type,reason,evidence_references,appeal_of)
       VALUES ($1,$2,$3,$4,'FAIRPLAY',$5,'[]'::jsonb,$6)`,
      [appealId, quizId, attemptId, submitter, "I appeal the original decision and provide additional context for review.", parentId],
    );
    await pool.query(
      "UPDATE result_disputes SET appeal_submitted_at=now(),appeal_case_id=$2 WHERE id=$1",
      [parentId, appealId],
    );

    await assert.rejects(
      () => pool.query(
        "UPDATE result_disputes SET status='DECIDED',decision_outcome='OVERTURNED',decision_note=$2,reviewed_by=$3,reviewed_at=now() WHERE id=$1",
        [appealId, "The appeal is accepted after further review.", firstDecisionMaker],
      ),
      /Dispute decision is immutable|original decision-maker|conflict/i,
    );
    await pool.query(
      "UPDATE result_disputes SET status='DECIDED',decision_outcome='OVERTURNED',decision_note=$2,reviewed_by=$3,reviewed_at=now() WHERE id=$1",
      [appealId, "The appeal is accepted after further independent review.", independentReviewer],
    );
    await pool.query(
      "INSERT INTO result_dispute_decisions (id,dispute_id,outcome,note,reviewed_by) VALUES ($1,$2,'OVERTURNED',$3,$4)",
      [`decision-appeal-${suffix}`, appealId, "The appeal is accepted after further independent review.", independentReviewer],
    );

    await assert.rejects(
      () => pool.query("UPDATE result_dispute_decisions SET note='rewritten' WHERE dispute_id=$1", [appealId]),
      /append-only/,
    );
    await assert.rejects(
      () => pool.query("UPDATE result_disputes SET reason='rewritten submission reason that is long enough' WHERE id=$1", [parentId]),
      /immutable/,
    );
    await assert.rejects(
      () => pool.query(
        `INSERT INTO result_disputes (id,quiz_id,attempt_id,submitted_by,type,reason,appeal_of)
         VALUES ($1,$2,$3,$4,'FAIRPLAY',$5,$6)`,
        [disputeId(`duplicate-appeal:${suffix}`), quizId, attemptId, submitter,
          "A second appeal should not be accepted for the same parent decision.", parentId],
      ),
      /duplicate key|unique|one-time appeal/i,
    );

    const result = await pool.query(
      "SELECT status,decision_outcome,reviewed_by FROM result_disputes WHERE id=$1",
      [appealId],
    );
    assert.deepEqual(result.rows[0], {
      status: "DECIDED", decision_outcome: "OVERTURNED", reviewed_by: independentReviewer,
    });
    const published = await pool.query("SELECT count(*)::int AS count FROM leaderboard_entries WHERE quiz_id=$1", [quizId]);
    assert.equal(published.rows[0]?.count, 0);
  } finally {
    await pool.end();
  }
});
