import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Firestore } from "firebase-admin/firestore";
import type { CanonicalQuestionDraft, CanonicalQuestionRecord } from "../domain/master-question.js";
import { buildQuestionDuplicateFingerprint } from "../domain/master-question-duplicate.js";
import { buildMasterQuestionSearchTokens } from "../domain/master-question-search.js";
import { MasterQuestionRevisionError, MasterQuestionRevisionStore } from "./master-question-revision-store.js";

type Stored = Record<string, any>;
class Ref {
  constructor(private db: FakeDb, readonly path: string) {}
  collection(name: string) { return new Collection(this.db, this.path + "/" + name); }
  async get() { return this.db.snapshot(this.path); }
}
class Query {
  private max = 30;
  constructor(private db: FakeDb, private path: string, private field: string, private value: unknown) {}
  limit(value: number) { this.max = value; return this; }
  async get() { return this.db.query(this.path, this.field, this.value, this.max); }
}
class Collection {
  constructor(private db: FakeDb, private path: string) {}
  doc(id: string) { return new Ref(this.db, this.path + "/" + id); }
  where(field: string, operator: string, value: unknown) {
    if (operator !== "array-contains") throw new Error("Unsupported fake query operator: " + operator);
    return new Query(this.db, this.path, field, value);
  }
}
class Snapshot {
  constructor(private value: Stored | undefined) {}
  get exists() { return this.value !== undefined; }
  data() { return this.value === undefined ? undefined : structuredClone(this.value); }
}
class QuerySnapshot {
  constructor(readonly docs: Array<{ id: string; data: () => Stored }>) {}
}
class Transaction {
  writes: Array<{ kind: "create" | "update" | "delete"; path: string; value?: Stored }> = [];
  constructor(private db: FakeDb) {}
  async get(ref: Ref | Query) { return ref instanceof Query ? ref.get() : this.db.snapshot(ref.path); }
  create(ref: Ref, value: Stored) { this.writes.push({ kind: "create", path: ref.path, value: structuredClone(value) }); }
  update(ref: Ref, value: Stored) { this.writes.push({ kind: "update", path: ref.path, value }); }
  delete(ref: Ref) { this.writes.push({ kind: "delete", path: ref.path }); }
}
class FakeDb {
  docs = new Map<string, Stored>();
  collection(name: string) { return new Collection(this, name); }
  snapshot(path: string) { return new Snapshot(this.docs.get(path)); }
  query(path: string, field: string, value: unknown, limit: number) {
    const prefix = path + "/";
    const docs = [...this.docs.entries()]
      .filter(([key, record]) => key.startsWith(prefix) && !key.slice(prefix.length).includes("/") &&
        Array.isArray(record[field]) && (record[field] as unknown[]).includes(value))
      .slice(0, limit)
      .map(([key, record]) => ({ id: key.slice(prefix.length), data: () => structuredClone(record) }));
    return new QuerySnapshot(docs);
  }
  seed(path: string, value: Stored) { this.docs.set(path, structuredClone(value)); }
  async runTransaction<T>(work: (tx: Transaction) => Promise<T>): Promise<T> {
    const tx = new Transaction(this);
    const result = await work(tx);
    for (const write of tx.writes) {
      if (write.kind === "create" && this.docs.has(write.path)) throw new Error("ALREADY_EXISTS");
      if (write.kind === "update" && !this.docs.has(write.path)) throw new Error("NOT_FOUND");
    }
    for (const write of tx.writes) {
      if (write.kind === "create") this.docs.set(write.path, write.value!);
      else if (write.kind === "update") this.docs.set(write.path, { ...this.docs.get(write.path), ...write.value });
      else this.docs.delete(write.path);
    }
    return result;
  }
}
const node = (id: string, level: string, parentId: string | null) => ({
  id, name: id, slug: id.replaceAll("_", "-"), level, parentId, active: true, sortOrder: 0, createdAtMs: 1, updatedAtMs: 1,
});
const draft = (): CanonicalQuestionDraft => ({
  questionType: "SINGLE_CHOICE",
  stem: "Which medicine is commonly used to relieve mild pain?",
  options: [
    { id: "option_a", text: "Paracetamol" }, { id: "option_b", text: "Amoxicillin" },
    { id: "option_c", text: "Omeprazole" }, { id: "option_d", text: "Metformin" },
  ],
  explanation: "Paracetamol is an analgesic commonly used for mild to moderate pain.",
  difficulty: "FOUNDATIONAL",
  taxonomy: { subjectId: "pharmacy", topicId: "pharmacology" },
  tags: ["analgesics"],
  provenance: { sourceTitle: "Editorial reference", sourceReference: "Chapter 1", rightsState: "ORIGINAL" },
});
const setup = () => {
  const db = new FakeDb();
  db.seed("question_taxonomy/pharmacy", node("pharmacy", "SUBJECT", null));
  db.seed("question_taxonomy/pharmacology", node("pharmacology", "TOPIC", "pharmacy"));
  db.seed("master_question_fingerprint_meta/registry", { backfillComplete: true });
  const record: CanonicalQuestionRecord = {
    id: "master_question_001", version: 1, ...draft(),
    reviewState: "CHANGES_REQUESTED", publicationState: "UNPUBLISHED",
    createdAtMs: 100, updatedAtMs: 100, createdBy: "editor_user_01", updatedBy: "editor_user_01",
  };
  db.seed("master_questions/master_question_001", record);
  db.seed("master_questions/master_question_001/versions/1", {
    questionId: record.id, version: 1, content: draft(), provenance: draft().provenance,
    changeSummary: "Initial editorial submission", createdAtMs: 100, createdBy: "editor_user_01",
  });
  db.seed("master_questions/master_question_001/answer_keys/1", {
    questionId: record.id, version: 1, correctOptionIds: ["option_a"], createdAtMs: 100, createdBy: "editor_user_01",
  });
  return db;
};
const input = () => ({
  questionId: "master_question_001", expectedVersion: 1, actorId: "editor_user_02",
  draft: draft(), correctOptionIds: ["option_b"], changeSummary: "Clarified the clinical explanation",
});

describe("immutable master-question revisions", () => {
  it("appends a new immutable version and protected answer key atomically", async () => {
    const db = setup();
    const store = new MasterQuestionRevisionStore(db as unknown as Firestore, () => 200);
    const updated = await store.appendDraftVersion(input());
    assert.equal(updated.version, 2);
    assert.equal(updated.reviewState, "DRAFT");
    assert.equal(updated.updatedBy, "editor_user_02");
    assert.deepEqual(db.docs.get("master_questions/master_question_001/versions/1")?.changeSummary, "Initial editorial submission");
    assert.equal(db.docs.get("master_questions/master_question_001/versions/2")?.version, 2);
    assert.deepEqual(db.docs.get("master_questions/master_question_001/answer_keys/1")?.correctOptionIds, ["option_a"]);
    assert.deepEqual(db.docs.get("master_questions/master_question_001/answer_keys/2")?.correctOptionIds, ["option_b"]);
    assert.equal(db.docs.get("master_questions/master_question_001")?.version, 2);
    assert.ok(Array.isArray(db.docs.get("master_questions/master_question_001")?.searchTokens));
    assert.ok((db.docs.get("master_questions/master_question_001")?.searchTokens as string[]).includes("paracetamol"));
    const fingerprint = buildQuestionDuplicateFingerprint(draft());
    assert.equal(db.docs.get("master_question_fingerprints/" + fingerprint)?.currentVersion, 2);
  });

  it("releases the previous fingerprint and reserves the revised content atomically", async () => {
    const db = setup();
    const previous = buildQuestionDuplicateFingerprint(draft());
    db.seed("master_question_fingerprints/" + previous, {
      fingerprint: previous, questionId: "master_question_001", currentVersion: 1,
    });
    const revised = input();
    revised.draft.stem = "Which medicine is commonly used to treat a bacterial infection?";
    const next = buildQuestionDuplicateFingerprint(revised.draft);
    const store = new MasterQuestionRevisionStore(db as unknown as Firestore, () => 300);
    await store.appendDraftVersion(revised);
    assert.equal(db.docs.has("master_question_fingerprints/" + previous), false);
    assert.equal(db.docs.get("master_question_fingerprints/" + next)?.questionId, "master_question_001");
    assert.equal(db.docs.get("master_questions/master_question_001")?.contentFingerprint, next);
  });

  it("checks legacy questions while the fingerprint backfill is incomplete", async () => {
    const db = setup();
    db.seed("master_question_fingerprint_meta/registry", { backfillComplete: false });
    const other = draft();
    db.seed("master_questions/master_question_002", {
      id: "master_question_002",
      ...other,
      searchTokens: buildMasterQuestionSearchTokens(other, other.provenance),
      publicationState: "PUBLISHED",
      reviewState: "APPROVED",
      version: 1,
    });
    const store = new MasterQuestionRevisionStore(db as unknown as Firestore, () => 300);
    await assert.rejects(store.appendDraftVersion(input()), (error: unknown) =>
      error instanceof MasterQuestionRevisionError && error.code === "DUPLICATE_QUESTION_CONTENT");
    assert.equal(db.docs.has("master_questions/master_question_001/versions/2"), false);
  });

  it("rejects a revision that would collide with another canonical question", async () => {
    const db = setup();
    const revised = input();
    revised.draft.stem = "Which medicine is commonly used to treat a bacterial infection?";
    const duplicateFingerprint = buildQuestionDuplicateFingerprint(revised.draft);
    db.seed("master_question_fingerprints/" + duplicateFingerprint, {
      fingerprint: duplicateFingerprint, questionId: "master_question_002", currentVersion: 1,
    });
    const store = new MasterQuestionRevisionStore(db as unknown as Firestore, () => 300);
    await assert.rejects(store.appendDraftVersion(revised), (error: unknown) =>
      error instanceof MasterQuestionRevisionError && error.code === "DUPLICATE_QUESTION_CONTENT");
    assert.equal(db.docs.has("master_questions/master_question_001/versions/2"), false);
  });

  it("rejects stale expected versions without writing anything", async () => {
    const db = setup();
    const store = new MasterQuestionRevisionStore(db as unknown as Firestore, () => 200);
    const stale = { ...input(), expectedVersion: 2 };
    await assert.rejects(store.appendDraftVersion(stale), (error: unknown) =>
      error instanceof MasterQuestionRevisionError && error.code === "QUESTION_VERSION_CONFLICT");
    assert.equal(db.docs.has("master_questions/master_question_001/versions/3"), false);
  });

  it("does not permit editing a published question in place", async () => {
    const db = setup();
    db.seed("master_questions/master_question_001", {
      ...db.docs.get("master_questions/master_question_001"), reviewState: "APPROVED", publicationState: "PUBLISHED",
    });
    const store = new MasterQuestionRevisionStore(db as unknown as Firestore, () => 200);
    await assert.rejects(store.appendDraftVersion(input()), (error: unknown) =>
      error instanceof MasterQuestionRevisionError && error.code === "QUESTION_NOT_EDITABLE");
    assert.equal(db.docs.has("master_questions/master_question_001/versions/2"), false);
  });
});
