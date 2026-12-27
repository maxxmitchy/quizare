import { randomUUID } from "node:crypto";
import { Router, type NextFunction, type Request, type RequestHandler, type Response } from "express";
import { FieldPath, FieldValue } from "firebase-admin/firestore";
import { adminAuth } from "../firebase.js";
import { requireAuth } from "../middleware/require-auth.js";
import { requireVerifiedEmail } from "../middleware/require-verified-email.js";
import { adminDb } from "../firebase.js";
import {
  calculateQuestionSetMutationWriteCount, MAX_QUESTION_SET_TRANSACTION_WRITES,
  calculateQuizDurationSeconds, canEditQuizQuestionSet, canReviewQuiz, canSubmitQuiz, computeEnforcedRegistrationDeadline, createQuizDocument, resolveQuizReviewTransition,
  validateCreateQuizInput, type ModerationDecision, type ReviewDecision,
} from "../domain/quiz-lifecycle.js";
import { MasterQuestionStore } from "../repositories/master-question-store.js";
import { canCreateOrActivateRewardChallenges } from "../domain/reward-challenges.js";
import {
  canAdminCancelInstantCompetition,
  canAdminEditInstantCompetition,
  isAdminInstantCompetition,
  MAX_INSTANT_WINDOW_DURATION_MS,
  MIN_INSTANT_START_LEAD_MS,
  resolveInstantCompetitionClosingTimeMs,
  toPublicInstantWinner,
} from "../domain/admin-instant-competition.js";
import { isLearningLessonId } from "../domain/learning.js";
import { getPublishedCourse } from "../domain/curriculum.js";
import { readInBatches } from "../domain/firestore-queries.js";
import { buildSponsorLogoKey, createR2PresignedUrl, deleteR2Object, getR2PublicUrl, isSponsorLogoKeyForId, LEARN_IMAGE_TYPES, MAX_LEARN_IMAGE_BYTES, readR2Config, R2_UPLOAD_URL_TTL_SECONDS, verifyR2Object } from "../domain/r2-storage.js";

export const quizzesRouter = Router();
quizzesRouter.use(requireAuth, requireVerifiedEmail);

type AsyncRouteHandler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;
const asyncRoute = (handler: AsyncRouteHandler): RequestHandler => (req, res, next) => { void handler(req, res, next).catch(next); };

const fail = (res: Response, status: number, code: string, message: string) =>
  res.status(status).json({ error: { code, message } });

const actor = (req: { firebaseUser?: { uid: string; name?: string; email?: string; email_verified?: boolean; admin?: boolean; roles?: string[] } }) => ({
  uid: req.firebaseUser?.uid ?? "",
  displayName: req.firebaseUser?.name || req.firebaseUser?.email?.split("@")[0] || "QUIZARE member",
  emailVerified: req.firebaseUser?.email_verified === true,
  isAdmin: req.firebaseUser?.admin === true || (Array.isArray(req.firebaseUser?.roles) && req.firebaseUser.roles.includes("ADMIN")),
  isModerator: req.firebaseUser?.admin === true || (Array.isArray(req.firebaseUser?.roles) && (req.firebaseUser.roles.includes("ADMIN") || req.firebaseUser.roles.includes("MODERATOR"))),
});

async function mapWithConcurrency<T, R>(items: readonly T[], concurrency: number, mapper: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;
  const workerCount = Math.min(items.length, Math.max(1, Math.floor(concurrency)));
  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (true) {
      const index = nextIndex++;
      if (index >= items.length) return;
      results[index] = await mapper(items[index]!, index);
    }
  }));
  return results;
}

const masterQuestionStore = new MasterQuestionStore(adminDb);

async function validatePublishedLearnReferences(courseIds: string[], lessonIds: string[]): Promise<string | null> {
  const [courseSnapshots, lessonSnapshots] = await Promise.all([
    readInBatches(
      courseIds.map((id) => adminDb.collection("learn_courses").doc(id)),
      (refs) => adminDb.getAll(...refs),
      100,
    ),
    readInBatches(
      lessonIds.map((id) => adminDb.collection("learn_lessons").doc(id)),
      (refs) => adminDb.getAll(...refs),
      100,
    ),
  ]);

  const courses = courseSnapshots.map((snapshot, index) => {
    if (snapshot.exists) {
      const data = snapshot.data()!;
      return {
        valid: data.status === "PUBLISHED",
        lessonIds: (data.modules ?? []).flatMap((module: { lessonIds?: string[] }) =>
          Array.isArray(module.lessonIds) ? module.lessonIds : [],
        ) as string[],
      };
    }
    const legacy = getPublishedCourse(courseIds[index]!);
    return {
      valid: Boolean(legacy),
      lessonIds: legacy?.modules.flatMap((module) => module.lessonIds) ?? [],
    };
  });
  const lessons = lessonSnapshots.map((snapshot, index) =>
    snapshot.exists ? snapshot.data()?.status === "PUBLISHED" : isLearningLessonId(lessonIds[index]!),
  );

  if (courses.some((course) => !course.valid)) return "Course links must reference published courses.";
  if (lessons.some((valid) => !valid)) return "Lesson links must reference published lessons.";
  const includedLessonIds = new Set(courses.flatMap((course) => course.lessonIds));
  if (lessonIds.some((id) => includedLessonIds.has(id))) {
    return "A quiz cannot link a course and individual lessons contained in that same course. Link the course, or deselect it and link the lessons individually.";
  }
  return null;
}

async function validatePublishedTopicReferences(topicIds: string[]): Promise<string | null> {
  if (topicIds.length > 30 || topicIds.some((id) => typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) ||
      new Set(topicIds).size !== topicIds.length) return "Choose up to 30 unique, valid challenge topics.";
  if (!topicIds.length) return null;
  const snapshots = await readInBatches(
    topicIds.map((id) => adminDb.collection("question_taxonomy").doc(id)),
    (refs) => adminDb.getAll(...refs),
    100,
  );
  if (snapshots.some((snapshot) => !snapshot.exists || snapshot.data()?.active !== true || snapshot.data()?.level !== "TOPIC")) {
    return "Challenge topics must reference active published topics.";
  }
  return null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Resolve canonical references on the trusted server. The creator's submitted
 * stem/options/answer are never authoritative for a library-sourced question.
 * Only the currently published immutable version and its protected key qualify.
 */
async function resolveMasterQuestionSnapshots(raw: unknown): Promise<unknown> {
  if (!isRecord(raw) || !Array.isArray(raw.questions)) return raw;
  const seen = new Set<string>();
  const references: Array<{ index: number; candidate: Record<string, unknown>; id: string; version: number }> = [];

  raw.questions.forEach((candidate, index) => {
    if (!isRecord(candidate)) return;
    const id = candidate.sourceMasterQuestionId;
    const version = candidate.sourceMasterQuestionVersion;
    if (id === undefined && version === undefined) return;
    if (typeof id !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{1,127}$/.test(id) ||
        !Number.isSafeInteger(version) || Number(version) < 1) {
      throw Object.assign(new Error(`Question ${index + 1}: canonical library source reference is invalid.`), { status: 400, code: "INVALID_MASTER_QUESTION_REFERENCE" });
    }
    const refKey = `${id}:${String(version)}`;
    if (seen.has(refKey)) {
      throw Object.assign(new Error("The same canonical library version cannot be added twice."), { status: 400, code: "DUPLICATE_MASTER_QUESTION" });
    }
    seen.add(refKey);
    references.push({ index, candidate, id, version: Number(version) });
  });

  if (!references.length) return raw;

  const records = await masterQuestionStore.getQuestions(references.map((item) => item.id));
  references.forEach((reference, index) => {
    const record = records[index];
    if (!record || record.publicationState !== "PUBLISHED" || record.reviewState !== "APPROVED" ||
        record.publishedVersion !== reference.version) {
      throw Object.assign(new Error("A selected library question is no longer published at the requested version. Refresh the library and select it again."), { status: 409, code: "MASTER_QUESTION_VERSION_UNAVAILABLE" });
    }
  });

  const versionData = await masterQuestionStore.getVersionsAndProtectedAnswerKeys(
    references.map(({ id, version }) => ({ questionId: id, version })),
  );
  const questions = [...raw.questions];
  references.forEach((reference, index) => {
    const snapshot = versionData[index]!.version;
    const answerKey = versionData[index]!.answerKey;
    if (!snapshot || !answerKey || snapshot.version !== reference.version ||
        snapshot.content.questionType === "MULTIPLE_CHOICE" || answerKey.correctOptionIds.length !== 1) {
      throw Object.assign(new Error("The selected library question is incompatible with the current single-answer quiz format."), { status: 422, code: "MASTER_QUESTION_FORMAT_UNSUPPORTED" });
    }
    const correctOptionIndex = snapshot.content.options.findIndex((option) => answerKey.correctOptionIds.includes(option.id));
    if (correctOptionIndex < 0) {
      throw Object.assign(new Error("The selected library question has an invalid protected answer key."), { status: 422, code: "MASTER_QUESTION_ANSWER_KEY_INVALID" });
    }
    const { sourceBankId: _ignoredSourceBankId, ...candidateFields } = reference.candidate;
    questions[reference.index] = {
      ...candidateFields,
      id: typeof reference.candidate.id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(reference.candidate.id) ? reference.candidate.id : `qm_${randomUUID().replace(/-/g, "")}`,
      prompt: snapshot.content.stem,
      options: snapshot.content.options.map((option) => option.text),
      difficulty: snapshot.content.difficulty,
      categoryTag: snapshot.content.tags[0] ?? snapshot.content.taxonomy.topicId,
      correctOptionIndex,
      explanation: snapshot.content.explanation,
      sourceReference: ((typeof snapshot.provenance.sourceReference === "string" && snapshot.provenance.sourceReference.trim()) || (typeof snapshot.provenance.sourceTitle === "string" && snapshot.provenance.sourceTitle.trim()) || `QUIZARE Master Question Library: ${reference.id} (published version ${reference.version})`).slice(0, 280),
      sourceMasterQuestionId: reference.id,
      sourceMasterQuestionVersion: reference.version,
    };
  });
  return { ...raw, questions };
}
const quizFromDoc = (data: FirebaseFirestore.DocumentData): FirebaseFirestore.DocumentData => ({
  ...data,
  createdAtMs: data.createdAtMs ?? data.createdAt?.toMillis?.() ?? Date.now(),
  updatedAtMs: data.updatedAtMs ?? data.updatedAt?.toMillis?.() ?? Date.now(),
});

type WorkspaceCursorPosition = string | null | "DONE";
type QuizWorkspaceCursor = {
  version: 1;
  uid: string;
  createdBy: WorkspaceCursorPosition;
  assignedReviewer: WorkspaceCursorPosition;
  legacyModerator: WorkspaceCursorPosition;
  globalModeration: WorkspaceCursorPosition;
};

const WORKSPACE_PAGE_DEFAULT = 50;
const WORKSPACE_PAGE_MAX = 100;

function parseQuizWorkspaceCursor(value: unknown, uid: string, isModerator: boolean): QuizWorkspaceCursor | null {
  if (value === undefined) {
    return { version: 1, uid, createdBy: null, assignedReviewer: null, legacyModerator: null, globalModeration: isModerator ? null : "DONE" };
  }
  if (typeof value !== "string" || value.length < 1 || value.length > 2048) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as Record<string, unknown>;
    const validPosition = (position: unknown): position is WorkspaceCursorPosition =>
      position === null || position === "DONE" || (typeof position === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(position));
    if (parsed.version !== 1 || parsed.uid !== uid ||
        !validPosition(parsed.createdBy) || !validPosition(parsed.assignedReviewer) ||
        !validPosition(parsed.legacyModerator) || !validPosition(parsed.globalModeration) ||
        (!isModerator && parsed.globalModeration !== "DONE")) return null;
    return parsed as QuizWorkspaceCursor;
  } catch {
    return null;
  }
}

async function readQuizWorkspaceStream(
  baseQuery: FirebaseFirestore.Query,
  position: WorkspaceCursorPosition,
  pageSize: number,
): Promise<{ docs: FirebaseFirestore.QueryDocumentSnapshot[]; nextPosition: WorkspaceCursorPosition }> {
  if (position === "DONE") return { docs: [], nextPosition: "DONE" };
  let query = baseQuery.orderBy(FieldPath.documentId()).limit(pageSize + 1);
  if (typeof position === "string") query = query.startAfter(position);
  const snapshot = await query.get();
  const hasMore = snapshot.size > pageSize;
  const docs = hasMore ? snapshot.docs.slice(0, pageSize) : snapshot.docs;
  return { docs, nextPosition: hasMore ? docs[docs.length - 1]?.id ?? "DONE" : "DONE" };
}

const activeQuestionDocumentIds = (quiz: FirebaseFirestore.DocumentData): Set<string> | null =>
  Array.isArray(quiz.questionDocumentIds)
    ? new Set(quiz.questionDocumentIds.filter((id: unknown): id is string => typeof id === "string"))
    : null;

quizzesRouter.post("/", asyncRoute(async (req, res) => {
  const user = actor(req);
  if (!user.uid || !user.emailVerified) return fail(res, 403, "EMAIL_VERIFICATION_REQUIRED", "Verify your email before creating a competition.");
  let normalizedBody: unknown;
  try {
    normalizedBody = await resolveMasterQuestionSnapshots(req.body);
  } catch (error) {
    const typed = error as { status?: number; code?: string; message?: string };
    if (typeof typed.status === "number" && typeof typed.code === "string" && typeof typed.message === "string") {
      return fail(res, typed.status, typed.code, typed.message);
    }
    throw error;
  }
  const requestedInstant = isRecord(normalizedBody) && normalizedBody.competitionMode === "ADMIN_INSTANT_COMPETITION";
  if (requestedInstant && !user.isAdmin) {
    return fail(res, 403, "ADMIN_REQUIRED", "Only verified platform administrators can publish zero-review instant competitions.");
  }
  const validation = validateCreateQuizInput(normalizedBody, user.uid, { isAdmin: user.isAdmin });
  if (!validation.ok) return fail(res, 400, "INVALID_QUIZ", validation.message);
  const input = validation.value;
  const isInstant = input.competitionMode === "ADMIN_INSTANT_COMPETITION";
  const learnReferenceError = await validatePublishedLearnReferences(input.learningCourseIds ?? [], input.learningLessonIds ?? []);
  if (learnReferenceError) return fail(res, 400, "INVALID_LEARNING_LINKS", learnReferenceError);
  const topicReferenceError = await validatePublishedTopicReferences(input.learningTopicIds ?? []);
  if (topicReferenceError) return fail(res, 400, "INVALID_LEARNING_TOPICS", topicReferenceError);
  if (input.challengeType === "REWARD" && !canCreateOrActivateRewardChallenges(process.env)) {
    return fail(res, 503, "REWARD_CHALLENGES_DISABLED", "Reward Challenges are not enabled in this environment. New reward challenges are restricted to approved non-production testing.");
  }
  if (!isInstant && input.reviewerId === user.uid) return fail(res, 400, "CONFLICT_OF_INTEREST", "Creators cannot appoint themselves as reviewer.");
  let reviewerProfile: FirebaseFirestore.DocumentData | undefined;
  let categoryData: FirebaseFirestore.DocumentData | undefined;
  try {
    if (isInstant) {
      const [creatorSnapshot, categorySnapshot] = await Promise.all([
        adminDb.collection("users").doc(user.uid).get(),
        adminDb.collection("categories").doc(input.categoryId).get(),
      ]);
      if (!creatorSnapshot.exists) return fail(res, 422, "CREATOR_PROFILE_MISSING", "Complete your QUIZARE profile before creating a competition.");
      if (creatorSnapshot.data()?.suspended === true) return fail(res, 403, "ACCOUNT_SUSPENDED", "Suspended accounts cannot create competitions.");
      if (!categorySnapshot.exists || categorySnapshot.data()?.moderationStatus !== "APPROVED") return fail(res, 422, "CATEGORY_NOT_APPROVED", "Choose an approved category before publishing this competition.");
      categoryData = categorySnapshot.data();
    } else {
      const [creatorSnapshot, reviewerSnapshot, categorySnapshot, reviewerAuth, reviewerRoleAssignment] = await Promise.all([
        adminDb.collection("users").doc(user.uid).get(),
        adminDb.collection("users").doc(input.reviewerId).get(),
        adminDb.collection("categories").doc(input.categoryId).get(),
        adminAuth.getUser(input.reviewerId),
        adminDb.collection("role_assignments").doc(input.reviewerId).get(),
      ]);
      if (!creatorSnapshot.exists) return fail(res, 422, "CREATOR_PROFILE_MISSING", "Complete your QUIZARE profile before creating a competition.");
      if (creatorSnapshot.data()?.suspended === true) return fail(res, 403, "ACCOUNT_SUSPENDED", "Suspended accounts cannot create competitions.");
      if (!reviewerSnapshot.exists) return fail(res, 422, "REVIEWER_NOT_FOUND", "The independent reviewer must be a registered QUIZARE member.");
      const assignedRoles = reviewerRoleAssignment.data()?.roles;
      const authRoles = reviewerAuth.customClaims?.roles;
      if (reviewerAuth.disabled || !reviewerAuth.emailVerified
        || !Array.isArray(assignedRoles) || !assignedRoles.includes("REVIEWER")
        || !Array.isArray(authRoles) || !authRoles.includes("REVIEWER")) {
        return fail(res, 422, "REVIEWER_NOT_ELIGIBLE", "Choose an active, email-verified member with the platform REVIEWER role.");
      }
      reviewerProfile = reviewerSnapshot.data();
      if (reviewerProfile?.suspended === true) return fail(res, 422, "REVIEWER_SUSPENDED", "Suspended members cannot be appointed as reviewers.");
      if (!categorySnapshot.exists || categorySnapshot.data()?.moderationStatus !== "APPROVED") return fail(res, 422, "CATEGORY_NOT_APPROVED", "Choose an approved category before saving this quiz.");
      categoryData = categorySnapshot.data();
    }
  } catch {
    return fail(res, 503, "REFERENCE_LOOKUP_FAILED", "Unable to verify quiz category and appointed members. Please retry.");
  }
  if (!isInstant) {
    input.reviewerName = typeof reviewerProfile?.displayName === "string" ? reviewerProfile.displayName : "Independent Reviewer";
  }
  if (input.categoryId !== "cat-custom" && typeof categoryData?.name === "string") input.categoryName = categoryData.name;
  const { quiz, questions, inviteCode } = createQuizDocument(input, user, Date.now());
  const batch = adminDb.batch();
  const quizRef = adminDb.collection("quizzes").doc(quiz.id);
  batch.create(quizRef, {
    ...quiz,
    questionSetRevision: 1,
    questionDocumentIds: questions.map((item) => item.publicQuestion.id),
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  for (const item of questions) {
    batch.create(quizRef.collection("questions").doc(item.publicQuestion.id), item.publicQuestion);
    batch.create(quizRef.collection("answer_keys").doc(item.answerKey.questionId), item.answerKey);
  }
  if (inviteCode) {
    batch.create(adminDb.collection("quiz_invitations").doc(quiz.id), {
      id: quiz.id, quizId: quiz.id, creatorId: user.uid, inviteCode,
      createdAt: FieldValue.serverTimestamp(),
    });
  }
  batch.create(adminDb.collection("audit_logs").doc(), {
    actorId: user.uid,
    actorName: user.displayName,
    action: isInstant
      ? "ADMIN_INSTANT_COMPETITION_PUBLISHED"
      : input.submitImmediately ? "QUIZ_SUBMITTED_FOR_REVIEW" : "QUIZ_DRAFT_SAVED",
    targetId: quiz.id,
    summary: isInstant
      ? `Administrator published instant zero-review first-perfect-score competition "${quiz.title}" scheduled for ${new Date(quiz.startTimeMs).toISOString()}.`
      : `Created "${quiz.title}".`,
    createdAt: FieldValue.serverTimestamp(),
  });
  if (!isInstant && input.submitImmediately) {
    batch.create(adminDb.collection("quiz_reviews").doc(quiz.id), {
      id: quiz.id, quizId: quiz.id, reviewerId: input.reviewerId,
      decision: "IN_PROGRESS", summaryNote: "", questionSetRevision: 1, updatedAt: FieldValue.serverTimestamp(),
    });
  }
  await batch.commit();
  return res.status(201).json({
    quiz: { ...quiz, questionSetRevision: 1, ...(inviteCode ? { inviteCode } : {}) },
    ...(isInstant ? { sharePath: `/quizzes/${quiz.id}` } : {}),
    message: isInstant
      ? "Admin instant competition published immediately with zero moderator review."
      : input.submitImmediately ? "Quiz submitted for independent review." : "Quiz draft saved.",
  });
}));

quizzesRouter.patch("/:quizId/instant-competition", asyncRoute(async (req, res) => {
  const user = actor(req);
  if (!user.uid || !user.emailVerified) return fail(res, 403, "EMAIL_VERIFICATION_REQUIRED", "Verify your email before editing a competition.");
  if (!user.isAdmin) return fail(res, 403, "ADMIN_REQUIRED", "Only administrators can edit an admin instant competition.");
  const quizId = String(req.params.quizId ?? "");
  const quizRef = adminDb.collection("quizzes").doc(quizId);
  const nowMs = Date.now();
  const nextTitle = typeof req.body?.title === "string" ? req.body.title.trim() : undefined;
  const nextDescription = typeof req.body?.description === "string" ? req.body.description.trim() : undefined;
  const nextStartTimeMs = req.body?.startTimeMs !== undefined ? Number(req.body.startTimeMs) : undefined;
  const nextClosingTimeMs = req.body?.closingTimeMs !== undefined ? Number(req.body.closingTimeMs) : undefined;
  if (nextTitle !== undefined && (nextTitle.length < 5 || nextTitle.length > 120)) {
    return fail(res, 400, "INVALID_QUIZ", "Quiz title must be between 5 and 120 characters.");
  }
  if (nextDescription !== undefined && (nextDescription.length < 10 || nextDescription.length > 1200)) {
    return fail(res, 400, "INVALID_QUIZ", "Quiz description must be between 10 and 1,200 characters.");
  }

  const updated = await adminDb.runTransaction(async (tx) => {
    const [snap, officialAttempts] = await Promise.all([
      tx.get(quizRef),
      tx.get(adminDb.collection("quiz_attempts").where("quizId", "==", quizId).limit(1)),
    ]);
    if (!snap.exists) throw Object.assign(new Error("Competition not found."), { status: 404, code: "QUIZ_NOT_FOUND" });
    const quiz = snap.data()!;
    if (!isAdminInstantCompetition(quiz)) {
      throw Object.assign(new Error("This endpoint applies only to administrator instant competitions."), { status: 409, code: "NOT_INSTANT_COMPETITION" });
    }
    if (!canAdminEditInstantCompetition(quiz, user.isAdmin, nowMs, !officialAttempts.empty)) {
      throw Object.assign(new Error("This instant competition can no longer be edited because it has started, has official attempts, or is closed."), { status: 409, code: "INSTANT_COMPETITION_LOCKED" });
    }
    const startTimeMs = nextStartTimeMs !== undefined ? nextStartTimeMs : Number(quiz.startTimeMs);
    if (!Number.isSafeInteger(startTimeMs) || startTimeMs < nowMs + MIN_INSTANT_START_LEAD_MS) {
      throw Object.assign(new Error("Scheduled UTC start time must be at least 1 minute in the future."), { status: 400, code: "INVALID_SCHEDULE" });
    }
    const durationSeconds = Math.max(5, Number(quiz.durationSeconds ?? Number(quiz.questionCount ?? 1) * Number(quiz.questionTimerSeconds ?? 15)));
    const closingTimeMs = nextClosingTimeMs !== undefined ? nextClosingTimeMs : Math.max(resolveInstantCompetitionClosingTimeMs(quiz), startTimeMs + durationSeconds * 1000);
    if (!Number.isSafeInteger(closingTimeMs) || closingTimeMs < startTimeMs + durationSeconds * 1000 || closingTimeMs > startTimeMs + MAX_INSTANT_WINDOW_DURATION_MS) {
      throw Object.assign(new Error("Closing time must allow at least one complete sitting after the scheduled start and stay within 30 days."), { status: 400, code: "INVALID_SCHEDULE" });
    }
    const patch: Record<string, unknown> = {
      ...(nextTitle !== undefined ? { title: nextTitle } : {}),
      ...(nextDescription !== undefined ? { description: nextDescription } : {}),
      startTimeMs,
      registrationDeadlineMs: closingTimeMs,
      endTimeMs: closingTimeMs,
      "instantCompetition.closingTimeMs": closingTimeMs,
      updatedAt: FieldValue.serverTimestamp(),
      updatedAtMs: nowMs,
    };
    tx.update(quizRef, patch);
    tx.create(adminDb.collection("audit_logs").doc(), {
      actorId: user.uid,
      actorName: user.displayName,
      action: "ADMIN_INSTANT_COMPETITION_UPDATED",
      targetId: quizId,
      summary: `Updated admin instant competition schedule (${new Date(startTimeMs).toISOString()} – ${new Date(closingTimeMs).toISOString()}).`,
      createdAt: FieldValue.serverTimestamp(),
    });
    return {
      ...quizFromDoc(quiz),
      ...(nextTitle !== undefined ? { title: nextTitle } : {}),
      ...(nextDescription !== undefined ? { description: nextDescription } : {}),
      startTimeMs,
      registrationDeadlineMs: closingTimeMs,
      endTimeMs: closingTimeMs,
      instantCompetition: { ...(quiz.instantCompetition ?? {}), closingTimeMs },
      updatedAtMs: nowMs,
    };
  });
  return res.json({ quiz: updated, message: "Instant competition updated." });
}));

quizzesRouter.post("/:quizId/cancel", asyncRoute(async (req, res) => {
  const user = actor(req);
  if (!user.uid || !user.emailVerified) return fail(res, 403, "EMAIL_VERIFICATION_REQUIRED", "Verify your email before cancelling a competition.");
  if (!user.isAdmin) return fail(res, 403, "ADMIN_REQUIRED", "Only administrators can cancel an admin instant competition.");
  const quizId = String(req.params.quizId ?? "");
  const reason = typeof req.body?.reason === "string" ? req.body.reason.trim().slice(0, 500) : "";
  if (reason.length < 5) return fail(res, 400, "CANCEL_REASON_REQUIRED", "Provide a short cancellation reason (at least 5 characters).");
  const quizRef = adminDb.collection("quizzes").doc(quizId);
  const nowMs = Date.now();
  await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(quizRef);
    if (!snap.exists) throw Object.assign(new Error("Competition not found."), { status: 404, code: "QUIZ_NOT_FOUND" });
    const quiz = snap.data()!;
    if (!canAdminCancelInstantCompetition(quiz, user.isAdmin)) {
      throw Object.assign(new Error("This competition cannot be cancelled in its current state."), { status: 409, code: "CANNOT_CANCEL_COMPETITION" });
    }
    tx.update(quizRef, {
      status: "CANCELLED",
      "instantCompetition.cancelledAtMs": nowMs,
      "instantCompetition.cancelledBy": user.uid,
      "instantCompetition.cancelReason": reason,
      updatedAt: FieldValue.serverTimestamp(),
      updatedAtMs: nowMs,
    });
    tx.create(adminDb.collection("audit_logs").doc(), {
      actorId: user.uid,
      actorName: user.displayName,
      action: "ADMIN_INSTANT_COMPETITION_CANCELLED",
      targetId: quizId,
      summary: `Cancelled admin instant competition "${String(quiz.title ?? quizId)}": ${reason}`,
      createdAt: FieldValue.serverTimestamp(),
    });
  });
  return res.json({ status: "CANCELLED", message: "Competition cancelled." });
}));

quizzesRouter.get("/mine", asyncRoute(async (req, res) => {
  const user = actor(req);
  if (!user.uid) return fail(res, 401, "UNAUTHENTICATED", "Authentication is required.");

  const rawLimit = req.query.limit;
  let pageSize = WORKSPACE_PAGE_DEFAULT;
  if (rawLimit !== undefined) {
    if (typeof rawLimit !== "string" || !/^[1-9][0-9]*$/.test(rawLimit)) {
      return fail(res, 400, "INVALID_WORKSPACE_LIMIT", "The workspace page limit must be an integer from 1 to 100.");
    }
    const parsedLimit = Number(rawLimit);
    if (!Number.isSafeInteger(parsedLimit) || parsedLimit > WORKSPACE_PAGE_MAX) {
      return fail(res, 400, "INVALID_WORKSPACE_LIMIT", "The workspace page limit must be an integer from 1 to 100.");
    }
    pageSize = parsedLimit;
  }

  const cursor = parseQuizWorkspaceCursor(req.query.cursor, user.uid, user.isModerator);
  if (!cursor) return fail(res, 400, "INVALID_WORKSPACE_CURSOR", "The workspace cursor is invalid or belongs to another account.");

  const [created, reviewing, legacyAssignments, globalModeration] = await Promise.all([
    readQuizWorkspaceStream(adminDb.collection("quizzes").where("creatorId", "==", user.uid), cursor.createdBy, pageSize),
    readQuizWorkspaceStream(adminDb.collection("quizzes").where("reviewerId", "==", user.uid), cursor.assignedReviewer, pageSize),
    readQuizWorkspaceStream(adminDb.collection("quizzes").where("moderatorId", "==", user.uid), cursor.legacyModerator, pageSize),
    user.isModerator
      ? readQuizWorkspaceStream(adminDb.collection("quizzes").where("status", "in", ["APPROVED", "PUBLISHED", "REGISTRATION_OPEN", "REGISTRATION_CLOSED", "LIVE", "COMPLETED"]), cursor.globalModeration, pageSize)
      : Promise.resolve({ docs: [], nextPosition: "DONE" as const }),
  ]);

  const unique = new Map<string, FirebaseFirestore.QueryDocumentSnapshot>();
  for (const page of [created, reviewing, legacyAssignments, globalModeration]) {
    for (const item of page.docs) unique.set(item.id, item);
  }
  const quizzes = Array.from(unique.values())
    .filter((item) => !item.data().deletedAtMs)
    .map((item) => quizFromDoc(item.data()))
    .sort((a, b) => b.createdAtMs - a.createdAtMs || String(b.id).localeCompare(String(a.id)));
  const questionsByQuiz: Record<string, unknown[]> = {};
  const answerKeysByQuiz: Record<string, unknown[]> = {};
  const inviteCodesByQuiz: Record<string, string> = {};
  const uniqueDocs = Array.from(unique.values());
  const privateInviteQuizIds = uniqueDocs
    .filter((item) => item.data().creatorId === user.uid && item.data().visibility === "PRIVATE")
    .map((item) => item.id);
  const [, invitationSnapshots] = await Promise.all([
    mapWithConcurrency(uniqueDocs, 6, async (item) => {
      const data = item.data();
      const creatorNeedsDraft = data.creatorId === user.uid && ["DRAFT", "CHANGES_REQUESTED"].includes(data.status);
      const reviewerNeedsReview = data.reviewerId === user.uid && ["SUBMITTED_FOR_REVIEW", "REVIEW_IN_PROGRESS"].includes(data.status);
      const adminNeedsReview = user.isAdmin && ["SUBMITTED_FOR_REVIEW", "REVIEW_IN_PROGRESS"].includes(data.status);
      if (creatorNeedsDraft || reviewerNeedsReview || adminNeedsReview) {
        const [questions, keys] = await Promise.all([
          item.ref.collection("questions").orderBy("orderIndex").get(),
          item.ref.collection("answer_keys").get(),
        ]);
        const currentQuestionIds = activeQuestionDocumentIds(data);
        questionsByQuiz[item.id] = questions.docs.filter((doc) => !currentQuestionIds || currentQuestionIds.has(doc.id)).map((doc) => doc.data());
        answerKeysByQuiz[item.id] = keys.docs.filter((doc) => !currentQuestionIds || currentQuestionIds.has(doc.id)).map((doc) => doc.data());
      }
      return item.id;
    }),
    privateInviteQuizIds.length
      ? readInBatches(
          privateInviteQuizIds.map((quizId) => adminDb.collection("quiz_invitations").doc(quizId)),
          (refs) => adminDb.getAll(...refs),
          100,
        )
      : Promise.resolve([]),
  ]);
  invitationSnapshots.forEach((invitation, index) => {
    if (invitation.exists && typeof invitation.data()?.inviteCode === "string") {
      inviteCodesByQuiz[privateInviteQuizIds[index]!] = invitation.data()!.inviteCode as string;
    }
  });

  const nextState: QuizWorkspaceCursor = {
    version: 1, uid: user.uid,
    createdBy: created.nextPosition,
    assignedReviewer: reviewing.nextPosition,
    legacyModerator: legacyAssignments.nextPosition,
    globalModeration: globalModeration.nextPosition,
  };
  const hasMore = [nextState.createdBy, nextState.assignedReviewer, nextState.legacyModerator, nextState.globalModeration]
    .some((position) => typeof position === "string" && position !== "DONE");
  const nextCursor = hasMore ? Buffer.from(JSON.stringify(nextState)).toString("base64url") : null;
  return res.json({ quizzes, questionsByQuiz, answerKeysByQuiz, inviteCodesByQuiz, nextCursor });
}));

quizzesRouter.patch("/:quizId/question-changes", asyncRoute(async (req, res) => {
  const user = actor(req);
  if (!user.uid || !user.emailVerified) return fail(res, 403, "EMAIL_VERIFICATION_REQUIRED", "Verify your email before editing a quiz.");
  const quizId = String(req.params.quizId ?? "");
  const quizRef = adminDb.collection("quizzes").doc(quizId);
  const initial = await quizRef.get();
  if (!initial.exists) return fail(res, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
  const initialQuiz = initial.data()!;
  if (initialQuiz.creatorId !== user.uid) return fail(res, 403, "QUESTION_SET_EDIT_FORBIDDEN", "Only the quiz creator can edit its question set.");
  const expectedRevision = req.body?.expectedRevision;
  const currentRevision = Number(initialQuiz.questionSetRevision ?? 1);
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision !== currentRevision) {
    return fail(res, 409, "QUESTION_SET_REVISION_CONFLICT", "The saved question set has changed. Refresh it before editing again.");
  }
  const rawChanges = req.body?.questionChanges;
  const removedIds = req.body?.removedQuestionIds ?? [];
  const requestedOrder = req.body?.questionOrder;
  const hasTimerChange = req.body?.questionTimerSeconds !== undefined;
  if (!Array.isArray(rawChanges) || rawChanges.length > 200 ||
      !Array.isArray(removedIds) || removedIds.length > 200 ||
      (requestedOrder !== undefined && (!Array.isArray(requestedOrder) || requestedOrder.length > 200))) {
    return fail(res, 400, "INVALID_QUESTION_CHANGES", "The targeted question changes are invalid.");
  }
  if (!rawChanges.length && !removedIds.length && !hasTimerChange) {
    return fail(res, 400, "EMPTY_QUESTION_CHANGES", "There are no question changes to save.");
  }
  if (hasTimerChange && (!Number.isSafeInteger(req.body.questionTimerSeconds) || req.body.questionTimerSeconds < 5 || req.body.questionTimerSeconds > 60)) {
    return fail(res, 400, "INVALID_QUESTION_TIMER", "Question timer must be between 5 and 60 seconds.");
  }
  const changeIds = new Set<string>();
  const normalizedCandidates = rawChanges.map((entry: unknown) => {
    if (!isRecord(entry) || !isRecord(entry.question) || !isRecord(entry.answerKey)) {
      throw Object.assign(new Error("Each question change must include its question and protected answer key."), { status: 400, code: "INVALID_QUESTION_CHANGES" });
    }
    const id = entry.question.id;
    if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(id) || changeIds.has(id)) {
      throw Object.assign(new Error("Question changes contain an invalid or duplicate question ID."), { status: 400, code: "INVALID_QUESTION_CHANGES" });
    }
    if (entry.answerKey.questionId !== id) {
      throw Object.assign(new Error("The protected answer key does not match its question."), { status: 400, code: "INVALID_QUESTION_CHANGES" });
    }
    changeIds.add(id);
    return { ...entry.question, correctOptionIndex: entry.answerKey.correctOptionIndex,
      explanation: entry.answerKey.explanation, sourceReference: entry.answerKey.sourceReference };
  });
  if (removedIds.some((id: unknown) => typeof id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) ||
      new Set(removedIds).size !== removedIds.length ||
      removedIds.some((id: string) => changeIds.has(id))) {
    return fail(res, 400, "INVALID_QUESTION_CHANGES", "Removed question IDs must be valid, unique, and separate from changed questions.");
  }
  let preparedChanges: Array<{ publicQuestion: FirebaseFirestore.DocumentData; answerKey: FirebaseFirestore.DocumentData }> = [];
  if (normalizedCandidates.length) {
    let normalizedBody: unknown;
    try {
      normalizedBody = await resolveMasterQuestionSnapshots({ ...initialQuiz, questions: normalizedCandidates });
    } catch (error) {
      const typed = error as { status?: number; code?: string; message?: string };
      if (typeof typed.status === "number" && typeof typed.code === "string" && typeof typed.message === "string") return fail(res, typed.status, typed.code, typed.message);
      throw error;
    }
    const validation = validateCreateQuizInput(normalizedBody, user.uid);
    if (!validation.ok) return fail(res, 400, "INVALID_QUESTION_CHANGES", validation.message);
    const prepared = createQuizDocument(validation.value, { uid: user.uid, displayName: user.displayName }, Date.now());
    preparedChanges = prepared.questions.map((item) => ({
      publicQuestion: { ...item.publicQuestion, quizId },
      answerKey: { ...item.answerKey, quizId },
    }));
  }
  const auditRef = adminDb.collection("audit_logs").doc();
  const now = Date.now();
  const updateResult = await adminDb.runTransaction(async (tx) => {
    const current = await tx.get(quizRef);
    if (!current.exists) throw Object.assign(new Error("Quiz not found."), { status: 404, code: "QUIZ_NOT_FOUND" });
    const quiz = current.data()!;
    if (quiz.creatorId !== user.uid) throw Object.assign(new Error("Only the quiz creator can edit its question set."), { status: 403, code: "QUESTION_SET_EDIT_FORBIDDEN" });
    const liveRevision = Number(quiz.questionSetRevision ?? 1);
    if (liveRevision !== expectedRevision) throw Object.assign(new Error("The saved question set has changed. Refresh it before editing again."), { status: 409, code: "QUESTION_SET_REVISION_CONFLICT" });
    const officialAttempts = await tx.get(adminDb.collection("quiz_attempts").where("quizId", "==", quizId).limit(1));
    if (!canEditQuizQuestionSet(quiz.status, quiz.creatorId, user.uid, Number(quiz.startTimeMs), Date.now(), !officialAttempts.empty)) {
      throw Object.assign(new Error("Question editing is locked. It closes 24 hours before the scheduled start and cannot resume after an official attempt begins."), { status: 409, code: "QUESTION_SET_LOCKED" });
    }
    let activeIds: string[];
    if (Array.isArray(quiz.questionDocumentIds)) {
      activeIds = quiz.questionDocumentIds.filter((id: unknown): id is string => typeof id === "string");
    } else {
      const existing = await tx.get(quizRef.collection("questions").orderBy("orderIndex"));
      activeIds = existing.docs.map((doc) => doc.id);
    }
    const activeQuestionSnapshots = activeIds.length
      ? await tx.getAll(...activeIds.map((id) => quizRef.collection("questions").doc(id)))
      : [];
    const activeQuestionById = new Map(activeIds.map((id, index) => [id, activeQuestionSnapshots[index]]));
    const activeSet = new Set(activeIds);
    for (const id of removedIds as string[]) {
      if (!activeSet.has(id)) throw Object.assign(new Error("A question selected for removal is no longer in this question set."), { status: 409, code: "QUESTION_SET_REVISION_CONFLICT" });
    }
    const newQuestionIds = preparedChanges.map((item) => String(item.publicQuestion.id)).filter((id) => !activeSet.has(id));
    const newQuestionRefs = newQuestionIds.flatMap((id) => [
      quizRef.collection("questions").doc(id),
      quizRef.collection("answer_keys").doc(id),
    ]);
    const newQuestionSnapshots = newQuestionRefs.length ? await tx.getAll(...newQuestionRefs) : [];
    if (newQuestionSnapshots.some((snapshot) => snapshot.exists)) {
      throw Object.assign(new Error("A new question ID already exists. Reload the question set and try again."), { status: 409, code: "QUESTION_SET_REVISION_CONFLICT" });
    }
    const nextIds = activeIds.filter((id) => !(removedIds as string[]).includes(id));
    for (const item of preparedChanges) {
      const id = String(item.publicQuestion.id);
      if (!nextIds.includes(id)) nextIds.push(id);
    }
    if (requestedOrder !== undefined) {
      const order = requestedOrder as unknown[];
      if (order.length !== nextIds.length || new Set(order).size !== order.length || order.some((id) => typeof id !== "string" || !nextIds.includes(id))) {
        throw Object.assign(new Error("The requested question order does not match the updated question set."), { status: 400, code: "INVALID_QUESTION_ORDER" });
      }
      nextIds.splice(0, nextIds.length, ...(order as string[]));
    }
    if (nextIds.length < 1 || nextIds.length > 200) throw Object.assign(new Error("A quiz must contain between 1 and 200 questions."), { status: 400, code: "INVALID_QUESTION_COUNT" });
    const preparedById = new Map(preparedChanges.map((item) => [String(item.publicQuestion.id), item.publicQuestion]));
    const defaultQuestionTimer = hasTimerChange ? req.body.questionTimerSeconds : quiz.questionTimerSeconds;
    const durationSeconds = calculateQuizDurationSeconds(nextIds.map((id) => {
      const changedQuestion = preparedById.get(id);
      if (changedQuestion) return changedQuestion.timerSeconds;
      return activeQuestionById.get(id)?.data()?.timerSeconds;
    }), defaultQuestionTimer);
    const endTimeMs = Number(quiz.startTimeMs) + durationSeconds * 1000;
    const nextRevision = liveRevision + 1;
    const resubmittedForReview = !["DRAFT", "CHANGES_REQUESTED"].includes(String(quiz.status));
    const changedIds = new Set(preparedChanges.map((item) => String(item.publicQuestion.id)));
    const reorderedUnchangedQuestionCount = requestedOrder !== undefined
      ? nextIds.filter((id) => !changedIds.has(id)).length
      : 0;
    const transactionWriteCount = calculateQuestionSetMutationWriteCount({
      changedQuestionCount: preparedChanges.length,
      removedQuestionCount: removedIds.length,
      reorderedUnchangedQuestionCount,
      resubmittedForReview,
    });
    if (transactionWriteCount > MAX_QUESTION_SET_TRANSACTION_WRITES) {
      throw Object.assign(
        new Error("This edit is too large for one safe transaction. Split the question changes into smaller saves."),
        { status: 400, code: "QUESTION_SET_TOO_LARGE" },
      );
    }
    if (requestedOrder !== undefined) {
      for (const [orderIndex, id] of nextIds.entries()) {
        if (!changedIds.has(id)) tx.update(quizRef.collection("questions").doc(id), { orderIndex, questionSetRevision: nextRevision });
      }
    }
    for (const item of preparedChanges) {
      tx.set(quizRef.collection("questions").doc(item.publicQuestion.id), {
        ...item.publicQuestion, orderIndex: nextIds.indexOf(String(item.publicQuestion.id)), questionSetRevision: nextRevision,
      });
      tx.set(quizRef.collection("answer_keys").doc(item.answerKey.questionId), { ...item.answerKey, questionSetRevision: nextRevision });
    }
    for (const id of removedIds as string[]) {
      tx.delete(quizRef.collection("questions").doc(id));
      tx.delete(quizRef.collection("answer_keys").doc(id));
    }
    tx.update(quizRef, {
      questionCount: nextIds.length, questionDocumentIds: nextIds,
      ...(hasTimerChange ? { questionTimerSeconds: req.body.questionTimerSeconds } : {}),
      durationSeconds, endTimeMs,
      questionSetRevision: nextRevision, questionSetUpdatedAtMs: now,
      ...(resubmittedForReview ? { status: "SUBMITTED_FOR_REVIEW", reviewerApproved: false, moderatorApproved: FieldValue.delete(), reviewNote: "", moderationNote: FieldValue.delete(), questionFlags: [] } : {}),
      updatedAt: FieldValue.serverTimestamp(), updatedAtMs: now,
    });
    if (resubmittedForReview) {
      tx.set(adminDb.collection("quiz_reviews").doc(quizId), {
        id: quizId, quizId, reviewerId: quiz.reviewerId, decision: "IN_PROGRESS", summaryNote: "",
        questionSetRevision: nextRevision, updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
    }
    tx.create(auditRef, {
      actorId: user.uid, actorName: user.displayName,
      action: resubmittedForReview ? "QUIZ_QUESTION_SET_UPDATED_AND_RESUBMITTED" : "QUIZ_QUESTION_SET_UPDATED",
      targetId: quizId,
      summary: "Applied targeted question changes (" + preparedChanges.length + " changed, " + removedIds.length + " removed) to revision " + nextRevision + ".",
      createdAt: FieldValue.serverTimestamp(),
    });
    return {
      questionCount: nextIds.length, questionSetRevision: nextRevision, durationSeconds, endTimeMs, resubmittedForReview,
      quizTitle: String(quiz.title ?? "your competition"), reviewerId: String(quiz.reviewerId ?? ""),
    };
  });
  if (updateResult.resubmittedForReview) {
    try {
      const notifiedUserIds = new Set<string>();
      let notificationBatch = adminDb.batch();
      let pendingNotifications = 0;
      const flushNotifications = async () => {
        if (pendingNotifications === 0) return;
        await notificationBatch.commit();
        notificationBatch = adminDb.batch();
        pendingNotifications = 0;
      };
      const queueNotification = async (userId: string, title: string, body: string) => {
        if (!userId || notifiedUserIds.has(userId)) return;
        notifiedUserIds.add(userId);
        const notificationRef = adminDb.collection("notifications").doc();
        notificationBatch.create(notificationRef, {
          id: notificationRef.id, userId, title, body, read: false,
          createdAt: FieldValue.serverTimestamp(),
        });
        pendingNotifications += 1;
        if (pendingNotifications === 400) await flushNotifications();
      };

      const reviewMessage = "A new question-set revision for “" + updateResult.quizTitle + "” is ready. Fresh independent review is required before registration can reopen.";
      const participantMessage = "The host updated the question set for “" + updateResult.quizTitle + "”. Your registration remains active while the revised questions go through independent review.";
      if (updateResult.reviewerId) {
        await queueNotification(updateResult.reviewerId, "Question set needs review", reviewMessage);
      }

      let cursor: FirebaseFirestore.QueryDocumentSnapshot | null = null;
      while (true) {
        let query = adminDb.collection("quiz_registrations")
          .where("quizId", "==", quizId)
          .orderBy(FieldPath.documentId())
          .limit(400);
        if (cursor) query = query.startAfter(cursor);
        const registrations = await query.get();
        for (const registration of registrations.docs) {
          const userId = String(registration.data().userId ?? "");
          await queueNotification(userId, "Competition questions updated", participantMessage);
        }
        if (registrations.size < 400) break;
        cursor = registrations.docs[registrations.docs.length - 1]!;
      }
      await flushNotifications();
    } catch (error) {
      console.error("Question revision was saved, but stakeholder notifications could not be delivered.", error);
    }
  }
  return res.json({
    message: updateResult.resubmittedForReview
      ? "Question changes saved. Previous approvals have been cleared, and the revised set has been resubmitted for independent review."
      : "Question changes saved.",
    questionCount: updateResult.questionCount, questionSetRevision: updateResult.questionSetRevision,
    resubmittedForReview: updateResult.resubmittedForReview,
  });
}));

quizzesRouter.patch("/:quizId/questions", asyncRoute(async (req, res) => {
  const user = actor(req);
  if (!user.uid || !user.emailVerified) return fail(res, 403, "EMAIL_VERIFICATION_REQUIRED", "Verify your email before editing a quiz.");
  const quizId = String(req.params.quizId ?? "");
  const quizRef = adminDb.collection("quizzes").doc(quizId);
  const initial = await quizRef.get();
  if (!initial.exists) return fail(res, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
  const initialQuiz = initial.data()!;
  if (initialQuiz.creatorId !== user.uid) return fail(res, 403, "QUESTION_SET_EDIT_FORBIDDEN", "Only the quiz creator can edit its question set.");
  const expectedRevision = req.body?.expectedRevision;
  const currentRevision = Number(initialQuiz.questionSetRevision ?? 1);
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision !== currentRevision) {
    return fail(res, 409, "QUESTION_SET_REVISION_CONFLICT", "The saved question set has changed. Refresh it before editing again.");
  }
  if (!canEditQuizQuestionSet(initialQuiz.status, initialQuiz.creatorId, user.uid, Number(initialQuiz.startTimeMs), Date.now(), false)) {
    return fail(res, 409, "QUESTION_SET_LOCKED", "Question editing is available only to the quiz owner and closes 24 hours before the scheduled start.");
  }

  let normalizedBody: unknown;
  try {
    normalizedBody = await resolveMasterQuestionSnapshots({
      ...initialQuiz,
      questionTimerSeconds: req.body?.questionTimerSeconds ?? initialQuiz.questionTimerSeconds,
      questions: req.body?.questions,
      submitImmediately: false,
    });
  } catch (error) {
    const typed = error as { status?: number; code?: string; message?: string };
    if (typeof typed.status === "number" && typeof typed.code === "string" && typeof typed.message === "string") {
      return fail(res, typed.status, typed.code, typed.message);
    }
    throw error;
  }
  const validation = validateCreateQuizInput(normalizedBody, user.uid);
  if (!validation.ok) return fail(res, 400, "INVALID_QUESTION_SET", validation.message);
  const prepared = createQuizDocument(validation.value, { uid: user.uid, displayName: user.displayName }, Date.now());
  const nextQuestions = prepared.questions.map((item) => ({
    publicQuestion: { ...item.publicQuestion, quizId },
    answerKey: { ...item.answerKey, quizId },
  }));
  const auditRef = adminDb.collection("audit_logs").doc();
  const now = Date.now();

  const updateResult = await adminDb.runTransaction(async (tx) => {
    const current = await tx.get(quizRef);
    if (!current.exists) throw Object.assign(new Error("Quiz not found."), { status: 404, code: "QUIZ_NOT_FOUND" });
    const quiz = current.data()!;
    if (quiz.creatorId !== user.uid) throw Object.assign(new Error("Only the quiz creator can edit its question set."), { status: 403, code: "QUESTION_SET_EDIT_FORBIDDEN" });
    const liveRevision = Number(quiz.questionSetRevision ?? 1);
    if (liveRevision !== expectedRevision) {
      throw Object.assign(new Error("The saved question set has changed. Refresh it before editing again."), { status: 409, code: "QUESTION_SET_REVISION_CONFLICT" });
    }

    const officialAttempts = await tx.get(adminDb.collection("quiz_attempts").where("quizId", "==", quizId).limit(1));
    if (!canEditQuizQuestionSet(
      quiz.status,
      quiz.creatorId,
      user.uid,
      Number(quiz.startTimeMs),
      Date.now(),
      !officialAttempts.empty,
    )) {
      throw Object.assign(new Error("Question editing is locked. It closes 24 hours before the scheduled start and cannot resume after an official attempt begins."), {
        status: 409,
        code: "QUESTION_SET_LOCKED",
      });
    }

    // Preserve every submitted question ID exactly as supplied. The active
    // document IDs are switched atomically on the quiz record; obsolete
    // question/key documents are removed in bounded batches after the commit.
    // This keeps the main transaction below Firestore's 500-write ceiling even
    // when all 200 questions are replaced (400 question/key writes).
    const submittedIds = new Set<string>();
    for (const item of nextQuestions) {
      const submittedId = item.publicQuestion.id;
      if (submittedIds.has(submittedId)) {
        throw Object.assign(new Error("Question IDs must be unique within an edited question set."), {
          status: 400,
          code: "DUPLICATE_QUESTION_ID",
        });
      }
      submittedIds.add(submittedId);
    }
    const reconciledQuestions = nextQuestions;
    const nextRevision = liveRevision + 1;
    for (const item of reconciledQuestions) {
      tx.set(quizRef.collection("questions").doc(item.publicQuestion.id), {
        ...item.publicQuestion,
        questionSetRevision: nextRevision,
      });
      tx.set(quizRef.collection("answer_keys").doc(item.answerKey.questionId), {
        ...item.answerKey,
        questionSetRevision: nextRevision,
      });
    }
    const resubmittedForReview = !["DRAFT", "CHANGES_REQUESTED"].includes(String(quiz.status));
    tx.update(quizRef, {
      questionCount: reconciledQuestions.length,
      questionDocumentIds: reconciledQuestions.map((item) => item.publicQuestion.id),
      questionTimerSeconds: validation.value.questionTimerSeconds,
      questionSetRevision: nextRevision,
      questionSetUpdatedAtMs: now,
      ...(resubmittedForReview ? {
        status: "SUBMITTED_FOR_REVIEW",
        reviewerApproved: false,
        moderatorApproved: FieldValue.delete(),
        reviewNote: "",
        moderationNote: FieldValue.delete(),
        questionFlags: [],
      } : {}),
      updatedAt: FieldValue.serverTimestamp(),
      updatedAtMs: now,
    });

    if (resubmittedForReview) {
      tx.set(adminDb.collection("quiz_reviews").doc(quizId), {
        id: quizId,
        quizId,
        reviewerId: quiz.reviewerId,
        decision: "IN_PROGRESS",
        summaryNote: "",
        questionSetRevision: nextRevision,
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
    }

    tx.create(auditRef, {
      actorId: user.uid,
      actorName: user.displayName,
      action: resubmittedForReview ? "QUIZ_QUESTION_SET_UPDATED_AND_RESUBMITTED" : "QUIZ_QUESTION_SET_UPDATED",
      targetId: quizId,
      summary: "Updated question set revision " + nextRevision + " with " + reconciledQuestions.length + " current questions.",
      createdAt: FieldValue.serverTimestamp(),
    });

    return {
      questionCount: reconciledQuestions.length,
      questionSetRevision: nextRevision,
      resubmittedForReview,
      quizTitle: String(quiz.title ?? "your competition"),
      reviewerId: String(quiz.reviewerId ?? ""),
    };
  });

  // The active revision and its document IDs are switched atomically above.
  // Reconcile obsolete documents after the switch in bounded, revision-aware
  // transactions. Each cleanup page re-reads the quiz and candidate documents
  // together, so a concurrent newer revision cannot have its active documents
  // deleted by an older cleanup pass.
  try {
    for (const collectionName of ["questions", "answer_keys"] as const) {
      let cursor: FirebaseFirestore.QueryDocumentSnapshot | null = null;
      while (true) {
        let query = quizRef.collection(collectionName)
          .orderBy(FieldPath.documentId())
          .limit(200);
        if (cursor) query = query.startAfter(cursor);
        const page = await query.get();
        if (page.empty) break;
        await adminDb.runTransaction(async (tx) => {
          const snapshots = await tx.getAll(quizRef, ...page.docs.map((doc) => doc.ref));
          const latestQuiz = snapshots[0];
          if (!latestQuiz?.exists) return;
          const latest = latestQuiz.data()!;
          const activeIds = new Set(
            Array.isArray(latest.questionDocumentIds)
              ? latest.questionDocumentIds.filter((id: unknown): id is string => typeof id === "string")
              : [],
          );
          const latestRevision = Number(latest.questionSetRevision ?? 1);
          for (const snapshot of snapshots.slice(1)) {
            if (!snapshot.exists || activeIds.has(snapshot.id)) continue;
            const documentRevision = Number(snapshot.data()?.questionSetRevision ?? 0);
            if (documentRevision <= latestRevision) tx.delete(snapshot.ref);
          }
        });
        if (page.size < 200) break;
        cursor = page.docs[page.docs.length - 1]!;
      }
    }
  } catch (error) {
    console.error("Question revision was saved, but obsolete question documents could not be fully cleaned up.", error);
  }

  // The new revision is committed before notifications are sent. Notification
  // failures must not turn a successful content save into an ambiguous retry.
  if (updateResult.resubmittedForReview) {
    try {
      const notifiedUserIds = new Set<string>();
      let notificationBatch = adminDb.batch();
      let pendingNotifications = 0;
      const flushNotifications = async () => {
        if (pendingNotifications === 0) return;
        await notificationBatch.commit();
        notificationBatch = adminDb.batch();
        pendingNotifications = 0;
      };
      const queueNotification = async (userId: string, title: string, body: string) => {
        if (!userId || notifiedUserIds.has(userId)) return;
        notifiedUserIds.add(userId);
        const ref = adminDb.collection("notifications").doc();
        notificationBatch.create(ref, {
          id: ref.id, userId, title, body, read: false,
          createdAt: FieldValue.serverTimestamp(),
        });
        pendingNotifications += 1;
        if (pendingNotifications === 400) await flushNotifications();
      };
      const reviewMessage = "A new question-set revision for “" + updateResult.quizTitle + "” is ready. Fresh independent review is required before registration can reopen.";
      const participantMessage = "The host updated the question set for “" + updateResult.quizTitle + "”. Your registration remains active while the revised questions go through independent review.";
      if (updateResult.reviewerId) {
        await queueNotification(updateResult.reviewerId, "Question set needs review", reviewMessage);
      }
      let cursor: FirebaseFirestore.QueryDocumentSnapshot | null = null;
      while (true) {
        let query = adminDb.collection("quiz_registrations")
          .where("quizId", "==", quizId)
          .orderBy(FieldPath.documentId())
          .limit(400);
        if (cursor) query = query.startAfter(cursor);
        const registrations = await query.get();
        for (const registration of registrations.docs) {
          await queueNotification(
            String(registration.data().userId ?? ""),
            "Competition questions updated",
            participantMessage,
          );
        }
        if (registrations.size < 400) break;
        cursor = registrations.docs[registrations.docs.length - 1]!;
      }
      await flushNotifications();
    } catch (error) {
      console.error("Question revision was saved, but stakeholder notifications could not be delivered.", error);
    }
  }

  return res.json({
    message: updateResult.resubmittedForReview
      ? "Question set updated. Previous approvals have been cleared, and the revised set has been resubmitted for independent review."
      : "Quiz question set updated.",
    questionCount: updateResult.questionCount,
    questionSetRevision: updateResult.questionSetRevision,
    resubmittedForReview: updateResult.resubmittedForReview,
  });
}));

quizzesRouter.post("/:quizId/register", asyncRoute(async (req, res) => {
  const user = actor(req);
  if (!user.uid || !user.emailVerified) return fail(res, 403, "EMAIL_VERIFICATION_REQUIRED", "Verify your email before registering for a competition.");

  const quizId = String(req.params.quizId ?? "");
  const quizRef = adminDb.collection("quizzes").doc(quizId);
  const registrationId = `reg_${quizId}_${user.uid}`;
  const registrationRef = adminDb.collection("quiz_registrations").doc(registrationId);
  const profileRef = adminDb.collection("users").doc(user.uid);
  const invitationRef = adminDb.collection("quiz_invitations").doc(quizId);
  const inviteCode = typeof req.body?.inviteCode === "string" ? req.body.inviteCode.trim().toUpperCase() : "";

  const result = await adminDb.runTransaction(async (tx) => {
    const [quizSnapshot, existingRegistration, profileSnapshot, invitationSnapshot] = await Promise.all([
      tx.get(quizRef), tx.get(registrationRef), tx.get(profileRef), tx.get(invitationRef),
    ]);
    if (!quizSnapshot.exists) throw Object.assign(new Error("Competition not found."), { status: 404, code: "QUIZ_NOT_FOUND" });
    const quiz = quizSnapshot.data()!;
    if (existingRegistration.exists) {
      const existing = existingRegistration.data()!;
      return {
        registration: {
          id: registrationId, quizId, userId: user.uid,
          userName: typeof profileSnapshot.data()?.displayName === "string" ? profileSnapshot.data()!.displayName : user.displayName,
          paymentStatus: existing.paymentStatus,
          registeredAtMs: existing.createdAt?.toMillis?.() ?? Date.now(),
        },
        alreadyRegistered: true,
        registeredCount: Number(quiz.registeredCount ?? 0),
      };
    }
    if (!profileSnapshot.exists) throw Object.assign(new Error("Complete your member profile before registering."), { status: 422, code: "PROFILE_REQUIRED" });
    if (profileSnapshot.data()?.suspended === true) throw Object.assign(new Error("This account is currently restricted from competitions."), { status: 403, code: "ACCOUNT_SUSPENDED" });
    if (quiz.creatorId === user.uid) throw Object.assign(new Error("Hosts cannot register for their own competition."), { status: 403, code: "HOST_CANNOT_REGISTER" });
    if (quiz.visibility === "PRIVATE") {
      if (!inviteCode || !invitationSnapshot.exists || invitationSnapshot.data()?.inviteCode !== inviteCode) {
        throw Object.assign(new Error("A valid private invitation code is required."), { status: 403, code: "INVITATION_INVALID" });
      }
    }
    const nowMs = Date.now();
    if (isAdminInstantCompetition(quiz)) {
      const closingTimeMs = resolveInstantCompetitionClosingTimeMs(quiz);
      if (quiz.status === "CANCELLED" || quiz.instantCompetition?.cancelledAtMs) {
        throw Object.assign(new Error("This competition has been cancelled."), { status: 409, code: "COMPETITION_CANCELLED" });
      }
      if (toPublicInstantWinner(quiz.instantCompetition?.winner)) {
        throw Object.assign(new Error("A verified winner has already completed this competition with a perfect score."), { status: 409, code: "COMPETITION_ALREADY_WON" });
      }
      if (!["REGISTRATION_OPEN", "LIVE"].includes(String(quiz.status)) || closingTimeMs <= nowMs) {
        throw Object.assign(new Error("Registration is closed for this competition."), { status: 409, code: "REGISTRATION_CLOSED" });
      }
    } else {
      const enforcedRegistrationDeadlineMs = computeEnforcedRegistrationDeadline(quiz.startTimeMs, quiz.registrationDeadlineMs);
      if (quiz.status !== "REGISTRATION_OPEN" || enforcedRegistrationDeadlineMs <= nowMs || Number(quiz.startTimeMs) <= nowMs) {
        throw Object.assign(new Error("Registration is closed for this competition."), { status: 409, code: "REGISTRATION_CLOSED" });
      }
    }
    if (Number(quiz.entryFeeMinor) > 0) {
      throw Object.assign(new Error("Paid registration is not available yet. No payment has been taken."), { status: 409, code: "PAID_REGISTRATION_UNAVAILABLE" });
    }
    if (Number(quiz.entryFeeMinor) !== 0) {
      throw Object.assign(new Error("This competition has an invalid entry fee."), { status: 422, code: "INVALID_ENTRY_FEE" });
    }

    const userName = typeof profileSnapshot.data()?.displayName === "string" ? profileSnapshot.data()!.displayName : user.displayName;
    tx.create(registrationRef, {
      id: registrationId,
      quizId,
      userId: user.uid,
      paymentStatus: "FREE_CONFIRMED",
      createdAt: FieldValue.serverTimestamp(),
    });
    tx.update(quizRef, { registeredCount: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp(), updatedAtMs: nowMs });
    tx.create(adminDb.collection("audit_logs").doc(), {
      actorId: user.uid, actorName: userName, action: "REGISTRATION_CONFIRMED",
      targetId: quizId, summary: `${userName} registered for "${String(quiz.title).slice(0, 100)}".`,
      createdAt: FieldValue.serverTimestamp(),
    });
    return {
      registration: { id: registrationId, quizId, userId: user.uid, userName, paymentStatus: "FREE_CONFIRMED", registeredAtMs: nowMs },
      alreadyRegistered: false,
      registeredCount: Number(quiz.registeredCount ?? 0) + 1,
    };
  });

  return res.status(result.alreadyRegistered ? 200 : 201).json({
    ...result,
    message: result.alreadyRegistered ? "You are already registered for this competition." : "Your free registration is confirmed.",
  });
}));


const sponsorClean = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) : "";
function sponsorStorageConfig() {
  try { return readR2Config(); }
  catch { throw Object.assign(new Error("Sponsor logo storage is not configured correctly."), { status: 503, code: "SPONSOR_STORAGE_UNAVAILABLE" }); }
}

// Sponsor logo uploads use short-lived, owner-bound tickets. R2 stores image bytes;
// Firestore remains authoritative for the sponsor records and challenge association.
quizzesRouter.post("/:quizId/sponsors/upload-url", asyncRoute(async (req, res) => {
  const user = actor(req), quizId = String(req.params.quizId ?? "");
  const quizRef = adminDb.collection("quizzes").doc(quizId), quizSnap = await quizRef.get();
  if (!quizSnap.exists) return fail(res, 404, "QUIZ_NOT_FOUND", "Challenge not found.");
  if (quizSnap.data()?.creatorId !== user.uid && !user.isAdmin) return fail(res, 403, "SPONSOR_FORBIDDEN", "Only the challenge creator can manage its sponsors.");
  const config = sponsorStorageConfig();
  if (!config) return fail(res, 503, "SPONSOR_STORAGE_UNAVAILABLE", "Sponsor logo storage is not configured.");
  const contentType = sponsorClean(req.body?.contentType, 80).toLowerCase();
  const fileName = sponsorClean(req.body?.fileName, 180).replace(/[\\/]/g, "_");
  const sizeBytes = req.body?.sizeBytes;
  if (!LEARN_IMAGE_TYPES.has(contentType) || !Number.isSafeInteger(sizeBytes) || Number(sizeBytes) < 1 || Number(sizeBytes) > MAX_LEARN_IMAGE_BYTES || !fileName) return fail(res, 400, "INVALID_SPONSOR_LOGO", "Choose a JPEG, PNG, WebP or GIF image up to 10 MB.");
  const assetId = randomUUID(), storagePath = buildSponsorLogoKey(user.uid, assetId);
  const signed = createR2PresignedUrl("PUT", storagePath, config, { contentType, expiresIn: R2_UPLOAD_URL_TTL_SECONDS });
  const now = Date.now();
  await adminDb.collection("sponsor_logo_uploads").doc(assetId).create({ assetId, uid: user.uid, quizId, storagePath, contentType, sizeBytes: Number(sizeBytes), fileName, status: "PENDING", createdAtMs: now, expiresAtMs: now + R2_UPLOAD_URL_TTL_SECONDS * 1000 });
  return res.status(201).json({ upload: { assetId, storagePath, uploadUrl: signed.url, headers: signed.headers, expiresAtMs: now + R2_UPLOAD_URL_TTL_SECONDS * 1000 } });
}));

quizzesRouter.post("/:quizId/sponsors/:assetId/complete", asyncRoute(async (req, res) => {
  const user = actor(req), quizId = String(req.params.quizId ?? ""), assetId = String(req.params.assetId ?? "");
  if (!/^[a-f0-9-]{36}$/i.test(assetId)) return fail(res, 404, "SPONSOR_UPLOAD_NOT_FOUND", "Sponsor upload not found.");
  const ticketRef = adminDb.collection("sponsor_logo_uploads").doc(assetId), ticketSnap = await ticketRef.get();
  if (!ticketSnap.exists || ticketSnap.data()?.uid !== user.uid || ticketSnap.data()?.quizId !== quizId) return fail(res, 404, "SPONSOR_UPLOAD_NOT_FOUND", "Sponsor upload not found.");
  const ticket = ticketSnap.data()!;
  if (ticket.status !== "PENDING" || Number(ticket.expiresAtMs) < Date.now()) return fail(res, 409, "SPONSOR_UPLOAD_EXPIRED", "This upload expired. Please upload the logo again.");
  const quizRef = adminDb.collection("quizzes").doc(quizId), quizSnap = await quizRef.get();
  if (!quizSnap.exists || (quizSnap.data()?.creatorId !== user.uid && !user.isAdmin)) return fail(res, 403, "SPONSOR_FORBIDDEN", "Only the challenge creator can manage its sponsors.");
  const config = sponsorStorageConfig();
  if (!config || !isSponsorLogoKeyForId(String(ticket.storagePath), assetId)) return fail(res, 503, "SPONSOR_STORAGE_UNAVAILABLE", "Sponsor logo storage is unavailable.");
  const verified = await verifyR2Object(String(ticket.storagePath), config);
  if (!verified || verified.sizeBytes !== ticket.sizeBytes || verified.contentType !== ticket.contentType) {
    await deleteR2Object(String(ticket.storagePath), config).catch(() => {});
    await ticketRef.update({ status: "REJECTED", updatedAtMs: Date.now() });
    return fail(res, 422, "INVALID_SPONSOR_LOGO", "The uploaded file is not a valid supported image.");
  }
  await ticketRef.update({ status: "COMPLETE", completedAtMs: Date.now() });
  return res.status(201).json({ asset: { assetId, storagePath: String(ticket.storagePath), logoUrl: getR2PublicUrl(String(ticket.storagePath), config), provider: "R2", contentType: verified.contentType, sizeBytes: verified.sizeBytes } });
}));

quizzesRouter.delete("/:quizId/sponsors/:assetId/upload", asyncRoute(async (req, res) => {
  const user = actor(req), quizId = String(req.params.quizId ?? ""), assetId = String(req.params.assetId ?? "");
  if (!/^[a-f0-9-]{36}$/i.test(assetId)) return fail(res, 404, "SPONSOR_UPLOAD_NOT_FOUND", "Sponsor upload not found.");
  const quizRef = adminDb.collection("quizzes").doc(quizId), ticketRef = adminDb.collection("sponsor_logo_uploads").doc(assetId);
  const result = await adminDb.runTransaction(async (tx) => {
    const [quizSnap, ticketSnap] = await Promise.all([tx.get(quizRef), tx.get(ticketRef)]);
    if (!quizSnap.exists || (quizSnap.data()?.creatorId !== user.uid && !user.isAdmin) || !ticketSnap.exists || ticketSnap.data()?.uid !== user.uid || ticketSnap.data()?.quizId !== quizId) throw Object.assign(new Error("Sponsor upload not found."), { status: 404, code: "SPONSOR_UPLOAD_NOT_FOUND" });
    const sponsors = Array.isArray(quizSnap.data()?.sponsors) ? quizSnap.data()!.sponsors as Array<Record<string, unknown>> : [];
    if (sponsors.some((sponsor) => sponsor.logoAssetId === assetId)) throw Object.assign(new Error("Remove the sponsor from the challenge and save before deleting its logo."), { status: 409, code: "SPONSOR_LOGO_IN_USE" });
    tx.update(ticketRef, { status: "CANCELLED", updatedAtMs: Date.now() });
    return String(ticketSnap.data()?.storagePath ?? "");
  });
  const config = sponsorStorageConfig();
  if (config && isSponsorLogoKeyForId(result, assetId)) await deleteR2Object(result, config).catch(() => {});
  return res.status(204).send();
}));

quizzesRouter.put("/:quizId/sponsors", asyncRoute(async (req, res) => {
  const user = actor(req), quizId = String(req.params.quizId ?? ""), raw = req.body?.sponsors;
  if (!Array.isArray(raw) || raw.length > 10) return fail(res, 400, "INVALID_SPONSORS", "Add no more than 10 sponsors.");
  const sponsors: Array<{ id: string; name: string; websiteUrl: string; logoUrl: string; logoAssetId: string; logoStoragePath: string; logoProvider: "R2" }> = [];
  const seenNames = new Set<string>();
  const seenWebsites = new Set<string>();
  for (const item of raw) {
    if (!isRecord(item)) return fail(res, 400, "INVALID_SPONSORS", "Each sponsor needs a name, website and uploaded logo.");
    const id = sponsorClean(item.id, 80), name = sponsorClean(item.name, 80), websiteUrl = sponsorClean(item.websiteUrl, 2048), logoUrl = sponsorClean(item.logoUrl, 2048), logoAssetId = sponsorClean(item.logoAssetId, 80), logoStoragePath = sponsorClean(item.logoStoragePath, 300);
    let parsed: URL | null = null; try { parsed = new URL(websiteUrl); } catch { /* invalid */ }
    const storageConfig = sponsorStorageConfig();
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(id) || name.length < 2 || !parsed || parsed.protocol !== "https:" || parsed.username || parsed.password || !/^[a-f0-9-]{36}$/i.test(logoAssetId) || !isSponsorLogoKeyForId(logoStoragePath, logoAssetId) || item.logoProvider !== "R2" || !storageConfig || logoUrl !== getR2PublicUrl(logoStoragePath, storageConfig)) return fail(res, 400, "INVALID_SPONSORS", "Each sponsor needs a valid name, HTTPS website and verified logo.");
    const normalizedName = name.toLocaleLowerCase();
    const normalizedWebsite = `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}${parsed.search}`.toLocaleLowerCase();
    if (seenNames.has(normalizedName) || seenWebsites.has(normalizedWebsite)) {
      return fail(res, 400, "DUPLICATE_SPONSOR", "Duplicate sponsors are not allowed. Each sponsor must have a unique name and website.");
    }
    seenNames.add(normalizedName);
    seenWebsites.add(normalizedWebsite);
    sponsors.push({ id, name, websiteUrl, logoUrl, logoAssetId, logoStoragePath, logoProvider: "R2" });
  }
  const quizRef = adminDb.collection("quizzes").doc(quizId);
  const result = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(quizRef);
    if (!snap.exists) throw Object.assign(new Error("Challenge not found."), { status: 404, code: "QUIZ_NOT_FOUND" });
    const quiz = snap.data()!;
    if (quiz.creatorId !== user.uid && !user.isAdmin) throw Object.assign(new Error("Only the challenge creator can manage its sponsors."), { status: 403, code: "SPONSOR_FORBIDDEN" });
    const oldSponsors = Array.isArray(quiz.sponsors) ? quiz.sponsors : [];
    const oldIds = new Set(oldSponsors.map((s: Record<string, unknown>) => String(s.logoAssetId ?? "")));
    const newIds = new Set(sponsors.map((s) => s.logoAssetId));
    const added = sponsors.filter((s) => !oldIds.has(s.logoAssetId));
    if (added.length) {
      const refs = added.map((s) => adminDb.collection("sponsor_logo_uploads").doc(s.logoAssetId));
      const tickets = await Promise.all(refs.map((ref) => tx.get(ref)));
      if (tickets.some((ticket, index) => !ticket.exists || ticket.data()?.uid !== user.uid || ticket.data()?.quizId !== quizId || ticket.data()?.status !== "COMPLETE" || ticket.data()?.storagePath !== added[index]!.logoStoragePath)) throw Object.assign(new Error("A sponsor logo upload is missing or has not been verified."), { status: 422, code: "SPONSOR_LOGO_NOT_VERIFIED" });
    }
    const now = Date.now();
    tx.update(quizRef, { sponsors, updatedAtMs: now, updatedAt: FieldValue.serverTimestamp() });
    tx.create(adminDb.collection("audit_logs").doc(), { actorId: user.uid, actorName: user.displayName, action: "QUIZ_SPONSORS_UPDATED", targetId: quizId, summary: `Updated sponsor list (${sponsors.length} sponsors).`, createdAt: FieldValue.serverTimestamp() });
    return { sponsors, removedLogoAssetIds: oldSponsors.map((s: Record<string, unknown>) => String(s.logoAssetId ?? "")).filter((id: string) => id && !newIds.has(id)) };
  });
  const config = sponsorStorageConfig();
  if (config) await Promise.all(result.removedLogoAssetIds.map(async (id) => {
    const ticket = await adminDb.collection("sponsor_logo_uploads").doc(id).get();
    if (ticket.exists && ticket.data()?.uid === user.uid) await deleteR2Object(String(ticket.data()?.storagePath ?? ""), config).catch(() => {});
  }));
  return res.json({ sponsors: result.sponsors, message: "Challenge sponsors updated." });
}));

quizzesRouter.get("/:quizId", asyncRoute(async (req, res) => {
  const user = actor(req);
  const snapshot = await adminDb.collection("quizzes").doc(String(req.params.quizId ?? "")).get();
  if (!snapshot.exists) return fail(res, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
  const quiz = quizFromDoc(snapshot.data()!);
  if (quiz.deletedAtMs && !user.isAdmin) return fail(res, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
  if (quiz.visibility === "PRIVATE" && ![quiz.creatorId, quiz.reviewerId, quiz.moderatorId].includes(user.uid) && !user.isAdmin && !user.isModerator) {
    const inviteCode = typeof req.query.inviteCode === "string" ? req.query.inviteCode.trim().toUpperCase() : "";
    const invitation = inviteCode
      ? await adminDb.collection("quiz_invitations").doc(snapshot.id).get()
      : null;
    if (!inviteCode || !invitation?.exists || invitation.data()?.inviteCode !== inviteCode) {
      return fail(res, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
    }
  }
  const currentQuestionIds = activeQuestionDocumentIds(quiz);
  const canReadQuestionSet = [quiz.creatorId, quiz.reviewerId].includes(user.uid) || user.isAdmin;
  const questions = canReadQuestionSet
    ? (await snapshot.ref.collection("questions").orderBy("orderIndex").get()).docs
      .filter((doc) => !currentQuestionIds || currentQuestionIds.has(doc.id))
      .map((doc) => doc.data())
    : [];
  const answerKeys = user.uid === quiz.creatorId || user.uid === quiz.reviewerId || user.isAdmin
    ? (await snapshot.ref.collection("answer_keys").get()).docs
      .filter((doc) => !currentQuestionIds || currentQuestionIds.has(doc.id))
      .map((doc) => doc.data())
    : [];
  return res.json({ quiz, questions, answerKeys });
}));

quizzesRouter.patch("/:quizId/learning-links", asyncRoute(async (req, res) => {
  const user = actor(req);
  if (!user.uid || !user.emailVerified) return fail(res, 403, "EMAIL_VERIFICATION_REQUIRED", "Verify your email first.");
  const quizId = String(req.params.quizId || "");
  const lessonIds = req.body?.learningLessonIds ?? [];
  const courseIds = req.body?.learningCourseIds ?? [];
  const topicIds = req.body?.learningTopicIds ?? [];
  const expectedRevision = req.body?.expectedRevision;
  if (!Array.isArray(lessonIds) || lessonIds.length > 30 || !Array.isArray(courseIds) || courseIds.length > 30 || !Array.isArray(topicIds) || topicIds.length > 30) return fail(res, 400, "INVALID_LEARNING_LINKS", "Choose up to 30 courses, 30 individual lessons and 30 topics.");
  const validList = (ids: unknown[]) => ids.every((id) => typeof id === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(id)) && new Set(ids).size === ids.length;
  if (!validList(lessonIds) || !validList(courseIds)) return fail(res, 400, "INVALID_LEARNING_LINKS", "Course and lesson links must use unique valid IDs.");
  const referenceError = await validatePublishedLearnReferences(courseIds as string[], lessonIds as string[]);
  if (referenceError) return fail(res, 400, "INVALID_LEARNING_LINKS", referenceError);
  const topicReferenceError = await validatePublishedTopicReferences(topicIds as string[]);
  if (topicReferenceError) return fail(res, 400, "INVALID_LEARNING_TOPICS", topicReferenceError);
  if (!Number.isSafeInteger(expectedRevision)) return fail(res, 400, "INVALID_LEARNING_LINKS", "A question-set revision is required.");
  const ref = adminDb.collection("quizzes").doc(quizId), now = Date.now();
  const result = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw Object.assign(new Error("Quiz not found."), { status: 404, code: "QUIZ_NOT_FOUND" });
    const quiz = snap.data()!;
    if (quiz.creatorId !== user.uid) throw Object.assign(new Error("Only the creator can edit learning links."), { status: 403, code: "LEARNING_LINKS_FORBIDDEN" });
    if (Number(quiz.questionSetRevision || 1) !== expectedRevision) throw Object.assign(new Error("Reload the challenge before editing learning links."), { status: 409, code: "QUESTION_SET_REVISION_CONFLICT" });
    const attempts = await tx.get(adminDb.collection("quiz_attempts").where("quizId", "==", quizId).limit(1));
    if (!canEditQuizQuestionSet(quiz.status, quiz.creatorId, user.uid, Number(quiz.startTimeMs), now, !attempts.empty)) throw Object.assign(new Error("Learning links are locked."), { status: 409, code: "QUESTION_SET_LOCKED" });
    tx.update(ref, { learningCourseIds: courseIds, learningLessonIds: lessonIds, learningTopicIds: topicIds, learningLinksUpdatedAtMs: now, updatedAt: FieldValue.serverTimestamp(), updatedAtMs: now });
    tx.create(adminDb.collection("audit_logs").doc(), { actorId: user.uid, actorName: user.displayName, action: "QUIZ_LEARNING_LINKS_UPDATED", targetId: quizId, summary: "Updated challenge preparation course, lesson and topic links.", createdAt: FieldValue.serverTimestamp() });
    return { learningCourseIds: courseIds as string[], learningLessonIds: lessonIds as string[], learningTopicIds: topicIds as string[] };
  });
  return res.json({ ...result, message: "Preparation course and lesson links updated." });
}));
quizzesRouter.post("/:quizId/submit", asyncRoute(async (req, res) => {
  const user = actor(req);
  if (!user.emailVerified) return fail(res, 403, "EMAIL_VERIFICATION_REQUIRED", "Verify your email before submitting a quiz.");
  const ref = adminDb.collection("quizzes").doc(String(req.params.quizId ?? ""));
  const transitionResult = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw Object.assign(new Error("Quiz not found."), { status: 404, code: "QUIZ_NOT_FOUND" });
    const quiz = snap.data()!;
    if (!canSubmitQuiz(quiz.status, quiz.creatorId, user.uid)) throw Object.assign(new Error("Only the creator can submit a draft or requested changes."), { status: 403, code: "SUBMISSION_FORBIDDEN" });
    const questions = await tx.get(ref.collection("questions"));
    const keys = await tx.get(ref.collection("answer_keys"));
    const category = await tx.get(adminDb.collection("categories").doc(String(quiz.categoryId)));
    if (!category.exists || category.data()?.moderationStatus !== "APPROVED") throw Object.assign(new Error("The quiz category must be approved before independent review."), { status: 422, code: "CATEGORY_NOT_APPROVED" });
    if (quiz.registrationDeadlineMs <= Date.now() || quiz.startTimeMs <= Date.now()) throw Object.assign(new Error("The registration deadline has passed or the competition has already started."), { status: 409, code: "REGISTRATION_WINDOW_CLOSED" });
    const activeIds = activeQuestionDocumentIds(quiz);
    const activeQuestions = questions.docs.filter((item) => !activeIds || activeIds.has(item.id));
    const activeKeys = keys.docs.filter((item) => !activeIds || activeIds.has(item.id));
    const questionIds = new Set(activeQuestions.map((item) => item.id));
    const keysMatch = activeKeys.length === questionIds.size && activeKeys.every((item) => questionIds.has(item.id));
    if (activeQuestions.length === 0 || activeQuestions.length !== Number(quiz.questionCount) || !keysMatch) throw Object.assign(new Error("Every question must have exactly one matching protected answer key before submission."), { status: 422, code: "QUESTION_SET_INCOMPLETE" });
    tx.update(ref, { status: "SUBMITTED_FOR_REVIEW", ...(quiz.challengeType === "REWARD" ? { "rewardChallenge.status": "AWAITING_REVIEW" } : {}), updatedAt: FieldValue.serverTimestamp(), updatedAtMs: Date.now() });
    tx.set(adminDb.collection("quiz_reviews").doc(ref.id), {
      id: ref.id, quizId: ref.id, reviewerId: quiz.reviewerId,
      decision: "IN_PROGRESS", summaryNote: "", questionSetRevision: Number(quiz.questionSetRevision ?? 1), updatedAt: FieldValue.serverTimestamp(),
    });
    tx.create(adminDb.collection("audit_logs").doc(), {
      actorId: user.uid, actorName: user.displayName, action: "QUIZ_SUBMITTED_FOR_REVIEW",
      targetId: ref.id, summary: "Creator submitted quiz for independent review.", createdAt: FieldValue.serverTimestamp(),
    });
  }).catch((error: unknown) => { throw error; });
  return res.json({ message: "Quiz submitted for independent review." });
}));

quizzesRouter.post("/:quizId/review", asyncRoute(async (req, res) => {
  const user = actor(req);
  if (!user.emailVerified) return fail(res, 403, "EMAIL_VERIFICATION_REQUIRED", "Verify your email before reviewing a competition.");
  const decision = req.body?.decision as ReviewDecision;
  const expectedRevision = req.body?.expectedRevision;
  const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 1000) : "";
  const flags: Array<{ questionId: string; flaggedBy: string; reason: string; suggestedEdit?: string; resolved: boolean }> = Array.isArray(req.body?.flags) ? req.body.flags.slice(0, 200).filter((flag: unknown) => typeof flag === "object" && flag !== null && typeof (flag as Record<string, unknown>).questionId === "string" && typeof (flag as Record<string, unknown>).reason === "string").map((flag: Record<string, unknown>) => ({ questionId: String(flag.questionId).slice(0, 128), flaggedBy: user.uid, reason: String(flag.reason).slice(0, 500), ...(typeof flag.suggestedEdit === "string" ? { suggestedEdit: flag.suggestedEdit.slice(0, 500) } : {}), resolved: flag.resolved === true })) : [];
  if (!["APPROVED", "CHANGES_REQUESTED"].includes(decision)) return fail(res, 400, "INVALID_REVIEW_DECISION", "Choose APPROVED or CHANGES_REQUESTED.");
  if (!note && decision === "CHANGES_REQUESTED") return fail(res, 400, "REVIEW_NOTE_REQUIRED", "Explain the changes required.");
  const ref = adminDb.collection("quizzes").doc(String(req.params.quizId ?? ""));
  const reviewRef = adminDb.collection("quiz_reviews").doc(ref.id);
  const transitionResult = await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw Object.assign(new Error("Quiz not found."), { status: 404, code: "QUIZ_NOT_FOUND" });
    const quiz = snap.data()!;
    // A platform REVIEWER role is required when creating a new assignment, but
    // an existing per-competition assignment remains valid if that global role
    // is later revoked. This prevents role cleanup from orphaning live reviews.
    if (!canReviewQuiz(quiz.status, quiz.reviewerId, user.uid)) {
      throw Object.assign(new Error("Only the assigned independent reviewer can review this question set."), { status: 403, code: "REVIEW_FORBIDDEN" });
    }
    if (typeof expectedRevision !== "number" || !Number.isSafeInteger(expectedRevision) || expectedRevision < 1) {
      throw Object.assign(new Error("Reload the assigned question set before submitting a review decision."), { status: 400, code: "INVALID_REVIEW_REVISION" });
    }
    const liveRevision = Number(quiz.questionSetRevision ?? 1);
    if (expectedRevision !== liveRevision) {
      throw Object.assign(new Error("The question set changed after it was opened. Reload the latest revision before deciding."), { status: 409, code: "QUESTION_SET_REVISION_CONFLICT" });
    }
    const reviewSnapshot = await tx.get(reviewRef);
    const recordedRevision = Number(reviewSnapshot.data()?.questionSetRevision ?? liveRevision);
    if (recordedRevision !== liveRevision) {
      throw Object.assign(new Error("The assigned review is for an older question-set revision. Reload the latest submission."), { status: 409, code: "QUESTION_SET_REVISION_CONFLICT" });
    }
    if (flags.length) {
      const activeIds = activeQuestionDocumentIds(quiz);
      const availableIds = activeIds ?? new Set((await tx.get(ref.collection("questions"))).docs.map((question) => question.id));
      if (flags.some((flag) => !availableIds.has(flag.questionId))) {
        throw Object.assign(new Error("A review flag references a question outside the current submitted revision."), { status: 400, code: "INVALID_REVIEW_FLAGS" });
      }
    }
    const nowMs = Date.now();
    const transition = resolveQuizReviewTransition({
      decision, challengeType: quiz.challengeType,
      fundingStatus: quiz.rewardChallenge?.fundingStatus,
      startTimeMs: quiz.startTimeMs, registrationDeadlineMs: quiz.registrationDeadlineMs, nowMs,
    });
    if (!transition.ok) {
      throw Object.assign(new Error(transition.message), { status: 409, code: "COMPETITION_ALREADY_STARTED" });
    }
    tx.update(ref, {
      status: transition.value.status, reviewerApproved: decision === "APPROVED",
      ...(transition.value.rewardStatus ? { "rewardChallenge.status": transition.value.rewardStatus } : {}),
      reviewNote: note, questionFlags: flags, updatedAt: FieldValue.serverTimestamp(), updatedAtMs: nowMs,
    });
    tx.set(adminDb.collection("quiz_reviews").doc(ref.id), {
      id: ref.id, quizId: ref.id, reviewerId: user.uid, decision,
      summaryNote: note, questionSetRevision: liveRevision, updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    tx.create(adminDb.collection("audit_logs").doc(), {
      actorId: user.uid, actorName: user.displayName, action: `REVIEW_${decision}`,
      targetId: ref.id, questionSetRevision: liveRevision,
      summary: note || `Reviewer decision: ${decision}.`, createdAt: FieldValue.serverTimestamp(),
    });
    return {
      status: transition.value.status,
      ...(transition.value.rewardStatus ? { rewardStatus: transition.value.rewardStatus } : {}),
      questionSetRevision: liveRevision,
    };
  });
  return res.json({ message: `Review decision recorded: ${decision}.`, ...transitionResult });
}));

quizzesRouter.post("/:quizId/moderation", asyncRoute(async (req, res) => {
  const user = actor(req);
  if (!user.emailVerified) return fail(res, 403, "EMAIL_VERIFICATION_REQUIRED", "Verify your email before applying a platform moderation action.");
  const decision = req.body?.decision as ModerationDecision;
  const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 1000) : "";
  if (!["SUSPENDED", "ESCALATED"].includes(decision)) {
    return fail(res, 400, "INVALID_PLATFORM_MODERATION_DECISION", "Competition publishing is handled by the independent reviewer. Platform moderators may only suspend or escalate a competition.");
  }
  if (!user.isModerator) return fail(res, 403, "PLATFORM_MODERATION_FORBIDDEN", "Only a platform moderator or administrator may apply this action.");
  if (!note) return fail(res, 400, "MODERATION_NOTE_REQUIRED", "A documented platform moderation note is required.");
  const ref = adminDb.collection("quizzes").doc(String(req.params.quizId ?? ""));
  await adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) throw Object.assign(new Error("Quiz not found."), { status: 404, code: "QUIZ_NOT_FOUND" });
    const quiz = snap.data()!;
    if (decision === "SUSPENDED" && !["APPROVED", "PUBLISHED", "REGISTRATION_OPEN", "REGISTRATION_CLOSED", "LIVE", "COMPLETED"].includes(quiz.status)) {
      throw Object.assign(new Error("This competition cannot be suspended from its current state."), { status: 409, code: "INVALID_PLATFORM_MODERATION_STAGE" });
    }
    tx.update(ref, {
      ...(decision === "SUSPENDED" ? { status: "SUSPENDED" } : {}),
      moderationNote: note, updatedAt: FieldValue.serverTimestamp(), updatedAtMs: Date.now(),
    });
    tx.set(adminDb.collection("quiz_moderation").doc(ref.id), {
      id: ref.id, quizId: ref.id, moderatorId: user.uid, decision, notes: note,
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    tx.create(adminDb.collection("audit_logs").doc(), {
      actorId: user.uid, actorName: user.displayName, action: "PLATFORM_MODERATION_" + decision,
      targetId: ref.id, summary: note, createdAt: FieldValue.serverTimestamp(),
    });
  });
  return res.json({ message: "Platform moderation action recorded: " + decision + "." });
}));
