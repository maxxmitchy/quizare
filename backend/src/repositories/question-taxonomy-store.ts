import type { Firestore } from "firebase-admin/firestore";
import {
  validateQuestionTaxonomyNode,
  type QuestionTaxonomyNode,
} from "../domain/master-question.js";

export class QuestionTaxonomyStoreError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
    this.name = "QuestionTaxonomyStoreError";
  }
}

export interface CreateQuestionTaxonomyNodeInput {
  node: QuestionTaxonomyNode;
  actorId: string;
}

export interface UpdateQuestionTaxonomyNodeInput {
  id: string;
  actorId: string;
  changes: {
    name?: string;
    description?: string;
    sortOrder?: number;
    active?: boolean;
  };
}

const validActor = (value: unknown): value is string =>
  typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_-]{1,127}$/.test(value);

const expectedParentLevel = (level: QuestionTaxonomyNode["level"]) =>
  level === "TOPIC" ? "SUBJECT" : level === "SUBTOPIC" ? "TOPIC" : null;

const assertNode = (value: unknown): asserts value is QuestionTaxonomyNode => {
  const result = validateQuestionTaxonomyNode(value);
  if (!result.valid) {
    throw new QuestionTaxonomyStoreError("The taxonomy node is invalid.", "INVALID_TAXONOMY_NODE", 422);
  }
};

const compareNodes = (a: QuestionTaxonomyNode, b: QuestionTaxonomyNode) =>
  a.level.localeCompare(b.level) ||
  a.sortOrder - b.sortOrder ||
  a.name.localeCompare(b.name) ||
  a.id.localeCompare(b.id);

/**
 * Trusted Admin SDK taxonomy persistence. IDs are stable; parent relationships
 * are checked transactionally, and existing question-bank data is untouched.
 */
export class QuestionTaxonomyStore {
  constructor(
    private readonly db: Firestore,
    private readonly now: () => number = Date.now,
  ) {}

  async createNode(input: CreateQuestionTaxonomyNodeInput): Promise<QuestionTaxonomyNode> {
    if (!validActor(input.actorId)) {
      throw new QuestionTaxonomyStoreError("A valid authenticated actor is required.", "INVALID_ACTOR", 401);
    }
    assertNode(input.node);
    const node = { ...input.node };
    const timestamp = this.now();
    if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
      throw new QuestionTaxonomyStoreError("The persistence clock returned an invalid timestamp.", "INVALID_TIMESTAMP", 500);
    }
    if (node.createdAtMs !== timestamp || node.updatedAtMs !== timestamp) {
      throw new QuestionTaxonomyStoreError("New taxonomy nodes must use server-generated timestamps.", "CLIENT_TIMESTAMP_FORBIDDEN", 400);
    }

    const ref = this.db.collection("question_taxonomy").doc(node.id);
    await this.db.runTransaction(async (transaction) => {
      const existing = await transaction.get(ref);
      if (existing.exists) {
        throw new QuestionTaxonomyStoreError("A taxonomy node with this stable ID already exists.", "TAXONOMY_ID_CONFLICT", 409);
      }
      const parentLevel = expectedParentLevel(node.level);
      if (parentLevel === null) {
        if (node.parentId !== null) {
          throw new QuestionTaxonomyStoreError("Subjects must be root taxonomy nodes.", "TAXONOMY_HIERARCHY_MISMATCH", 422);
        }
      } else {
        const parentRef = this.db.collection("question_taxonomy").doc(node.parentId!);
        const parentSnapshot = await transaction.get(parentRef);
        const parent = parentSnapshot.data();
        if (!parent) {
          throw new QuestionTaxonomyStoreError("The selected parent taxonomy node does not exist.", "TAXONOMY_PARENT_NOT_FOUND", 422);
        }
        assertNode(parent);
        if (parent.level !== parentLevel || parent.active !== true) {
          throw new QuestionTaxonomyStoreError("Choose an active parent at the immediately preceding taxonomy level.", "TAXONOMY_HIERARCHY_MISMATCH", 422);
        }
      }
      transaction.create(ref, node);
    });
    return node;
  }

  async getNode(id: string): Promise<QuestionTaxonomyNode | null> {
    if (typeof id !== "string" || !/^[a-z0-9][a-z0-9_-]{1,79}$/.test(id)) return null;
    const snapshot = await this.db.collection("question_taxonomy").doc(id).get();
    if (!snapshot.exists) return null;
    const node = snapshot.data();
    assertNode(node);
    if (node.id !== id) {
      throw new QuestionTaxonomyStoreError("The taxonomy document ID does not match its stored identity.", "TAXONOMY_ID_MISMATCH", 422);
    }
    return node;
  }

  async listNodes(options: { includeInactive?: boolean } = {}): Promise<QuestionTaxonomyNode[]> {
    const snapshot = await this.db.collection("question_taxonomy").get();
    const nodes = snapshot.docs.map((document) => {
      const node = document.data();
      assertNode(node);
      if (node.id !== document.id) {
        throw new QuestionTaxonomyStoreError("A taxonomy document ID does not match its stored identity.", "TAXONOMY_ID_MISMATCH", 422);
      }
      return node;
    });
    return nodes
      .filter((node) => options.includeInactive === true || node.active)
      .sort(compareNodes);
  }

  async updateNode(input: UpdateQuestionTaxonomyNodeInput): Promise<QuestionTaxonomyNode> {
    if (!validActor(input.actorId)) {
      throw new QuestionTaxonomyStoreError("A valid authenticated actor is required.", "INVALID_ACTOR", 401);
    }
    if (typeof input.id !== "string" || !/^[a-z0-9][a-z0-9_-]{1,79}$/.test(input.id)) {
      throw new QuestionTaxonomyStoreError("A valid stable taxonomy ID is required.", "INVALID_TAXONOMY_ID", 400);
    }
    const changes = input.changes;
    if (!changes || typeof changes !== "object" || Array.isArray(changes) ||
        Object.keys(changes).length === 0 ||
        Object.keys(changes).some((key) => !["name", "description", "sortOrder", "active"].includes(key))) {
      throw new QuestionTaxonomyStoreError("Provide supported taxonomy metadata changes.", "INVALID_TAXONOMY_UPDATE", 400);
    }
    if (changes.name !== undefined && (typeof changes.name !== "string" || !changes.name.trim() || changes.name.trim().length > 100)) {
      throw new QuestionTaxonomyStoreError("Taxonomy names must contain 1–100 characters.", "INVALID_TAXONOMY_UPDATE", 400);
    }
    if (changes.description !== undefined && (typeof changes.description !== "string" || changes.description.trim().length > 500)) {
      throw new QuestionTaxonomyStoreError("Taxonomy descriptions may contain up to 500 characters.", "INVALID_TAXONOMY_UPDATE", 400);
    }
    if (changes.sortOrder !== undefined && (!Number.isSafeInteger(changes.sortOrder) || changes.sortOrder < 0)) {
      throw new QuestionTaxonomyStoreError("Sort order must be a non-negative integer.", "INVALID_TAXONOMY_UPDATE", 400);
    }
    if (changes.active !== undefined && typeof changes.active !== "boolean") {
      throw new QuestionTaxonomyStoreError("Active state must be a boolean.", "INVALID_TAXONOMY_UPDATE", 400);
    }

    const ref = this.db.collection("question_taxonomy").doc(input.id);
    let updated!: QuestionTaxonomyNode;
    await this.db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(ref);
      const current = snapshot.data();
      if (!current) {
        throw new QuestionTaxonomyStoreError("The taxonomy node does not exist.", "TAXONOMY_NOT_FOUND", 404);
      }
      assertNode(current);
      if (current.id !== input.id) {
        throw new QuestionTaxonomyStoreError("The taxonomy document ID does not match its stored identity.", "TAXONOMY_ID_MISMATCH", 422);
      }
      updated = {
        ...current,
        ...(changes.name !== undefined ? { name: changes.name.trim() } : {}),
        ...(changes.description !== undefined ? { description: changes.description.trim() } : {}),
        ...(changes.sortOrder !== undefined ? { sortOrder: changes.sortOrder } : {}),
        ...(changes.active !== undefined ? { active: changes.active } : {}),
        updatedAtMs: this.now(),
      };
      if (!Number.isSafeInteger(updated.updatedAtMs) || updated.updatedAtMs < current.updatedAtMs) {
        throw new QuestionTaxonomyStoreError("The persistence clock returned an invalid timestamp.", "INVALID_TIMESTAMP", 500);
      }
      assertNode(updated);
      transaction.update(ref, updated);
    });
    return updated;
  }
}
