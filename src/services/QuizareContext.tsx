import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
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
import {
  collection,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { auth, db, firebaseProjectId, firestoreDatabase, googleProvider } from './firebase';
import { OFFICIAL_CATEGORIES } from '../data/categories';
import { canAccessProtectedView } from '../domain/view-access';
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
  QuizStatus,
  UserProfile,
  UserRole,
} from '../types/domain';
import { createQuizThroughApi, fetchEligibleMembers, fetchMyEntitlement, fetchMyProfile, fetchMyQuizWorkspace, fetchMyRegistrations, fetchMyResults, fetchVerifiedLeaderboard, registerForCompetition, submitQuizModeration, submitQuizReview, updateMyProfile, isTrustedApiConfigured } from './quizareApi';

export type AppView =
  | 'home'
  | 'public-profile'
  | 'learn'
  | 'build'
  | 'coach'
  | 'community'
  | 'discover'
  | 'quiz-details'
  | 'live-arena'
  | 'results'
  | 'create'
  | 'review'
  | 'dashboard'
  | 'profile'
  | 'admin';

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
  paidAccess: boolean;
  paidAccessLoading: boolean;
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
  quizDiscoveryStatus: 'loading' | 'ready' | 'error';
  questionsByQuiz: Record<string, QuizQuestionPublic[]>;
  registrations: QuizRegistration[];
  transactions: PaymentTransaction[];
  leaderboardsByQuiz: Record<string, LeaderboardEntry[]>;
  achievements: AchievementRecord[];
  auditLogs: AuditLogEntry[];
  getAnswerKeysForAuthorizedActor: (quizId: string) => QuizAnswerKey[];
  refreshMyQuizWorkspace: () => Promise<void>;
  registerForQuiz: (quizId: string, inviteCode?: string) => Promise<{ ok: boolean; message: string }>;
  createQuizWithQuestions: (params: {
    quiz: QuizCreationInput;
    questions: QuizQuestionPublic[];
    answerKeys: QuizAnswerKey[];
    submitImmediately: boolean;
  }) => Promise<{ ok: boolean; quizId?: string; message: string }>;
  submitReviewerAction: (params: {
    quizId: string;
    decision: 'APPROVED' | 'CHANGES_REQUESTED';
    note: string;
    flags: QuestionFlag[];
  }) => Promise<{ ok: boolean; message: string }>;
  submitModeratorAction: (params: {
    quizId: string;
    targetStatus: QuizStatus;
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
  // The first Firebase callback resolves the persisted session; it must not
  // undo public navigation that a visitor makes while that check is pending.
  const hasResolvedInitialAuthState = useRef(false);

  useEffect(() => {
    const syncFromBrowserHistory = () => {
      const route = readRouteFromLocation(window.location);
      setActiveView(route.view);
      setSelectedQuizId(route.quizId);
    };
    window.addEventListener('popstate', syncFromBrowserHistory);
    return () => window.removeEventListener('popstate', syncFromBrowserHistory);
  }, []);

  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [paidAccess, setPaidAccess] = useState(false);
  const [paidAccessLoading, setPaidAccessLoading] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Production state is empty until authoritative Firebase/API records arrive.
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [categories] = useState<Category[]>(OFFICIAL_CATEGORIES);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [quizDiscoveryStatus, setQuizDiscoveryStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [questionsByQuiz, setQuestionsByQuiz] = useState<Record<string, QuizQuestionPublic[]>>({});
  const [answerKeysByQuiz, setAnswerKeysByQuiz] = useState<Record<string, QuizAnswerKey[]>>({});
  const [registrations, setRegistrations] = useState<QuizRegistration[]>([]);
  const [transactions] = useState<PaymentTransaction[]>([]);
  const [leaderboardsByQuiz, setLeaderboardsByQuiz] = useState<Record<string, LeaderboardEntry[]>>({});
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
      const isInitialAuthState = !hasResolvedInitialAuthState.current;
      hasResolvedInitialAuthState.current = true;
      setAuthReady(false);
      setFirebaseUser(fbUser);
      setPaidAccess(false);
      setPaidAccessLoading(Boolean(fbUser));
      if (fbUser && isTrustedApiConfigured) {
        void fetchMyEntitlement()
          .then((entitlement) => { if (active) setPaidAccess(entitlement.paidAccess === true); })
          .catch((error) => { if (active) { setPaidAccess(false); console.warn("Paid membership could not be verified; paid workspaces remain locked.", error); } })
          .finally(() => { if (active) setPaidAccessLoading(false); });
      } else if (!fbUser) {
        setPaidAccessLoading(false);
      }
      if (!fbUser) {
        setUsers([]);
        setQuizzes([]);
        setRegistrations([]);
        setQuestionsByQuiz({});
        setAnswerKeysByQuiz({});
        setLeaderboardsByQuiz({});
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
        const tokenResult = await getIdTokenResult(fbUser);
        const claims = tokenResult.claims;
        const claimedRoles = Array.isArray(claims.roles)
          ? claims.roles.filter((role): role is UserRole =>
              ['PARTICIPANT', 'CREATOR', 'REVIEWER', 'MODERATOR', 'ADMIN'].includes(String(role))
            )
          : [];
        roles = [...new Set<UserRole>([
          ...roles,
          ...claimedRoles,
          ...(claims.admin === true ? ['ADMIN' as UserRole] : []),
        ])];
      } catch (error) {
        console.warn('Unable to read trusted QUIZARE role claims:', error);
      }

      if (!active) return;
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
        if (!active) return;
        setUsers((previous) => {
          const existing = previous.find((item) => item.uid === fbUser.uid);
          return [{
            ...fallbackProfile,
            ...persisted,
            email: persisted.email || fbUser.email || '',
            // Firebase Authentication is authoritative for email verification.
            // The persisted application profile may contain an older/stale value.
            emailVerified: fbUser.emailVerified,
            // An in-flight first profile read must not erase a newer profile
            // already saved by registration or the profile editor.
            phoneNumber: persisted.phoneNumber ?? existing?.phoneNumber,
            roles: [...new Set<UserRole>([
              ...roles,
              ...(Array.isArray(persisted.roles) ? persisted.roles.filter((role): role is UserRole =>
                ['PARTICIPANT', 'CREATOR', 'REVIEWER', 'MODERATOR', 'ADMIN'].includes(String(role))
              ) : []),
            ])],
            totalEarningsMinor: persisted.totalEarningsMinor ?? 0,
          }];
        });
      } catch (error) {
        console.warn('Trusted member profile could not be loaded:', error);
        if (!active) return;
        setUsers([fallbackProfile]);
      }
      if (active) setAuthReady(true);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Public published quizzes are discoverable without signing in.
  useEffect(() => {
    if (!authReady) return;

    setQuizDiscoveryStatus('loading');
    const publicQuizzesQuery = query(collection(db, 'quizzes'), where('visibility', '==', 'PUBLIC'));
    const unsubQuizzes = onSnapshot(
      publicQuizzesQuery,
      (snapshot) => {
        const remoteQuizzes: Quiz[] = snapshot.docs.map((d) => d.data() as Quiz).filter((quiz) => quiz.id && quiz.title);
        setQuizDiscoveryStatus('ready');
        setQuizzes((previous) => {
          const safePrevious = Array.isArray(previous) ? previous : [];
          const privateWorkspace = firebaseUser
            ? safePrevious.filter((quiz) => quiz.visibility === 'PRIVATE' && [quiz.creatorId, quiz.reviewerId, quiz.moderatorId].includes(firebaseUser.uid))
            : [];
          const merged = new Map(remoteQuizzes.map((quiz) => [quiz.id, quiz]));
          privateWorkspace.forEach((quiz) => merged.set(quiz.id, quiz));
          return Array.from(merged.values());
        });
      },
      (err) => {
        setQuizDiscoveryStatus('error');
        console.error('Public quiz discovery failed. Check that this preview is connected to the intended Firebase project and that its deployed Firestore rules match the repository.', {
          projectId: firebaseProjectId,
          databaseId: firestoreDatabase,
          operationType: 'list',
          path: 'quizzes',
          authState: !firebaseUser ? 'signed-out' : firebaseUser.emailVerified ? 'verified' : 'unverified',
          error: err instanceof Error ? err.message : String(err),
        });
      }
    );

    return () => unsubQuizzes();
  }, [authReady, firebaseUser]);

  // Load the authenticated member's private and assigned quiz workspace from the trusted API.
  useEffect(() => {
    if (!authReady || !firebaseUser || !isTrustedApiConfigured) return;
    let active = true;
    void fetchMyRegistrations()
      .then((remoteRegistrations) => { if (active) setRegistrations(Array.isArray(remoteRegistrations) ? remoteRegistrations : []); })
      .catch((error: unknown) => { if (active) console.warn('Member registrations could not be loaded:', error); });

    void Promise.all([fetchMyQuizWorkspace(), fetchEligibleMembers()])
      .then(([workspace, eligibleMembers]) => {
        if (!active) return;
        const workspaceQuizzes = Array.isArray(workspace?.quizzes) ? workspace.quizzes : [];
        const questionsByQuiz = workspace?.questionsByQuiz && typeof workspace.questionsByQuiz === 'object' && !Array.isArray(workspace.questionsByQuiz) ? workspace.questionsByQuiz : {};
        const answerKeysByQuiz = workspace?.answerKeysByQuiz && typeof workspace.answerKeysByQuiz === 'object' && !Array.isArray(workspace.answerKeysByQuiz) ? workspace.answerKeysByQuiz : {};
        const inviteCodesByQuiz = workspace?.inviteCodesByQuiz && typeof workspace.inviteCodesByQuiz === 'object' && !Array.isArray(workspace.inviteCodesByQuiz) ? workspace.inviteCodesByQuiz : {};
        const safeEligibleMembers = Array.isArray(eligibleMembers) ? eligibleMembers : [];
        setQuizzes((previous) => {
          const publicRemote = (Array.isArray(previous) ? previous : []).filter((quiz) => quiz.visibility === 'PUBLIC');
          const merged = new Map(publicRemote.map((quiz) => [quiz.id, quiz]));
          workspaceQuizzes.forEach((quiz) => merged.set(quiz.id, {
            ...quiz,
            ...(inviteCodesByQuiz[quiz.id] ? { inviteCode: inviteCodesByQuiz[quiz.id] } : {}),
          }));
          return Array.from(merged.values());
        });
        setQuestionsByQuiz((previous) => ({ ...(previous && typeof previous === 'object' ? previous : {}), ...questionsByQuiz }));
        setAnswerKeysByQuiz((previous) => ({ ...(previous && typeof previous === 'object' ? previous : {}), ...answerKeysByQuiz }));
        setUsers((previous) => {
          const safePrevious = Array.isArray(previous) ? previous : [];
          const currentProfile = safePrevious.find((user) => user.uid === firebaseUser.uid);
          const members = safeEligibleMembers.map((member): UserProfile => ({
            uid: member.uid, displayName: member.displayName, handle: member.handle,
            email: '', bio: '', roles: ['PARTICIPANT'], quizzesPlayed: 0,
            quizzesWon: 0, totalEarningsMinor: 0, emailVerified: true,
          }));
          return currentProfile ? [currentProfile, ...members] : members;
        });
      })
      .catch((error: unknown) => {
        if (active) console.warn('Trusted quiz workspace is not available yet:', error);
      });
    return () => { active = false; };
  }, [authReady, firebaseUser]);

  // Hydrate verified standings for authenticated members from the trusted results API.
  useEffect(() => {
    if (!authReady || !firebaseUser || !isTrustedApiConfigured) return;
    let active = true;
    void fetchMyResults().then(async (results) => {
      const safeResults = Array.isArray(results) ? results : [];
      const finalizedQuizIds = [...new Set(safeResults.filter((item) => item?.finalized && typeof item.quizId === 'string').map((item) => item.quizId))];
      const boards = await Promise.all(finalizedQuizIds.map(async (quizId) => ({
        quizId,
        board: await fetchVerifiedLeaderboard(quizId),
      })));
      if (!active) return;
      setLeaderboardsByQuiz((previous) => {
        const next = { ...previous };
        for (const { quizId, board } of boards) {
          next[quizId] = (Array.isArray(board?.leaderboard) ? board.leaderboard : []).map((entry) => ({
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
          }));
        }
        return next;
      });
    }).catch((error: unknown) => {
      if (active) console.warn('Verified member results are not available yet:', error);
    });
    return () => { active = false; };
  }, [authReady, firebaseUser, quizzes]);

  const currentUser: UserProfile | null = useMemo(() => {
    if (!firebaseUser) return null;
    return users.find((user) => user.uid === firebaseUser.uid) ?? null;
  }, [firebaseUser, users]);

  const toggleTheme = () => setTheme((t) => (t === 'light' ? 'dark' : 'light'));

  const navigate = (view: AppView, quizId?: string) => {
    const protectedViews = ['create', 'review', 'dashboard', 'profile', 'admin', 'live-arena'] as const;
    if ((protectedViews as readonly string[]).includes(view)) {
      if (!authReady) {
        showToast('Checking your account access. Please try again in a moment.', 'neutral');
        return;
      }
      const access = canAccessProtectedView(view as (typeof protectedViews)[number], {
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
          currentUser?.roles.includes('ADMIN') && quizzes.some((quiz) => quiz.id === targetQuizId),
        );
        if (!targetQuizId || (!hasRegistration && !isAuthorizedAdminPreview)) {
          showToast('Register for this competition before entering the Live Arena.', 'error');
          setActiveView('quiz-details');
          return;
        }
      }
    }
    const targetQuizId = quizId ?? (view === 'quiz-details' || view === 'live-arena' || view === 'results' ? selectedQuizId : '');
    // Every explicit administrator preview entry starts a new isolated preview.
    // Clearing at the navigation boundary is reliable for both browser Back and
    // in-app exits, and avoids carrying a stale attempt ID into a new session.
    if (view === 'live-arena' && currentUser?.roles.includes('ADMIN') && targetQuizId) {
      try {
        window.sessionStorage.removeItem(`quizare:preview-session:${targetQuizId}`);
      } catch {
        // Storage may be unavailable in restricted browser contexts.
      }
    }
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
      const savedProfile = await updateMyProfile({
        displayName: name.trim().slice(0, 80),
        handle: profile.handle,
        bio: profile.bio,
        phoneNumber,
      });
      // Registration and the auth-state hydration callback can overlap. Keep
      // the server-confirmed profile in context immediately so a stale first
      // GET cannot route a just-registered member back to phone completion.
      setUsers((previous) => {
        const existing = previous.find((item) => item.uid === cred.user.uid);
        const registeredProfile: UserProfile = {
          uid: cred.user.uid,
          displayName: savedProfile.displayName,
          handle: savedProfile.handle,
          email: savedProfile.email || cred.user.email || email,
          phoneNumber: savedProfile.phoneNumber ?? phoneNumber,
          bio: savedProfile.bio,
          roles: savedProfile.roles,
          quizzesPlayed: savedProfile.quizzesPlayed,
          quizzesWon: savedProfile.quizzesWon,
          totalEarningsMinor: savedProfile.totalEarningsMinor ?? 0,
          emailVerified: cred.user.emailVerified,
          suspended: savedProfile.suspended,
        };
        return [existing ? { ...registeredProfile, ...existing, phoneNumber: registeredProfile.phoneNumber } : registeredProfile,
          ...previous.filter((item) => item.uid !== cred.user.uid)];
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
    await firebaseUser.getIdToken(true);
    setUsers((previous) => (Array.isArray(previous) ? previous : []).map((user) => user.uid === firebaseUser.uid
      ? { ...user, emailVerified: firebaseUser.emailVerified }
      : user));
    if (firebaseUser.emailVerified) {
      setAuthModalOpen(false);
      navigate('dashboard');
      showToast('Email verified. Welcome to your QUIZARE profile.', 'success');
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
        emailVerified: saved.emailVerified,
        roles: saved.roles,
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

  const refreshMyQuizWorkspace = async () => {
    if (!firebaseUser) throw new Error('Sign in to refresh your quiz workspace.');
    const workspace = await fetchMyQuizWorkspace();
    const workspaceQuizzes = Array.isArray(workspace?.quizzes) ? workspace.quizzes : [];
    const questionsByQuiz = workspace?.questionsByQuiz && typeof workspace.questionsByQuiz === 'object' && !Array.isArray(workspace.questionsByQuiz) ? workspace.questionsByQuiz : {};
    const answerKeysByQuiz = workspace?.answerKeysByQuiz && typeof workspace.answerKeysByQuiz === 'object' && !Array.isArray(workspace.answerKeysByQuiz) ? workspace.answerKeysByQuiz : {};
    const inviteCodesByQuiz = workspace?.inviteCodesByQuiz && typeof workspace.inviteCodesByQuiz === 'object' && !Array.isArray(workspace.inviteCodesByQuiz) ? workspace.inviteCodesByQuiz : {};
    setQuizzes((previous) => {
      const publicRemote = (Array.isArray(previous) ? previous : []).filter((quiz) => quiz.visibility === 'PUBLIC');
      const merged = new Map(publicRemote.map((quiz) => [quiz.id, quiz]));
      workspaceQuizzes.forEach((quiz) => merged.set(quiz.id, {
        ...quiz,
        ...(inviteCodesByQuiz[quiz.id] ? { inviteCode: inviteCodesByQuiz[quiz.id] } : {}),
      }));
      return Array.from(merged.values());
    });
    setQuestionsByQuiz((previous) => ({ ...(previous && typeof previous === 'object' ? previous : {}), ...questionsByQuiz }));
    setAnswerKeysByQuiz((previous) => ({ ...(previous && typeof previous === 'object' ? previous : {}), ...answerKeysByQuiz }));
  };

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
      appendAudit(submitImmediately ? 'QUIZ_SUBMITTED_FOR_REVIEW' : 'QUIZ_DRAFT_SAVED', newQuiz.id, `${currentUser.displayName} created "${newQuiz.title}".`);
      return { ok: true, quizId: newQuiz.id, message: result.message };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Unable to save this quiz.' };
    }
  };

  const submitReviewerAction: QuizareContextValue['submitReviewerAction'] = async ({ quizId, decision, note, flags }) => {
    if (!firebaseUser || !currentUser) return { ok: false, message: 'Sign in with your QUIZARE account to review quizzes.' };
    if (!quizzes.some((item) => item.id === quizId)) return { ok: false, message: 'Quiz not found.' };
    try {
      const result = await submitQuizReview({ quizId, decision, note, flags });
      setQuizzes((previous) => (Array.isArray(previous) ? previous : []).map((item) => item.id === quizId ? { ...item, status: decision, reviewerApproved: decision === 'APPROVED', reviewNote: note, questionFlags: flags, updatedAtMs: Date.now() } : item));
      appendAudit(`REVIEW_${decision}`, quizId, note);
      return { ok: true, message: result.message };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Unable to record reviewer decision.' };
    }
  };

  const submitModeratorAction: QuizareContextValue['submitModeratorAction'] = async ({ quizId, targetStatus, note }) => {
    if (!firebaseUser || !currentUser) return { ok: false, message: 'Sign in with your QUIZARE account to moderate quizzes.' };
    if (!quizzes.some((item) => item.id === quizId)) return { ok: false, message: 'Quiz not found.' };
    const decision = targetStatus === 'SUSPENDED' ? 'SUSPENDED' : targetStatus === 'CHANGES_REQUESTED' ? 'REJECTED' : 'APPROVED';
    try {
      const result = await submitQuizModeration({ quizId, decision, note });
      const nextStatus: QuizStatus = decision === 'APPROVED' ? 'REGISTRATION_OPEN' : decision === 'SUSPENDED' ? 'SUSPENDED' : 'CHANGES_REQUESTED';
      setQuizzes((previous) => (Array.isArray(previous) ? previous : []).map((item) => item.id === quizId ? { ...item, status: nextStatus, moderatorApproved: decision === 'APPROVED', moderationNote: note, updatedAtMs: Date.now() } : item));
      appendAudit(`MODERATION_${decision}`, quizId, note);
      return { ok: true, message: result.message };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Unable to record moderation decision.' };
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
        paidAccess,
        paidAccessLoading,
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
        quizDiscoveryStatus,
        questionsByQuiz,
        registrations,
        transactions,
        leaderboardsByQuiz,
        achievements,
        auditLogs,
        getAnswerKeysForAuthorizedActor,
        refreshMyQuizWorkspace,
        registerForQuiz,
        createQuizWithQuestions,
        submitReviewerAction,
        submitModeratorAction,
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
