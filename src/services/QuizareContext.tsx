import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  getIdTokenResult,
  onAuthStateChanged,
  reload,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import { OFFICIAL_CATEGORIES } from '../data/categories';
import { canAccessProtectedView, PROTECTED_APP_VIEWS, type ProtectedAppView } from '../domain/view-access';
import { extractTrustedRolesFromClaims, hasAdminRole } from '../domain/auth-claims';
import { buildRoute, readRouteFromLocation } from '../domain/app-routing';
import type {
  AchievementRecord,
  AuditLogEntry,
  Category,
  LeaderboardEntry,
  PaymentTransaction,
  QuestionFlag,
  Quiz,
  QuizCreationInput,
  QuizAnswerKey,
  QuizQuestionPublic,
  QuizRegistration,
  UserProfile,
  UserRole,
} from '../types/domain';
import { ApiRequestError, createQuizThroughApi, fetchEligibleMembers, fetchMyProfile, fetchMyQuizWorkspace, fetchMyRegistrations, fetchMyVerifiedResults, fetchPrivateChallenge, fetchPublicChallenge, fetchPublicChallenges, registerForCompetition, submitPlatformModeration, submitQuizReview, updateMyProfile, isTrustedApiConfigured } from './quizareApi';

export type AppView =
  | 'home'
  | 'discover'
  | 'quiz-details'
  | 'quiz-learn'
  | 'live-arena'
  | 'results'
  | 'create'
  | 'review'
  | 'dashboard'
  | 'learn'
  | 'profile'
  | 'admin'
  | 'learn-studio';

export type ThemeMode = 'light' | 'dark';

interface QuizareContextValue {
  theme: ThemeMode;
  toggleTheme: () => void;
  activeView: AppView;
  navigate: (view: AppView, quizId?: string) => void;
  selectedQuizId: string;
  currentUser: UserProfile | null;
  isFirebaseAuthenticated: boolean;
  authReady: boolean;
  accountSuspended: boolean;
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string, phoneNumber: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshEmailVerificationStatus: () => Promise<void>;
  signOutUser: () => Promise<void>;
  updateCurrentUserProfile: (updates: { displayName: string; handle: string; bio: string; phoneNumber?: string }) => Promise<{ ok: boolean; message: string }>;
  users: UserProfile[];
  categories: Category[];
  quizzes: Quiz[];
  hideDeletedQuiz: (quizId: string) => void;
  restoreDeletedQuiz: (quizId: string) => Promise<void>;
  quizDiscoveryStatus: 'loading' | 'ready' | 'error';
  quizDiscoveryError: string | null;
  quizDiscoveryHasMore: boolean;
  loadMorePublicQuizzes: (filters?: import('./quizareApi').PublicChallengeFilters) => Promise<void>;
  searchPublicQuizzes: (filters?: import('./quizareApi').PublicChallengeFilters) => Promise<void>;
  loadPublicChallenge: (quizId: string) => Promise<Quiz>;
  loadPrivateChallenge: (quizId: string, inviteCode: string) => Promise<Quiz>;
  questionsByQuiz: Record<string, QuizQuestionPublic[]>;
  registrations: QuizRegistration[];
  registrationsLoading: boolean;
  registrationsError: string | null;
  transactions: PaymentTransaction[];
  leaderboardsByQuiz: Record<string, LeaderboardEntry[]>;
  verifiedResultsStatus: 'loading' | 'ready' | 'error';
  verifiedResultsCount: number;
  achievements: AchievementRecord[];
  auditLogs: AuditLogEntry[];
  getAnswerKeysForAuthorizedActor: (quizId: string) => QuizAnswerKey[];
  refreshMyQuizWorkspace: () => Promise<void>;
  refreshMyRegistrations: () => Promise<void>;
  refreshEligibleMembers: () => Promise<void>;
  registerForQuiz: (quizId: string, inviteCode?: string) => Promise<{ ok: boolean; message: string }>;
  createQuizWithQuestions: (params: {
    quiz: QuizCreationInput;
    questions: QuizQuestionPublic[];
    answerKeys: QuizAnswerKey[];
    submitImmediately: boolean;
  }) => Promise<{ ok: boolean; quizId?: string; quiz?: Quiz; sharePath?: string; message: string }>;
  submitReviewerAction: (params: {
    quizId: string;
    decision: 'APPROVED' | 'CHANGES_REQUESTED';
    note: string;
    flags: QuestionFlag[];
  }) => Promise<{ ok: boolean; message: string }>;
  submitPlatformModerationAction: (params: {
    quizId: string;
    decision: 'SUSPENDED' | 'ESCALATED';
    note: string;
  }) => Promise<{ ok: boolean; message: string }>;
  toastMessage: { text: string; tone: 'neutral' | 'success' | 'error' } | null;
  showToast: (text: string, tone?: 'neutral' | 'success' | 'error') => void;
}

const QuizareContext = createContext<QuizareContextValue | null>(null);

export const QuizareProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    if (typeof window !== 'undefined') {
      const saved = window.localStorage.getItem('quizare_theme');
      if (saved === 'dark' || saved === 'light') return saved;
    }
    return 'light';
  });

  const [activeView, setActiveView] = useState<AppView>(() => typeof window === 'undefined' ? 'home' : readRouteFromLocation(window.location).view);
  const [selectedQuizId, setSelectedQuizId] = useState<string>(() => typeof window === 'undefined' ? '' : readRouteFromLocation(window.location).quizId);
  const allowArenaExitRef = useRef(false);
  // The first Firebase callback resolves the persisted session; it must not
  // undo public navigation that a visitor makes while that check is pending.
  const hasResolvedInitialAuthState = useRef(false);
  const authEventVersionRef = useRef(0);

  useEffect(() => {
    const syncFromBrowserHistory = () => {
      const route = readRouteFromLocation(window.location);
      if (activeView === 'live-arena' && route.view !== 'live-arena' && !allowArenaExitRef.current) {
        // Restore the arena URL while the participant decides whether to leave.
        window.history.pushState({ quizare: true }, '', buildRoute('live-arena', selectedQuizId));
        window.dispatchEvent(new CustomEvent('quizare:attempt-exit-requested', {
          detail: {
            confirm: () => {
              // The browser may have returned to an unrelated workspace entry
              // when the arena was opened from a restored/BFCache page. Resolve
              // the confirmed exit to the challenge details route explicitly.
              allowArenaExitRef.current = false;
              window.history.replaceState(
                { quizare: true },
                '',
                buildRoute('quiz-details', selectedQuizId),
              );
              setActiveView('quiz-details');
              setSelectedQuizId(selectedQuizId);
            },
          },
        }));
        return;
      }
      allowArenaExitRef.current = false;
      setActiveView(route.view);
      setSelectedQuizId(route.quizId);
    };
    window.addEventListener('popstate', syncFromBrowserHistory);
    return () => window.removeEventListener('popstate', syncFromBrowserHistory);
  }, [activeView, selectedQuizId]);

  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [accountSuspended, setAccountSuspended] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Production state is empty until authoritative Firebase/API records arrive.
  const [users, setUsers] = useState<UserProfile[]>([]);
  const eligibleMembersLoadedForUidRef = useRef<string | null>(null);
  const eligibleMembersRequestsRef = useRef(new Map<string, Promise<void>>());
  const [categories] = useState<Category[]>(OFFICIAL_CATEGORIES);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const deletedQuizIdsRef = useRef<Set<string>>(new Set());
  const [quizDiscoveryStatus, setQuizDiscoveryStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [quizDiscoveryError, setQuizDiscoveryError] = useState<string | null>(null);
  const [quizDiscoveryHasMore, setQuizDiscoveryHasMore] = useState(false);
  const publicDiscoveryCursorRef = useRef<string | null>(null);
  const publicDiscoveryHasMoreRef = useRef(false);
  const publicDiscoveryLoadingRef = useRef(false);
  const publicDiscoveryRequestVersionRef = useRef(0);
  const [questionsByQuiz, setQuestionsByQuiz] = useState<Record<string, QuizQuestionPublic[]>>({});
  const [answerKeysByQuiz, setAnswerKeysByQuiz] = useState<Record<string, QuizAnswerKey[]>>({});
  const [registrations, setRegistrations] = useState<QuizRegistration[]>([]);
  const [registrationsLoading, setRegistrationsLoading] = useState(false);
  const [registrationsError, setRegistrationsError] = useState<string | null>(null);
  const [transactions] = useState<PaymentTransaction[]>([]);
  const [leaderboardsByQuiz, setLeaderboardsByQuiz] = useState<Record<string, LeaderboardEntry[]>>({});
  const [verifiedResultsStatus, setVerifiedResultsStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [verifiedResultsCount, setVerifiedResultsCount] = useState(0);
  const [achievements] = useState<AchievementRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  const [toastMessage, setToastMessage] = useState<{
    text: string;
    tone: 'neutral' | 'success' | 'error';
  } | null>(null);

  const showToast = (text: string, tone: 'neutral' | 'success' | 'error' = 'neutral') => {
    setToastMessage({ text, tone });
    window.setTimeout(() => {
      setToastMessage((prev) => (prev?.text === text ? null : prev));
    }, 4200);
  };

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    window.localStorage.setItem('quizare_theme', theme);
  }, [theme]);

  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      const authEventVersion = ++authEventVersionRef.current;
      const isInitialAuthState = !hasResolvedInitialAuthState.current;
      hasResolvedInitialAuthState.current = true;
      setAuthReady(false);
      setAccountSuspended(false);
      setFirebaseUser(fbUser);
      if (!fbUser) {
        setUsers([]);
        setQuizzes([]);
        setRegistrations([]);
        setRegistrationsLoading(false);
        setRegistrationsError(null);
        setQuestionsByQuiz({});
        setAnswerKeysByQuiz({});
        setLeaderboardsByQuiz({});
        setVerifiedResultsStatus('ready');
        setAuditLogs([]);
        // Only a subsequent sign-out should reset the current route. The
        // initial signed-out session check can finish after public navigation.
        if (!isInitialAuthState) {
          window.history.replaceState({ quizare: true }, '', '/');
          setActiveView('home');
          setSelectedQuizId('');
        }
        setAuthReady(true);
        return;
      }

      let roles: UserRole[] = ['PARTICIPANT', 'CREATOR'];
      try {
        // Only Firebase custom claims grant privileged application roles.
        // Public Firestore profile fields are never trusted for authorization.
        // A persisted session already has a signed token containing its role
        // claims. Reuse it during the initial page rehydration; forcing an
        // emulator/network refresh here can transiently return an incomplete
        // claims snapshot and hide privileged navigation after a reload.
        // Force refresh on subsequent auth transitions (notably a fresh sign-in)
        // so newly provisioned roles are picked up immediately.
        const tokenResult = await getIdTokenResult(fbUser, !isInitialAuthState);
        roles = extractTrustedRolesFromClaims(tokenResult.claims);
      } catch (error) {
        const code = typeof error === 'object' && error !== null && 'code' in error
          ? String(error.code)
          : '';
        if (['auth/user-disabled', 'auth/user-token-expired', 'auth/invalid-user-token'].includes(code)) {
          await signOut(auth).catch(() => undefined);
          return;
        }
        console.warn('Unable to read trusted QUIZARE role claims:', error);
      }

      if (!active || authEventVersionRef.current !== authEventVersion) return;
      const fallbackProfile: UserProfile = {
        uid: fbUser.uid,
        displayName: fbUser.displayName || fbUser.email?.split('@')[0] || 'Competitor',
        handle: (fbUser.email?.split('@')[0] || 'competitor_user').replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 40),
        email: fbUser.email || '',
        bio: '',
        roles,
        quizzesPlayed: 0,
        quizzesWon: 0,
        totalEarningsMinor: 0,
        emailVerified: fbUser.emailVerified,
      };
      if (!isTrustedApiConfigured) {
        setUsers([fallbackProfile]);
        setAuthReady(true);
        return;
      }

      try {
        const persisted = await fetchMyProfile();
        if (!active || authEventVersionRef.current !== authEventVersion) return;
        setUsers([{ ...fallbackProfile, ...persisted, email: persisted.email || fbUser.email || '',
          // Firebase Authentication and its verified custom claims are the
          // authorization source; profile fields cannot add privileged roles.
          emailVerified: fbUser.emailVerified,
          phoneNumber: persisted.phoneNumber ?? undefined,
          roles,
          totalEarningsMinor: persisted.totalEarningsMinor ?? 0 }]);
      } catch (error) {
        if (!active || authEventVersionRef.current !== authEventVersion) return;
        if (error instanceof ApiRequestError && error.code === 'ACCOUNT_SUSPENDED') {
          setAccountSuspended(true);
        }
        console.warn('Trusted member profile could not be loaded:', error);
        setUsers([fallbackProfile]);
      }
      if (active && authEventVersionRef.current === authEventVersion) setAuthReady(true);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Public discovery uses a bounded trusted-API page instead of subscribing
  // every visitor to the entire public Firestore collection.
  useEffect(() => {
    if (!authReady) return;
    let active = true;
    const requestVersion = ++publicDiscoveryRequestVersionRef.current;
    publicDiscoveryCursorRef.current = null;
    publicDiscoveryHasMoreRef.current = false;
    setQuizDiscoveryHasMore(false);
    setQuizDiscoveryStatus('loading');
    setQuizDiscoveryError(null);
    void fetchPublicChallenges({ limit: 24 }).then((page) => {
      if (!active || requestVersion !== publicDiscoveryRequestVersionRef.current) return;
      publicDiscoveryCursorRef.current = page.nextCursor;
      publicDiscoveryHasMoreRef.current = Boolean(page.nextCursor);
      setQuizDiscoveryHasMore(Boolean(page.nextCursor));
      setQuizDiscoveryStatus('ready');
      setQuizDiscoveryError(null);
      setQuizzes((previous) => {
        const safePrevious = (Array.isArray(previous) ? previous : []).filter((quiz) => !deletedQuizIdsRef.current.has(quiz.id));
        // Retain private and actor-assigned workspace records while replacing
        // only the public catalogue page.
        const retained = safePrevious.filter((quiz) =>
          quiz.visibility !== 'PUBLIC' ||
          (firebaseUser && [quiz.creatorId, quiz.reviewerId, quiz.moderatorId].includes(firebaseUser.uid))
        );
        const merged = new Map(retained.map((quiz) => [quiz.id, quiz]));
        (Array.isArray(page.items) ? page.items : []).forEach((quiz) => merged.set(quiz.id, quiz));
        if (page.featured && typeof page.featured.id === 'string') merged.set(page.featured.id, page.featured);
        return Array.from(merged.values()).filter((quiz) => !deletedQuizIdsRef.current.has(quiz.id));
      });
    }).catch((error: unknown) => {
      if (!active || requestVersion !== publicDiscoveryRequestVersionRef.current) return;
      setQuizDiscoveryStatus('error');
      setQuizDiscoveryError(error instanceof Error ? error.message : 'The discovery service returned an unexpected error.');
      console.error('Public challenge discovery failed:', error);
    });
    return () => { active = false; };
  }, [authReady, firebaseUser]);

  const searchPublicQuizzes = useCallback(async (filters: import('./quizareApi').PublicChallengeFilters = {}) => {
    const requestVersion = ++publicDiscoveryRequestVersionRef.current;
    publicDiscoveryCursorRef.current = null;
    publicDiscoveryHasMoreRef.current = false;
    setQuizDiscoveryHasMore(false);
    setQuizDiscoveryStatus('loading');
    setQuizDiscoveryError(null);
    try {
      const page = await fetchPublicChallenges({ limit: 24, ...filters });
      if (requestVersion !== publicDiscoveryRequestVersionRef.current) return;
      publicDiscoveryCursorRef.current = page.nextCursor;
      publicDiscoveryHasMoreRef.current = Boolean(page.nextCursor);
      setQuizDiscoveryHasMore(Boolean(page.nextCursor));
      setQuizzes((previous) => {
        const merged = new Map((Array.isArray(previous) ? previous : []).filter((quiz) => !deletedQuizIdsRef.current.has(quiz.id)).map((quiz) => [quiz.id, quiz]));
        (Array.isArray(page.items) ? page.items : []).forEach((quiz) => merged.set(quiz.id, quiz));
        if (page.featured && typeof page.featured.id === 'string') merged.set(page.featured.id, page.featured);
        return Array.from(merged.values()).filter((quiz) => !deletedQuizIdsRef.current.has(quiz.id));
      });
      setQuizDiscoveryStatus('ready');
      setQuizDiscoveryError(null);
    } catch (error) {
      if (requestVersion === publicDiscoveryRequestVersionRef.current) {
        setQuizDiscoveryStatus('error');
        setQuizDiscoveryError(error instanceof Error ? error.message : 'The discovery service returned an unexpected error.');
      }
      throw error;
    }
  }, []);

  const loadMorePublicQuizzes = useCallback(async (filters: import('./quizareApi').PublicChallengeFilters = {}) => {
    const cursor = publicDiscoveryCursorRef.current;
    const requestVersion = publicDiscoveryRequestVersionRef.current;
    if (!cursor || !publicDiscoveryHasMoreRef.current || publicDiscoveryLoadingRef.current) return;
    publicDiscoveryLoadingRef.current = true;
    try {
      const page = await fetchPublicChallenges({ cursor, limit: 24, ...filters });
      if (requestVersion !== publicDiscoveryRequestVersionRef.current) return;
      publicDiscoveryCursorRef.current = page.nextCursor;
      publicDiscoveryHasMoreRef.current = Boolean(page.nextCursor);
      setQuizDiscoveryHasMore(Boolean(page.nextCursor));
      setQuizzes((previous) => {
        const merged = new Map((Array.isArray(previous) ? previous : []).map((quiz) => [quiz.id, quiz]));
        (Array.isArray(page.items) ? page.items : []).forEach((quiz) => merged.set(quiz.id, quiz));
        return Array.from(merged.values()).filter((quiz) => !deletedQuizIdsRef.current.has(quiz.id));
      });
    } finally {
      publicDiscoveryLoadingRef.current = false;
    }
  }, []);

  const loadPublicChallenge = useCallback(async (quizId: string) => {
    const quiz = await fetchPublicChallenge(quizId);
    setQuizzes((previous) => {
      const merged = new Map((Array.isArray(previous) ? previous : []).filter((item) => !deletedQuizIdsRef.current.has(item.id)).map((item) => [item.id, item]));
      if (!deletedQuizIdsRef.current.has(quiz.id)) merged.set(quiz.id, quiz);
      return Array.from(merged.values());
    });
    return quiz;
  }, []);

  const loadPrivateChallenge = useCallback(async (quizId: string, inviteCode: string) => {
    const quiz = await fetchPrivateChallenge(quizId, inviteCode);
    setQuizzes((previous) => {
      const merged = new Map((Array.isArray(previous) ? previous : []).filter((item) => !deletedQuizIdsRef.current.has(item.id)).map((item) => [item.id, item]));
      if (!deletedQuizIdsRef.current.has(quiz.id)) merged.set(quiz.id, quiz);
      return Array.from(merged.values());
    });
    return quiz;
  }, []);

  // Load the authenticated member's private and assigned quiz workspace from the trusted API.
  useEffect(() => {
    if (!authReady || !firebaseUser || !isTrustedApiConfigured) return;
    let active = true;
    setRegistrationsLoading(true);
    setRegistrationsError(null);
    void fetchMyRegistrations()
      .then((remoteRegistrations) => {
        if (active) setRegistrations(Array.isArray(remoteRegistrations) ? remoteRegistrations : []);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setRegistrationsError(error instanceof Error ? error.message : 'Member registrations could not be loaded.');
        console.warn('Member registrations could not be loaded:', error);
      })
      .finally(() => { if (active) setRegistrationsLoading(false); });

    void fetchMyQuizWorkspace()
      .then((workspace) => {
        if (!active) return;
        const workspaceQuizzes = Array.isArray(workspace?.quizzes) ? workspace.quizzes : [];
        const questionsByQuiz = workspace?.questionsByQuiz && typeof workspace.questionsByQuiz === 'object' && !Array.isArray(workspace.questionsByQuiz) ? workspace.questionsByQuiz : {};
        const answerKeysByQuiz = workspace?.answerKeysByQuiz && typeof workspace.answerKeysByQuiz === 'object' && !Array.isArray(workspace.answerKeysByQuiz) ? workspace.answerKeysByQuiz : {};
        const inviteCodesByQuiz = workspace?.inviteCodesByQuiz && typeof workspace.inviteCodesByQuiz === 'object' && !Array.isArray(workspace.inviteCodesByQuiz) ? workspace.inviteCodesByQuiz : {};
        setQuizzes((previous) => {
          const existing = (Array.isArray(previous) ? previous : []).filter((quiz) => !deletedQuizIdsRef.current.has(quiz.id));
          const actorUid = firebaseUser.uid;
          const retainedAssignments = existing.filter((quiz) =>
            // Preserve the public discovery feed while authenticated workspace
            // data hydrates. The Firestore listener and this API request can
            // resolve in either order; dropping public quizzes here makes a
            // participant's Discover view depend on that timing.
            quiz.visibility === 'PUBLIC' ||
            quiz.visibility === 'PRIVATE' ||
            [quiz.creatorId, quiz.reviewerId, quiz.moderatorId].includes(actorUid)
          );
          const merged = new Map(retainedAssignments.map((quiz) => [quiz.id, quiz]));
          workspaceQuizzes.filter((quiz) => !deletedQuizIdsRef.current.has(quiz.id)).forEach((quiz) => merged.set(quiz.id, {
            ...quiz,
            ...(inviteCodesByQuiz[quiz.id] ? { inviteCode: inviteCodesByQuiz[quiz.id] } : {}),
          }));
          return Array.from(merged.values()).filter((quiz) => !deletedQuizIdsRef.current.has(quiz.id));
        });
        setQuestionsByQuiz((previous) => ({ ...(previous && typeof previous === 'object' ? previous : {}), ...questionsByQuiz }));
        setAnswerKeysByQuiz((previous) => ({ ...(previous && typeof previous === 'object' ? previous : {}), ...answerKeysByQuiz }));
      })
      .catch((error: unknown) => {
        if (active) console.warn('Trusted quiz workspace is not available yet:', error);
      });
    return () => { active = false; };
  }, [authReady, firebaseUser]);

  // Hydrate only the first bounded page of verified standings. The API
  // supplies the total count separately, so dashboard totals stay accurate
  // without downloading an unbounded attempt history during sign-in.
  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser) {
      setVerifiedResultsStatus('ready');
      setVerifiedResultsCount(0);
      setLeaderboardsByQuiz({});
      return;
    }
    if (!isTrustedApiConfigured) {
      setVerifiedResultsStatus('error');
      setVerifiedResultsCount(0);
      return;
    }
    let active = true;
    setVerifiedResultsStatus('loading');
    void fetchMyVerifiedResults().then((page) => {
      if (!active) return;
      setVerifiedResultsCount(page.totalCount);
      setLeaderboardsByQuiz(() => {
        // The verified endpoint is ordered newest-first. Keep the latest
        // verified result per challenge for the dashboard's compact summary.
        const next: Record<string, LeaderboardEntry[]> = {};
        for (const result of page.results) {
          if (!result?.finalized || result.completionStatus !== 'VERIFIED'
            || typeof result.quizId !== 'string' || next[result.quizId]) continue;
          const entry = result.leaderboardEntry;
          next[result.quizId] = entry ? [{
            rank: entry.rank,
            userId: entry.userId,
            userName: entry.userName,
            handle: entry.handle,
            score: entry.score,
            correctCount: entry.correctCount,
            totalQuestions: entry.totalQuestions,
            totalResponseMs: entry.totalResponseMs,
            completedAtMs: entry.completedAtMs,
            completionStatus: entry.completionStatus as LeaderboardEntry['completionStatus'],
            prizeAllocationMinor: entry.prizeAllocationMinor,
          }] : [];
        }
        return next;
      });
      setVerifiedResultsStatus('ready');
    }).catch((error: unknown) => {
      if (active) {
        setVerifiedResultsStatus('error');
        console.warn('Verified member results are not available yet:', error);
      }
    });
    return () => { active = false; };
  }, [authReady, firebaseUser]);

  const currentUser: UserProfile | null = useMemo(() => {
    if (!firebaseUser) return null;
    return users.find((user) => user.uid === firebaseUser.uid) ?? null;
  }, [firebaseUser, users]);

  const toggleTheme = () => setTheme((t) => (t === 'light' ? 'dark' : 'light'));

  useEffect(() => {
    const allowStartGateExit = () => { allowArenaExitRef.current = true; };
    window.addEventListener("quizare:skip-arena-exit-confirmation", allowStartGateExit);
    return () => window.removeEventListener("quizare:skip-arena-exit-confirmation", allowStartGateExit);
  }, []);

  const navigate = (view: AppView, quizId?: string) => {
    const skipArenaExitConfirmation = allowArenaExitRef.current;
    allowArenaExitRef.current = false;
    if (activeView === 'live-arena' && view !== 'live-arena' && !skipArenaExitConfirmation) {
      window.dispatchEvent(new CustomEvent('quizare:attempt-exit-requested', {
        detail: {
          confirm: () => {
            allowArenaExitRef.current = true;
            navigate(view, quizId);
            allowArenaExitRef.current = false;
          },
        },
      }));
      return;
    }
    if (PROTECTED_APP_VIEWS.includes(view as ProtectedAppView)) {
      if (!authReady) {
        showToast('Checking your account access. Please try again in a moment.', 'neutral');
        return;
      }
      const access = canAccessProtectedView(view as ProtectedAppView, {
        authenticated: Boolean(firebaseUser),
        emailVerified: Boolean(firebaseUser?.emailVerified),
        uid: currentUser?.uid ?? null,
        roles: currentUser?.roles ?? [],
        quizzes,
      });
      if (!access.allowed) {
        if (access.reason === 'AUTH_REQUIRED') {
          setAuthModalOpen(true);
          showToast('Sign in to access this area.', 'error');
        } else if (access.reason === 'EMAIL_VERIFICATION_REQUIRED') {
          setAuthModalOpen(true);
          showToast('Verify your email before creating a quiz.', 'error');
        } else {
          showToast('You do not have permission to access this workspace.', 'error');
          window.history.replaceState({ quizare: true }, '', '/');
          setActiveView('home');
          setSelectedQuizId('');
        }
        return;
      }
      if (view === 'live-arena') {
        const targetQuizId = quizId ?? selectedQuizId;
        const hasRegistration = registrations.some(
          (registration) => registration.quizId === targetQuizId && registration.userId === currentUser?.uid,
        );
        const isAuthorizedAdminPreview = Boolean(
          targetQuizId && hasAdminRole(currentUser?.roles),
        );
        if (!targetQuizId || (!hasRegistration && !isAuthorizedAdminPreview)) {
          showToast('Register for this competition before entering the Live Arena.', 'error');
          setActiveView('quiz-details');
          return;
        }
      }
    }
    const targetQuizId = quizId ?? (view === 'quiz-details' || view === 'quiz-learn' || view === 'live-arena' || view === 'results' ? selectedQuizId : '');
    const nextUrl = buildRoute(view, targetQuizId);
    if (window.location.pathname + window.location.search !== nextUrl) {
      window.history.pushState({ quizare: true }, '', nextUrl);
    }
    setSelectedQuizId(targetQuizId);
    if (view === 'live-arena') setToastMessage(null);
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const appendAudit = (action: string, targetId: string, summary: string) => {
    if (!currentUser) return;
    const entry: AuditLogEntry = {
      id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      actorId: currentUser.uid,
      actorName: currentUser.displayName,
      action,
      targetId,
      summary,
      createdAtMs: Date.now(),
    };
    setAuditLogs((prev) => [entry, ...prev]);
  };

  const signInWithGoogle = async () => {
    const cred = await signInWithPopup(auth, googleProvider);
    setAuthModalOpen(false);
    showToast(`Signed in as ${cred.user.displayName || cred.user.email}`, 'success');
  };

  const signInWithEmail = async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email, password);
    setAuthModalOpen(false);
    showToast('Signed in successfully.', 'success');
  };

  const registerWithEmail = async (name: string, email: string, password: string, phoneNumber: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    try {
      await updateProfile(cred.user, { displayName: name.trim().slice(0, 80) });
      const profile = await fetchMyProfile();
      await updateMyProfile({
        displayName: name.trim().slice(0, 80),
        handle: profile.handle,
        bio: profile.bio,
        phoneNumber,
      });
      await sendEmailVerification(cred.user);
      setAuthModalOpen(false);
      showToast('Account created. Check your inbox to verify your email.', 'success');
    } catch (error) {
      // Do not silently leave a newly registered account without the required
      // payment contact detail. Keep the authenticated session so the user can retry.
      throw new Error(error instanceof Error
        ? `Your account was created, but we could not save your phone number: ${error.message} Please retry after signing in.`
        : 'Your account was created, but we could not save your phone number. Please sign in and retry.');
    }
  };

  const requestPasswordReset = async (email: string) => {
    await sendPasswordResetEmail(auth, email);
    showToast('Password recovery email dispatched.', 'success');
  };

  const resendVerificationEmail = async () => {
    if (!firebaseUser) throw new Error('Sign in to the account you want to verify.');
    if (firebaseUser.emailVerified) {
      showToast('Your email is already verified.', 'success');
      return;
    }
    await sendEmailVerification(firebaseUser);
    showToast('Verification email sent. Check your inbox and spam folder.', 'success');
  };

  const refreshEmailVerificationStatus = async () => {
    if (!firebaseUser || !currentUser) throw new Error('Sign in to the account you want to verify.');
    await reload(firebaseUser);
    const tokenResult = await getIdTokenResult(firebaseUser, true);
    const refreshedRoles = extractTrustedRolesFromClaims(tokenResult.claims);
    setUsers((previous) => (Array.isArray(previous) ? previous : []).map((user) => user.uid === firebaseUser.uid
      ? { ...user, emailVerified: firebaseUser.emailVerified, roles: refreshedRoles }
      : user));
    if (firebaseUser.emailVerified) {
      // Keep the route that prompted verification. The protected view now
      // becomes available in place instead of unexpectedly redirecting away.
      setAuthModalOpen(false);
      showToast('Email verified. You can continue where you left off.', 'success');
      return;
    }
    showToast('We have not received email verification yet.', 'neutral');
  };

  const signOutUser = async () => {
    if (firebaseUser) await signOut(auth);
    window.history.replaceState({ quizare: true }, '', '/');
    setActiveView('home');
    setSelectedQuizId('');
    setAuthModalOpen(false);
    showToast('Signed out.', 'neutral');
  };

  const updateCurrentUserProfile = async (updates: { displayName: string; handle: string; bio: string; phoneNumber?: string }) => {
    if (!firebaseUser || !currentUser) return { ok: false, message: 'Sign in with your QUIZARE account to edit your profile.' };
    try {
      const saved = await updateMyProfile(updates);
      try {
        await updateProfile(firebaseUser, { displayName: saved.displayName });
      } catch (authProfileError) {
        // The trusted public profile is canonical; a Firebase Auth display-name
        // sync failure must not make a successfully saved profile appear lost.
        console.warn('Firebase Auth display-name sync was deferred:', authProfileError);
      }
      setUsers((previous) => (Array.isArray(previous) ? previous : []).map((user) => user.uid === saved.uid ? {
        ...user,
        displayName: saved.displayName,
        handle: saved.handle,
        bio: saved.bio,
        phoneNumber: saved.phoneNumber ?? user.phoneNumber,
        email: saved.email || user.email,
        emailVerified: firebaseUser.emailVerified,
        // Never let profile updates replace Firebase custom-claim roles.
        roles: user.roles,
        quizzesPlayed: saved.quizzesPlayed,
        quizzesWon: saved.quizzesWon,
        totalEarningsMinor: saved.totalEarningsMinor ?? user.totalEarningsMinor,
        suspended: saved.suspended,
      } : user));
      showToast('Your profile has been saved.', 'success');
      return { ok: true, message: 'Your profile has been saved.' };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to save your profile.';
      showToast(message, 'error');
      return { ok: false, message };
    }
  };

  const getAnswerKeysForAuthorizedActor = (quizId: string): QuizAnswerKey[] => {
    if (!currentUser) return [];
    const quiz = quizzes.find((q) => q.id === quizId);
    if (!quiz) return [];
    const isAuthorized =
      quiz.creatorId === currentUser.uid ||
      quiz.reviewerId === currentUser.uid ||
      currentUser.roles.includes('ADMIN') ||
      quiz.status === 'RESULTS_FINALIZED';
    if (!isAuthorized) return [];
    return answerKeysByQuiz[quizId] ?? [];
  };

  const refreshMyRegistrations = useCallback(async () => {
    if (!firebaseUser) {
      setRegistrationsError('Sign in to refresh your registrations.');
      return;
    }
    setRegistrationsLoading(true);
    setRegistrationsError(null);
    try {
      const remoteRegistrations = await fetchMyRegistrations();
      setRegistrations(Array.isArray(remoteRegistrations) ? remoteRegistrations : []);
    } catch (error) {
      setRegistrationsError(error instanceof Error ? error.message : 'Unable to refresh your registrations.');
      console.warn('Member registrations could not be refreshed:', error);
    } finally {
      setRegistrationsLoading(false);
    }
  }, [firebaseUser]);

  const refreshEligibleMembers = useCallback(async () => {
    if (!firebaseUser) throw new Error('Sign in to load eligible reviewers.');
    const uid = firebaseUser.uid;
    if (eligibleMembersLoadedForUidRef.current === uid) return;
    const existingRequest = eligibleMembersRequestsRef.current.get(uid);
    if (existingRequest) return existingRequest;

    const request = fetchEligibleMembers().then((eligibleMembers) => {
      // Do not let a slow response for a previous account repopulate the
      // member directory after the active Firebase account has changed.
      if (auth.currentUser?.uid !== uid) return;
      const safeEligibleMembers = Array.isArray(eligibleMembers) ? eligibleMembers : [];
      setUsers((previous) => {
        const safePrevious = Array.isArray(previous) ? previous : [];
        const currentProfile = safePrevious.find((user) => user.uid === uid);
        const members = safeEligibleMembers.map((member): UserProfile => ({
          uid: member.uid, displayName: member.displayName, handle: member.handle,
          email: '', bio: '', roles: ['PARTICIPANT'], quizzesPlayed: 0,
          quizzesWon: 0, totalEarningsMinor: 0, emailVerified: true,
        }));
        return currentProfile ? [currentProfile, ...members] : members;
      });
      eligibleMembersLoadedForUidRef.current = uid;
    }).finally(() => {
      eligibleMembersRequestsRef.current.delete(uid);
    });
    eligibleMembersRequestsRef.current.set(uid, request);
    return request;
  }, [firebaseUser]);

  const refreshMyQuizWorkspace = useCallback(async () => {
    if (!firebaseUser) throw new Error('Sign in to refresh your quiz workspace.');
    const workspace = await fetchMyQuizWorkspace();
    const workspaceQuizzes = Array.isArray(workspace?.quizzes) ? workspace.quizzes : [];
    const questionsByQuiz = workspace?.questionsByQuiz && typeof workspace.questionsByQuiz === 'object' && !Array.isArray(workspace.questionsByQuiz) ? workspace.questionsByQuiz : {};
    const answerKeysByQuiz = workspace?.answerKeysByQuiz && typeof workspace.answerKeysByQuiz === 'object' && !Array.isArray(workspace.answerKeysByQuiz) ? workspace.answerKeysByQuiz : {};
    const inviteCodesByQuiz = workspace?.inviteCodesByQuiz && typeof workspace.inviteCodesByQuiz === 'object' && !Array.isArray(workspace.inviteCodesByQuiz) ? workspace.inviteCodesByQuiz : {};
    setQuizzes((previous) => {
      const existing = (Array.isArray(previous) ? previous : []).filter((quiz) => !deletedQuizIdsRef.current.has(quiz.id));
      // Preserve already-known records assigned to this actor as creator,
      // reviewer or moderator while adding the authoritative /mine response.
      // The API may return role assignments for more than one workspace type,
      // and a creator refresh must not silently erase a moderator's queue.
      const actorUid = firebaseUser?.uid;
      const retainedAssignments = existing.filter((quiz) =>
        quiz.visibility === 'PRIVATE' ||
        (actorUid !== undefined && [quiz.creatorId, quiz.reviewerId, quiz.moderatorId].includes(actorUid))
      );
      const merged = new Map(retainedAssignments.map((quiz) => [quiz.id, quiz]));
      workspaceQuizzes.filter((quiz) => !deletedQuizIdsRef.current.has(quiz.id)).forEach((quiz) => merged.set(quiz.id, {
        ...quiz,
        ...(inviteCodesByQuiz[quiz.id] ? { inviteCode: inviteCodesByQuiz[quiz.id] } : {}),
      }));
      return Array.from(merged.values()).filter((quiz) => !deletedQuizIdsRef.current.has(quiz.id));
    });
    setQuestionsByQuiz((previous) => ({ ...(previous && typeof previous === 'object' ? previous : {}), ...questionsByQuiz }));
    setAnswerKeysByQuiz((previous) => ({ ...(previous && typeof previous === 'object' ? previous : {}), ...answerKeysByQuiz }));
  }, [firebaseUser]);

  const hideDeletedQuiz = useCallback((quizId: string) => {
    if (!quizId) return;
    deletedQuizIdsRef.current.add(quizId);
    setQuizzes((previous) => (Array.isArray(previous) ? previous : []).filter((quiz) => quiz.id !== quizId));
  }, []);

  const restoreDeletedQuiz = useCallback(async (quizId: string) => {
    if (!quizId) return;
    deletedQuizIdsRef.current.delete(quizId);
    await Promise.all([searchPublicQuizzes(), refreshMyQuizWorkspace()]);
  }, [searchPublicQuizzes, refreshMyQuizWorkspace]);

  const registerForQuiz = async (quizId: string, inviteCode?: string) => {
    const quiz = quizzes.find((item) => item.id === quizId);
    if (!quiz) return { ok: false, message: 'Quiz not found.' };
    if (!firebaseUser || !currentUser) { setAuthModalOpen(true); return { ok: false, message: 'Sign in with your QUIZARE account to register.' }; }
    try {
      const result = await registerForCompetition(quizId, inviteCode);
      setRegistrations((previous) => [result.registration, ...(Array.isArray(previous) ? previous : []).filter((item) => item.id !== result.registration.id)]);
      setQuizzes((previous) => (Array.isArray(previous) ? previous : []).map((item) => item.id === quizId ? { ...item, registeredCount: result.registeredCount } : item));
      return { ok: true, message: result.message };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Unable to register for this competition.' };
    }
  };

  const createQuizWithQuestions: QuizareContextValue['createQuizWithQuestions'] = async ({ quiz, questions, answerKeys, submitImmediately }) => {
    if (!firebaseUser || !currentUser) return { ok: false, message: 'Sign in with your QUIZARE account to create a quiz.' };
    try {
      const result = await createQuizThroughApi({ quiz, questions, answerKeys, submitImmediately });
      const newQuiz = result.quiz;
      setQuizzes((previous) => [newQuiz, ...(Array.isArray(previous) ? previous : []).filter((item) => item.id !== newQuiz.id)]);
      setQuestionsByQuiz((previous) => ({ ...previous, [newQuiz.id]: questions.map((item, index) => ({ ...item, quizId: newQuiz.id, orderIndex: index })) }));
      setAnswerKeysByQuiz((previous) => ({ ...previous, [newQuiz.id]: answerKeys.map((item) => ({ ...item, quizId: newQuiz.id })) }));
      const auditAction = newQuiz.competitionMode === 'ADMIN_INSTANT_COMPETITION'
        ? 'ADMIN_INSTANT_COMPETITION_PUBLISHED'
        : submitImmediately ? 'QUIZ_SUBMITTED_FOR_REVIEW' : 'QUIZ_DRAFT_SAVED';
      appendAudit(auditAction, newQuiz.id, `${currentUser.displayName} created "${newQuiz.title}".`);
      return { ok: true, quizId: newQuiz.id, quiz: newQuiz, sharePath: result.sharePath, message: result.message };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Unable to save this quiz.' };
    }
  };

  const submitReviewerAction: QuizareContextValue['submitReviewerAction'] = async ({ quizId, decision, note, flags }) => {
    if (!firebaseUser || !currentUser) return { ok: false, message: 'Sign in with your QUIZARE account to review quizzes.' };
    const assignedQuiz = quizzes.find((item) => item.id === quizId);
    if (!assignedQuiz) return { ok: false, message: 'Quiz not found.' };
    try {
      const result = await submitQuizReview({ quizId, expectedRevision: assignedQuiz.questionSetRevision ?? 1, decision, note, flags });
      setQuizzes((previous) => (Array.isArray(previous) ? previous : []).map((item) => item.id === quizId ? {
        ...item,
        // The trusted API owns publication timing and Reward Challenge funding
        // gates. Reflect its committed transition instead of re-deriving it here.
        status: result.status,
        reviewerApproved: decision === 'APPROVED',
        ...(item.challengeType === 'REWARD' && item.rewardChallenge ? {
          rewardChallenge: { ...item.rewardChallenge, status: result.rewardStatus ?? item.rewardChallenge.status },
        } : {}),
        reviewNote: note, questionFlags: flags, updatedAtMs: Date.now(),
      } : item));
      appendAudit(`REVIEW_${decision}`, quizId, note);
      return { ok: true, message: result.message };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Unable to record reviewer decision.' };
    }
  };

  const submitPlatformModerationAction: QuizareContextValue['submitPlatformModerationAction'] = async ({ quizId, decision, note }) => {
    if (!firebaseUser || !currentUser) return { ok: false, message: 'Sign in with a platform moderator account.' };
    if (!quizzes.some((item) => item.id === quizId)) return { ok: false, message: 'Quiz not found.' };
    try {
      const result = await submitPlatformModeration({ quizId, decision, note });
      setQuizzes((previous) => (Array.isArray(previous) ? previous : []).map((item) => item.id === quizId
        ? { ...item, ...(decision === 'SUSPENDED' ? { status: 'SUSPENDED' as const } : {}), moderationNote: note, updatedAtMs: Date.now() }
        : item));
      appendAudit(`PLATFORM_MODERATION_${decision}`, quizId, note);
      return { ok: true, message: result.message };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Unable to record platform moderation action.' };
    }
  };

  return (
    <QuizareContext.Provider
      value={{
        theme,
        toggleTheme,
        activeView,
        navigate,
        selectedQuizId,
        currentUser,
        isFirebaseAuthenticated: Boolean(firebaseUser),
        authReady,
        accountSuspended,
        authModalOpen,
        setAuthModalOpen,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        requestPasswordReset,
        resendVerificationEmail,
        refreshEmailVerificationStatus,
        signOutUser,
        updateCurrentUserProfile,
        users,
        categories,
        quizzes,
        hideDeletedQuiz,
        restoreDeletedQuiz,
        quizDiscoveryStatus,
        quizDiscoveryError,
        quizDiscoveryHasMore,
        loadMorePublicQuizzes,
        searchPublicQuizzes,
        loadPublicChallenge,
        loadPrivateChallenge,
        questionsByQuiz,
        registrations,
        registrationsLoading,
        registrationsError,
        transactions,
        leaderboardsByQuiz,
        verifiedResultsStatus,
        verifiedResultsCount,
        achievements,
        auditLogs,
        getAnswerKeysForAuthorizedActor,
        refreshMyQuizWorkspace,
        refreshMyRegistrations,
        refreshEligibleMembers,
        registerForQuiz,
        createQuizWithQuestions,
        submitReviewerAction,
        submitPlatformModerationAction,
        toastMessage,
        showToast,
      }}
    >
      {children}
    </QuizareContext.Provider>
  );
};

export function useQuizare(): QuizareContextValue {
  const ctx = useContext(QuizareContext);
  if (!ctx) throw new Error('useQuizare must be used within QuizareProvider');
  return ctx;
}
