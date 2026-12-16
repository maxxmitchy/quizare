export function canParticipantViewResult(quizStatus: unknown, resultFinalized: unknown): boolean {
  return quizStatus === "RESULTS_FINALIZED" && resultFinalized === true;
}
