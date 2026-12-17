export type AttemptStartInput = {
  attemptId: string;
  quizId: string;
  userId: string;
  isAdminPreview: boolean;
  questionOrder: string[];
  startedAtMs: number;
  quizDurationSeconds: number;
  quizEndsAtMs: number;
  actorName: string;
};

export interface AttemptStartRepository {
  /**
   * Atomically creates an attempt only when no attempt with this identity exists.
   * Returns false when a concurrent request already created it.
   */
  createIfAbsent(input: AttemptStartInput): Promise<boolean>;
}
