export interface QuizSponsorRecord {
  id: string;
  quizId: string;
  creatorId: string;
  displayOrder: number;
  name: string;
  websiteUrl: string;
  logoAssetId: string;
  logoStoragePath: string;
  logoUrl: string;
  logoProvider: 'R2';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface QuizSponsorRepository {
  listByQuiz(quizId: string): Promise<QuizSponsorRecord[]>;
  replaceForQuiz(quizId: string, creatorId: string, sponsors: Omit<QuizSponsorRecord, 'quizId' | 'creatorId' | 'createdAtMs' | 'updatedAtMs'>[], nowMs?: number): Promise<QuizSponsorRecord[]>;
}

export function isQuizSponsorRepository(value: unknown): value is QuizSponsorRepository {
  return typeof value === 'object' && value !== null &&
    'listByQuiz' in value && typeof value.listByQuiz === 'function' &&
    'replaceForQuiz' in value && typeof value.replaceForQuiz === 'function';
}
