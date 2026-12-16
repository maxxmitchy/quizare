import assert from "node:assert/strict";
import test from "node:test";
import { QuizRegistrationService, QuizRegistrationServiceError } from "./quiz-registration.service.js";
import type { QuizRegistrationRepository, RegisterForQuizCommand } from "../repositories/quiz-registration.repository.js";

class RecordingRepository implements QuizRegistrationRepository {
  commands: RegisterForQuizCommand[] = [];
  async register(command: RegisterForQuizCommand) {
    this.commands.push(command);
    return {
      registration: {
        id: `reg_${command.quizId}_${command.userId}`, quizId: command.quizId,
        userId: command.userId, paymentStatus: "FREE_CONFIRMED", transactionId: null,
        registeredAtMs: command.nowMs ?? 1,
      },
      alreadyRegistered: false, registeredCount: 1,
    };
  }
  async listMine() { return { registrations: [], nextCursor: null }; }
}

const valid = (): RegisterForQuizCommand => ({
  quizId: "quiz_1", userId: "member_1", userName: "Member One", emailVerified: true, nowMs: 1_800_000_000_000,
});

test("registration service validates, trims and bounds authenticated registration input", async () => {
  const repository = new RecordingRepository();
  await new QuizRegistrationService(repository).register({ ...valid(), quizId: " quiz_1 ", userName: " Member One " });
  assert.equal(repository.commands[0]?.quizId, "quiz_1");
  assert.equal(repository.commands[0]?.userName, "Member One");
  await assert.rejects(() => new QuizRegistrationService(repository).register({ ...valid(), emailVerified: false }),
    (error: unknown) => error instanceof QuizRegistrationServiceError && error.code === "EMAIL_VERIFICATION_REQUIRED");
  await assert.rejects(() => new QuizRegistrationService(repository).register({ ...valid(), quizId: "../quiz" }),
    (error: unknown) => error instanceof QuizRegistrationServiceError && error.code === "INVALID_REGISTRATION");
  await assert.rejects(() => new QuizRegistrationService(repository).register({ ...valid(), inviteCode: "x\ny" }),
    (error: unknown) => error instanceof QuizRegistrationServiceError && error.code === "INVITATION_INVALID");
});

test("registration list validates bounded page sizes and opaque cursor format", async () => {
  const repository = new RecordingRepository();
  const service = new QuizRegistrationService(repository);
  await assert.rejects(() => service.listMine({ userId: "member_1", limit: 101 }),
    (error: unknown) => error instanceof QuizRegistrationServiceError && error.code === "INVALID_REGISTRATION_PAGE");
  await assert.rejects(() => service.listMine({ userId: "member_1", limit: 50, cursor: "bad/cursor" }),
    (error: unknown) => error instanceof QuizRegistrationServiceError && error.code === "INVALID_REGISTRATION_PAGE");
  const page = await service.listMine({ userId: "member_1", limit: 50 });
  assert.equal(page.nextCursor, null);
});
