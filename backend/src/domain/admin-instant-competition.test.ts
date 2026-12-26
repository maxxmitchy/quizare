import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import {
  canAdminCancelInstantCompetition,
  canAdminEditInstantCompetition,
  comparePerfectCompletionCandidates,
  evaluateFirstPerfectWinnerCandidate,
  instantWinnerIdempotencyKey,
  isAdminInstantCompetition,
  resolveEffectiveInstantQuizStatus,
  resolveInstantCompetitionClosingTimeMs,
  resolveInstantCompetitionPhase,
  toPublicInstantWinner,
} from "./admin-instant-competition.js";
import { createQuizDocument, validateCreateQuizInput } from "./quiz-lifecycle.js";
import { AttemptAnswerService } from "../services/attempt-answer.service.js";
import type { AttemptAnswerRecord, AttemptAnswerRepository } from "../repositories/attempt-answer.repository.js";
import { finalizeAttemptResult } from "../services/attempt-result-finalization.service.js";

const answerDocId = (attemptId: string, questionId: string) =>
  `answer_${createHash("sha256").update(`${attemptId}:${questionId}`).digest("hex").slice(0, 48)}`;

function makeBaseQuestion(index = 0) {
  return {
    id: `q_${index + 1}`,
    prompt: `Question ${index + 1}: Which principle ensures deterministic evaluation?`,
    options: ["Atomic transaction", "Browser timer", "Client cache", "Manual refresh"],
    correctOptionIndex: 0,
    explanation: "Atomic server transactions guarantee a single authoritative outcome.",
    sourceReference: "QUIZARE Engineering Specification",
    difficulty: "INTERMEDIATE",
    orderIndex: index,
    categoryTag: "Engineering",
  };
}

function makeInstantPayload(nowMs: number, overrides: Record<string, unknown> = {}) {
  return {
    title: "Admin Scheduled Instant Challenge",
    description: "An admin-scheduled competition where the first 100% perfect completion wins immediately.",
    categoryId: "cat-general",
    categoryName: "General Knowledge",
    difficulty: "INTERMEDIATE",
    visibility: "PUBLIC",
    competitionMode: "ADMIN_INSTANT_COMPETITION",
    reviewMode: "ADMIN_ZERO_REVIEW",
    winnerPolicy: "FIRST_PERFECT_COMPLETION",
    zeroModeratorReviewAcknowledged: true,
    startTimeMs: nowMs + 10 * 60_000,
    closingTimeMs: nowMs + 2 * 60 * 60_000,
    questionTimerSeconds: 20,
    entryFeeMinor: 0,
    currency: "NGN",
    challengeType: "STANDARD",
    tags: ["general"],
    prizeSplit: { firstPercent: 100, secondPercent: 0, thirdPercent: 0 },
    scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: "FASTEST_TOTAL_TIME" },
    questions: [makeBaseQuestion(0), makeBaseQuestion(1)],
    submitImmediately: true,
    ...overrides,
  };
}

describe("admin instant competition validation & lifecycle", () => {
  const nowMs = Date.UTC(2026, 6, 1, 12, 0, 0);

  it("rejects non-admin users attempting to create an admin instant competition", () => {
    const result = validateCreateQuizInput(makeInstantPayload(nowMs), "user-1", {
      isAdmin: false,
      nowMs,
    });
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.message, /administrator/i);
    }
  });

  it("requires explicit zero-moderator-review acknowledgement for admin instant competitions", () => {
    const result = validateCreateQuizInput(
      makeInstantPayload(nowMs, { zeroModeratorReviewAcknowledged: false }),
      "admin-1",
      { isAdmin: true, nowMs },
    );
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.match(result.message, /zero-moderator-review|moderator review/i);
    }
  });

  it("rejects past start times and closing times before start + sitting duration", () => {
    const pastStart = validateCreateQuizInput(
      makeInstantPayload(nowMs, { startTimeMs: nowMs + 10_000 }),
      "admin-1",
      { isAdmin: true, nowMs },
    );
    assert.equal(pastStart.ok, false);

    const badClose = validateCreateQuizInput(
      makeInstantPayload(nowMs, {
        startTimeMs: nowMs + 10 * 60_000,
        closingTimeMs: nowMs + 10 * 60_000 + 5_000,
      }),
      "admin-1",
      { isAdmin: true, nowMs },
    );
    assert.equal(badClose.ok, false);
  });

  it("publishes valid admin instant competition immediately without reviewer requirement", () => {
    const validated = validateCreateQuizInput(makeInstantPayload(nowMs), "admin-1", {
      isAdmin: true,
      nowMs,
    });
    assert.equal(validated.ok, true);
    if (!validated.ok) return;
    assert.equal(validated.value.competitionMode, "ADMIN_INSTANT_COMPETITION");
    assert.equal(validated.value.reviewMode, "ADMIN_ZERO_REVIEW");
    assert.equal(validated.value.winnerPolicy, "FIRST_PERFECT_COMPLETION");

    const { quiz: doc } = createQuizDocument(
      validated.value,
      { uid: "admin-1", displayName: "Platform Admin" },
      nowMs,
    );
    assert.equal(doc.status, "REGISTRATION_OPEN");
    assert.equal(doc.reviewMode, "ADMIN_ZERO_REVIEW");
    assert.equal(doc.reviewerApproved, true);
    assert.equal(doc.competitionMode, "ADMIN_INSTANT_COMPETITION");
    assert.equal(doc.instantCompetition?.zeroModeratorReviewAcknowledged, true);
    assert.equal(doc.instantCompetition?.publishedBy, "admin-1");
    assert.equal(doc.instantCompetition?.winner, null);
  });

  it("keeps ordinary creator quizzes completely unchanged (24h cutoff & reviewer mandatory)", () => {
    const ordinaryPayload = {
      title: "Standard Community Knowledge Quiz",
      description: "A regular creator-submitted quiz that must pass independent review.",
      categoryId: "cat-general",
      categoryName: "General Knowledge",
      difficulty: "INTERMEDIATE",
      visibility: "PUBLIC",
      reviewerId: "",
      startTimeMs: nowMs + 2 * 60 * 60_000, // only 2h ahead (< 24h)
      questionTimerSeconds: 15,
      entryFeeMinor: 0,
      currency: "NGN",
      challengeType: "STANDARD",
      tags: ["general"],
      prizeSplit: { firstPercent: 50, secondPercent: 30, thirdPercent: 20 },
      scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: "FASTEST_TOTAL_TIME" },
      questions: [makeBaseQuestion(0)],
      submitImmediately: true,
    };
    const rejected = validateCreateQuizInput(ordinaryPayload, "creator-1", {
      isAdmin: false,
      nowMs,
    });
    assert.equal(rejected.ok, false);

    const validOrdinary = validateCreateQuizInput(
      {
        ...ordinaryPayload,
        reviewerId: "reviewer-1",
        startTimeMs: nowMs + 48 * 60 * 60_000,
      },
      "creator-1",
      { isAdmin: false, nowMs },
    );
    assert.equal(validOrdinary.ok, true);
    if (validOrdinary.ok) {
      const { quiz: doc } = createQuizDocument(
        validOrdinary.value,
        { uid: "creator-1", displayName: "Creator" },
        nowMs,
      );
      assert.equal(doc.status, "SUBMITTED_FOR_REVIEW");
      assert.equal(doc.competitionMode, "STANDARD");
    }
  });
});

describe("server-authoritative UTC window, cancellation, editability, and tie-breaking", () => {
  const startMs = Date.UTC(2026, 6, 1, 14, 0, 0);
  const closeMs = Date.UTC(2026, 6, 1, 16, 0, 0);
  const baseQuiz = {
    status: "REGISTRATION_OPEN",
    competitionMode: "ADMIN_INSTANT_COMPETITION",
    startTimeMs: startMs,
    durationSeconds: 120,
    instantCompetition: {
      closingTimeMs: closeMs,
      winner: null,
    },
  };

  it("transitions phases deterministically from UTC timestamps without browser timers", () => {
    assert.equal(isAdminInstantCompetition(baseQuiz), true);
    assert.equal(resolveInstantCompetitionClosingTimeMs(baseQuiz), closeMs);
    assert.equal(resolveInstantCompetitionPhase(baseQuiz, startMs - 1), "UPCOMING");
    assert.equal(resolveEffectiveInstantQuizStatus(baseQuiz, startMs - 1), "REGISTRATION_OPEN");

    assert.equal(resolveInstantCompetitionPhase(baseQuiz, startMs), "LIVE");
    assert.equal(resolveEffectiveInstantQuizStatus(baseQuiz, startMs), "LIVE");

    assert.equal(resolveInstantCompetitionPhase(baseQuiz, closeMs), "ENDED_NO_WINNER");
    assert.equal(resolveEffectiveInstantQuizStatus(baseQuiz, closeMs), "RESULTS_FINALIZED");

    const withWinner = {
      ...baseQuiz,
      instantCompetition: {
        closingTimeMs: closeMs,
        winner: {
          attemptId: "att_win",
          userId: "u1",
          userName: "Ada",
          handle: "ada",
          score: 20,
          correctCount: 2,
          totalQuestions: 2,
          totalResponseMs: 5000,
          acceptedAtMs: startMs + 30_000,
          confirmedAtMs: startMs + 30_000,
        },
      },
    };
    assert.equal(resolveInstantCompetitionPhase(withWinner, startMs + 60_000), "WON");
    assert.equal(resolveEffectiveInstantQuizStatus(withWinner, startMs + 60_000), "RESULTS_FINALIZED");

    const cancelled = { ...baseQuiz, status: "CANCELLED" };
    assert.equal(resolveInstantCompetitionPhase(cancelled, startMs + 1000), "CANCELLED");
    assert.equal(resolveEffectiveInstantQuizStatus(cancelled, startMs + 1000), "CANCELLED");
  });

  it("allows editing only before start with zero official attempts, and cancellation until a winner is confirmed", () => {
    assert.equal(canAdminEditInstantCompetition(baseQuiz, true, startMs - 60_000, false), true);
    assert.equal(canAdminEditInstantCompetition(baseQuiz, false, startMs - 60_000, false), false);
    assert.equal(canAdminEditInstantCompetition(baseQuiz, true, startMs - 60_000, true), false);
    assert.equal(canAdminEditInstantCompetition(baseQuiz, true, startMs + 1_000, false), false);
    assert.equal(canAdminCancelInstantCompetition(baseQuiz, true), true);
    assert.equal(canAdminCancelInstantCompetition(baseQuiz, false), false);
    assert.equal(
      canAdminCancelInstantCompetition(
        {
          ...baseQuiz,
          instantCompetition: {
            winner: {
              attemptId: "a1",
              userId: "u1",
              userName: "Winner",
              handle: "win",
              score: 20,
              correctCount: 2,
              totalQuestions: 2,
              totalResponseMs: 3000,
              acceptedAtMs: startMs + 10_000,
              confirmedAtMs: startMs + 10_000,
            },
          },
        },
        true,
      ),
      false,
    );
  });

  it("enforces deterministic tie-breaking and winner qualification guards", () => {
    const a = { attemptId: "att_a", acceptedAtMs: 1000, totalResponseMs: 4000 };
    const b = { attemptId: "att_b", acceptedAtMs: 1000, totalResponseMs: 3500 };
    assert.ok(comparePerfectCompletionCandidates(b, a) < 0);

    const validCandidate = {
      competitionMode: "ADMIN_INSTANT_COMPETITION",
      isAdminPreview: false,
      userId: "player-1",
      creatorId: "admin-1",
      attemptStatus: "SUBMITTED",
      quizStatus: "LIVE",
      startTimeMs: startMs,
      closingTimeMs: closeMs,
      acceptedAtMs: startMs + 25_000,
      totalQuestions: 5,
      correctCount: 5,
      incorrectCount: 0,
      unansweredCount: 0,
      focusLossCount: 0,
    };
    assert.equal(evaluateFirstPerfectWinnerCandidate(validCandidate).eligible, true);
    assert.equal(evaluateFirstPerfectWinnerCandidate({ ...validCandidate, correctCount: 4, incorrectCount: 1 }).eligible, false);
    assert.equal(evaluateFirstPerfectWinnerCandidate({ ...validCandidate, correctCount: 4, unansweredCount: 1 }).eligible, false);
    assert.equal(evaluateFirstPerfectWinnerCandidate({ ...validCandidate, isAdminPreview: true }).eligible, false);
    assert.equal(evaluateFirstPerfectWinnerCandidate({ ...validCandidate, userId: "admin-1" }).eligible, false);
    assert.equal(evaluateFirstPerfectWinnerCandidate({ ...validCandidate, focusLossCount: 3 }).eligible, false);
    assert.equal(evaluateFirstPerfectWinnerCandidate({ ...validCandidate, acceptedAtMs: startMs - 1 }).eligible, false);
    assert.equal(evaluateFirstPerfectWinnerCandidate({ ...validCandidate, acceptedAtMs: closeMs + 1 }).eligible, false);
    assert.equal(evaluateFirstPerfectWinnerCandidate({ ...validCandidate, quizStatus: "CANCELLED" }).eligible, false);
  });

  it("sanitizes public winner payload and computes deterministic idempotency keys", () => {
    assert.equal(instantWinnerIdempotencyKey("quiz-1", "att-1"), "instant_winner_quiz-1_att-1");
    const sanitized = toPublicInstantWinner({
      attemptId: "att-1",
      userId: "u-1",
      userName: "Ada Lovelace",
      handle: "ada",
      score: 50,
      correctCount: 5,
      totalQuestions: 5,
      totalResponseMs: 12_345,
      acceptedAtMs: startMs + 20_000,
      confirmedAtMs: startMs + 20_000,
    });
    assert.ok(sanitized);
    assert.equal("userId" in (sanitized as unknown as Record<string, unknown>), false);
    assert.equal(sanitized.userName, "Ada Lovelace");
  });
});

describe("atomic first-perfect-completion winner finalization & concurrency", () => {
  function createInMemoryFirestore(initialDocs: Record<string, Record<string, unknown>>) {
    const store = new Map<string, Record<string, unknown>>(
      Object.entries(initialDocs).map(([k, v]) => [k, structuredClone(v)]),
    );

    const makeDocRef = (path: string) => {
      const segments = path.split("/");
      const parentId = segments.length >= 2 ? segments[segments.length - 2]! : "";
      return {
        id: segments[segments.length - 1] ?? "",
        path,
        parent: { id: parentId },
        collection: (sub: string) => makeCollectionRef(`${path}/${sub}`),
        get: async () => {
          const data = store.get(path);
          return { exists: data !== undefined, id: segments[segments.length - 1] ?? "", data: () => (data ? structuredClone(data) : undefined) };
        },
      };
    };

    let autoIdSeq = 0;
    const makeCollectionRef = (prefix: string) => ({
      doc: (id?: string) => makeDocRef(`${prefix}/${id ?? `auto_${++autoIdSeq}`}`),
    });

    let txChain = Promise.resolve();

    return {
      store,
      collection: (name: string) => makeCollectionRef(name),
      getAll: async (...refs: Array<{ path: string; id: string }>) =>
        refs.map((ref) => {
          const data = store.get(ref.path);
          return {
            exists: data !== undefined,
            id: ref.id,
            data: () => (data ? structuredClone(data) : undefined),
          };
        }),
      runTransaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
        const execute = async (): Promise<T> => {
          const stagedWrites: Array<() => void> = [];
          const tx = {
            get: async (ref: { path: string; id: string }) => {
              const data = store.get(ref.path);
              return { exists: data !== undefined, id: ref.id, data: () => (data ? structuredClone(data) : undefined) };
            },
            create: (ref: { path: string }, data: Record<string, unknown>) => {
              stagedWrites.push(() => {
                if (store.has(ref.path)) {
                  const err = new Error(`Document already exists: ${ref.path}`) as Error & { code: number };
                  err.code = 6;
                  throw err;
                }
                store.set(ref.path, structuredClone(data));
              });
            },
            set: (ref: { path: string }, data: Record<string, unknown>, opts?: { merge?: boolean }) => {
              stagedWrites.push(() => {
                const existing = store.get(ref.path);
                store.set(ref.path, opts?.merge && existing ? { ...existing, ...structuredClone(data) } : structuredClone(data));
              });
            },
            update: (ref: { path: string }, patch: Record<string, unknown>) => {
              stagedWrites.push(() => {
                const existing = store.get(ref.path) ?? {};
                const next = structuredClone(existing);
                for (const [k, v] of Object.entries(patch)) {
                  if (k.includes(".")) {
                    const parts = k.split(".");
                    let cursor: Record<string, unknown> = next;
                    for (let i = 0; i < parts.length - 1; i++) {
                      const part = parts[i]!;
                      if (typeof cursor[part] !== "object" || cursor[part] === null) cursor[part] = {};
                      cursor = cursor[part] as Record<string, unknown>;
                    }
                    cursor[parts[parts.length - 1]!] = structuredClone(v);
                  } else {
                    next[k] = structuredClone(v);
                  }
                }
                store.set(ref.path, next);
              });
            },
          };
          const out = await fn(tx);
          for (const commit of stagedWrites) commit();
          return out;
        };
        const run = txChain.then(execute, execute);
        txChain = run.then(() => undefined, () => undefined);
        return run;
      },
    };
  }

  it("awards exactly one winner under concurrent perfect completions and stays idempotent on retry", async () => {
    const startMs = Date.UTC(2026, 6, 1, 14, 0, 0);
    const closeMs = Date.UTC(2026, 6, 1, 15, 0, 0);
    const quizId = "quiz_race_1";

    const db = createInMemoryFirestore({
      [`quizzes/${quizId}`]: {
        id: quizId,
        title: "Race Instant Competition",
        status: "LIVE",
        creatorId: "admin-host",
        competitionMode: "ADMIN_INSTANT_COMPETITION",
        reviewMode: "ADMIN_ZERO_REVIEW",
        winnerPolicy: "FIRST_PERFECT_COMPLETION",
        startTimeMs: startMs,
        durationSeconds: 120,
        questionTimerSeconds: 20,
        questionCount: 2,
        questionDocumentIds: ["q1", "q2"],
        entryFeeMinor: 0,
        currency: "NGN",
        scoringConfig: { pointsPerCorrect: 10, negativeMarking: 0, tieBreakerRule: "FASTEST_TOTAL_TIME" },
        instantCompetition: { closingTimeMs: closeMs, winner: null },
      },
      [`quizzes/${quizId}/answer_keys/q1`]: { questionId: "q1", correctOptionIndex: 0 },
      [`quizzes/${quizId}/answer_keys/q2`]: { questionId: "q2", correctOptionIndex: 1 },
      "users/player-1": { uid: "player-1", displayName: "Player One", handle: "player_one", quizzesPlayed: 0, quizzesWon: 0 },
      "users/player-2": { uid: "player-2", displayName: "Player Two", handle: "player_two", quizzesPlayed: 0, quizzesWon: 0 },
      "quiz_attempts/att-1": {
        id: "att-1",
        quizId,
        userId: "player-1",
        status: "SUBMITTED",
        questionOrder: ["q1", "q2"],
        completedAtMs: startMs + 20_000,
        focusLossCount: 0,
        isAdminPreview: false,
      },
      "quiz_attempts/att-2": {
        id: "att-2",
        quizId,
        userId: "player-2",
        status: "SUBMITTED",
        questionOrder: ["q1", "q2"],
        completedAtMs: startMs + 20_050,
        focusLossCount: 0,
        isAdminPreview: false,
      },
      [`quiz_answers/${answerDocId("att-1", "q1")}`]: { attemptId: "att-1", quizId, questionId: "q1", selectedOptionIndex: 0, responseMs: 3000 },
      [`quiz_answers/${answerDocId("att-1", "q2")}`]: { attemptId: "att-1", quizId, questionId: "q2", selectedOptionIndex: 1, responseMs: 3200 },
      [`quiz_answers/${answerDocId("att-2", "q1")}`]: { attemptId: "att-2", quizId, questionId: "q1", selectedOptionIndex: 0, responseMs: 2800 },
      [`quiz_answers/${answerDocId("att-2", "q2")}`]: { attemptId: "att-2", quizId, questionId: "q2", selectedOptionIndex: 1, responseMs: 2900 },
    });

    const att1Ref = db.collection("quiz_attempts").doc("att-1");
    const att2Ref = db.collection("quiz_attempts").doc("att-2");

    const [first, second] = await Promise.all([
      finalizeAttemptResult(db as never, att1Ref as never, "player-1", "Player One"),
      finalizeAttemptResult(db as never, att2Ref as never, "player-2", "Player Two"),
    ]);

    assert.equal(first.isInstantCompetitionWinner, true);
    assert.equal(second.isInstantCompetitionWinner, false);

    const winnerDoc = db.store.get(`quiz_competition_winners/${quizId}`);
    assert.ok(winnerDoc);
    assert.equal(winnerDoc.userId, "player-1");
    assert.equal(winnerDoc.attemptId, "att-1");
    assert.equal(winnerDoc.idempotencyKey, `instant_winner_${quizId}_att-1`);

    const quizDoc = db.store.get(`quizzes/${quizId}`);
    assert.equal(quizDoc?.status, "RESULTS_FINALIZED");

    // Idempotent retry on winning attempt must not error or alter winner
    const retry = await finalizeAttemptResult(db as never, att1Ref as never, "player-1", "Player One");
    assert.equal(retry.isInstantCompetitionWinner, true);
    assert.equal(db.store.get(`quiz_competition_winners/${quizId}`)?.attemptId, "att-1");
  });

  it("does not prematurely close an instant competition when one participant sitting expires before closingTimeMs", async () => {
    const quizUpdates: Array<Record<string, unknown>> = [];
    const repository: AttemptAnswerRepository = {
      async runInTransaction<T>(work: (tx: Parameters<Parameters<AttemptAnswerRepository["runInTransaction"]>[0]>[0]) => Promise<T>): Promise<T> {
        return work({
          async getAttempt(attemptId) {
            return {
              id: attemptId,
              quizId: "quiz-instant-timeout",
              userId: "player-slow",
              isAdminPreview: false,
              status: "IN_PROGRESS",
              questionOrder: ["q1", "q2"],
              currentQuestionIndex: 0,
              questionStartedAtMs: 10_000,
              quizEndsAtMs: 50_000, // individual sitting expired
            };
          },
          async getAnswer() {
            return null;
          },
          async getQuiz() {
            return {
              id: "quiz-instant-timeout",
              status: "LIVE",
              questionTimerSeconds: 20,
              competitionMode: "ADMIN_INSTANT_COMPETITION",
              instantCompetition: {
                closingTimeMs: 500_000, // competition window still open!
                winner: null,
              },
            };
          },
          async getQuestion() {
            return { id: "q1", options: ["A", "B"], timerSeconds: 20 };
          },
          async createAnswer(_answer: AttemptAnswerRecord) {},
          async updateAttempt() {},
          async updateQuiz(_quizId, patch) {
            quizUpdates.push(patch);
          },
        });
      },
    };

    const service = new AttemptAnswerService(repository, () => 60_000);
    const res = await service.submit({
      attemptId: "att-slow",
      uid: "player-slow",
      selectedOptionIndex: 0,
      expectedQuestionId: "q1",
      expectedQuestionIndex: 0,
    });
    assert.equal(res.accepted, false);
    assert.equal(res.complete, true);
    assert.equal(quizUpdates.length, 0);
  });
});
