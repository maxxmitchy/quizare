import type { QuizSponsorRecord, QuizSponsorRepository } from './quiz-sponsor.repository.js';

export interface SponsorSqlResult<Row extends Record<string, unknown> = Record<string, unknown>> { rows: Row[]; rowCount: number | null; }
export interface SponsorSqlConnection {
  query<Row extends Record<string, unknown> = Record<string, unknown>>(sql: string, values?: unknown[]): Promise<SponsorSqlResult<Row>>;
  release(): void;
}
export interface SponsorSqlPool {
  connect(): Promise<SponsorSqlConnection>;
  query<Row extends Record<string, unknown> = Record<string, unknown>>(sql: string, values?: unknown[]): Promise<SponsorSqlResult<Row>>;
}

type SponsorRow = Record<string, unknown> & {
  id: string; quiz_id: string; creator_id: string; display_order: number | string;
  name: string; website_url: string; logo_asset_id: string; logo_storage_path: string;
  logo_url: string; logo_provider: 'R2'; created_at_ms: number | string; updated_at_ms: number | string;
};
const columns = 'id, quiz_id, creator_id, display_order, name, website_url, logo_asset_id, logo_storage_path, logo_url, logo_provider, created_at_ms, updated_at_ms';
const map = (row: SponsorRow): QuizSponsorRecord => ({
  id: row.id, quizId: row.quiz_id, creatorId: row.creator_id, displayOrder: Number(row.display_order),
  name: row.name, websiteUrl: row.website_url, logoAssetId: row.logo_asset_id,
  logoStoragePath: row.logo_storage_path, logoUrl: row.logo_url, logoProvider: row.logo_provider,
  createdAtMs: Number(row.created_at_ms), updatedAtMs: Number(row.updated_at_ms),
});

/** Optional adapter only. The production request path continues to write Firestore. */
export class PostgresQuizSponsorRepository implements QuizSponsorRepository {
  constructor(private readonly pool: SponsorSqlPool) {}

  async listByQuiz(quizId: string): Promise<QuizSponsorRecord[]> {
    const result = await this.pool.query<SponsorRow>(`SELECT ${columns} FROM quiz_sponsors WHERE quiz_id = $1 ORDER BY display_order ASC`, [quizId]);
    return result.rows.map(map);
  }

  async replaceForQuiz(quizId: string, creatorId: string, sponsors: Omit<QuizSponsorRecord, 'quizId' | 'creatorId' | 'createdAtMs' | 'updatedAtMs'>[], nowMs = Date.now()): Promise<QuizSponsorRecord[]> {
    if (!quizId.trim() || !creatorId.trim() || sponsors.length > 10) throw new Error('Invalid quiz sponsor replacement.');
    const ids = new Set<string>();
    for (const sponsor of sponsors) {
      let url: URL | null = null; try { url = new URL(sponsor.websiteUrl); } catch { /* invalid */ }
      if (!/^[A-Za-z0-9_-]{1,80}$/.test(sponsor.id) || ids.has(sponsor.id) || sponsor.name.trim().length < 2 || sponsor.name.length > 80 || !url || url.protocol !== 'https:' || url.username || url.password || !/^[a-f0-9-]{36}$/i.test(sponsor.logoAssetId) || !/^sponsor-logos\/[A-Za-z0-9_-]{1,128}\/[a-f0-9-]{36}$/i.test(sponsor.logoStoragePath) || !/^https:\/\//i.test(sponsor.logoUrl) || sponsor.logoProvider !== 'R2') throw new Error('Invalid quiz sponsor record.');
      ids.add(sponsor.id);
    }
    const connection = await this.pool.connect();
    try {
      await connection.query('BEGIN');
      const quiz = await connection.query<{ creator_id: string } & Record<string, unknown>>('SELECT creator_id FROM quizzes WHERE id = $1 FOR UPDATE', [quizId]);
      if (!quiz.rows[0] || quiz.rows[0].creator_id !== creatorId) throw new Error('Quiz sponsor ownership mismatch.');
      await connection.query('DELETE FROM quiz_sponsors WHERE quiz_id = $1', [quizId]);
      const inserted: QuizSponsorRecord[] = [];
      for (const [displayOrder, sponsor] of sponsors.entries()) {
        const result = await connection.query<SponsorRow>(
          `INSERT INTO quiz_sponsors (${columns}) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11) RETURNING ${columns}`,
          [sponsor.id, quizId, creatorId, displayOrder, sponsor.name.trim(), sponsor.websiteUrl, sponsor.logoAssetId, sponsor.logoStoragePath, sponsor.logoUrl, 'R2', nowMs],
        );
        if (!result.rows[0]) throw new Error('PostgreSQL did not return the inserted sponsor.');
        inserted.push(map(result.rows[0]));
      }
      await connection.query('COMMIT');
      return inserted;
    } catch (error) {
      try { await connection.query('ROLLBACK'); } catch { /* preserve original error */ }
      throw error;
    } finally { connection.release(); }
  }
}
