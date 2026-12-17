import { afterEach, describe, expect, it, vi } from 'vitest';

const mockGetIdToken = vi.fn(async () => 'mock-firebase-id-token');

vi.mock('./firebase', () => ({
  quizareApiBaseUrl: '',
  auth: {
    currentUser: {
      uid: 'user-1',
      getIdToken: mockGetIdToken,
    },
  },
}));

describe('quizareApi same-origin transport', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('treats the trusted API as available via same-origin routes without VITE_QUIZARE_API_URL', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ uid: 'user-1', displayName: 'Ada', handle: 'ada', bio: '', email: 'ada@example.com', emailVerified: true, roles: ['PARTICIPANT'], quizzesPlayed: 0, quizzesWon: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    const { isTrustedApiConfigured, fetchMyProfile } = await import('./quizareApi');
    expect(isTrustedApiConfigured).toBe(true);

    const profile = await fetchMyProfile();
    expect(profile.uid).toBe('user-1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(calledUrl).toBe('/v1/me/profile');
    expect((calledInit.headers as Record<string, string>).Authorization).toBe('Bearer mock-firebase-id-token');
  });
});

describe('quizareApi question-set editing transport', () => {
  const question = {
    id: 'question-1',
    quizId: 'quiz/one',
    prompt: 'Which option is correct?',
    options: ['A', 'B', 'C', 'D'],
    difficulty: 'INTERMEDIATE' as const,
    orderIndex: 0,
    categoryTag: 'General',
    includeInPool: true,
  };
  const answerKey = {
    questionId: 'question-1',
    quizId: 'quiz/one',
    correctOptionIndex: 1,
    explanation: 'Option B is correct.',
    sourceReference: 'QA reference',
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('fetches one quiz question set from its scoped endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      quiz: { id: 'quiz/one', creatorId: 'user-1', status: 'REGISTRATION_OPEN', questionSetRevision: 4 },
      questions: [question],
      answerKeys: [answerKey],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    const { fetchQuizQuestionSet } = await import('./quizareApi');
    const result = await fetchQuizQuestionSet('quiz/one');

    expect(result.quiz.creatorId).toBe('user-1');
    expect(result.questions).toEqual([question]);
    expect(result.answerKeys).toEqual([answerKey]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/v1/quizzes/quiz%2Fone');
  });

  it('sends the expected revision and protected answer data to the encoded quiz endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      message: 'Quiz question set updated.',
      questionCount: 1,
      questionSetRevision: 3,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    const { updateQuizQuestionSet } = await import('./quizareApi');
    const result = await updateQuizQuestionSet({
      quizId: 'quiz/one',
      questions: [question],
      answerKeys: [answerKey],
      expectedRevision: 2,
      questionTimerSeconds: 15,
    });

    expect(result.questionSetRevision).toBe(3);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/v1/quizzes/quiz%2Fone/questions');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(String(init.body))).toEqual({
      expectedRevision: 2,
      questionTimerSeconds: 15,
      questions: [{
        ...question,
        correctOptionIndex: 1,
        explanation: 'Option B is correct.',
        sourceReference: 'QA reference',
      }],
    });
  });

  it('sends only changed question documents and timer fields to the targeted update endpoint', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      message: 'Question changes saved.', questionCount: 50, questionSetRevision: 5,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    const { updateQuizQuestionChanges } = await import('./quizareApi');
    const result = await updateQuizQuestionChanges({
      quizId: 'quiz/one', expectedRevision: 4, questionChanges: [{ question, answerKey }], questionTimerSeconds: 20,
    });
    expect(result.questionSetRevision).toBe(5);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/v1/quizzes/quiz%2Fone/question-changes');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(String(init.body))).toEqual({
      expectedRevision: 4,
      questionChanges: [{ question, answerKey: {
        questionId: 'question-1', correctOptionIndex: 1,
        explanation: 'Option B is correct.', sourceReference: 'QA reference',
      } }],
      questionTimerSeconds: 20,
    });
  });

  it('sends a competition timer-only change without question content', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      message: 'Question changes saved.', questionCount: 50, questionSetRevision: 6,
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);
    const { updateQuizQuestionChanges } = await import('./quizareApi');
    await updateQuizQuestionChanges({
      quizId: 'quiz-one', expectedRevision: 5, questionChanges: [], questionTimerSeconds: 25,
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/v1/quizzes/quiz-one/question-changes');
    expect(JSON.parse(String(init.body))).toEqual({
      expectedRevision: 5, questionChanges: [], questionTimerSeconds: 25,
    });
  });

  it('preserves the API conflict status and code for stale question-set revisions', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: {
        code: 'QUESTION_SET_REVISION_CONFLICT',
        message: 'The saved question set has changed. Refresh the draft before editing it again.',
      },
    }), { status: 409, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    const { ApiRequestError, updateQuizQuestionSet } = await import('./quizareApi');
    const error = await updateQuizQuestionSet({
      quizId: 'quiz-one',
      questions: [question],
      answerKeys: [answerKey],
      expectedRevision: 2,
    }).catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(ApiRequestError);
    expect(error).toMatchObject({
      name: 'ApiRequestError',
      status: 409,
      code: 'QUESTION_SET_REVISION_CONFLICT',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('refuses to submit a question without its protected answer key', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { updateQuizQuestionSet } = await import('./quizareApi');

    await expect(updateQuizQuestionSet({
      quizId: 'quiz-one',
      questions: [question],
      answerKeys: [],
      expectedRevision: 1,
    })).rejects.toThrow('Question "question-1" is missing its protected answer key.');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('quizareApi workspace pagination', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('follows every workspace cursor and merges quiz and protected workspace data', async () => {
    const firstPage = {
      quizzes: [{ id: 'quiz-old', createdAtMs: 1000 }, { id: 'quiz-new', createdAtMs: 3000 }],
      questionsByQuiz: { 'quiz-old': [{ id: 'question-old' }] },
      answerKeysByQuiz: { 'quiz-old': [{ questionId: 'question-old' }] },
      inviteCodesByQuiz: { 'quiz-old': 'OLD-CODE' },
      nextCursor: 'cursor-page-two',
    };
    const secondPage = {
      quizzes: [{ id: 'quiz-middle', createdAtMs: 2000 }],
      questionsByQuiz: { 'quiz-middle': [{ id: 'question-middle' }] },
      answerKeysByQuiz: { 'quiz-middle': [{ questionId: 'question-middle' }] },
      inviteCodesByQuiz: { 'quiz-middle': 'MIDDLE-CODE' },
      nextCursor: null,
    };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(firstPage), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify(secondPage), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    const { fetchMyQuizWorkspace } = await import('./quizareApi');
    const result = await fetchMyQuizWorkspace();

    expect(result.quizzes.map((quiz) => quiz.id)).toEqual(['quiz-new', 'quiz-middle', 'quiz-old']);
    expect(result.questionsByQuiz['quiz-middle']).toEqual(secondPage.questionsByQuiz['quiz-middle']);
    expect(result.answerKeysByQuiz['quiz-old']).toEqual(firstPage.answerKeysByQuiz['quiz-old']);
    expect(result.inviteCodesByQuiz['quiz-middle']).toBe('MIDDLE-CODE');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/v1/quizzes/mine?limit=50');
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/v1/quizzes/mine?limit=50&cursor=cursor-page-two');
  });
});


describe('quizareApi verified result summary pagination', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('loads one bounded verified-results page and preserves the server total count', async () => {
    const page = {
      results: [{
        attemptId: 'attempt-newest',
        quizId: 'quiz-one',
        finalized: true,
        completionStatus: 'VERIFIED',
        leaderboardEntry: {
          rank: 2, userId: 'user-1', userName: 'Ada', handle: 'ada',
          score: 80, correctCount: 8, totalQuestions: 10,
          totalResponseMs: 12_000, completedAtMs: 9_000,
          completionStatus: 'VERIFIED', prizeAllocationMinor: 0,
        },
      }],
      nextCursor: 'next-page-cursor',
      totalCount: 75,
    };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(page), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fetchMock);

    const { fetchMyVerifiedResults } = await import('./quizareApi');
    const result = await fetchMyVerifiedResults();

    expect(result).toEqual(page);
    expect(result.totalCount).toBe(75);
    expect(result.nextCursor).toBe('next-page-cursor');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/v1/results/mine/verified?limit=50');
  });
});

describe('quizareApi member category proposal pagination', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('loads every cursor page of the signed-in member category proposals', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        proposals: [{ id: 'proposal-a', name: 'A' }], nextCursor: 'proposal-cursor-two',
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        proposals: [{ id: 'proposal-b', name: 'B' }], nextCursor: null,
      }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', fetchMock);

    const { fetchMyCategoryProposals } = await import('./quizareApi');
    const proposals = await fetchMyCategoryProposals();

    expect(proposals.map((proposal) => proposal.id)).toEqual(['proposal-a', 'proposal-b']);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('/v1/admin/categories/proposals/mine?limit=50');
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/v1/admin/categories/proposals/mine?limit=50&cursor=proposal-cursor-two');
  });
});
