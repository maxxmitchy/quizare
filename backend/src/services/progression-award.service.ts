import {
  calculateProgressionLevel,
  progressionAwardId,
  type ProgressionEvent,
} from "../domain/progression.js";
import type {
  ProgressionAwardRepository,
  ProgressionAwardRuleset,
} from "../repositories/progression-award.repository.js";

export type ProcessProgressionEntryInput = {
  uid: string;
  quizId: string;
  rank: number;
  processingDayUtc: string;
  ruleset: ProgressionAwardRuleset;
};

export class ProgressionAwardService {
  constructor(private readonly repository: ProgressionAwardRepository) {}

  async processEntry(input: ProcessProgressionEntryInput): Promise<boolean> {
    const { uid, quizId, processingDayUtc, ruleset } = input;
    const events: ProgressionEvent[] = [
      "QUIZ_COMPLETED",
      ...(input.rank === 1 ? ["QUIZ_WON" as const] : []),
    ];
    const awardIds = events.map((event) => progressionAwardId(quizId, uid, ruleset.version, event));
    const processedId = `quiz_${quizId}_${uid}`;

    return this.repository.runInTransaction(async (transaction) => {
      const [accountRecord, processed, dailyRecord, existingAwards] = await Promise.all([
        transaction.getAccount(uid),
        transaction.hasProcessedEvent(processedId),
        transaction.getDailyTotal(uid, processingDayUtc),
        transaction.hasLedgerEntries(awardIds),
      ]);
      if (processed) return false;

      const current = accountRecord ?? { uid, totalPoints: 0, quizzesCompleted: 0, quizzesWon: 0 };
      const nextCompleted = current.quizzesCompleted + 1;
      const nextWon = current.quizzesWon + (input.rank === 1 ? 1 : 0);
      let totalPoints = current.totalPoints;
      const dailyBefore = dailyRecord?.pointsAwarded ?? 0;
      let dailyRemaining = Math.max(0, ruleset.caps.dailyPoints - dailyBefore);
      let quizRemaining = Math.max(0, ruleset.caps.perQuizPoints);

      const awards = events.map((event, index) => {
        const requested = ruleset.pointsByEvent[event] ?? 0;
        const granted = Math.min(requested, quizRemaining, dailyRemaining);
        quizRemaining -= granted;
        dailyRemaining -= granted;
        return { event, points: granted, exists: existingAwards[index] === true, id: awardIds[index]! };
      });

      for (const award of awards) {
        if (award.points <= 0 || award.exists) continue;
        totalPoints += award.points;
        await transaction.createLedgerEntry(award.id, {
          uid,
          pointsDelta: award.points,
          event: award.event,
          sourceId: quizId,
          idempotencyKey: award.id,
          ruleVersion: ruleset.version,
        });
      }

      if (!Number.isSafeInteger(totalPoints) || totalPoints < 0) {
        throw new Error("Progression balance is invalid.");
      }

      const level = calculateProgressionLevel(totalPoints, ruleset.levels);
      const milestoneIds = ruleset.milestones.map((item) => item.id);
      const existingMilestones = await transaction.hasMilestones(uid, milestoneIds);
      for (let index = 0; index < ruleset.milestones.length; index += 1) {
        const definition = ruleset.milestones[index]!;
        const count = definition.event === "QUIZZES_WON" ? nextWon : nextCompleted;
        if (count < definition.threshold || existingMilestones[index]) continue;
        await transaction.createMilestone(uid, definition.id, {
          uid,
          milestoneId: definition.id,
          title: definition.title,
          description: definition.description,
          threshold: definition.threshold,
          event: definition.event,
          earnedFromQuizId: quizId,
          rulesetVersion: ruleset.version,
        });
      }

      const pointsGranted = awards.reduce((sum, item) => sum + (item.exists ? 0 : item.points), 0);
      await transaction.saveAccount({
        uid,
        totalPoints,
        quizzesCompleted: nextCompleted,
        quizzesWon: nextWon,
        level: level ? { level: level.level, title: level.title } : null,
      });
      if (pointsGranted > 0) {
        await transaction.saveDailyTotal(uid, processingDayUtc, dailyBefore + pointsGranted);
      }
      await transaction.createProcessedEvent(processedId, {
        uid,
        quizId,
        rulesetVersion: ruleset.version,
        processingDayUtc,
      });
      return true;
    });
  }
}
