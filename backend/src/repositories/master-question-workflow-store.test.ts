import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Firestore } from "firebase-admin/firestore";
import type {
  CanonicalQuestionContent,
  CanonicalQuestionRecord,
  CanonicalQuestionVersion,
  ProtectedCanonicalAnswerKey,
} from "../domain/master-question.js";
import {
  MasterQuestionWorkflowError,
  MasterQuestionWorkflowStore,
} from "./master-question-workflow-store.js";

type Stored = Record<string, unknown>;

class FakeSnapshot {
  constructor(private readonly value: Stored | undefined) {}
  get exists() { return this.value !== undefined; }
  data() { return this.value === undefined ? undefined : structuredClone(this.value); }
}

class FakeRef {
  constructor(private readonly db: FakeFirestore, readonly path: string) {}
  get id() { return this.path.split("/").at(-1)!; }
  collection(name: string) { return new FakeCollection(this.db, this.path + "/" + name); }
}

class FakeCollection {
  constructor(private readonly db: FakeFirestore, private readonly path: string) {}
  doc(id?: string) {
    const key = id ?? "generated_" + (++this.db.generatedId);
    return new FakeRef(this.db, this.path + "/" + key);
  }
}

class FakeTransaction {
  readonly writes: Array<{ kind: "create" | "update"; path: string; value: Stored }> = [];
  constructor(private readonly db: FakeFirestore) {}
  async get(ref: FakeRef) { return this.db.snapshot(ref.path); }
  create(ref: FakeRef, value: Stored) {
    this.writes.push({ kind: "create", path: ref.path, value });
  }
  update(ref: FakeRef, value: Stored) {
    this.writes.push({ kind: "update", path: ref.path, value });
  }
}

class FakeFirestore {
  readonly documents = new Map<string, Stored>();
  generatedId = 0;
  collection(name: string) { return new FakeCollection(this, name); }
  snapshot(path: string) { return new FakeSnapshot(this.documents.get(path)); }
  seed(path: string, value: Stored) { this.documents.set(path, structuredClone(value)); }
  async runTransaction<T>(work: (transaction: FakeTransaction) => Promise<T>): Promise<T> {
    const transaction = new FakeTransaction(this);
    const result = await work(transaction);
    for (const write of transaction.writes) {
      if (write.kind === "create" && this.documents.has(write.path)) {
        throw new Error("ALREADY_EXISTS");
      }
      if (write.kind === "update" && !this.documents.has(write.path)) {
        throw new Error("NOT_FOUND");
      }
    }
    for (const write of transaction.writes) {
      if (write.kind === "create") this.documents.set(write.path, write.value);
      else this.documents.set(write.path, { ...this.documents.get(write.path), ...write.value });
    }
    return result;
  }
}

const content: CanonicalQuestionContent = {
  questionType: "SINGLE_CHOICE",
  stem: "Which medicine is commonly used to relieve mild pain?",
  options: [
    { id: "option_a", text: "Paracetamol" },
    { id: "option_b", text: "Amoxicillin" },
    { id: "option_c", text: "Omeprazole" },
    { id: "option_d", text: "Metformin" },
  ],
  explanation: "Paracetamol is an analgesic commonly used for mild to moderate pain.",
  difficulty: "FOUNDATIONAL",
  taxonomy: { subjectId: "pharmacy", topicId: "pharmacology" },
  tags: ["analgesics"],
};

const setup = () => {
  const db = new FakeFirestore();
  const questionId = "master_question_001";
  const question: CanonicalQuestionRecord = {
    id: questionId, version: 1, ...content,
    provenance: { sourceTitle: "Original editorial content", rightsState: "ORIGINAL" },
    reviewState: "PENDING_REVIEW", publicationState: "UNPUBLISHED",
    createdAtMs: 1, updatedAtMs: 1, createdBy: "editor_user_01", updatedBy: "editor_user_01",
  };
  const version: CanonicalQuestionVersion = {
    questionId, version: 1, content, provenance: question.provenance,
    changeSummary: "Initial editorial submission", createdAtMs: 1, createdBy: "editor_user_01",
  };
  const answerKey: ProtectedCanonicalAnswerKey = {
    questionId, version: 1, correctOptionIds: ["option_a"],
    createdAtMs: 1, createdBy: "editor_user_01",
  };
  db.seed("master_questions/" + questionId, question as unknown as Stored);
  db.seed("master_questions/" + questionId + "/versions/1", version as unknown as Stored);
  db.seed("master_questions/" + questionId + "/answer_keys/1", answerKey as unknown as Stored);
  return { db, store: new MasterQuestionWorkflowStore(db as unknown as Firestore, () => 2), questionId };
};

describe("master-question review and publication workflow", () => {
  it("converts an incorrect independent approval into changes requested and blocks publication", async () => {
    const { db, store, questionId } = setup();
    const decision = await store.decideReview({
      questionId, questionVersion: 1, reviewerId: "reviewer_user_01",
      decision: "APPROVED", selectedOptionIds: ["option_b"],
      note: "The selected answer does not match the reviewed source.",
    });

    assert.equal(decision.requestedDecision, "APPROVED");
    assert.equal(decision.answerVerification, "MISMATCH");
    assert.equal(decision.decision, "CHANGES_REQUESTED");
    assert.equal((db.documents.get("master_questions/" + questionId) as Stored).reviewState, "CHANGES_REQUESTED");
    await assert.rejects(
      store.publish({ questionId, expectedVersion: 1, actorId: "admin_user_01", reason: "Publish after independent review and rights verification." }),
      (error: unknown) => error instanceof MasterQuestionWorkflowError && error.code === "QUESTION_NOT_APPROVED",
    );
  });

  it("requires an independent reviewer and permits publication only after a matching answer review", async () => {
    const { db, store, questionId } = setup();
    const decision = await store.decideReview({
      questionId, questionVersion: 1, reviewerId: "reviewer_user_01",
      decision: "APPROVED", selectedOptionIds: ["option_a"],
      note: "The answer and explanation match the cited source.",
    });
    assert.equal(decision.decision, "APPROVED");
    assert.equal(decision.answerVerification, "MATCH");

    const published = await store.publish({ questionId, expectedVersion: 1, actorId: "admin_user_01", reason: "Publish after independent review and rights verification." });
    assert.equal(published.publicationState, "PUBLISHED");
    const auditCountBeforeRetry = [...db.documents.keys()].filter((path) => path.startsWith("audit_logs/")).length;
    const repeatedPublication = await store.publish({
      questionId, expectedVersion: 1, actorId: "admin_user_01",
      reason: "Retry the already published canonical question version.",
    });
    assert.equal(repeatedPublication.publicationState, "PUBLISHED");
    assert.equal([...db.documents.keys()].filter((path) => path.startsWith("audit_logs/")).length, auditCountBeforeRetry);

    assert.equal(published.publishedVersion, 1);
    assert.equal((db.documents.get("master_questions/" + questionId) as Stored).publicationState, "PUBLISHED");
    assert.equal((db.documents.get("master_questions/" + questionId) as Stored).publishedVersion, 1);
  });

  it("rejects an author attempting to review their own question", async () => {
    const { db, store, questionId } = setup();
    await assert.rejects(
      store.decideReview({
        questionId, questionVersion: 1, reviewerId: "editor_user_01",
        decision: "APPROVED", selectedOptionIds: ["option_a"],
        note: "I reviewed the answer and confirm it is correct.",
      }),
      (error: unknown) => error instanceof MasterQuestionWorkflowError && error.code === "INDEPENDENT_REVIEW_REQUIRED",
    );
    assert.equal(db.documents.has("master_questions/" + questionId + "/reviews/v1_editor_user_01"), false);
  });
});
