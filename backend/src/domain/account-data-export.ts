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
};

export type AccountDataExport = {
  schemaVersion: 6;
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
    learning: { progress: Record<string, unknown>[] };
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
    schemaVersion: 6,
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
          "lessonId", "pathVersion", "status", "startedAtMs", "completedAtMs", "updatedAtMs",
        ], { feedback: ["rating", "usefulness", "confidenceChange", "nextNeed", "comment", "createdAtMs", "updatedAtMs"] }),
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
    },
  };
}
