import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PostgresQuizSponsorRepository, type SponsorSqlConnection, type SponsorSqlPool } from './postgres-quiz-sponsor.repository.js';

const sponsor = {
  id: 'sp_001', displayOrder: 0, name: 'Acme Health', websiteUrl: 'https://acme.example',
  logoAssetId: '11111111-1111-4111-8111-111111111111',
  logoStoragePath: 'sponsor-logos/creator_1/11111111-1111-4111-8111-111111111111',
  logoUrl: 'https://assets.example/sponsor-logos/creator_1/11111111-1111-4111-8111-111111111111', logoProvider: 'R2' as const,
};

test('PostgreSQL sponsor adapter replaces a creator-owned challenge sponsor set transactionally', async () => {
  const statements: Array<{ sql: string; values: unknown[] }> = [];
  const row = {
    id: sponsor.id, quiz_id: 'quiz_1', creator_id: 'creator_1', display_order: 0,
    name: sponsor.name, website_url: sponsor.websiteUrl, logo_asset_id: sponsor.logoAssetId,
    logo_storage_path: sponsor.logoStoragePath, logo_url: sponsor.logoUrl, logo_provider: 'R2',
    created_at_ms: 123, updated_at_ms: 123,
  };
  const connection: SponsorSqlConnection = {
    query: async <T extends Record<string, unknown>>(sql: string, values: unknown[] = []) => {
      statements.push({ sql, values });
      if (sql.includes('SELECT creator_id')) return { rows: [{ creator_id: 'creator_1' }] as unknown as T[], rowCount: 1 };
      if (sql.includes('INSERT INTO quiz_sponsors')) return { rows: [row] as unknown as T[], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    },
    release: () => { statements.push({ sql: 'RELEASE', values: [] }); },
  };
  const pool: SponsorSqlPool = { connect: async () => connection, query: async () => ({ rows: [], rowCount: 0 }) };
  const repository = new PostgresQuizSponsorRepository(pool);
  const result = await repository.replaceForQuiz('quiz_1', 'creator_1', [sponsor], 123);
  assert.equal(result.length, 1);
  assert.equal(result[0]?.quizId, 'quiz_1');
  assert.equal(result[0]?.creatorId, 'creator_1');
  assert.deepEqual(statements.map((item) => item.sql.split(' ')[0]), ['BEGIN', 'SELECT', 'DELETE', 'INSERT', 'COMMIT', 'RELEASE']);
});

test('PostgreSQL sponsor adapter rolls back on ownership mismatch and rejects unsafe records', async () => {
  const statements: string[] = [];
  const connection: SponsorSqlConnection = {
    query: async <T extends Record<string, unknown>>(sql: string) => {
      statements.push(sql);
      return sql.includes('SELECT creator_id') ? { rows: [{ creator_id: 'someone_else' }] as unknown as T[], rowCount: 1 } : { rows: [], rowCount: 0 };
    }, release: () => { statements.push('RELEASE'); },
  };
  const repository = new PostgresQuizSponsorRepository({ connect: async () => connection, query: async () => ({ rows: [], rowCount: 0 }) });
  await assert.rejects(repository.replaceForQuiz('quiz_1', 'creator_1', [sponsor]), /ownership mismatch/);
  assert.deepEqual(statements.map((sql) => sql.split(' ')[0]), ['BEGIN', 'SELECT', 'ROLLBACK', 'RELEASE']);
  await assert.rejects(repository.replaceForQuiz('quiz_1', 'creator_1', [{ ...sponsor, websiteUrl: 'http://unsafe.example' }]), /Invalid quiz sponsor/);
});
