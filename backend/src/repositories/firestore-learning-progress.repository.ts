import type { Firestore, Transaction } from "firebase-admin/firestore";
import type { LearningProgressRecord } from "../domain/learning.js";
import type { LearningProgressRepository, LearningProgressTransaction } from "./learning-progress.repository.js";

const COLLECTION = "upshift_learning_progress";
const documentId = (uid: string, lessonId: string) => `${uid}_${lessonId}`;

export class FirestoreLearningProgressRepository implements LearningProgressRepository {
  constructor(private readonly db: Firestore) {}

  async listByUid(uid: string): Promise<unknown[]> {
    const snapshot = await this.db.collection(COLLECTION).where("uid", "==", uid).limit(100).get();
    return snapshot.docs.map((doc) => doc.data());
  }

  runInTransaction<T>(work: (transaction: LearningProgressTransaction) => Promise<T>): Promise<T> {
    return this.db.runTransaction(async (firestoreTransaction: Transaction) => {
      const transaction: LearningProgressTransaction = {
        get: async (uid, lessonId) => {
          const snapshot = await firestoreTransaction.get(
            this.db.collection(COLLECTION).doc(documentId(uid, lessonId)),
          );
          return snapshot.exists ? snapshot.data() as LearningProgressRecord : null;
        },
        create: async (record) => {
          firestoreTransaction.create(
            this.db.collection(COLLECTION).doc(documentId(record.uid, record.lessonId)),
            record,
          );
        },
        update: async (record) => {
          firestoreTransaction.set(
            this.db.collection(COLLECTION).doc(documentId(record.uid, record.lessonId)),
            record,
          );
        },
      };
      return work(transaction);
    });
  }
}
