import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import type { ProgressionAwardRepository, ProgressionAwardTransaction } from "./progression-award.repository.js";

export class FirestoreProgressionAwardRepository implements ProgressionAwardRepository {
  constructor(private readonly db: Firestore) {}

  runInTransaction<T>(work: (transaction: ProgressionAwardTransaction) => Promise<T>): Promise<T> {
    return this.db.runTransaction(async (firestoreTransaction: Transaction) => {
      const transaction: ProgressionAwardTransaction = {
        getAccount: async (uid) => {
          const snapshot = await firestoreTransaction.get(this.db.collection("progression_accounts").doc(uid));
          if (!snapshot.exists) return null;
          const data = snapshot.data()!;
          return {
            uid,
            totalPoints: Number(data.totalPoints ?? 0),
            quizzesCompleted: Number(data.quizzesCompleted ?? 0),
            quizzesWon: Number(data.quizzesWon ?? 0),
          };
        },
        getDailyTotal: async (uid, dayUtc) => {
          const snapshot = await firestoreTransaction.get(this.db.collection("progression_daily_totals").doc(`${uid}_${dayUtc}`));
          return snapshot.exists ? { pointsAwarded: Number(snapshot.data()?.pointsAwarded ?? 0) } : null;
        },
        hasProcessedEvent: async (eventId) =>
          (await firestoreTransaction.get(this.db.collection("progression_processed_events").doc(eventId))).exists,
        hasLedgerEntries: async (entryIds) => {
          const snapshots = await Promise.all(entryIds.map((id) =>
            firestoreTransaction.get(this.db.collection("progression_ledger").doc(id))));
          return snapshots.map((snapshot) => snapshot.exists);
        },
        hasMilestones: async (uid, milestoneIds) => {
          const snapshots = await Promise.all(milestoneIds.map((id) =>
            firestoreTransaction.get(this.db.collection("progression_milestones").doc(`${uid}_${id}`))));
          return snapshots.map((snapshot) => snapshot.exists);
        },
        createLedgerEntry: async (entryId, record) => {
          firestoreTransaction.create(this.db.collection("progression_ledger").doc(entryId), {
            ...record, createdAt: FieldValue.serverTimestamp(),
          });
        },
        saveAccount: async (account) => {
          firestoreTransaction.set(this.db.collection("progression_accounts").doc(account.uid), {
            ...account, updatedAt: FieldValue.serverTimestamp(),
          }, { merge: true });
        },
        saveDailyTotal: async (uid, dayUtc, pointsAwarded) => {
          firestoreTransaction.set(this.db.collection("progression_daily_totals").doc(`${uid}_${dayUtc}`), {
            uid, dayUtc, pointsAwarded, updatedAt: FieldValue.serverTimestamp(),
          }, { merge: true });
        },
        createProcessedEvent: async (eventId, record) => {
          firestoreTransaction.create(this.db.collection("progression_processed_events").doc(eventId), {
            ...record, processedAt: FieldValue.serverTimestamp(),
          });
        },
        createMilestone: async (uid, milestoneId, record) => {
          firestoreTransaction.create(this.db.collection("progression_milestones").doc(`${uid}_${milestoneId}`), {
            ...record, earnedAt: FieldValue.serverTimestamp(), status: "EARNED",
          });
        },
      };
      return work(transaction);
    });
  }
}
