/**
 * Versioned, allowlisted account-data export projection.
 *
 * Callers must query each collection with the authenticated UID. This module
 * independently verifies the authoritative owner field before projecting
 * records, and never returns raw Firestore documents.
 */
export type ExportRecord = {
  id: string;
  data: Record<string, unknown>;
};

export type AccountDataExportSource = {
  identity: {
    uid: string;
    email?: string | null;
    emailVerified?: boolean;
  };
  profile?: ExportRecord | null;
  advancementProfiles?: readonly ExportRecord[];
  advancementGoals?: readonly ExportRecord[];
  advancementPlans?: readonly ExportRecord[];
  advancementActions?: readonly ExportRecord[];
  advancementMilestones?: readonly ExportRecord[];
  registrations?: readonly ExportRecord[];
  transactions?: readonly ExportRecord[];
  attempts?: readonly ExportRecord[];
  answers?: readonly ExportRecord[];
  results?: readonly ExportRecord[];
  progressionAccount?: ExportRecord | null;
  progressionLedger?: readonly ExportRecord[];
  progressionMilestones?: readonly ExportRecord[];
  activity?: readonly ExportRecord[];
  disputes?: readonly ExportRecord[];
  notifications?: readonly ExportRecord[];
  learningProgress?: readonly ExportRecord[];
  editorialWorkflows?: readonly ExportRecord[];
  editorialVersionsAuthored?: readonly ExportRecord[];
  editorialVersionsReviewed?: readonly ExportRecord[];
  editorialEvents?: readonly ExportRecord[];
  opportunities?: readonly ExportRecord[];
  opportunityResearch?: readonly ExportRecord[];
  opportunityOffers?: readonly ExportRecord[];
  opportunityArtifacts?: readonly ExportRecord[];
  opportunityReviews?: readonly ExportRecord[];
  opportunityMarketTests?: readonly ExportRecord[];
  opportunityFeedback?: readonly ExportRecord[];
  opportunityFiles?: readonly ExportRecord[];
  peerReviewAssignmentsOwned?: readonly ExportRecord[];
  peerReviewAssignmentsReceived?: readonly ExportRecord[];
  peerReviewSubmissionsOwned?: readonly ExportRecord[];
  peerReviewSubmissionsAuthored?: readonly ExportRecord[];
  aiWorkItems?: readonly ExportRecord[];
  coachConversations?: readonly ExportRecord[];
  communityPostsOwned?: readonly ExportRecord[];
  communityCommentsAuthored?: readonly ExportRecord[];
  communityReportsFiled?: readonly ExportRecord[];
  communityModerationEventsAuthored?: readonly ExportRecord[];
};

export type AccountDataExport = {
  schemaVersion: 11;
  generatedAtMs: number;
  identity: { uid: string; email: string | null; emailVerified: boolean };
  profile: Record<string, unknown> | null;
  data: {
    advancement: {
      profiles: Record<string, unknown>[];
      goals: Record<string, unknown>[];
      plans: Record<string, unknown>[];
      actions: Record<string, unknown>[];
      milestones: Record<string, unknown>[];
    };
    quizParticipation: {
      registrations: Record<string, unknown>[];
      attempts: Record<string, unknown>[];
      answers: Record<string, unknown>[];
      results: Record<string, unknown>[];
    };
    payments: { transactions: Record<string, unknown>[] };
    progression: {
      accounts: Record<string, unknown>[];
      ledger: Record<string, unknown>[];
      milestones: Record<string, unknown>[];
    };
    accountActivity: { entries: Record<string, unknown>[] };
    disputes: { submissions: Record<string, unknown>[] };
    notifications: { items: Record<string, unknown>[] };
    learning: {
      progress: Record<string, unknown>[];
      editorialWorkflows: Record<string, unknown>[];
      editorialVersionsAuthored: Record<string, unknown>[];
      editorialVersionsReviewed: Record<string, unknown>[];
      editorialEvents: Record<string, unknown>[];
    };
    opportunities: {
      briefs: Record<string, unknown>[];
      research: Record<string, unknown>[];
      offerVersions: Record<string, unknown>[];
      sampleArtifacts: Record<string, unknown>[];
      reviews: Record<string, unknown>[];
      marketTests: Record<string, unknown>[];
      feedback: Record<string, unknown>[];
      files: Record<string, unknown>[];
      peerReviewAssignmentsOwned: Record<string, unknown>[];
      peerReviewAssignmentsReceived: Record<string, unknown>[];
      peerReviewSubmissionsOwned: Record<string, unknown>[];
      peerReviewSubmissionsAuthored: Record<string, unknown>[];
    };
    aiWorkforce: { workItems: Record<string, unknown>[]; };
    personalCoach: { conversations: Record<string, unknown>[] };
    community: {
      postsOwned: Record<string, unknown>[];
      commentsAuthored: Record<string, unknown>[];
      reportsFiled: Record<string, unknown>[];
      moderationEventsAuthored: Record<string, unknown>[];
    };
  };
};

type ExportValue = string | number | boolean | null | ExportValue[];

const scalar = (value: unknown): ExportValue | undefined => {
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.toISOString() : undefined;
  if (typeof value === "object" && value !== null && "toDate" in value
    && typeof (value as { toDate?: unknown }).toDate === "function") {
    try {
      const date = (value as { toDate: () => Date }).toDate();
      return date instanceof Date && Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
    } catch {
      return undefined;
    }
  }
  if (Array.isArray(value)) {
    const values = value.map(scalar);
    return values.every((item) => item !== undefined) ? values as ExportValue[] : undefined;
  }
  // Plain objects are deliberately excluded unless a field-specific nested
  // projection below explicitly understands their schema.
  return undefined;
};

const pick = (data: Record<string, unknown>, fields: readonly string[]) => {
  const result: Record<string, ExportValue> = {};
  for (const field of fields) {
    const value = scalar(data[field]);
    if (value !== undefined) result[field] = value;
  }
  return result;
};

const pickNested = (value: unknown, fields: readonly string[]): Record<string, ExportValue> | undefined => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  return pick(value as Record<string, unknown>, fields);
};

const pickWithNested = (
  data: Record<string, unknown>,
  fields: readonly string[],
  nestedFields: Readonly<Record<string, readonly string[]>> = {},
): Record<string, unknown> => {
  const result: Record<string, unknown> = pick(data, fields);
  for (const [field, allowedNestedFields] of Object.entries(nestedFields)) {
    const value = data[field];
    if (Array.isArray(value)) {
      result[field] = value.flatMap((item) => {
        const projected = pickNested(item, allowedNestedFields);
        return projected ? [projected] : [];
      });
    } else {
      const projected = pickNested(value, allowedNestedFields);
      if (projected) result[field] = projected;
    }
  }
  return result;
};

const project = (
  uid: string,
  records: readonly ExportRecord[] | undefined,
  ownerField: string,
  fields: readonly string[],
  nestedFields: Readonly<Record<string, readonly string[]>> = {},
): Record<string, unknown>[] => (records ?? [])
  .filter((record) => record.data[ownerField] === uid)
  .map((record) => ({ id: record.id, ...pickWithNested(record.data, fields, nestedFields) }));

const advancementProfile = (uid: string, record: ExportRecord | null): Record<string, unknown> | null => {
  if (!record || record.id !== uid || record.data.uid !== uid) return null;
  const data = record.data;
  const result: Record<string, unknown> = {
    id: record.id,
    ...pick(data, [
      "schemaVersion", "selfReportedSkills", "interests", "ambitions", "availableTime",
      "resourceConstraints", "preferredWorkingStyle", "communicationPreferences",
      "currentPrimaryGoalId", "profileCompleteness", "lastReviewedAtMs", "createdAtMs", "updatedAtMs",
    ]),
  };
  const identity = pickNested(data.professionalIdentity, ["profession", "role", "industry", "experienceLevel"]);
  if (identity) result.professionalIdentity = identity;
  if (Array.isArray(data.verifiedCapabilities)) {
    result.verifiedCapabilities = data.verifiedCapabilities.flatMap((item) => {
      const projected = pickNested(item, ["sourceSystem", "resourceType", "resourceId", "label", "provenance"]);
      return projected ? [projected] : [];
    });
  }
  const sharing = pickNested(data.sharing, ["visibility"]);
  const sharingFields = typeof data.sharing === "object" && data.sharing !== null && !Array.isArray(data.sharing)
    ? pickNested((data.sharing as Record<string, unknown>).fields, [
      "professionalIdentity", "selfReportedSkills", "interests", "ambitions",
      "completedWork", "verifiedCapabilities", "independentReviews",
    ])
    : undefined;
  if (sharing && sharingFields) result.sharing = { ...sharing, fields: sharingFields };
  return result;
};

const profileProjection = (uid: string, record: ExportRecord | null): Record<string, unknown> | null => {
  if (!record || record.id !== uid || (record.data.uid !== undefined && record.data.uid !== uid)) return null;
  return { id: record.id, ...pick(record.data, [
    "displayName", "handle", "bio", "phoneNumber", "createdAt", "updatedAt",
  ]) };
};

const progressionAccountProjection = (uid: string, record: ExportRecord | null): Record<string, unknown>[] => {
  if (!record || (record.data.uid !== undefined && record.data.uid !== uid) || record.id !== uid) return [];
  return [{ id: record.id, ...pick(record.data, [
    "totalPoints", "quizzesCompleted", "quizzesWon", "createdAt", "updatedAt",
  ]) }];
};


const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const projectEditorialCourse = (value: unknown): Record<string, unknown> | null => {
  if (!isPlainRecord(value)) return null;
  const result: Record<string, unknown> = pick(value, [
    "id", "title", "summary", "audience", "outcomes", "level", "estimatedMinutes",
    "topicIds", "skillIds", "prerequisiteCourseIds", "relatedCourseIds",
  ]);
  result.modules = Array.isArray(value.modules) ? value.modules.flatMap((module) =>
    isPlainRecord(module) ? [pick(module, ["id", "title", "purpose", "lessonIds"])] : []) : [];
  result.lessons = Array.isArray(value.lessons) ? value.lessons.flatMap((lesson) => {
    if (!isPlainRecord(lesson)) return [];
    const projected: Record<string, unknown> = pick(lesson, ["id", "title", "summary", "estimatedMinutes", "objective"]);
    projected.sections = Array.isArray(lesson.sections) ? lesson.sections.flatMap((section) =>
      isPlainRecord(section) ? [pick(section, ["heading", "body", "takeaways"])] : []) : [];
    projected.exercise = isPlainRecord(lesson.exercise) ? pick(lesson.exercise, ["prompt", "deliverable"]) : {};
    projected.sources = Array.isArray(lesson.sources) ? lesson.sources.flatMap((source) =>
      isPlainRecord(source) ? [pick(source, ["title", "publisher", "url", "publishedAt", "accessedAt"])] : []) : [];
    return [projected];
  }) : [];
  return result;
};

const projectEditorialRecords = (
  uid: string,
  records: readonly ExportRecord[] | undefined,
  ownerField: string,
  fields: readonly string[],
  includeContent = false,
): Record<string, unknown>[] => (records ?? [])
  .filter((record) => record.data[ownerField] === uid)
  .map((record) => ({
    id: record.id,
    ...pick(record.data, fields),
    ...(includeContent ? { content: projectEditorialCourse(record.data.content) } : {}),
    ...(includeContent && record.data.currentDraft !== undefined
      ? { currentDraft: projectEditorialCourse(record.data.currentDraft) } : {}),
  }));

export function buildAccountDataExport(
  source: AccountDataExportSource,
  generatedAtMs: number,
): AccountDataExport {
  const uid = source.identity.uid.trim();
  if (!uid || uid.length > 128) throw new Error("A valid account identity is required for export.");
  if (!Number.isSafeInteger(generatedAtMs) || generatedAtMs < 0) {
    throw new Error("A valid export generation timestamp is required.");
  }

  return {
    schemaVersion: 10,
    generatedAtMs,
    identity: {
      uid,
      email: typeof source.identity.email === "string" ? source.identity.email : null,
      emailVerified: source.identity.emailVerified === true,
    },
    profile: profileProjection(uid, source.profile ?? null),
    data: {
      advancement: {
        profiles: source.advancementProfiles?.flatMap((record) => {
          const projected = advancementProfile(uid, record);
          return projected ? [projected] : [];
        }) ?? [],
        goals: project(uid, source.advancementGoals, "uid", [
          "title", "description", "category", "desiredOutcome", "baseline", "target",
          "measurementMethod", "targetDate", "constraints", "priority", "status", "source",
          "isPrimary", "planVersionCounter", "approvedPlanId", "createdAtMs", "updatedAtMs",
        ]),
        plans: project(uid, source.advancementPlans, "uid", [
          "goalId", "strategySummary", "assumptions", "weeklyFocus",
          "recommendedLearningRefs", "recommendedProjectRefs", "recommendedChallengeRefs",
          "version", "approvalStatus", "approvedAtMs", "supersedesPlanId", "createdAtMs", "updatedAtMs",
        ], { milestones: ["title", "successCriteria", "dueDate"] }),
        actions: project(uid, source.advancementActions, "uid", [
          "goalId", "planId", "title", "description", "actionType",
          "scheduledDate", "planVersion", "status",
          "acceptedAtMs", "startedAtMs", "completedAtMs", "createdAtMs", "updatedAtMs",
        ], {
          linkedResource: ["sourceSystem", "resourceType", "resourceId"],
          completionEvidenceRefs: ["sourceSystem", "resourceType", "resourceId", "label", "provenance"],
        }),
        milestones: project(uid, source.advancementMilestones, "uid", [
          "goalId", "planId", "planVersion", "title", "successCriteria", "dueDate",
          "status", "achievedAtMs", "createdAtMs", "updatedAtMs",
        ], { evidenceRefs: ["sourceSystem", "resourceType", "resourceId", "label", "provenance"] }),
      },
      quizParticipation: {
        registrations: project(uid, source.registrations, "userId", [
          "quizId", "paymentStatus", "createdAt", "updatedAt",
        ]),
        attempts: project(uid, source.attempts, "userId", [
          "quizId", "status", "startedAtMs", "completedAtMs", "score", "correctCount",
          "totalQuestions", "completionStatus", "createdAt", "updatedAt",
        ]),
        answers: project(uid, source.answers, "userId", [
          "attemptId", "quizId", "questionId", "selectedOptionIndex", "responseMs",
          "timedOut", "submittedAtMs", "submittedAt",
        ]),
        results: project(uid, source.results, "userId", [
          "quizId", "score", "correctCount", "incorrectCount", "unansweredCount",
          "totalQuestions", "totalResponseMs", "completedAtMs", "completionStatus", "finalized",
        ]),
      },
      payments: {
        transactions: project(uid, source.transactions, "userId", [
          "quizId", "provider", "amountMinor", "currency", "status", "createdAt", "updatedAt",
        ]),
      },
      progression: {
        accounts: progressionAccountProjection(uid, source.progressionAccount ?? null),
        ledger: project(uid, source.progressionLedger, "uid", [
          "event", "pointsDelta", "sourceId", "ruleVersion", "createdAt",
        ]),
        milestones: project(uid, source.progressionMilestones, "uid", [
          "milestoneId", "title", "description", "threshold", "event",
          "earnedFromQuizId", "earnedAt", "rulesetVersion",
        ]),
      },
      accountActivity: {
        entries: project(uid, source.activity, "actorId", [
          "action", "targetId", "createdAt",
        ]),
      },
      disputes: {
        submissions: project(uid, source.disputes, "submittedBy", [
          "quizId", "type", "reason", "status", "appealOf", "createdAt",
        ]),
      },
      notifications: {
        items: project(uid, source.notifications, "userId", [
          "title", "body", "read", "createdAt",
        ]),
      },
      learning: {
        progress: project(uid, source.learningProgress, "uid", [
          "lessonId", "pathVersion", "status", "startedAtMs", "completedAtMs", "updatedAtMs", "courseId", "contentVersion", "contentHash",
        ], { feedback: ["rating", "usefulness", "confidenceChange", "nextNeed", "comment", "createdAtMs", "updatedAtMs"] }),
        editorialWorkflows: projectEditorialRecords(uid, source.editorialWorkflows, "editorUid", [
          "courseId", "status", "editorUid", "currentVersion", "submittedVersionId",
          "approvedVersionId", "publishedVersionId", "reviewerUid", "reviewNote",
          "createdAtMs", "updatedAtMs", "publishedAtMs",
        ], false).map((record, index) => ({
          ...record,
          currentDraft: projectEditorialCourse(source.editorialWorkflows?.filter((item) => item.data.editorUid === uid)[index]?.data.currentDraft),
        })),
        editorialVersionsAuthored: projectEditorialRecords(uid, source.editorialVersionsAuthored, "authorUid", [
          "courseId", "version", "contentHash", "authorUid", "createdAtMs", "status",
          "reviewerUid", "reviewedAtMs", "reviewNote", "publishedAtMs", "publishedBy",
        ], true),
        editorialVersionsReviewed: projectEditorialRecords(uid, source.editorialVersionsReviewed, "reviewerUid", [
          "courseId", "version", "contentHash", "authorUid", "createdAtMs", "status",
          "reviewerUid", "reviewedAtMs", "reviewNote", "publishedAtMs", "publishedBy",
        ], true),
        editorialEvents: project(uid, source.editorialEvents, "actorUid", [
          "courseId", "action", "summary", "createdAtMs",
        ]),
      },
      opportunities: {
        briefs: project(uid, source.opportunities, "uid", [
          "title", "audience", "problem", "desiredOutcome", "context", "linkedGoalId",
          "status", "createdAtMs", "updatedAtMs",
        ]),
        research: project(uid, source.opportunityResearch, "uid", [
          "opportunityId", "sourceType", "title", "sourceUrl", "publisher", "capturedAtMs",
          "summary", "findings", "limitations", "createdAtMs",
        ]),
        offerVersions: project(uid, source.opportunityOffers, "uid", [
          "opportunityId", "version", "buyer", "problem", "outcome", "scope", "exclusions",
          "deliverables", "method", "timeframe", "capacity", "proofReferences", "createdAtMs",
        ], { pricingHypothesis: ["amountMinor", "currency", "basis", "assumptions"] }),
        sampleArtifacts: project(uid, source.opportunityArtifacts, "uid", [
          "opportunityId", "offerVersionId", "title", "kind", "summary", "content",
          "evidenceReferences", "reviewStatus", "createdAtMs", "updatedAtMs",
        ]),
        reviews: project(uid, source.opportunityReviews, "uid", [
          "opportunityId", "artifactId", "offerVersionId", "reviewerMode", "decision",
          "summary", "unsupportedClaims", "createdAtMs",
        ], { criteria: ["name", "result", "notes"] }),
        marketTests: project(uid, source.opportunityMarketTests, "uid", [
          "opportunityId", "offerVersionId", "hypothesis", "audience", "channel",
          "plannedStartAtMs", "plannedEndAtMs", "successSignal", "status", "createdAtMs", "updatedAtMs",
        ]),
        feedback: project(uid, source.opportunityFeedback, "uid", [
          "opportunityId", "marketTestId", "feedbackType", "summary", "collectedAtMs",
          "evidenceReferences", "createdAtMs",
        ]),
        files: project(uid, source.opportunityFiles, "ownerUid", [
          "opportunityId", "artifactId", "fileName", "contentType", "sizeBytes", "status",
          "createdAtMs", "updatedAtMs", "uploadedAtMs", "sha256",
        ]),
        peerReviewAssignmentsOwned: project(uid, source.peerReviewAssignmentsOwned, "ownerUid", [
          "opportunityId", "artifactId", "reviewerUid", "expiresAtMs", "consentToLimitedArtifactAccess",
          "status", "createdAtMs", "updatedAtMs",
        ], { artifactSnapshot: ["title", "kind", "summary", "content", "offerVersionId", "versionCreatedAtMs"] }),
        peerReviewAssignmentsReceived: project(uid, source.peerReviewAssignmentsReceived, "reviewerUid", [
          "opportunityId", "artifactId", "ownerUid", "expiresAtMs", "consentToLimitedArtifactAccess",
          "status", "createdAtMs", "updatedAtMs",
        ], { artifactSnapshot: ["title", "kind", "summary", "content", "offerVersionId", "versionCreatedAtMs"] }),
        peerReviewSubmissionsOwned: project(uid, source.peerReviewSubmissionsOwned, "ownerUid", [
          "assignmentId", "artifactId", "reviewerUid", "decision", "summary", "criteria",
          "unsupportedClaims", "submittedAtMs", "provenance",
        ], { criteria: ["name", "result", "notes"] }),
        peerReviewSubmissionsAuthored: project(uid, source.peerReviewSubmissionsAuthored, "reviewerUid", [
          "assignmentId", "artifactId", "ownerUid", "decision", "summary", "criteria",
          "unsupportedClaims", "submittedAtMs", "provenance",
        ], { criteria: ["name", "result", "notes"] }),
      },
      aiWorkforce: {
        workItems: project(uid, source.aiWorkItems, "ownerUid", [
          "type", "objective", "sourceMaterial", "context", "status", "approval", "output",
          "model", "usage", "attemptCount", "errorCode", "createdAtMs", "updatedAtMs", "completedAtMs",
        ], { context: ["advancement", "learning", "build"], approval: ["decision", "actorUid", "decidedAtMs"], usage: ["inputTokens", "outputTokens"] }),
      },
      personalCoach: {
        conversations: project(uid, source.coachConversations, "ownerUid", [
          "title", "messages", "createdAtMs", "updatedAtMs", "lastMode",
        ], { messages: ["id", "role", "content", "mode", "createdAtMs", "contextAdvancement", "contextLearning", "contextBuild"] }),
      },
      community: {
        postsOwned: project(uid, source.communityPostsOwned, "ownerUid", [
          "authorHandle", "authorDisplayName", "title", "body", "visibility", "tags", "status", "createdAtMs", "updatedAtMs", "moderation",
        ], { moderation: ["action", "reason", "decidedAtMs"] }),
        commentsAuthored: project(uid, source.communityCommentsAuthored, "ownerUid", [
          "postId", "authorHandle", "authorDisplayName", "body", "status", "createdAtMs", "updatedAtMs", "moderation",
        ], { moderation: ["action", "reason", "decidedAtMs"] }),
        reportsFiled: project(uid, source.communityReportsFiled, "reporterUid", [
          "targetType", "targetId", "postId", "reason", "details", "status", "createdAtMs", "updatedAtMs", "resolution",
        ], { resolution: ["decision", "note", "decidedAtMs"] }),
        moderationEventsAuthored: project(uid, source.communityModerationEventsAuthored, "actorUid", [
          "targetType", "targetId", "postId", "action", "reason", "createdAtMs",
        ]),
      },
    },
  };
}
