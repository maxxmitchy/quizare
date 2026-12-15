import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Firestore } from "firebase-admin/firestore";
import type { CanonicalQuestionDraft } from "../domain/master-question.js";
import { MasterQuestionStore, MasterQuestionStoreError } from "./master-question-store.js";

type Stored = Record<string, unknown>;
class FakeRef {
  constructor(private readonly db: FakeFirestore, readonly path: string) {}
  get id() { return this.path.split("/").at(-1)!; }
  collection(name: string) { return new FakeCollection(this.db, this.path + "/" + name); }
  async get() { return this.db.snapshot(this.path); }
}
class FakeCollection {
  constructor(private readonly db: FakeFirestore, private readonly path: string) {}
  doc(id: string) { return new FakeRef(this.db, this.path + "/" + id); }
}
class FakeSnapshot {
  constructor(private readonly value: Stored | undefined) {}
  get exists() { return this.value !== undefined; }
  data() { return this.value === undefined ? undefined : structuredClone(this.value); }
}
class FakeTransaction {
  readonly writes: Array<{ path: string; value: Stored }> = [];
  constructor(private readonly db: FakeFirestore) {}
  async get(ref: FakeRef) { return this.db.snapshot(ref.path); }
  create(ref: FakeRef, value: Stored) { this.writes.push({ path: ref.path, value: structuredClone(value) }); }
}
class FakeFirestore {
  readonly documents = new Map<string, Stored>();
  collection(name: string) { return new FakeCollection(this, name); }
  snapshot(path: string) { return new FakeSnapshot(this.documents.get(path)); }
  async getAll(...refs: FakeRef[]) { return refs.map((ref) => this.snapshot(ref.path)); }
  seed(path: string, value: Stored) { this.documents.set(path, structuredClone(value)); }
  async runTransaction<T>(work: (transaction: FakeTransaction) => Promise<T>): Promise<T> {
    const transaction = new FakeTransaction(this);
    const result = await work(transaction);
    for (const write of transaction.writes) {
      if (this.documents.has(write.path)) throw new Error("ALREADY_EXISTS");
    }
    for (const write of transaction.writes) this.documents.set(write.path, write.value);
    return result;
  }
}

const taxonomyNode = (id: string, level: string, parentId: string | null) => ({
  id, name: id, slug: id.replaceAll("_", "-"), level, parentId, active: true, sortOrder: 0, createdAtMs: 1, updatedAtMs: 1,
});
const validDraft = (): CanonicalQuestionDraft => ({
  questionType: "SINGLE_CHOICE" as const,
  stem: "Which medicine is commonly used to relieve mild pain?",
  options: [
    { id: "option_a", text: "Paracetamol" },
    { id: "option_b", text: "Amoxicillin" },
    { id: "option_c", text: "Omeprazole" },
    { id: "option_d", text: "Metformin" },
  ],
  explanation: "Paracetamol is an analgesic commonly used for mild to moderate pain.",
  difficulty: "FOUNDATIONAL" as const,
  taxonomy: { subjectId: "pharmacy", topicId: "pharmacology" },
  tags: ["analgesics"],
  provenance: { sourceTitle: "Editorial reference", sourceReference: "Chapter 1", rightsState: "ORIGINAL" as const },
});
const seededDb = () => {
  const db = new FakeFirestore();
  db.seed("question_taxonomy/pharmacy", taxonomyNode("pharmacy", "SUBJECT", null));
  db.seed("question_taxonomy/pharmacology", taxonomyNode("pharmacology", "TOPIC", "pharmacy"));
  db.seed("master_question_fingerprint_meta/registry", { backfillComplete: true });
  return db;
};
const createInput = () => ({
  id: "master_question_001",
  actorId: "editor_user_01",
  draft: validDraft(),
  correctOptionIds: ["option_a"],
  changeSummary: "Initial editorial submission",
});

describe("trusted master-question Firestore store", () => {
  it("atomically creates a draft, immutable version 1 and separate protected answer key", async () => {
    const db = seededDb();
    const store = new MasterQuestionStore(db as unknown as Firestore, () => 1_800_000_000_000);
    const record = await store.createDraft(createInput());

    assert.equal(record.reviewState, "DRAFT");
    assert.equal(record.publicationState, "UNPUBLISHED");
    assert.equal(record.version, 1);
    assert.ok(Array.isArray(record.searchTokens));
    assert.ok(record.searchTokens.includes("paracetamol"));
    assert.equal(db.documents.size, 7);
    assert.equal(db.documents.has("master_questions/master_question_001"), true);
    assert.equal(db.documents.has("master_questions/master_question_001/versions/1"), true);
    assert.equal(db.documents.has("master_questions/master_question_001/answer_keys/1"), true);
    assert.equal(db.documents.get("master_question_fingerprints/" + record.contentFingerprint)?.questionId, record.id);

    const storedVersion = db.documents.get("master_questions/master_question_001/versions/1")!;
    const storedKey = db.documents.get("master_questions/master_question_001/answer_keys/1")!;
    assert.equal(storedVersion.questionId, record.id);
    assert.equal(storedVersion.version, 1);
    assert.equal("correctOptionIds" in storedVersion, false);
    assert.deepEqual(storedKey.correctOptionIds, ["option_a"]);
    assert.equal(storedKey.createdBy, "editor_user_01");
  });

  it("rejects equivalent content under a different stable ID and preserves the existing fingerprint owner", async () => {
    const db = seededDb();
    const store = new MasterQuestionStore(db as unknown as Firestore);
    await store.createDraft(createInput());
    const duplicate = createInput();
    duplicate.id = "master_question_002";
    duplicate.draft.options.reverse();
    await assert.rejects(
      store.createDraft(duplicate),
      (error: unknown) => error instanceof MasterQuestionStoreError && error.code === "DUPLICATE_QUESTION_CONTENT",
    );
    assert.equal(db.documents.has("master_questions/master_question_002"), false);
    assert.equal([...db.documents.keys()].filter((key) => key.startsWith("master_question_fingerprints/")).length, 1);
  });

  it("rejects a topic attached to a different subject without writing partial records", async () => {
    const db = seededDb();
    db.seed("question_taxonomy/another_subject", taxonomyNode("another_subject", "SUBJECT", null));
    db.seed("question_taxonomy/pharmacology", taxonomyNode("pharmacology", "TOPIC", "another_subject"));
    const store = new MasterQuestionStore(db as unknown as Firestore);

    await assert.rejects(
      store.createDraft(createInput()),
      (error: unknown) => error instanceof MasterQuestionStoreError && error.code === "TAXONOMY_HIERARCHY_MISMATCH",
    );
    assert.equal(db.documents.has("master_questions/master_question_001"), false);
    assert.equal(db.documents.has("master_questions/master_question_001/versions/1"), false);
    assert.equal(db.documents.has("master_questions/master_question_001/answer_keys/1"), false);
  });

  it("rejects missing taxonomy nodes without writing partial records", async () => {
    const db = seededDb();
    db.documents.delete("question_taxonomy/pharmacology");
    const store = new MasterQuestionStore(db as unknown as Firestore);

    await assert.rejects(
      store.createDraft(createInput()),
      (error: unknown) => error instanceof MasterQuestionStoreError && error.code === "TAXONOMY_NOT_FOUND",
    );
    assert.equal(db.documents.has("master_questions/master_question_001"), false);
  });

  it("rejects a taxonomy document whose stored ID does not match its document ID", async () => {
    const db = seededDb();
    db.seed("question_taxonomy/pharmacy", taxonomyNode("different_subject", "SUBJECT", null));
    const store = new MasterQuestionStore(db as unknown as Firestore);

    await assert.rejects(
      store.createDraft(createInput()),
      (error: unknown) => error instanceof MasterQuestionStoreError && error.code === "TAXONOMY_HIERARCHY_MISMATCH",
    );
    assert.equal(db.documents.has("master_questions/master_question_001"), false);
  });

  it("rejects an inactive taxonomy node without writing partial records", async () => {
    const db = seededDb();
    db.seed("question_taxonomy/pharmacology", taxonomyNode("pharmacology", "TOPIC", "pharmacy"));
    db.documents.set("question_taxonomy/pharmacology", {
      ...db.documents.get("question_taxonomy/pharmacology")!,
      active: false,
    });
    const store = new MasterQuestionStore(db as unknown as Firestore);

    await assert.rejects(
      store.createDraft(createInput()),
      (error: unknown) => error instanceof MasterQuestionStoreError && error.code === "TAXONOMY_HIERARCHY_MISMATCH",
    );
    assert.equal(db.documents.has("master_questions/master_question_001"), false);
  });

  it("requires an active subtopic to belong to the selected topic", async () => {
    const db = seededDb();
    db.seed("question_taxonomy/subtopic_one", taxonomyNode("subtopic_one", "SUBTOPIC", "different_topic"));
    const input = createInput();
    input.draft.taxonomy.subtopicId = "subtopic_one";
    const store = new MasterQuestionStore(db as unknown as Firestore);

    await assert.rejects(
      store.createDraft(input),
      (error: unknown) => error instanceof MasterQuestionStoreError && error.code === "TAXONOMY_HIERARCHY_MISMATCH",
    );
    assert.equal(db.documents.has("master_questions/master_question_001"), false);
  });

  it("rejects a reused stable question ID without overwriting existing content", async () => {
    const db = seededDb();
    db.seed("master_questions/master_question_001", { id: "master_question_001", prompt: "Existing record" });
    const store = new MasterQuestionStore(db as unknown as Firestore);

    await assert.rejects(
      store.createDraft(createInput()),
      (error: unknown) => error instanceof MasterQuestionStoreError && error.code === "QUESTION_ID_CONFLICT",
    );
    assert.equal(db.documents.get("master_questions/master_question_001")?.prompt, "Existing record");
  });

  it("rejects answer keys that reference unknown options", async () => {
    const db = seededDb();
    const input = createInput();
    input.correctOptionIds = ["missing_option"];
    const store = new MasterQuestionStore(db as unknown as Firestore);

    await assert.rejects(
      store.createDraft(input),
      (error: unknown) => error instanceof MasterQuestionStoreError && error.code === "INVALID_ANSWER_KEY",
    );
    assert.equal(db.documents.has("master_questions/master_question_001"), false);
  });

  it("batch-reads question records, immutable versions and protected keys in request order", async () => {
    const db = seededDb();
    const store = new MasterQuestionStore(db as unknown as Firestore, () => 1_800_000_000_000);
    await store.createDraft(createInput());
    db.seed("master_questions/master_question_002", { id: "master_question_002", publicationState: "PUBLISHED" });
    db.seed("master_questions/master_question_002/versions/2", { questionId: "master_question_002", version: 2 });
    db.seed("master_questions/master_question_002/answer_keys/2", { questionId: "master_question_002", version: 2, correctOptionIds: ["option_b"] });

    const records = await store.getQuestions(["master_question_002", "master_question_001", "missing_question"]);
    assert.deepEqual(records.map((record) => record?.id ?? null), ["master_question_002", "master_question_001", null]);

    const resolved = await store.getVersionsAndProtectedAnswerKeys([
      { questionId: "master_question_002", version: 2 },
      { questionId: "master_question_001", version: 1 },
    ]);
    assert.deepEqual(resolved.map((item) => item.version?.questionId ?? null), ["master_question_002", "master_question_001"]);
    assert.deepEqual(resolved.map((item) => item.answerKey?.correctOptionIds ?? null), [["option_b"], ["option_a"]]);
  });

  it("reads content, version and protected answer key from their separate paths", async () => {
    const db = seededDb();
    const store = new MasterQuestionStore(db as unknown as Firestore, () => 1_800_000_000_000);
    await store.createDraft(createInput());

    const question = await store.getQuestion("master_question_001");
    const version = await store.getVersion("master_question_001", 1);
    const key = await store.getProtectedAnswerKey("master_question_001", 1);
    assert.equal(question?.id, "master_question_001");
    assert.equal(version?.version, 1);
    assert.deepEqual(key?.correctOptionIds, ["option_a"]);
    assert.equal(await store.getProtectedAnswerKey("bad id", 1), null);
  });
});
