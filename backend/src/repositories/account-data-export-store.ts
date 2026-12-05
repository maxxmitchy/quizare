import { FieldPath, type Firestore, type Query, type QueryDocumentSnapshot } from "firebase-admin/firestore";
import type { AccountDataExportSource, ExportRecord } from "../domain/account-data-export.js";

export type AccountDataExportCursor = { id: string; token: unknown };
export type AccountDataExportPage = {
  records: ExportRecord[];
  nextCursor: AccountDataExportCursor | null;
};

export interface AccountDataExportReader {
  getDocument(collection: string, documentId: string): Promise<ExportRecord | null>;
  getOwnedPage(
    collection: string,
    ownerField: string,
    uid: string,
    pageSize: number,
    cursor: AccountDataExportCursor | null,
  ): Promise<AccountDataExportPage>;
}

export class FirestoreAccountDataExportReader implements AccountDataExportReader {
  constructor(private readonly db: Firestore) {}

  async getDocument(collection: string, documentId: string): Promise<ExportRecord | null> {
    const snapshot = await this.db.collection(collection).doc(documentId).get();
    return snapshot.exists ? { id: snapshot.id, data: snapshot.data() ?? {} } : null;
  }

  async getOwnedPage(
    collection: string,
    ownerField: string,
    uid: string,
    pageSize: number,
    cursor: AccountDataExportCursor | null,
  ): Promise<AccountDataExportPage> {
    let query: Query = this.db.collection(collection)
      .where(ownerField, "==", uid)
      .orderBy(FieldPath.documentId())
      .limit(pageSize);
    if (cursor) query = query.startAfter(cursor.token as QueryDocumentSnapshot);
    const snapshot = await query.get();
    const records = snapshot.docs.map((doc) => ({ id: doc.id, data: doc.data() }));
    const last = snapshot.docs.at(-1);
    return {
      records,
      nextCursor: snapshot.docs.length === pageSize && last
        ? { id: last.id, token: last }
        : null,
    };
  }
}

export type AccountDataExportStoreOptions = {
  pageSize?: number;
  maxPagesPerCollection?: number;
};

export type AccountDataExportLoadErrorCode =
  | "INVALID_EXPORT_IDENTITY"
  | "EXPORT_PAGE_INVALID"
  | "EXPORT_CURSOR_INVALID"
  | "EXPORT_PAGE_LIMIT_EXCEEDED"
  | "EXPORT_OWNER_MISMATCH"
  | "EXPORT_DUPLICATE_RECORD";

export class AccountDataExportLoadError extends Error {
  constructor(readonly code: AccountDataExportLoadErrorCode, message: string) {
    super(message);
    this.name = "AccountDataExportLoadError";
  }
}

type OwnedCollection = {
  sourceKey: keyof AccountDataExportSource;
  collection: string;
  ownerField: string;
};

const ownedCollections: readonly OwnedCollection[] = [
  { sourceKey: "advancementGoals", collection: "advancement_goals", ownerField: "uid" },
  { sourceKey: "advancementPlans", collection: "advancement_plans", ownerField: "uid" },
  { sourceKey: "advancementActions", collection: "advancement_actions", ownerField: "uid" },
  { sourceKey: "advancementMilestones", collection: "advancement_milestones", ownerField: "uid" },
  { sourceKey: "registrations", collection: "quiz_registrations", ownerField: "userId" },
  { sourceKey: "transactions", collection: "transactions", ownerField: "userId" },
  { sourceKey: "attempts", collection: "quiz_attempts", ownerField: "userId" },
  { sourceKey: "answers", collection: "quiz_answers", ownerField: "userId" },
  { sourceKey: "results", collection: "quiz_results", ownerField: "userId" },
  { sourceKey: "progressionLedger", collection: "progression_ledger", ownerField: "uid" },
  { sourceKey: "progressionMilestones", collection: "progression_milestones", ownerField: "uid" },
  { sourceKey: "activity", collection: "audit_logs", ownerField: "actorId" },
  { sourceKey: "disputes", collection: "reward_disputes", ownerField: "submittedBy" },
  { sourceKey: "notifications", collection: "notifications", ownerField: "userId" },
  { sourceKey: "learningProgress", collection: "upshift_learning_progress", ownerField: "uid" },
  { sourceKey: "editorialWorkflows", collection: "upshift_editorial_workflows", ownerField: "editorUid" },
  { sourceKey: "editorialVersionsAuthored", collection: "upshift_editorial_versions", ownerField: "authorUid" },
  { sourceKey: "editorialVersionsReviewed", collection: "upshift_editorial_versions", ownerField: "reviewerUid" },
  { sourceKey: "editorialEvents", collection: "upshift_editorial_events", ownerField: "actorUid" },
  { sourceKey: "opportunities", collection: "upshift_opportunities", ownerField: "uid" },
  { sourceKey: "opportunityResearch", collection: "upshift_research_evidence", ownerField: "uid" },
  { sourceKey: "opportunityOffers", collection: "upshift_offer_versions", ownerField: "uid" },
  { sourceKey: "opportunityArtifacts", collection: "upshift_sample_artifacts", ownerField: "uid" },
  { sourceKey: "opportunityReviews", collection: "upshift_artifact_reviews", ownerField: "uid" },
  { sourceKey: "opportunityMarketTests", collection: "upshift_market_tests", ownerField: "uid" },
  { sourceKey: "opportunityFeedback", collection: "upshift_market_feedback", ownerField: "uid" },
  { sourceKey: "opportunityFiles", collection: "upshift_artifact_files", ownerField: "ownerUid" },
  { sourceKey: "peerReviewAssignmentsOwned", collection: "upshift_peer_review_assignments", ownerField: "ownerUid" },
  { sourceKey: "peerReviewAssignmentsReceived", collection: "upshift_peer_review_assignments", ownerField: "reviewerUid" },
  { sourceKey: "peerReviewSubmissionsOwned", collection: "upshift_peer_review_submissions", ownerField: "ownerUid" },
  { sourceKey: "peerReviewSubmissionsAuthored", collection: "upshift_peer_review_submissions", ownerField: "reviewerUid" },
  { sourceKey: "aiWorkItems", collection: "upshift_ai_work_items", ownerField: "ownerUid" },
  { sourceKey: "coachConversations", collection: "upshift_coach_conversations", ownerField: "ownerUid" },
  { sourceKey: "communityPostsOwned", collection: "upshift_community_posts", ownerField: "ownerUid" },
  { sourceKey: "communityCommentsAuthored", collection: "upshift_community_comments", ownerField: "ownerUid" },
  { sourceKey: "communityReportsFiled", collection: "upshift_community_reports", ownerField: "reporterUid" },
  { sourceKey: "communityModerationEventsAuthored", collection: "upshift_community_moderation_events", ownerField: "actorUid" },
];

export class AccountDataExportStore {
  private readonly pageSize: number;
  private readonly maxPagesPerCollection: number;

  constructor(
    private readonly reader: AccountDataExportReader,
    options: AccountDataExportStoreOptions = {},
  ) {
    this.pageSize = options.pageSize ?? 250;
    this.maxPagesPerCollection = options.maxPagesPerCollection ?? 100;
    if (!Number.isInteger(this.pageSize) || this.pageSize < 1 || this.pageSize > 500) {
      throw new RangeError("Account export page size must be between 1 and 500.");
    }
    if (!Number.isInteger(this.maxPagesPerCollection) || this.maxPagesPerCollection < 1 || this.maxPagesPerCollection > 1000) {
      throw new RangeError("Account export page limit must be between 1 and 1000.");
    }
  }

  async load(uidInput: string, identity: AccountDataExportSource["identity"]): Promise<AccountDataExportSource> {
    const uid = typeof uidInput === "string" ? uidInput.trim() : "";
    if (!uid || uid.length > 128 || identity?.uid !== uid) {
      throw new AccountDataExportLoadError("INVALID_EXPORT_IDENTITY", "The export identity must match the authenticated account.");
    }

    const [profile, advancementProfile, progressionAccount] = await Promise.all([
      this.reader.getDocument("users", uid),
      this.reader.getDocument("advancement_profiles", uid),
      this.reader.getDocument("progression_accounts", uid),
    ]);

    const collections = await Promise.all(ownedCollections.map(async (definition) => ({
      definition,
      records: await this.readAllOwned(definition.collection, definition.ownerField, uid),
    })));

    const source: AccountDataExportSource = {
      identity: { ...identity, uid },
      profile,
      advancementProfiles: advancementProfile ? [advancementProfile] : [],
      progressionAccount,
    };
    for (const { definition, records } of collections) {
      (source as Record<string, unknown>)[definition.sourceKey] = records;
    }
    return source;
  }

  private async readAllOwned(collection: string, ownerField: string, uid: string): Promise<ExportRecord[]> {
    const records: ExportRecord[] = [];
    const seen = new Set<string>();
    let cursor: AccountDataExportCursor | null = null;

    // One additional empty probe is permitted after maxPages data pages so an
    // exactly-full final page can be distinguished from truncated data.
    for (let pageNumber = 0; pageNumber <= this.maxPagesPerCollection; pageNumber += 1) {
      const page = await this.reader.getOwnedPage(collection, ownerField, uid, this.pageSize, cursor);
      if (!page || !Array.isArray(page.records) || page.records.length > this.pageSize) {
        throw new AccountDataExportLoadError("EXPORT_PAGE_INVALID", `The export reader returned an invalid page for ${collection}.`);
      }
      if (page.records.length === 0 && page.nextCursor !== null) {
        throw new AccountDataExportLoadError("EXPORT_CURSOR_INVALID", `An empty page for ${collection} cannot have a continuation cursor.`);
      }
      if (page.nextCursor && page.records.length !== this.pageSize) {
        throw new AccountDataExportLoadError("EXPORT_CURSOR_INVALID", `A partial page for ${collection} cannot have a continuation cursor.`);
      }
      for (const record of page.records) {
        if (!record || typeof record.id !== "string" || !record.id.trim()
          || !record.data || typeof record.data !== "object" || Array.isArray(record.data)) {
          throw new AccountDataExportLoadError("EXPORT_PAGE_INVALID", `The export reader returned a malformed record for ${collection}.`);
        }
        if (record.data[ownerField] !== uid) {
          throw new AccountDataExportLoadError("EXPORT_OWNER_MISMATCH", `An owner mismatch was detected in ${collection}.`);
        }
        if (seen.has(record.id)) {
          throw new AccountDataExportLoadError("EXPORT_DUPLICATE_RECORD", `A duplicate document was returned from ${collection}.`);
        }
        seen.add(record.id);
        records.push(record);
      }
      if (!page.nextCursor) return records;
      const lastRecord = page.records.at(-1);
      if (!lastRecord || page.nextCursor.id !== lastRecord.id || page.nextCursor.id === cursor?.id) {
        throw new AccountDataExportLoadError("EXPORT_CURSOR_INVALID", `The export reader returned an invalid continuation cursor for ${collection}.`);
      }
      if (pageNumber === this.maxPagesPerCollection) {
        throw new AccountDataExportLoadError("EXPORT_PAGE_LIMIT_EXCEEDED", `The export for ${collection} exceeds the configured page limit.`);
      }
      cursor = page.nextCursor;
    }
    throw new AccountDataExportLoadError("EXPORT_PAGE_LIMIT_EXCEEDED", `The export for ${collection} could not be completed within the configured page limit.`);
  }
}
