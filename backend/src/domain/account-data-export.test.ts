import assert from "node:assert/strict";
import testRunner from "node:test";
import { buildAccountDataExport } from "./account-data-export.js";

const test = testRunner;

test("exports only allowlisted records owned by the authenticated account", () => {
  const result = buildAccountDataExport({
    identity: { uid: "user-1", email: "member@example.test", emailVerified: true },
    profile: { id: "user-1", data: {
      uid: "user-1", displayName: "Member", handle: "member", bio: "Hello",
      phoneNumber: "+2348000000000", admin: true, roles: ["ADMIN"], privateNotes: "never",
    } },
    advancementGoals: [
      { id: "goal-own", data: { uid: "user-1", title: "Build", status: "active", secret: "never" } },
      { id: "goal-other", data: { uid: "user-2", title: "Other account goal" } },
    ],
    advancementPlans: [{
      id: "plan-own",
      data: {
        uid: "user-1",
        milestones: [{ title: "First milestone", successCriteria: "Ship it", dueDate: "2026-12-10", internalNote: "never" }],
        privateField: "never",
      },
    }],
    advancementActions: [{
      id: "action-own",
      data: {
        uid: "user-1",
        title: "Complete a task",
        linkedResource: { sourceSystem: "quizare", resourceType: "quiz", resourceId: "quiz-1", secret: "never" },
        completionEvidenceRefs: [{ sourceSystem: "quizare", resourceType: "project", resourceId: "project-1", provenance: "user_reported", private: "never" }],
      },
    }],
    registrations: [
      { id: "reg-own", data: { userId: "user-1", quizId: "quiz-1", paymentStatus: "VERIFIED_PAID", transactionId: "provider-secret" } },
      { id: "reg-other", data: { userId: "user-2", quizId: "quiz-2" } },
    ],
    attempts: [{
      id: "attempt-own", data: {
        userId: "user-1", quizId: "quiz-1", score: 90, completionStatus: "VERIFIED",
        focusLossCount: 8, userName: "Member", moderatorNotes: "private",
      },
    }],
    answers: [{
      id: "answer-own", data: {
        userId: "user-1", attemptId: "attempt-own", quizId: "quiz-1",
        questionId: "question-1", selectedOptionIndex: 2, correctOptionIndex: 1,
      },
    }],
    results: [{
      id: "result-own", data: {
        userId: "user-1", quizId: "quiz-1", score: 90, moderatorRank: 1,
        userName: "Member", completionStatus: "VERIFIED",
      },
    }],
    progressionLedger: [{
      id: "ledger-own", data: { uid: "user-1", points: 20, reason: "Quiz completed", providerPayload: { token: "secret" } },
    }],
    activity: [{
      id: "activity-own", data: { actorId: "user-1", action: "PROFILE_UPDATED", summary: "contains other personal data", targetId: "profile", createdAt: 100 },
    }],
    disputes: [{
      id: "dispute-own", data: {
        submittedBy: "user-1", quizId: "quiz-1", type: "RESULT", reason: "My result is wrong",
        status: "OPEN", evidenceReferences: ["private-storage-ref"], decision: { note: "internal reviewer note" },
      },
    }],
    opportunities: [{ id: "opportunity-own", data: { uid: "user-1", title: "My offer", audience: "Pharmacy owners", problem: "Problem", desiredOutcome: "Outcome", status: "researching", privateFlag: "never" } }, { id: "opportunity-other", data: { uid: "user-2", title: "Other user" } }],
    opportunityResearch: [{ id: "research-own", data: { uid: "user-1", opportunityId: "opportunity-own", sourceType: "customer_interview", title: "Interview", summary: "A sourced note", findings: ["Finding"], limitations: ["One interview"], privateField: "never" } }],
    opportunityOffers: [{ id: "offer-own", data: { uid: "user-1", opportunityId: "opportunity-own", version: 1, buyer: "Buyer", outcome: "Outcome", pricingHypothesis: { basis: "Test", assumptions: ["Assumption"], secret: "never" }, privateField: "never" } }],
    opportunityArtifacts: [{ id: "artifact-own", data: { uid: "user-1", opportunityId: "opportunity-own", title: "Sample", content: "Sample content", reviewStatus: "not_reviewed", privateField: "never" } }],
    opportunityReviews: [{ id: "review-own", data: { uid: "user-1", opportunityId: "opportunity-own", decision: "accepted", criteria: [{ name: "Evidence", result: "pass", notes: "Good", secret: "never" }], unsupportedClaims: [], privateField: "never" } }],
    opportunityMarketTests: [{ id: "test-own", data: { uid: "user-1", opportunityId: "opportunity-own", hypothesis: "Test", status: "planned", successSignal: "Response", privateField: "never" } }],
    opportunityFeedback: [{ id: "feedback-own", data: { uid: "user-1", opportunityId: "opportunity-own", marketTestId: "test-own", feedbackType: "positive", summary: "User reported", privateField: "never" } }],
    opportunityFiles: [
      { id: "file-own", data: { ownerUid: "user-1", opportunityId: "opportunity-own", artifactId: "artifact-own", fileName: "evidence.pdf", contentType: "application/pdf", sizeBytes: 128, status: "available", createdAtMs: 100, uploadedAtMs: 200, sha256: "digest", objectPath: "private-secret" } },
      { id: "file-other", data: { ownerUid: "user-2", fileName: "foreign.pdf" } },
    ],
    peerReviewAssignmentsOwned: [{ id: "peer-assignment-own", data: {
      ownerUid: "user-1", reviewerUid: "reviewer-1", opportunityId: "opportunity-own", artifactId: "artifact-own",
      status: "submitted", expiresAtMs: 500, consentToLimitedArtifactAccess: true,
      artifactSnapshot: { title: "Sample", content: "Snapshot content", privateToken: "never" }, privateField: "never",
    } }],
    peerReviewAssignmentsReceived: [{ id: "peer-assignment-received", data: {
      ownerUid: "owner-1", reviewerUid: "user-1", opportunityId: "opportunity-other", artifactId: "artifact-shared",
      status: "accepted", expiresAtMs: 500, consentToLimitedArtifactAccess: true,
      artifactSnapshot: { title: "Shared sample", content: "Consented snapshot", privateToken: "never" },
    } }],
    peerReviewSubmissionsOwned: [{ id: "peer-submission-owned", data: {
      ownerUid: "user-1", reviewerUid: "reviewer-1", assignmentId: "peer-assignment-own", artifactId: "artifact-own",
      decision: "accepted", summary: "Independent review", criteria: [{ name: "Evidence", result: "pass", notes: "Clear" }],
      unsupportedClaims: [], submittedAtMs: 400, provenance: "independent_reviewer", privateField: "never",
    } }],
    peerReviewSubmissionsAuthored: [{ id: "peer-submission-authored", data: {
      ownerUid: "owner-1", reviewerUid: "user-1", assignmentId: "peer-assignment-received", artifactId: "artifact-shared",
      decision: "changes_requested", summary: "Needs work", criteria: [{ name: "Scope", result: "needs_work", notes: "Narrow it" }],
      unsupportedClaims: [], submittedAtMs: 450, provenance: "independent_reviewer",
    } }],
    coachConversations: [{ id: "coach-conversation-own", data: { ownerUid: "user-1", title: "Planning", messages: [{ id: "message-1", role: "user", content: "Help me plan.", mode: "plan", createdAtMs: 600, contextIncluded: { advancement: true, learning: false, build: false }, contextAdvancement: true, contextLearning: false, contextBuild: false, privateField: "never" }, { id: "message-2", role: "coach", content: "Start small.", mode: "plan", createdAtMs: 601 }], createdAtMs: 590, updatedAtMs: 601, lastMode: "plan", privateField: "never" } }, { id: "coach-conversation-other", data: { ownerUid: "user-2", title: "Foreign" } }],
    communityPostsOwned: [
      { id: "community-post-own", data: { ownerUid: "user-1", authorHandle: "member", authorDisplayName: "Member", title: "Discussion", body: "Community body", visibility: "members", tags: ["learning"], status: "published", createdAtMs: 500, updatedAtMs: 510, moderation: { actorUid: "moderator-1", action: "approve", reason: "Reviewed", decidedAtMs: 510 }, privateToken: "never" } },
      { id: "community-post-foreign", data: { ownerUid: "user-2", title: "Foreign" } },
    ],
    communityCommentsAuthored: [{ id: "community-comment-own", data: { ownerUid: "user-1", postId: "community-post-own", body: "A useful reply", status: "published", createdAtMs: 520, updatedAtMs: 520, moderation: { actorUid: "moderator-1", action: "approve", reason: "Reviewed", decidedAtMs: 520 } } }],
    communityReportsFiled: [{ id: "community-report-own", data: { reporterUid: "user-1", targetType: "post", targetId: "community-post-other", postId: "community-post-other", reason: "privacy", details: "Personal details exposed", status: "resolved", resolution: { actorUid: "moderator-1", decision: "action_taken", note: "Hidden", decidedAtMs: 530 }, privateToken: "never" } }],
    communityModerationEventsAuthored: [{ id: "community-event-own", data: { actorUid: "user-1", targetType: "post", targetId: "community-post-other", postId: "community-post-other", action: "hide", reason: "Privacy concern", createdAtMs: 540 } }],
    transactions: [
      { id: "tx-own", data: { userId: "user-1", quizId: "quiz-1", provider: "PAYSTACK", amountMinor: 50000, currency: "NGN", status: "VERIFIED", idempotencyKey: "secret", providerPayload: { secret: "never" }, createdAt: 100, updatedAt: 200 } },
      { id: "tx-other", data: { userId: "user-2", quizId: "quiz-2", amountMinor: 99000, currency: "NGN" } },
    ],
    notifications: [
      { id: "notification-own", data: { userId: "user-1", title: "Competition updated", body: "Your competition has new questions.", read: false, createdAt: 100, internalToken: "never" } },
      { id: "notification-other", data: { userId: "user-2", title: "Other account notification" } },
    ],
    aiWorkItems: [
      { id: "worker-own", data: { ownerUid: "user-1", type: "creation", objective: "Draft a scoped service proposal.", sourceMaterial: "User notes", context: { advancement: true, learning: false, build: true, secret: "never" }, status: "completed", approval: { decision: "accepted_draft", actorUid: "user-1", decidedAtMs: 300, secret: "never" }, output: "Private draft", model: "model-test", usage: { inputTokens: 100, outputTokens: 50, secret: "never" }, attemptCount: 1, errorCode: null, createdAtMs: 100, updatedAtMs: 300, completedAtMs: 300, secret: "never" } },
      { id: "worker-other", data: { ownerUid: "user-2", type: "review", objective: "Foreign" } },
    ],
    learningProgress: [
      { id: "learn-own", data: { uid: "user-1", lessonId: "find-a-real-problem", pathVersion: 1, status: "completed", startedAtMs: 100, completedAtMs: 200, updatedAtMs: 200, courseId: "editorial-course", contentVersion: 3, contentHash: "sha256-test", internalNote: "never", feedback: { rating: 5, usefulness: "very_useful", confidenceChange: "more_confident", nextNeed: "more_examples", comment: "Helpful", createdAtMs: 210, updatedAtMs: 220, uid: "never" } } },
      { id: "learn-other", data: { uid: "user-2", lessonId: "find-a-real-problem", pathVersion: 1, status: "completed" } },
    ],
  }, 1234);

  assert.equal(result.schemaVersion, 11);
  assert.deepEqual(result.profile, {
    id: "user-1", displayName: "Member", handle: "member", bio: "Hello", phoneNumber: "+2348000000000",
  });
  assert.equal(result.data.advancement.goals.length, 1);
  assert.equal(result.data.advancement.goals[0]!.id, "goal-own");
  assert.deepEqual(result.data.advancement.plans[0]!.milestones, [{
    title: "First milestone", successCriteria: "Ship it", dueDate: "2026-12-10",
  }]);
  assert.deepEqual(result.data.advancement.actions[0]!.linkedResource, {
    sourceSystem: "quizare", resourceType: "quiz", resourceId: "quiz-1",
  });
  assert.deepEqual(result.data.advancement.actions[0]!.completionEvidenceRefs, [{
    sourceSystem: "quizare", resourceType: "project", resourceId: "project-1", provenance: "user_reported",
  }]);
  assert.equal(result.data.opportunities.briefs.length, 1);
  assert.equal(result.data.opportunities.briefs[0]!.id, "opportunity-own");
  assert.equal("uid" in result.data.opportunities.briefs[0]!, false);
  assert.equal("privateFlag" in result.data.opportunities.briefs[0]!, false);
  assert.equal(result.data.opportunities.research.length, 1);
  assert.equal(result.data.opportunities.offerVersions.length, 1);
  assert.deepEqual(result.data.opportunities.offerVersions[0]!.pricingHypothesis, { basis: "Test", assumptions: ["Assumption"] });
  assert.equal(result.data.opportunities.sampleArtifacts[0]!.content, "Sample content");
  assert.equal("privateField" in result.data.opportunities.reviews[0]!, false);
  assert.equal(result.data.opportunities.marketTests.length, 1);
  assert.equal(result.data.opportunities.feedback.length, 1);
  assert.equal(result.data.opportunities.files.length, 1);
  assert.equal(result.data.opportunities.files[0]!.fileName, "evidence.pdf");
  assert.equal("objectPath" in result.data.opportunities.files[0]!, false);
  assert.equal(result.data.opportunities.peerReviewAssignmentsOwned.length, 1);
  assert.equal(result.data.opportunities.peerReviewAssignmentsReceived.length, 1);
  assert.deepEqual(result.data.opportunities.peerReviewAssignmentsOwned[0]!.artifactSnapshot, {
    title: "Sample", content: "Snapshot content",
  });
  assert.equal("privateField" in result.data.opportunities.peerReviewAssignmentsOwned[0]!, false);
  assert.equal(result.data.opportunities.peerReviewSubmissionsOwned.length, 1);
  assert.equal(result.data.opportunities.peerReviewSubmissionsAuthored.length, 1);
  assert.equal(result.data.opportunities.peerReviewSubmissionsAuthored[0]!.provenance, "independent_reviewer");
  assert.equal(result.data.aiWorkforce.workItems.length, 1);
  assert.equal(result.data.aiWorkforce.workItems[0]!.output, "Private draft");
  assert.deepEqual(result.data.aiWorkforce.workItems[0]!.context, { advancement: true, learning: false, build: true });
  assert.deepEqual(result.data.aiWorkforce.workItems[0]!.approval, { decision: "accepted_draft", actorUid: "user-1", decidedAtMs: 300 });
  assert.equal("secret" in result.data.aiWorkforce.workItems[0]!, false);
  assert.equal(result.data.personalCoach.conversations.length, 1);
  assert.equal(result.data.personalCoach.conversations[0]!.title, "Planning");
  assert.equal((result.data.personalCoach.conversations[0]!.messages as Record<string, unknown>[]).length, 2);
  assert.equal(((result.data.personalCoach.conversations[0]!.messages as Record<string, unknown>[])[0]!).contextAdvancement, true);
  assert.equal("ownerUid" in result.data.personalCoach.conversations[0]!, false);
  assert.equal("privateField" in result.data.personalCoach.conversations[0]!, false);
  assert.equal(result.data.community.postsOwned.length, 1);
  assert.equal(result.data.community.postsOwned[0]!.body, "Community body");
  assert.equal("ownerUid" in result.data.community.postsOwned[0]!, false);
  assert.equal("privateToken" in result.data.community.postsOwned[0]!, false);
  assert.equal(result.data.community.commentsAuthored.length, 1);
  assert.equal("actorUid" in (result.data.community.commentsAuthored[0]!.moderation as Record<string, unknown>), false);
  assert.equal(result.data.community.reportsFiled.length, 1);
  assert.deepEqual(result.data.community.reportsFiled[0]!.resolution, { decision: "action_taken", note: "Hidden", decidedAtMs: 530 });
  assert.equal("actorUid" in (result.data.community.postsOwned[0]!.moderation as Record<string, unknown>), false);
  assert.equal(result.data.community.moderationEventsAuthored.length, 1);
  assert.deepEqual(result.data.payments.transactions, [{
    id: "tx-own", quizId: "quiz-1", provider: "PAYSTACK", amountMinor: 50000,
    currency: "NGN", status: "VERIFIED", createdAt: 100, updatedAt: 200,
  }]);
  assert.equal("idempotencyKey" in result.data.payments.transactions[0]!, false);
  assert.equal("providerPayload" in result.data.payments.transactions[0]!, false);
  assert.equal(result.data.quizParticipation.registrations.length, 1);
  assert.equal("transactionId" in result.data.quizParticipation.registrations[0]!, false);
  assert.equal("focusLossCount" in result.data.quizParticipation.attempts[0]!, false);
  assert.equal("correctOptionIndex" in result.data.quizParticipation.answers[0]!, false);
  assert.equal("moderatorRank" in result.data.quizParticipation.results[0]!, false);
  assert.equal("summary" in result.data.accountActivity.entries[0]!, false);
  assert.equal("evidenceReferences" in result.data.disputes.submissions[0]!, false);
  assert.equal("decision" in result.data.disputes.submissions[0]!, false);
  assert.deepEqual(result.data.notifications.items, [{
    id: "notification-own", title: "Competition updated",
    body: "Your competition has new questions.", read: false, createdAt: 100,
  }]);
  assert.equal("internalToken" in result.data.notifications.items[0]!, false);
  assert.deepEqual(result.data.learning.progress[0]!.feedback, { rating: 5, usefulness: "very_useful", confidenceChange: "more_confident", nextNeed: "more_examples", comment: "Helpful", createdAtMs: 210, updatedAtMs: 220 });
  assert.deepEqual(result.data.learning.progress, [{
    id: "learn-own", lessonId: "find-a-real-problem", pathVersion: 1, status: "completed",
    startedAtMs: 100, completedAtMs: 200, updatedAtMs: 200,
    courseId: "editorial-course", contentVersion: 3, contentHash: "sha256-test",
    feedback: { rating: 5, usefulness: "very_useful", confidenceChange: "more_confident", nextNeed: "more_examples", comment: "Helpful", createdAtMs: 210, updatedAtMs: 220 },
  }]);
  assert.equal("internalNote" in result.data.learning.progress[0]!, false);
  assert.equal("admin" in (result.profile ?? {}), false);
});

test("does not leak plain nested objects or unsupported array members", () => {
  const result = buildAccountDataExport({
    identity: { uid: "user-1" },
    advancementProfiles: [{
      id: "user-1",
      data: {
        uid: "user-1",
        professionalIdentity: { profession: "Pharmacist", privateClaim: "never" },
        sharing: { visibility: "public", fields: { professionalIdentity: true, selfReportedSkills: false, verifiedCapabilities: true, privateToken: "never" }, privateToken: "never" },
        verifiedCapabilities: [
          { sourceSystem: "quizare", resourceType: "quiz", resourceId: "quiz-1", provenance: "system_recorded", private: "never" },
          "not-an-object",
        ],
      },
    }],
    progressionAccount: {
      id: "user-1",
      data: { uid: "user-1", totalPoints: 20, privateBalance: 9000 },
    },
    progressionLedger: [{
      id: "ledger-own",
      data: {
        uid: "user-1", pointsDelta: 20, event: "QUIZ_COMPLETED", sourceId: "quiz-1",
        ruleVersion: "v1", idempotencyKey: "internal-key", providerPayload: { token: "secret" },
      },
    }],
  }, 50);

  assert.deepEqual(result.data.advancement.profiles[0]!.professionalIdentity, { profession: "Pharmacist" });
  assert.deepEqual(result.data.advancement.profiles[0]!.sharing, {
    visibility: "public", fields: { professionalIdentity: true, selfReportedSkills: false, verifiedCapabilities: true },
  });
  assert.deepEqual(result.data.advancement.profiles[0]!.verifiedCapabilities, [{
    sourceSystem: "quizare", resourceType: "quiz", resourceId: "quiz-1", provenance: "system_recorded",
  }]);
  assert.deepEqual(result.data.progression.accounts, [{ id: "user-1", totalPoints: 20 }]);
  assert.deepEqual(result.data.progression.ledger, [{
    id: "ledger-own", pointsDelta: 20, event: "QUIZ_COMPLETED", sourceId: "quiz-1", ruleVersion: "v1",
  }]);
});

test("normalizes Firestore timestamps and rejects invalid generation timestamps", () => {
  const result = buildAccountDataExport({
    identity: { uid: "user-1" },
    activity: [{
      id: "event-1",
      data: { actorId: "user-1", action: "LOGIN", createdAt: { toDate: () => new Date("2026-12-02T00:00:00.000Z") } },
    }],
  }, 10);
  assert.equal(result.data.accountActivity.entries[0]!.createdAt, "2026-12-02T00:00:00.000Z");
  assert.throws(() => buildAccountDataExport({ identity: { uid: "user-1" } }, -1));
});

test("requires an authenticated owner and does not export a mismatched profile", () => {
  assert.throws(() => buildAccountDataExport({ identity: { uid: " " } }, 1));
  const result = buildAccountDataExport({
    identity: { uid: "user-1" },
    profile: { id: "user-2", data: { displayName: "Other" } },
  }, 1);
  assert.equal(result.profile, null);
});


test("exports owned editorial drafts, immutable snapshots and review events through explicit content allowlists", () => {
  const course = {
    id: "course-one", title: "Course one", summary: "Summary", audience: "Professionals",
    outcomes: ["Apply a safe method"], level: "introductory", estimatedMinutes: 12,
    topicIds: ["practice"], skillIds: ["analysis"], prerequisiteCourseIds: [], relatedCourseIds: [],
    modules: [{ id: "module-one", title: "Module one", purpose: "Purpose", lessonIds: ["lesson-one"], secret: "never" }],
    lessons: [{
      id: "lesson-one", title: "Lesson one", summary: "Summary", estimatedMinutes: 12, objective: "Objective",
      sections: [{ heading: "Heading", body: "Body", takeaways: ["Takeaway"], hidden: "never" }],
      exercise: { prompt: "Prompt", deliverable: "Deliverable", privateAnswer: "never" },
      sources: [{ title: "Source", publisher: "Publisher", url: "https://example.org/source", accessedAt: "2026-12-04", secret: "never" }],
      privateNote: "never",
    }],
    privateToken: "never",
  };
  const result = buildAccountDataExport({
    identity: { uid: "editor-1" },
    editorialWorkflows: [{ id: "course-one", data: {
      editorUid: "editor-1", courseId: "course-one", status: "draft", currentVersion: 0,
      currentDraft: course, privateToken: "never",
    } }],
    editorialVersionsAuthored: [{ id: "course-one_v1", data: {
      authorUid: "editor-1", courseId: "course-one", version: 1, contentHash: "hash",
      content: course, secret: "never",
    } }],
    editorialVersionsReviewed: [{ id: "course-two_v1", data: {
      reviewerUid: "editor-1", courseId: "course-two", version: 1, contentHash: "hash",
      content: course, secret: "never",
    } }],
    editorialEvents: [{ id: "event-1", data: {
      actorUid: "editor-1", courseId: "course-one", action: "DRAFT_CREATED",
      summary: "Created a draft", createdAtMs: 10, privateToken: "never",
    } }],
  }, 20);
  assert.equal(result.schemaVersion, 10);
  assert.equal(result.data.learning.editorialWorkflows.length, 1);
  assert.equal(result.data.learning.editorialVersionsAuthored.length, 1);
  assert.equal(result.data.learning.editorialVersionsReviewed.length, 1);
  assert.deepEqual(result.data.learning.editorialEvents, [{
    id: "event-1", courseId: "course-one", action: "DRAFT_CREATED", summary: "Created a draft", createdAtMs: 10,
  }]);
  const exportedDraft = result.data.learning.editorialWorkflows[0]!.currentDraft as Record<string, unknown>;
  assert.equal(exportedDraft.privateToken, undefined);
  const lessons = exportedDraft.lessons as Array<Record<string, unknown>>;
  assert.equal(lessons[0]!.privateNote, undefined);
  assert.equal((lessons[0]!.sections as Array<Record<string, unknown>>)[0]!.hidden, undefined);
  assert.equal((lessons[0]!.exercise as Record<string, unknown>).privateAnswer, undefined);
  const exportedVersion = result.data.learning.editorialVersionsAuthored[0]!.content as Record<string, unknown>;
  assert.equal(exportedVersion.privateToken, undefined);
});
