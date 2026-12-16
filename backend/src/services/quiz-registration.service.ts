import { computeEnforcedRegistrationDeadline } from "../domain/quiz-lifecycle.js";
import type {
  ListRegistrationsQuery,
  QuizRegistrationRepository,
  RegisterForQuizCommand,
} from "../repositories/quiz-registration.repository.js";

export class QuizRegistrationServiceError extends Error {
  constructor(message: string, readonly code: string, readonly status: number) {
    super(message);
    this.name = "QuizRegistrationServiceError";
  }
}

export class QuizRegistrationService {
  constructor(private readonly repository: QuizRegistrationRepository) {}

  async register(command: RegisterForQuizCommand) {
    const quizId = command.quizId.trim();
    const userId = command.userId.trim();
    const userName = command.userName.trim().slice(0, 120);
    if (command.emailVerified !== true) {
      throw new QuizRegistrationServiceError("Verify your email before registering for a competition.", "EMAIL_VERIFICATION_REQUIRED", 403);
    }
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(quizId) || !/^[A-Za-z0-9_-]{1,128}$/.test(userId) || !userName) {
      throw new QuizRegistrationServiceError("A valid competition and authenticated member are required.", "INVALID_REGISTRATION", 400);
    }
    if (command.inviteCode !== undefined && (command.inviteCode.length > 128 || /[\r\n]/.test(command.inviteCode))) {
      throw new QuizRegistrationServiceError("The invitation code is invalid.", "INVITATION_INVALID", 400);
    }
    const nowMs = command.nowMs ?? Date.now();
    if (!Number.isSafeInteger(nowMs) || nowMs <= 0) {
      throw new QuizRegistrationServiceError("The registration timestamp is invalid.", "INVALID_REGISTRATION_TIME", 400);
    }
    return this.repository.register({ ...command, quizId, userId, userName, nowMs });
  }

  async listMine(query: ListRegistrationsQuery) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(query.userId)
      || !Number.isSafeInteger(query.limit) || query.limit < 1 || query.limit > 100
      || (query.cursor !== undefined && !/^[A-Za-z0-9_-]{1,128}$/.test(query.cursor))) {
      throw new QuizRegistrationServiceError("The registration page is invalid.", "INVALID_REGISTRATION_PAGE", 400);
    }
    return this.repository.listMine(query);
  }
}
