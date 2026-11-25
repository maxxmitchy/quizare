import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Firestore } from "firebase-admin/firestore";
import type { QuestionTaxonomyNode } from "../domain/master-question.js";
import { QuestionTaxonomyStore, QuestionTaxonomyStoreError } from "./question-taxonomy-store.js";

type Stored = Record<string, unknown>;
class FakeRef {
  constructor(private readonly db: FakeFirestore, readonly path: string) {}
  get id() { return this.path.split("/").at(-1)!; }
  async get() { return this.db.snapshot(this.path); }
}
class FakeCollection {
  constructor(private readonly db: FakeFirestore, private readonly path: string) {}
  doc(id: string) { return new FakeRef(this.db, this.path + "/" + id); }
  async get() {
    const prefix = this.path + "/";
    const docs = [...this.db.documents.entries()]
      .filter(([path]) => path.startsWith(prefix) && !path.slice(prefix.length).includes("/"))
      .map(([path, value]) => ({ id: path.slice(prefix.length), data: () => structuredClone(value) }));
    return { docs };
  }
}
class FakeSnapshot {
  constructor(private readonly value: Stored | undefined) {}
  get exists() { return this.value !== undefined; }
  data() { return this.value === undefined ? undefined : structuredClone(this.value); }
}
class FakeTransaction {
  readonly writes: Array<{ path: string; value: Stored; mode: "create" | "update" }> = [];
  constructor(private readonly db: FakeFirestore) {}
  async get(ref: FakeRef) { return this.db.snapshot(ref.path); }
  create(ref: FakeRef, value: Stored) { this.writes.push({ path: ref.path, value: structuredClone(value), mode: "create" }); }
  update(ref: FakeRef, value: Stored) { this.writes.push({ path: ref.path, value: structuredClone(value), mode: "update" }); }
}
class FakeFirestore {
  readonly documents = new Map<string, Stored>();
  collection(name: string) { return new FakeCollection(this, name); }
  snapshot(path: string) { return new FakeSnapshot(this.documents.get(path)); }
  async runTransaction<T>(work: (transaction: FakeTransaction) => Promise<T>): Promise<T> {
    const tx = new FakeTransaction(this);
    const result = await work(tx);
    for (const write of tx.writes) {
      if (write.mode === "create" && this.documents.has(write.path)) throw new Error("ALREADY_EXISTS");
      if (write.mode === "update" && !this.documents.has(write.path)) throw new Error("NOT_FOUND");
    }
    for (const write of tx.writes) {
      if (write.mode === "update") this.documents.set(write.path, { ...this.documents.get(write.path), ...write.value });
      else this.documents.set(write.path, write.value);
    }
    return result;
  }
}
const node = (id: string, level: QuestionTaxonomyNode["level"], parentId: string | null, now = 100) => ({
  id, name: id, slug: id.replaceAll("_", "-"), level, parentId, active: true,
  sortOrder: 0, createdAtMs: now, updatedAtMs: now,
});
const seeded = () => {
  const db = new FakeFirestore();
  db.documents.set("question_taxonomy/pharmacy", node("pharmacy", "SUBJECT", null));
  return db;
};

describe("trusted question taxonomy store", () => {
  it("creates a root subject with server timestamps", async () => {
    const db = new FakeFirestore();
    const store = new QuestionTaxonomyStore(db as unknown as Firestore, () => 100);
    const created = await store.createNode({ actorId: "admin_user", node: node("pharmacy", "SUBJECT", null) });
    assert.equal(created.id, "pharmacy");
    assert.equal(db.documents.has("question_taxonomy/pharmacy"), true);
  });

  it("creates a topic only under an active subject", async () => {
    const db = seeded();
    const store = new QuestionTaxonomyStore(db as unknown as Firestore, () => 100);
    await store.createNode({ actorId: "admin_user", node: node("pharmacology", "TOPIC", "pharmacy") });
    assert.equal(db.documents.has("question_taxonomy/pharmacology"), true);
  });

  it("rejects a missing parent without writing", async () => {
    const db = new FakeFirestore();
    const store = new QuestionTaxonomyStore(db as unknown as Firestore, () => 100);
    await assert.rejects(
      store.createNode({ actorId: "admin_user", node: node("pharmacology", "TOPIC", "missing") }),
      (error: unknown) => error instanceof QuestionTaxonomyStoreError && error.code === "TAXONOMY_PARENT_NOT_FOUND",
    );
    assert.equal(db.documents.size, 0);
  });

  it("rejects a parent at the wrong level", async () => {
    const db = seeded();
    const store = new QuestionTaxonomyStore(db as unknown as Firestore, () => 100);
    await assert.rejects(
      store.createNode({ actorId: "admin_user", node: node("subtopic", "SUBTOPIC", "pharmacy") }),
      (error: unknown) => error instanceof QuestionTaxonomyStoreError && error.code === "TAXONOMY_HIERARCHY_MISMATCH",
    );
  });

  it("rejects inactive parents", async () => {
    const db = seeded();
    db.documents.set("question_taxonomy/pharmacy", { ...node("pharmacy", "SUBJECT", null), active: false });
    const store = new QuestionTaxonomyStore(db as unknown as Firestore, () => 100);
    await assert.rejects(
      store.createNode({ actorId: "admin_user", node: node("pharmacology", "TOPIC", "pharmacy") }),
      (error: unknown) => error instanceof QuestionTaxonomyStoreError && error.code === "TAXONOMY_HIERARCHY_MISMATCH",
    );
  });

  it("rejects duplicate stable IDs without overwriting", async () => {
    const db = seeded();
    const store = new QuestionTaxonomyStore(db as unknown as Firestore, () => 100);
    await assert.rejects(
      store.createNode({ actorId: "admin_user", node: node("pharmacy", "SUBJECT", null) }),
      (error: unknown) => error instanceof QuestionTaxonomyStoreError && error.code === "TAXONOMY_ID_CONFLICT",
    );
    assert.equal(db.documents.get("question_taxonomy/pharmacy")?.name, "pharmacy");
  });

  it("lists active nodes in deterministic hierarchy order and can include inactive nodes", async () => {
    const db = seeded();
    db.documents.set("question_taxonomy/inactive", { ...node("inactive", "SUBJECT", null), active: false });
    db.documents.set("question_taxonomy/pharmacology", node("pharmacology", "TOPIC", "pharmacy"));
    const store = new QuestionTaxonomyStore(db as unknown as Firestore);
    assert.deepEqual((await store.listNodes()).map((entry) => entry.id), ["pharmacy", "pharmacology"]);
    assert.equal((await store.listNodes({ includeInactive: true })).length, 3);
  });

  it("updates editable metadata without allowing stable identity or hierarchy changes", async () => {
    const db = seeded();
    const store = new QuestionTaxonomyStore(db as unknown as Firestore, () => 200);
    const updated = await store.updateNode({
      id: "pharmacy", actorId: "admin_user", changes: { name: "Pharmacy Practice", description: "Clinical pharmacy topics", sortOrder: 2 },
    });
    assert.equal(updated.name, "Pharmacy Practice");
    assert.equal(updated.parentId, null);
    assert.equal(updated.slug, "pharmacy");
    assert.equal(updated.updatedAtMs, 200);
  });

  it("rejects unknown update fields and invalid timestamps", async () => {
    const db = seeded();
    const store = new QuestionTaxonomyStore(db as unknown as Firestore, () => 50);
    await assert.rejects(
      store.updateNode({ id: "pharmacy", actorId: "admin_user", changes: { slug: "new-slug" } as never }),
      (error: unknown) => error instanceof QuestionTaxonomyStoreError && error.code === "INVALID_TAXONOMY_UPDATE",
    );
    await assert.rejects(
      store.updateNode({ id: "pharmacy", actorId: "admin_user", changes: { name: "Renamed" } }),
      (error: unknown) => error instanceof QuestionTaxonomyStoreError && error.code === "INVALID_TIMESTAMP",
    );
  });

  it("rejects invalid actors and client-controlled creation timestamps", async () => {
    const db = new FakeFirestore();
    const store = new QuestionTaxonomyStore(db as unknown as Firestore, () => 100);
    await assert.rejects(
      store.createNode({ actorId: "x", node: node("pharmacy", "SUBJECT", null) }),
      (error: unknown) => error instanceof QuestionTaxonomyStoreError && error.code === "INVALID_ACTOR",
    );
    await assert.rejects(
      store.createNode({ actorId: "admin_user", node: node("pharmacy", "SUBJECT", null, 99) }),
      (error: unknown) => error instanceof QuestionTaxonomyStoreError && error.code === "CLIENT_TIMESTAMP_FORBIDDEN",
    );
  });
});
