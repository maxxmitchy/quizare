import { calculateAttemptScore } from "../domain/attempt-scoring.js";
import {
  evaluateFirstPerfectWinnerCandidate,
  instantWinnerIdempotencyKey,
  isAdminInstantCompetition,
  resolveEffectiveInstantQuizStatus,
  resolveInstantCompetitionClosingTimeMs,
  toPublicInstantWinner,
  type PublicInstantCompetitionWinner,
} from "../domain/admin-instant-competition.js";
import { considerRewardQualifier } from "../domain/reward-challenges.js";
import type { SqlPool } from "./postgres-learning-progress.repository.js";
import type {
  AttemptResultFinalizationRepository, FinalizeAttemptCommand, FinalizedAttemptResult,
} from "./attempt-result-finalization.repository.js";

type AttemptRow = {
  id: string; quiz_id: string; user_id: string; status: string; question_order: string[];
  completed_at_ms: number | string | null; focus_loss_count: number | string;
  reward_accepted_ordinal: number | string | null; reward_accepted_at_ms: number | string | null; is_admin_preview: boolean;
  result_finalized_at_ms: number | string | null;
};
type QuizRow = {
  scoring_config: unknown;
  challenge_type: string | null;
  reward_challenge: unknown;
  creator_id?: string | null;
  status?: string | null;
  start_time_ms?: number | string | null;
  end_time_ms?: number | string | null;
  duration_seconds?: number | string | null;
  competition_mode?: string | null;
  instant_competition?: unknown;
};
type AnswerRow = { question_id: string; selected_option_index: number | string; response_ms: number | string; timed_out: boolean };
type KeyRow = { question_id: string; correct_option_index: number | string };
type InstantWinnerRow = {
  quiz_id: string;
  attempt_id: string;
  user_id: string;
  user_name: string;
  handle: string;
  score: number | string;
  correct_count: number | string;
  total_questions: number | string;
  total_response_ms: number | string;
  accepted_at_ms: number | string;
  confirmed_at_ms: number | string;
};

const reject = (message: string, code: string, status = 409) =>
  Object.assign(new Error(message), { code, status });

function objectValue(value: unknown): Record<string, unknown> {
  if (typeof value === "string") {
    try { const parsed: unknown = JSON.parse(value); return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {}; }
    catch { return {}; }
  }
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function rowToPublicInstantWinner(row: InstantWinnerRow | undefined): PublicInstantCompetitionWinner | null {
  if (!row) return null;
  return toPublicInstantWinner({
    attemptId: row.attempt_id,
    userId: row.user_id,
    userName: row.user_name,
    handle: row.handle,
    score: Number(row.score),
    correctCount: Number(row.correct_count),
    totalQuestions: Number(row.total_questions),
    totalResponseMs: Number(row.total_response_ms),
    acceptedAtMs: Number(row.accepted_at_ms),
    confirmedAtMs: Number(row.confirmed_at_ms),
  });
}

export class PostgresAttemptResultFinalizationRepository implements AttemptResultFinalizationRepository {
  constructor(private readonly pool: SqlPool) {}

  async finalize(command: FinalizeAttemptCommand): Promise<FinalizedAttemptResult> {
    if (!command.attemptId || !command.userId || !Number.isSafeInteger(command.finalizedAtMs) || command.finalizedAtMs < 1) {
      throw reject("A valid submitted attempt and finalization timestamp are required.", "INVALID_ATTEMPT_FINALIZATION", 400);
    }
    const connection = await this.pool.connect();
    try {
      await connection.query("BEGIN");
      const attemptResult = await connection.query<AttemptRow>(
        `SELECT id,quiz_id,user_id,status,question_order,completed_at_ms,focus_loss_count,reward_accepted_ordinal,reward_accepted_at_ms,is_admin_preview,result_finalized_at_ms
         FROM quiz_attempts WHERE id=$1 FOR UPDATE`, [command.attemptId],
      );
      const attempt = attemptResult.rows[0];
      if (!attempt || attempt.user_id !== command.userId) throw reject("Competition attempt not found.", "ATTEMPT_NOT_FOUND", 404);
      if (attempt.is_admin_preview) {
        throw reject("Administrator preview attempts cannot be finalized into official competition results.", "ADMIN_PREVIEW_ISOLATED", 403);
      }
      if (attempt.status !== "SUBMITTED") throw reject("Only submitted attempts can be finalized.", "ATTEMPT_NOT_SUBMITTED");
      const questionIds = Array.isArray(attempt.question_order) ? attempt.question_order : [];
      if (questionIds.length < 1 || new Set(questionIds).size !== questionIds.length) {
        throw reject("The submitted question sequence is invalid.", "INVALID_ATTEMPT_QUESTION_ORDER");
      }
      const existing = await connection.query<{ source_payload: unknown; score: number | string; correct_count: number | string; total_questions: number | string; total_response_ms: number | string; completed_at_ms: number | string }>(
        "SELECT source_payload,score,correct_count,total_questions,total_response_ms,completed_at_ms FROM quiz_results WHERE attempt_id=$1",
        [command.attemptId],
      );
      if (existing.rows[0]) {
        const row = existing.rows[0];
        const payload = objectValue(row.source_payload);
        const existingWinner = await connection.query<InstantWinnerRow>(
          `SELECT quiz_id,attempt_id,user_id,user_name,handle,score,correct_count,total_questions,total_response_ms,accepted_at_ms,confirmed_at_ms
           FROM quiz_competition_winners WHERE quiz_id=$1`,
          [attempt.quiz_id],
        );
        const winnerSummary = rowToPublicInstantWinner(existingWinner.rows[0]);
        const result: FinalizedAttemptResult = {
          attemptId: command.attemptId, quizId: attempt.quiz_id, userId: attempt.user_id,
          userName: command.userName, handle: command.handle,
          score: Number(row.score), correctCount: Number(row.correct_count),
          incorrectCount: Number(payload.incorrectCount ?? 0), unansweredCount: Number(payload.unansweredCount ?? 0),
          totalResponseMs: Number(row.total_response_ms), totalQuestions: Number(row.total_questions),
          completedAtMs: Number(row.completed_at_ms),
          completionStatus: payload.completionStatus === "UNDER_REVIEW" ? "UNDER_REVIEW" : "PENDING_VERIFICATION",
          alreadyFinalized: true,
          ...(winnerSummary
            ? {
                isInstantCompetitionWinner: winnerSummary.attemptId === command.attemptId,
                instantCompetitionWinner: winnerSummary,
              }
            : {}),
        };
        await connection.query("COMMIT");
        return result;
      }

      const [quizResult, answersResult, keysResult] = await Promise.all([
        connection.query<QuizRow>(
          `SELECT scoring_config,challenge_type,reward_challenge,creator_id,status,start_time_ms,end_time_ms,duration_seconds,competition_mode,instant_competition
           FROM quizzes WHERE id=$1 FOR UPDATE`,
          [attempt.quiz_id],
        ),
        connection.query<AnswerRow>(
          "SELECT question_id,selected_option_index,response_ms,timed_out FROM quiz_answers WHERE attempt_id=$1 AND quiz_id=$2",
          [command.attemptId, attempt.quiz_id],
        ),
        connection.query<KeyRow>(
          "SELECT question_id,correct_option_index FROM quiz_answer_keys WHERE quiz_id=$1 AND question_id=ANY($2::text[])",
          [attempt.quiz_id, questionIds],
        ),
      ]);
      const quiz = quizResult.rows[0];
      if (!quiz) throw reject("Competition not found.", "QUIZ_NOT_FOUND", 404);
      if (keysResult.rows.length !== questionIds.length) {
        throw reject("The complete protected answer key is unavailable; result finalization was not committed.", "ANSWER_KEY_INCOMPLETE");
      }
      const config = objectValue(quiz.scoring_config);
      const scoring = calculateAttemptScore(
        questionIds,
        answersResult.rows.map((row) => ({
          questionId: row.question_id, selectedOptionIndex: Number(row.selected_option_index),
          responseMs: Number(row.response_ms), timedOut: row.timed_out,
        })),
        keysResult.rows.map((row) => ({ questionId: row.question_id, correctOptionIndex: Number(row.correct_option_index) })),
        { pointsPerCorrect: Number(config.pointsPerCorrect ?? 10), negativeMarking: Number(config.negativeMarking ?? 0) },
      );
      const completedAtMs = Number(attempt.completed_at_ms ?? command.finalizedAtMs);
      const result: FinalizedAttemptResult = {
        attemptId: attempt.id, quizId: attempt.quiz_id, userId: attempt.user_id,
        userName: command.userName.slice(0,100), handle: command.handle.slice(0,80),
        ...scoring, totalQuestions: questionIds.length, completedAtMs,
        completionStatus: Number(attempt.focus_loss_count) >= 3 ? "UNDER_REVIEW" : "PENDING_VERIFICATION", alreadyFinalized: false,
      };
      await connection.query(
        `INSERT INTO quiz_results
          (id,quiz_id,attempt_id,user_id,user_name,handle,score,correct_count,total_questions,
           total_response_ms,completed_at_ms,completion_status,source_payload)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb)
         ON CONFLICT (attempt_id) DO NOTHING`,
        [attempt.id,attempt.quiz_id,attempt.id,attempt.user_id,result.userName,result.handle,
          scoring.score,scoring.correctCount,questionIds.length,scoring.totalResponseMs,completedAtMs,
          result.completionStatus, JSON.stringify({ incorrectCount: scoring.incorrectCount, unansweredCount: scoring.unansweredCount,
            focusLossCount: Number(attempt.focus_loss_count), completionStatus: result.completionStatus, scoringVersion: 1 })],
      );
      const updated = await connection.query(
        `UPDATE quiz_attempts SET result_finalized_at_ms=$2,score=$3,correct_count=$4,updated_at=now()
         WHERE id=$1 AND status='SUBMITTED' AND result_finalized_at_ms IS NULL`,
        [attempt.id, command.finalizedAtMs, scoring.score, scoring.correctCount],
      );
      if (updated.rowCount !== 1) throw reject("Attempt finalization lost its locked state.", "ATTEMPT_FINALIZATION_CONFLICT");
      await connection.query(
        "INSERT INTO attempt_audit_events (id,attempt_id,quiz_id,user_id,actor_name,action,summary,occurred_at_ms,payload) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb) ON CONFLICT (attempt_id) DO NOTHING",
        ["audit_attempt_" + attempt.id,attempt.id,attempt.quiz_id,attempt.user_id,result.userName,"ATTEMPT_SUBMITTED",result.userName + " submitted a competition attempt for result verification.",command.finalizedAtMs,JSON.stringify({score:scoring.score,correctCount:scoring.correctCount,totalQuestions:questionIds.length})]
      );
      if (Number(attempt.focus_loss_count) >= 3) {
        await connection.query(
          "INSERT INTO fairplay_cases (id,attempt_id,quiz_id,user_id,user_name,risk_score,signals,status,created_at_ms) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9) ON CONFLICT (attempt_id) DO NOTHING",
          ["fp_" + attempt.id,attempt.id,attempt.quiz_id,attempt.user_id,result.userName,Math.min(30,Number(attempt.focus_loss_count)*7),JSON.stringify(["Repeated focus-loss events recorded during the timed competition."]),"FLAGGED_FOR_REVIEW",command.finalizedAtMs]
        );
      }
      await connection.query("INSERT INTO member_attempt_progress (user_id,quizzes_played,updated_at) VALUES ($1,1,now()) ON CONFLICT (user_id) DO UPDATE SET quizzes_played=member_attempt_progress.quizzes_played+1,updated_at=now()",[attempt.user_id]);

      if (isAdminInstantCompetition({ competitionMode: quiz.competition_mode })) {
        const instantConfig = objectValue(quiz.instant_competition);
        const startTimeMs = Number(quiz.start_time_ms ?? 0);
        const closingTimeMs = resolveInstantCompetitionClosingTimeMs({
          startTimeMs,
          endTimeMs: quiz.end_time_ms,
          durationSeconds: quiz.duration_seconds,
          instantCompetition: instantConfig,
        });
        const effectiveQuizStatus = resolveEffectiveInstantQuizStatus(
          {
            status: quiz.status,
            startTimeMs,
            endTimeMs: quiz.end_time_ms,
            durationSeconds: quiz.duration_seconds,
            instantCompetition: instantConfig,
          },
          completedAtMs,
        );
        const candidateEvaluation = evaluateFirstPerfectWinnerCandidate({
          competitionMode: quiz.competition_mode,
          isAdminPreview: attempt.is_admin_preview,
          userId: attempt.user_id,
          creatorId: String(quiz.creator_id ?? ""),
          attemptStatus: attempt.status,
          correctCount: scoring.correctCount,
          incorrectCount: scoring.incorrectCount,
          unansweredCount: scoring.unansweredCount,
          totalQuestions: questionIds.length,
          focusLossCount: Number(attempt.focus_loss_count),
          acceptedAtMs: completedAtMs,
          startTimeMs,
          closingTimeMs,
          quizStatus: effectiveQuizStatus,
        });
        if (candidateEvaluation.eligible) {
          const idempotencyKey = instantWinnerIdempotencyKey(attempt.quiz_id, attempt.id);
          const insertedWinner = await connection.query<InstantWinnerRow>(
            `INSERT INTO quiz_competition_winners
              (quiz_id,attempt_id,user_id,user_name,handle,score,correct_count,total_questions,
               total_response_ms,accepted_at_ms,confirmed_at_ms,qualification_reason,idempotency_key)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'FIRST_PERFECT_COMPLETION',$12)
             ON CONFLICT (quiz_id) DO NOTHING
             RETURNING quiz_id,attempt_id,user_id,user_name,handle,score,correct_count,total_questions,total_response_ms,accepted_at_ms,confirmed_at_ms`,
            [
              attempt.quiz_id, attempt.id, attempt.user_id, result.userName, result.handle,
              scoring.score, scoring.correctCount, questionIds.length, scoring.totalResponseMs,
              completedAtMs, Math.max(command.finalizedAtMs, completedAtMs), idempotencyKey,
            ],
          );
          if (insertedWinner.rows[0]) {
            const publicWinner = rowToPublicInstantWinner(insertedWinner.rows[0]);
            await connection.query(
              `UPDATE quizzes
               SET status='RESULTS_FINALIZED',
                   completed_at_ms=COALESCE(completed_at_ms,$2),
                   updated_at_ms=$2,
                   instant_competition=jsonb_set(COALESCE(instant_competition,'{}'::jsonb),'{winner}',$3::jsonb,true),
                   updated_at=now()
               WHERE id=$1`,
              [attempt.quiz_id, Math.max(command.finalizedAtMs, completedAtMs), JSON.stringify(publicWinner)],
            );
            await connection.query(
              `UPDATE member_attempt_progress
               SET quizzes_won=quizzes_won+1,updated_at=now()
               WHERE user_id=$1`,
              [attempt.user_id],
            );
            await connection.query(
              `INSERT INTO instant_competition_audit_events
                (id,quiz_id,attempt_id,user_id,actor_name,action,idempotency_key,summary,occurred_at_ms,payload)
               VALUES ($1,$2,$3,$4,$5,'ADMIN_INSTANT_COMPETITION_WINNER_CONFIRMED',$6,$7,$8,$9::jsonb)
               ON CONFLICT (idempotency_key) DO NOTHING`,
              [
                `audit_instant_winner_${attempt.quiz_id}`,
                attempt.quiz_id,
                attempt.id,
                attempt.user_id,
                result.userName,
                idempotencyKey,
                `${result.userName} achieved the first perfect completion and won this instant competition.`,
                Math.max(command.finalizedAtMs, completedAtMs),
                JSON.stringify({
                  score: scoring.score,
                  correctCount: scoring.correctCount,
                  totalQuestions: questionIds.length,
                  totalResponseMs: scoring.totalResponseMs,
                }),
              ],
            );
            result.isInstantCompetitionWinner = true;
            result.instantCompetitionWinner = publicWinner;
          } else {
            const priorWinner = await connection.query<InstantWinnerRow>(
              `SELECT quiz_id,attempt_id,user_id,user_name,handle,score,correct_count,total_questions,total_response_ms,accepted_at_ms,confirmed_at_ms
               FROM quiz_competition_winners WHERE quiz_id=$1`,
              [attempt.quiz_id],
            );
            result.isInstantCompetitionWinner = false;
            result.instantCompetitionWinner = rowToPublicInstantWinner(priorWinner.rows[0]);
          }
        } else {
          result.isInstantCompetitionWinner = false;
          result.instantCompetitionWinner = toPublicInstantWinner(
            objectValue(instantConfig.winner) as Partial<PublicInstantCompetitionWinner>,
          );
        }
      }

      const rewardConfig = objectValue(quiz.reward_challenge);
      const acceptedOrdinal = Number(attempt.reward_accepted_ordinal ?? 0);
      const acceptedAtMs = Number(attempt.reward_accepted_at_ms ?? 0);
      if (quiz.challenge_type === "REWARD" && acceptedOrdinal > 0 && acceptedAtMs > 0) {
        const challengeStatus = String(rewardConfig.status ?? "");
        const endsAtMs = Number(rewardConfig.endsAtMs ?? 0);
        const funding = await connection.query<{status:string}>("SELECT status FROM reward_funding WHERE quiz_id=$1 FOR SHARE",[attempt.quiz_id]);
        await connection.query("UPDATE quizzes SET reward_challenge=jsonb_set(COALESCE(reward_challenge,'{}'::jsonb),'{scoredSubmissionCount}',to_jsonb(COALESCE((reward_challenge->>'scoredSubmissionCount')::bigint,0)+1),true),updated_at=now() WHERE id=$1",[attempt.quiz_id]);
        const qualifies = funding.rows[0]?.status === "VERIFIED" && ["LIVE","WINNER_PENDING_VERIFICATION"].includes(challengeStatus) && acceptedAtMs <= endsAtMs && !attempt.is_admin_preview && scoring.correctCount === questionIds.length && scoring.incorrectCount === 0 && scoring.unansweredCount === 0;
        if (qualifies) {
          const amountMinor = Number(rewardConfig.amountMinor ?? 0);
          const currency = String(rewardConfig.currency ?? "NGN").toUpperCase();
          if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0 || !/^[A-Z]{3}$/.test(currency)) throw reject("Funded reward challenge configuration is invalid.","INVALID_REWARD_CHALLENGE_CONFIG");
          const claimRows = await connection.query<Record<string, any>>("SELECT * FROM reward_challenge_claims WHERE quiz_id=$1 FOR UPDATE",[attempt.quiz_id]);
          const claimRow = claimRows.rows[0];
          const prior = claimRow ? {quizId:claimRow.quiz_id,amountMinor:Number(claimRow.amount_minor),currency:claimRow.currency,status:claimRow.status,provisionalWinnerUserId:claimRow.provisional_winner_user_id,provisionalWinnerAttemptId:claimRow.provisional_winner_attempt_id,confirmedWinnerUserId:claimRow.confirmed_winner_user_id,confirmedWinnerAttemptId:claimRow.confirmed_winner_attempt_id,reservedAtMs:claimRow.reserved_at_ms===null?null:Number(claimRow.reserved_at_ms),confirmedAtMs:claimRow.confirmed_at_ms===null?null:Number(claimRow.confirmed_at_ms),provisionalWinnerOrdinal:claimRow.provisional_winner_ordinal===null?null:Number(claimRow.provisional_winner_ordinal)} : {quizId:attempt.quiz_id,amountMinor,currency,status:"OPEN" as const,provisionalWinnerUserId:null,provisionalWinnerAttemptId:null,confirmedWinnerUserId:null,confirmedWinnerAttemptId:null,reservedAtMs:null,confirmedAtMs:null,provisionalWinnerOrdinal:null};
          const candidate = {attemptId:attempt.id,quizId:attempt.quiz_id,userId:attempt.user_id,correctCount:scoring.correctCount,incorrectCount:scoring.incorrectCount,unansweredCount:scoring.unansweredCount,totalQuestions:questionIds.length,acceptedOrdinal,acceptedAtMs};
          const nextClaim = considerRewardQualifier(prior, candidate, command.finalizedAtMs);
          await connection.query("INSERT INTO reward_challenge_candidates (attempt_id,quiz_id,user_id,user_name,correct_count,incorrect_count,unanswered_count,total_questions,accepted_ordinal,accepted_at_ms,score,completion_status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (attempt_id) DO NOTHING",[attempt.id,attempt.quiz_id,attempt.user_id,result.userName,scoring.correctCount,scoring.incorrectCount,scoring.unansweredCount,questionIds.length,acceptedOrdinal,acceptedAtMs,scoring.score,Number(attempt.focus_loss_count)>=3?"UNDER_REVIEW":"PENDING_VERIFICATION"]);
          if (nextClaim) {
            if (!claimRow) await connection.query("INSERT INTO reward_challenge_claims (quiz_id,amount_minor,currency,status,provisional_winner_user_id,provisional_winner_attempt_id,reserved_at_ms,provisional_winner_ordinal,candidate_count) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,1)",[attempt.quiz_id,amountMinor,currency,nextClaim.status,nextClaim.provisionalWinnerUserId,nextClaim.provisionalWinnerAttemptId,nextClaim.reservedAtMs,nextClaim.provisionalWinnerOrdinal]);
            else await connection.query("UPDATE reward_challenge_claims SET status=$2,provisional_winner_user_id=$3,provisional_winner_attempt_id=$4,reserved_at_ms=$5,provisional_winner_ordinal=$6,candidate_count=candidate_count+1,updated_at=now() WHERE quiz_id=$1",[attempt.quiz_id,nextClaim.status,nextClaim.provisionalWinnerUserId,nextClaim.provisionalWinnerAttemptId,nextClaim.reservedAtMs,nextClaim.provisionalWinnerOrdinal]);
            if (nextClaim.status === "RESERVED" && challengeStatus !== "WINNER_PENDING_VERIFICATION") await connection.query("UPDATE quizzes SET reward_challenge=jsonb_set(reward_challenge,'{status}',to_jsonb($2::text),true),updated_at=now() WHERE id=$1",[attempt.quiz_id,"WINNER_PENDING_VERIFICATION"]);
          } else if (claimRow) {
            await connection.query("UPDATE reward_challenge_claims SET candidate_count=candidate_count+1,updated_at=now() WHERE quiz_id=$1",[attempt.quiz_id]);
          }
        }
      }
      await connection.query("COMMIT");
      return result;
    } catch (error) {
      try { await connection.query("ROLLBACK"); } catch { /* preserve original */ }
      throw error;
    } finally { connection.release(); }
  }
}
