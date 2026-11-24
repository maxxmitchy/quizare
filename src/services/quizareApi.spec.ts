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
