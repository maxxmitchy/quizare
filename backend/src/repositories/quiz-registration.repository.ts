export type QuizRegistrationPaymentStatus = "FREE_CONFIRMED" | "VERIFIED_PAID" | "PENDING" | "PAYMENT_FAILED" | "REFUNDED" | "CANCELLED" | string;

export type QuizRegistrationRecord = {
  id: string;
  quizId: string;
  userId: string;
  paymentStatus: QuizRegistrationPaymentStatus;
  transactionId: string | null;
  registeredAtMs: number;
  userName?: string;
};

export type RegisterForQuizCommand = {
  quizId: string;
  userId: string;
  userName: string;
  /** Must be derived from the verified Firebase identity, never request payload. */
  emailVerified: boolean;
  inviteCode?: string;
  nowMs?: number;
};

export type RegisterForQuizOutcome = {
  registration: QuizRegistrationRecord;
  alreadyRegistered: boolean;
  registeredCount: number;
};

export type ListRegistrationsQuery = {
  userId: string;
  limit: number;
  cursor?: string;
};

export type RegistrationPage = {
  registrations: QuizRegistrationRecord[];
  nextCursor: string | null;
};

export interface QuizRegistrationRepository {
  register(command: RegisterForQuizCommand): Promise<RegisterForQuizOutcome>;
  listMine(query: ListRegistrationsQuery): Promise<RegistrationPage>;
}
