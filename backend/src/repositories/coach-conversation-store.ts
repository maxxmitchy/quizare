import { randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import type { CoachMode, CoachContextConsent } from "../coach/coach-contract.js";

export const MAX_COACH_CONVERSATION_MESSAGES = 40;
export const MAX_COACH_CONVERSATIONS_PER_ACCOUNT = 50;
const COLLECTION = "upshift_coach_conversations";
const MODES = new Set<CoachMode>(["ask", "plan", "learn", "review"]);

export type CoachConversationMessage = {
  id: string;
  role: "user" | "coach";
  content: string;
  mode: CoachMode;
  createdAtMs: number;
  contextIncluded?: CoachContextConsent;
  contextAdvancement?: boolean;
  contextLearning?: boolean;
  contextBuild?: boolean;
};

export type CoachConversation = {
  id: string;
  title: string;
  messages: CoachConversationMessage[];
  createdAtMs: number;
  updatedAtMs: number;
  lastMode: CoachMode;
};

type StoredCoachConversation = CoachConversation & { ownerUid: string; schemaVersion: 1 };

export type CoachConversationSummary = Pick<CoachConversation, "id" | "title" | "createdAtMs" | "updatedAtMs" | "lastMode">;

export class CoachConversationStoreError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
    this.name = "CoachConversationStoreError";
  }
}

const assertOwner = (uid: string) => {
  if (typeof uid !== "string" || !uid.trim() || uid.length > 128) {
    throw new CoachConversationStoreError("A valid authenticated account is required.", "INVALID_ACTOR", 401);
  }
};
const assertId = (id: string) => {
  if (typeof id !== "string" || !/^[A-Za-z0-9_-]{10,128}$/.test(id)) {
    throw new CoachConversationStoreError("The conversation identifier is invalid.", "INVALID_CONVERSATION_ID", 400);
  }
};
const publicConversation = (stored: StoredCoachConversation): CoachConversation => {
  const { ownerUid: _ownerUid, schemaVersion: _schemaVersion, ...conversation } = stored;
  return conversation;
};
const validConsent = (value: CoachContextConsent) =>
  value && typeof value.advancement === "boolean" && typeof value.learning === "boolean" && typeof value.build === "boolean";

export class CoachConversationStore {
  constructor(private readonly db: Firestore, private readonly now: () => number = Date.now) {}

  async create(ownerUid: string, titleInput = "New conversation"): Promise<CoachConversation> {
    assertOwner(ownerUid);
    const title = typeof titleInput === "string" ? titleInput.trim().slice(0, 80) : "";
    if (!title) throw new CoachConversationStoreError("A conversation title is required.", "INVALID_CONVERSATION_TITLE", 400);
    const id = randomUUID();
    const now = this.now();
    const conversation: StoredCoachConversation = {
      id, ownerUid, schemaVersion: 1, title, messages: [],
      createdAtMs: now, updatedAtMs: now, lastMode: "ask",
    };
    const ref = this.db.collection(COLLECTION).doc(id);
    await this.db.runTransaction(async (tx) => {
      const existing = await tx.get(this.db.collection(COLLECTION).where("ownerUid", "==", ownerUid).limit(MAX_COACH_CONVERSATIONS_PER_ACCOUNT));
      if (existing.size >= MAX_COACH_CONVERSATIONS_PER_ACCOUNT) {
        throw new CoachConversationStoreError("You have reached the saved Coach conversation limit. Delete an older conversation before starting another.", "COACH_CONVERSATION_LIMIT_EXCEEDED", 409);
      }
      tx.create(ref, conversation);
    });
    return publicConversation(conversation);
  }

  async list(ownerUid: string): Promise<CoachConversationSummary[]> {
    assertOwner(ownerUid);
    const snapshot = await this.db.collection(COLLECTION).where("ownerUid", "==", ownerUid).limit(51).get();
    if (snapshot.size > 50) {
      throw new CoachConversationStoreError("Your Coach conversation history exceeds its safe live-read limit.", "COACH_CONVERSATION_LIMIT_EXCEEDED", 409);
    }
    return snapshot.docs
      .map((doc) => doc.data() as StoredCoachConversation)
      .filter((item) => item.ownerUid === ownerUid)
      .map((item) => ({
        id: item.id, title: item.title, createdAtMs: item.createdAtMs,
        updatedAtMs: item.updatedAtMs, lastMode: item.lastMode,
      }))
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  }

  async get(ownerUid: string, id: string): Promise<CoachConversation> {
    assertOwner(ownerUid);
    assertId(id);
    const snapshot = await this.db.collection(COLLECTION).doc(id).get();
    if (!snapshot.exists || snapshot.data()?.ownerUid !== ownerUid) {
      throw new CoachConversationStoreError("Conversation not found.", "COACH_CONVERSATION_NOT_FOUND", 404);
    }
    return publicConversation(snapshot.data() as StoredCoachConversation);
  }

  async appendTurn(
    ownerUid: string,
    id: string,
    expectedUpdatedAtMs: number,
    input: { message: string; reply: string; mode: CoachMode; context: CoachContextConsent },
  ): Promise<CoachConversation> {
    assertOwner(ownerUid);
    assertId(id);
    if (!Number.isSafeInteger(expectedUpdatedAtMs) || expectedUpdatedAtMs < 0
      || typeof input.message !== "string" || !input.message.trim() || input.message.length > 4_000
      || typeof input.reply !== "string" || !input.reply.trim() || input.reply.length > 12_000
      || !MODES.has(input.mode) || !validConsent(input.context)) {
      throw new CoachConversationStoreError("The Coach turn is invalid.", "INVALID_COACH_TURN", 400);
    }
    const ref = this.db.collection(COLLECTION).doc(id);
    const now = this.now();
    return this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists || snapshot.data()?.ownerUid !== ownerUid) {
        throw new CoachConversationStoreError("Conversation not found.", "COACH_CONVERSATION_NOT_FOUND", 404);
      }
      const current = snapshot.data() as StoredCoachConversation;
      if (current.updatedAtMs !== expectedUpdatedAtMs) {
        throw new CoachConversationStoreError("This conversation changed in another session. Reload it before sending another message.", "COACH_CONVERSATION_CONFLICT", 409);
      }
      if (!Array.isArray(current.messages) || current.messages.length + 2 > MAX_COACH_CONVERSATION_MESSAGES) {
        throw new CoachConversationStoreError("This conversation has reached its message limit. Start a new conversation to continue.", "COACH_CONVERSATION_FULL", 409);
      }
      const userMessage: CoachConversationMessage = {
        id: randomUUID(), role: "user", content: input.message.trim(), mode: input.mode,
        createdAtMs: now, contextIncluded: { ...input.context },
        contextAdvancement: input.context.advancement,
        contextLearning: input.context.learning,
        contextBuild: input.context.build,
      };
      const coachMessage: CoachConversationMessage = {
        id: randomUUID(), role: "coach", content: input.reply.trim(), mode: input.mode,
        createdAtMs: now,
      };
      const updatedAtMs = Math.max(now, current.updatedAtMs + 1);
      const updated: StoredCoachConversation = {
        ...current,
        title: current.title === "New conversation" ? input.message.trim().slice(0, 80) : current.title,
        messages: [...current.messages, userMessage, coachMessage],
        lastMode: input.mode,
        updatedAtMs,
      };
      tx.set(ref, updated);
      return publicConversation(updated);
    });
  }

  async delete(ownerUid: string, id: string): Promise<void> {
    assertOwner(ownerUid);
    assertId(id);
    const ref = this.db.collection(COLLECTION).doc(id);
    await this.db.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      if (!snapshot.exists || snapshot.data()?.ownerUid !== ownerUid) {
        throw new CoachConversationStoreError("Conversation not found.", "COACH_CONVERSATION_NOT_FOUND", 404);
      }
      tx.delete(ref);
    });
  }
}
