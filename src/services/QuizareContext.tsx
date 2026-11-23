import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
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
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import {
  SEED_ACHIEVEMENTS,
  SEED_ANSWER_KEYS,
  SEED_AUDIT_LOGS,
  SEED_CATEGORIES,
  SEED_COMMENTS,
  SEED_COMPLETED_LEADERBOARD,
  SEED_DISCUSSIONS,
  SEED_FAIRPLAY_CASES,
  SEED_QUESTIONS,
  SEED_QUIZZES,
  SEED_REGISTRATIONS,
  SEED_REPORTS,
  SEED_TRANSACTIONS,
  SEED_USERS,
} from '../data/seedData';
import type {
  AchievementRecord,
  AuditLogEntry,
  Category,
  DiscussionComment,
  DiscussionThread,
  FairPlayAttemptTelemetry,
  FairPlayReviewCase,
  LeaderboardEntry,
  PaymentTransaction,
  QuestionFlag,
  Quiz,
  QuizAnswerKey,
  QuizQuestionPublic,
  QuizRegistration,
  QuizStatus,
  ReportRecord,
  UserProfile,
  UserRole,
} from '../types/domain';
import { checkRegistrationEligibility } from '../domain/registration';
import { calculateFeeBreakdown } from '../domain/payments';
import { buildLeaderboard } from '../domain/scoring';
import { evaluateFairPlayRisk } from '../domain/fairplay';
import { canTransitionQuizStatus, type ActorRoleForTransition } from '../domain/workflow';
import { createQuizThroughApi, fetchEligibleMembers, fetchMyProfile, fetchMyQuizWorkspace, fetchMyRegistrations, fetchMyResults, fetchVerifiedLeaderboard, registerForCompetition, submitQuizModeration, submitQuizReview, updateMyProfile, fetchCommunityWorkspace, createDiscussionThroughApi, addDiscussionCommentThroughApi, toggleDiscussionFollowThroughApi, createReportThroughApi, fetchModerationReportsThroughApi, updateReportThroughApi } from './quizareApi';

export type AppView =
  | 'discover'
  | 'quiz-details'
  | 'live-arena'
  | 'results'
  | 'create'
  | 'review'
  | 'discussions'
  | 'dashboard'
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
  authModalOpen: boolean;
  setAuthModalOpen: (open: boolean) => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (name: string, email: string, password: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshEmailVerificationStatus: () => Promise<void>;
  signOutUser: () => Promise<void>;
  switchDemoPersona: (uid: string) => void;
  updateCurrentUserProfile: (updates: { displayName: string; handle: string; bio: string }) => Promise<{ ok: boolean; message: string }>;
  users: UserProfile[];
  categories: Category[];
  quizzes: Quiz[];
  questionsByQuiz: Record<string, QuizQuestionPublic[]>;
  registrations: QuizRegistration[];
  transactions: PaymentTransaction[];
  leaderboardsByQuiz: Record<string, LeaderboardEntry[]>;
  fairPlayCases: FairPlayReviewCase[];
  discussions: DiscussionThread[];
  comments: DiscussionComment[];
  followedDiscussionIds: string[];
  reports: ReportRecord[];
  achievements: AchievementRecord[];
  auditLogs: AuditLogEntry[];
  getAnswerKeysForAuthorizedActor: (quizId: string) => QuizAnswerKey[];
  registerForQuiz: (quizId: string, inviteCode?: string) => Promise<{ ok: boolean; message: string }>;
  createQuizWithQuestions: (params: {
    quiz: Omit<Quiz, 'id' | 'registeredCount' | 'reviewerApproved' | 'moderatorApproved' | 'questionFlags' | 'createdAtMs' | 'updatedAtMs'>;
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
  completeLiveAttempt: (telemetry: FairPlayAttemptTelemetry) => {
    ok: boolean;
    leaderboard?: LeaderboardEntry[];
    fairPlayCase?: FairPlayReviewCase;
    answerKeys?: QuizAnswerKey[];
  };
  resolveFairPlayCase: (
    attemptId: string,
    decision: 'CLEARED_BY_MODERATOR' | 'DISQUALIFIED_BY_MODERATOR',
    note: string
  ) => void;
  submitFairPlayAppeal: (attemptId: string, reason: string) => void;
  createDiscussionThread: (params: {
    scope: 'QUIZ' | 'CATEGORY';
    quizId?: string;
    categoryId: string;
    title: string;
    body: string;
    isAnnouncement?: boolean;
  }) => Promise<void>;
  addDiscussionComment: (discussionId: string, body: string) => Promise<void>;
  toggleFollowDiscussion: (discussionId: string) => Promise<void>;
  createReport: (params: {
    targetType: ReportRecord['targetType'];
    targetId: string;
    targetLabel: string;
    reason: string;
  }) => Promise<void>;
  resolveReport: (reportId: string, status: 'RESOLVED' | 'DISMISSED') => Promise<void>;
  proposeCustomCategory: (name: string, description: string) => Category;
  moderateCategory: (categoryId: string, status: 'APPROVED' | 'REJECTED') => void;
  updateUserRoles: (uid: string, roles: UserRole[]) => void;
  toggleUserSuspension: (uid: string) => void;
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

  const [activeView, setActiveView] = useState<AppView>('discover');
  const [selectedQuizId, setSelectedQuizId] = useState<string>(SEED_QUIZZES[0].id);

  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [demoUserId, setDemoUserId] = useState<string>('user-tunde');
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const [users, setUsers] = useState<UserProfile[]>(SEED_USERS);
  const [categories, setCategories] = useState<Category[]>(SEED_CATEGORIES);
  const [quizzes, setQuizzes] = useState<Quiz[]>(SEED_QUIZZES);
  const [questionsByQuiz, setQuestionsByQuiz] = useState<Record<string, QuizQuestionPublic[]>>(SEED_QUESTIONS);
  const [answerKeysByQuiz, setAnswerKeysByQuiz] = useState<Record<string, QuizAnswerKey[]>>(SEED_ANSWER_KEYS);
  const [registrations, setRegistrations] = useState<QuizRegistration[]>(SEED_REGISTRATIONS);
  const [transactions, setTransactions] = useState<PaymentTransaction[]>(SEED_TRANSACTIONS);
  const [leaderboardsByQuiz, setLeaderboardsByQuiz] = useState<Record<string, LeaderboardEntry[]>>({
    'quiz-completed-classic': SEED_COMPLETED_LEADERBOARD,
  });
  const [fairPlayCases, setFairPlayCases] = useState<FairPlayReviewCase[]>(SEED_FAIRPLAY_CASES);
  const [discussions, setDiscussions] = useState<DiscussionThread[]>(SEED_DISCUSSIONS);
  const [comments, setComments] = useState<DiscussionComment[]>(SEED_COMMENTS);
  const [followedDiscussionIds, setFollowedDiscussionIds] = useState<string[]>(['disc-med-1']);
  const [reports, setReports] = useState<ReportRecord[]>(SEED_REPORTS);
  const [achievements] = useState<AchievementRecord[]>(SEED_ACHIEVEMENTS);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(SEED_AUDIT_LOGS);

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

  // Handle ?autostart=1 for immediate live arena prototyping
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      setSelectedQuizId(SEED_QUIZZES[0].id);
      setActiveView('live-arena');
    }
  }, []);

  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      setAuthReady(false);
      setFirebaseUser(fbUser);
      if (!fbUser) {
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
      try {
        const persisted = await fetchMyProfile();
        if (!active) return;
        setUsers([{ ...fallbackProfile, ...persisted, email: persisted.email || fbUser.email || '',
          roles: [...new Set<UserRole>([...roles, ...persisted.roles])],
          totalEarningsMinor: persisted.totalEarningsMinor ?? 0 }]);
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

  // Attach Firestore snapshot listener ONLY when auth is ready and authenticated
  useEffect(() => {
    if (!authReady || !firebaseUser) return;

    const publicQuizzesQuery = query(collection(db, 'quizzes'), where('visibility', '==', 'PUBLIC'));
    const unsubQuizzes = onSnapshot(
      publicQuizzesQuery,
      (snapshot) => {
        const remoteQuizzes: Quiz[] = snapshot.docs.map((d) => d.data() as Quiz).filter((quiz) => quiz.id && quiz.title);
        setQuizzes((previous) => {
          const merged = new Map(remoteQuizzes.map((quiz) => [quiz.id, quiz]));
          previous
            .filter((quiz) => quiz.visibility === 'PRIVATE' && [quiz.creatorId, quiz.reviewerId, quiz.moderatorId].includes(firebaseUser.uid))
            .forEach((quiz) => merged.set(quiz.id, quiz));
          return Array.from(merged.values());
        });
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, 'quizzes');
      }
    );

    return () => unsubQuizzes();
  }, [authReady, firebaseUser]);

  // Load the authenticated member's private and assigned quiz workspace from the trusted API.
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    let active = true;
    void fetchMyRegistrations()
      .then((remoteRegistrations) => { if (active) setRegistrations(remoteRegistrations); })
      .catch((error: unknown) => { if (active) console.warn('Member registrations could not be loaded:', error); });

    void Promise.all([fetchMyQuizWorkspace(), fetchEligibleMembers()])
      .then(([workspace, eligibleMembers]) => {
        if (!active) return;
        setQuizzes((previous) => {
          const publicRemote = previous.filter((quiz) => quiz.visibility === 'PUBLIC');
          const merged = new Map(publicRemote.map((quiz) => [quiz.id, quiz]));
          workspace.quizzes.forEach((quiz) => merged.set(quiz.id, {
            ...quiz,
            ...(workspace.inviteCodesByQuiz[quiz.id] ? { inviteCode: workspace.inviteCodesByQuiz[quiz.id] } : {}),
          }));
          return Array.from(merged.values());
        });
        setQuestionsByQuiz((previous) => ({ ...previous, ...workspace.questionsByQuiz }));
        setAnswerKeysByQuiz((previous) => ({ ...previous, ...workspace.answerKeysByQuiz }));
        setUsers((previous) => {
          const currentProfile = previous.find((user) => user.uid === firebaseUser.uid);
          const members = eligibleMembers.map((member): UserProfile => ({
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

  // Hydrate trusted community content and moderation reports for authenticated users.
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    let active = true;
    void fetchCommunityWorkspace().then((workspace) => {
      if (!active) return;
      setDiscussions(workspace.discussions);
      setComments(workspace.comments);
      setFollowedDiscussionIds(workspace.followedDiscussionIds);
    }).catch((error: unknown) => { if (active) console.warn('Community workspace could not be loaded:', error); });
    void fetchModerationReportsThroughApi().then((remoteReports) => { if (active) setReports(remoteReports); })
      .catch(() => { /* The moderation queue is intentionally admin-only. */ });
    return () => { active = false; };
  }, [authReady, firebaseUser]);

  // Hydrate verified standings for authenticated members from the trusted results API.
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    let active = true;
    void fetchMyResults().then(async (results) => {
      const finalizedQuizIds = [...new Set(results.filter((item) => item.finalized).map((item) => item.quizId))];
      const boards = await Promise.all(finalizedQuizIds.map(async (quizId) => ({
        quizId,
        board: await fetchVerifiedLeaderboard(quizId),
      })));
      if (!active) return;
      setLeaderboardsByQuiz((previous) => {
        const next = { ...previous };
        for (const { quizId, board } of boards) {
          next[quizId] = board.leaderboard.map((entry) => ({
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
    if (firebaseUser) {
      return users.find((u) => u.uid === firebaseUser.uid) ?? null;
    }
    if (!demoUserId) return null;
    return users.find((u) => u.uid === demoUserId) ?? null;
  }, [firebaseUser, demoUserId, users]);

  const toggleTheme = () => setTheme((t) => (t === 'light' ? 'dark' : 'light'));

  const navigate = (view: AppView, quizId?: string) => {
    if (quizId) setSelectedQuizId(quizId);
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

  const registerWithEmail = async (name: string, email: string, password: string) => {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    await updateProfile(cred.user, { displayName: name.trim().slice(0, 80) });
    await sendEmailVerification(cred.user);
    setAuthModalOpen(false);
    showToast('Account created. Check your inbox to verify your email.', 'success');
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
    setUsers((previous) => previous.map((user) => user.uid === firebaseUser.uid
      ? { ...user, emailVerified: firebaseUser.emailVerified }
      : user));
    showToast(firebaseUser.emailVerified ? 'Your email is verified. Competition access is unlocked.' : 'We have not received email verification yet.', firebaseUser.emailVerified ? 'success' : 'neutral');
  };

  const signOutUser = async () => {
    if (firebaseUser) {
      await signOut(auth);
    }
    setDemoUserId('');
    showToast('Signed out.', 'neutral');
  };

  const switchDemoPersona = (uid: string) => {
    setDemoUserId(uid);
    const target = users.find((u) => u.uid === uid);
    setAuthModalOpen(false);
    if (target) {
      showToast(`Active sandbox persona: ${target.displayName}`, 'neutral');
    }
  };

  const updateCurrentUserProfile = async (updates: { displayName: string; handle: string; bio: string }) => {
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
      setUsers((previous) => previous.map((user) => user.uid === saved.uid ? {
        ...user,
        displayName: saved.displayName,
        handle: saved.handle,
        bio: saved.bio,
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

  const registerForQuiz = async (quizId: string, inviteCode?: string) => {
    const quiz = quizzes.find((q) => q.id === quizId);
    if (!quiz) return { ok: false, message: 'Quiz not found.' };
    if (!currentUser) {
      setAuthModalOpen(true);
      return { ok: false, message: 'Please sign in to register.' };
    }

    if (firebaseUser) {
      try {
        const result = await registerForCompetition(quizId, inviteCode);
        setRegistrations((previous) => [
          result.registration,
          ...previous.filter((item) => item.id !== result.registration.id),
        ]);
        setQuizzes((previous) => previous.map((item) => item.id === quizId
          ? { ...item, registeredCount: result.registeredCount }
          : item));
        return { ok: true, message: result.message };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : 'Unable to register for this competition.' };
      }
    }

    // Local demo personas remain available for UI evaluation only.
    const eligibility = checkRegistrationEligibility(quiz, currentUser.uid, registrations, Date.now(), inviteCode);
    if (!eligibility.allowed) return { ok: false, message: eligibility.reason || 'Not eligible to register.' };
    if (quiz.entryFeeMinor > 0) return { ok: false, message: 'Paid sandbox checkout is disabled. Use a free competition while payment processing is being implemented.' };

    const reg: QuizRegistration = {
      id: `reg_${quiz.id}_${currentUser.uid}`,
      quizId: quiz.id,
      userId: currentUser.uid,
      userName: currentUser.displayName,
      paymentStatus: 'FREE_CONFIRMED',
      registeredAtMs: Date.now(),
    };
    setRegistrations((prev) => [reg, ...prev]);
    setQuizzes((prev) => prev.map((item) => item.id === quiz.id ? { ...item, registeredCount: item.registeredCount + 1 } : item));
    appendAudit('REGISTRATION_CONFIRMED', quiz.id, `${currentUser.displayName} registered (FREE_CONFIRMED).`);
    return { ok: true, message: 'Demo registration confirmed locally.' };
  };

  const createQuizWithQuestions: QuizareContextValue['createQuizWithQuestions'] = async ({
    quiz, questions, answerKeys, submitImmediately,
  }) => {
    if (!currentUser) return { ok: false, message: 'Sign in required.' };

    if (firebaseUser) {
      try {
        const result = await createQuizThroughApi({ quiz, questions, answerKeys, submitImmediately });
        const newQuiz = result.quiz;
        setQuizzes((previous) => [newQuiz, ...previous.filter((item) => item.id !== newQuiz.id)]);
        setQuestionsByQuiz((previous) => ({ ...previous, [newQuiz.id]: questions.map((item, index) => ({ ...item, quizId: newQuiz.id, orderIndex: index })) }));
        setAnswerKeysByQuiz((previous) => ({ ...previous, [newQuiz.id]: answerKeys.map((item) => ({ ...item, quizId: newQuiz.id })) }));
        appendAudit(submitImmediately ? 'QUIZ_SUBMITTED_FOR_REVIEW' : 'QUIZ_DRAFT_SAVED', newQuiz.id, `${currentUser.displayName} created "${newQuiz.title}".`);
        return { ok: true, quizId: newQuiz.id, message: result.message };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : 'Unable to save this quiz.' };
      }
    }

    // Local demo persona only. Authenticated accounts must use the trusted API.
    const id = `quiz-${Date.now().toString(36)}`;
    const now = Date.now();
    const newQuiz: Quiz = {
      ...quiz, id, status: submitImmediately ? 'SUBMITTED_FOR_REVIEW' : 'DRAFT',
      registeredCount: 0, reviewerApproved: false, moderatorApproved: false,
      questionFlags: [], createdAtMs: now, updatedAtMs: now,
    };
    const normalizedQuestions = questions.map((q, idx) => ({ ...q, quizId: id, orderIndex: idx }));
    const normalizedKeys = answerKeys.map((k) => ({ ...k, quizId: id }));
    setQuizzes((prev) => [newQuiz, ...prev]);
    setQuestionsByQuiz((prev) => ({ ...prev, [id]: normalizedQuestions }));
    setAnswerKeysByQuiz((prev) => ({ ...prev, [id]: normalizedKeys }));
    appendAudit(submitImmediately ? 'QUIZ_SUBMITTED_FOR_REVIEW' : 'QUIZ_DRAFT_SAVED', id, `${currentUser.displayName} created "${newQuiz.title}".`);
    return { ok: true, quizId: id, message: submitImmediately ? 'Quiz submitted to appointed reviewer for accuracy verification.' : 'Quiz draft saved.' };
  };

  const submitReviewerAction: QuizareContextValue['submitReviewerAction'] = async ({ quizId, decision, note, flags }) => {
    if (!currentUser) return { ok: false, message: 'Sign in required.' };
    const quiz = quizzes.find((q) => q.id === quizId);
    if (!quiz) return { ok: false, message: 'Quiz not found.' };

    if (firebaseUser) {
      try {
        const result = await submitQuizReview({ quizId, decision, note, flags });
        setQuizzes((previous) => previous.map((item) => item.id === quizId ? {
          ...item, status: decision, reviewerApproved: decision === 'APPROVED',
          reviewNote: note, questionFlags: flags, updatedAtMs: Date.now(),
        } : item));
        appendAudit(`REVIEW_${decision}`, quizId, note);
        return { ok: true, message: result.message };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : 'Unable to record reviewer decision.' };
      }
    }

    const role: ActorRoleForTransition = currentUser.roles.includes('ADMIN') ? 'ADMIN' : 'REVIEWER';
    const check = canTransitionQuizStatus(quiz, currentUser.uid, role, decision);
    if (!check.allowed) return { ok: false, message: check.reason || 'Reviewer transition blocked.' };
    setQuizzes((prev) => prev.map((q) => q.id === quizId ? {
      ...q, status: decision, reviewerApproved: decision === 'APPROVED',
      reviewNote: note, questionFlags: flags, updatedAtMs: Date.now(),
    } : q));
    appendAudit(`REVIEW_${decision}`, quizId, note || `Reviewer set status to ${decision}.`);
    return { ok: true, message: `Reviewer decision recorded (${decision.replace(/_/g, ' ')}).` };
  };

  const submitModeratorAction: QuizareContextValue['submitModeratorAction'] = async ({ quizId, targetStatus, note }) => {
    if (!currentUser) return { ok: false, message: 'Sign in required.' };
    const quiz = quizzes.find((q) => q.id === quizId);
    if (!quiz) return { ok: false, message: 'Quiz not found.' };

    if (firebaseUser) {
      const decision = targetStatus === 'SUSPENDED' ? 'SUSPENDED' : targetStatus === 'CHANGES_REQUESTED' ? 'REJECTED' : 'APPROVED';
      try {
        const result = await submitQuizModeration({ quizId, decision, note });
        const nextStatus: QuizStatus = decision === 'APPROVED' ? 'REGISTRATION_OPEN' : decision === 'SUSPENDED' ? 'SUSPENDED' : decision === 'REJECTED' ? 'CHANGES_REQUESTED' : 'APPROVED';
        setQuizzes((previous) => previous.map((item) => item.id === quizId ? {
          ...item, status: nextStatus, moderatorApproved: decision === 'APPROVED',
          moderationNote: note, updatedAtMs: Date.now(),
        } : item));
        appendAudit(`MODERATION_${decision}`, quizId, note);
        return { ok: true, message: result.message };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : 'Unable to record moderation decision.' };
      }
    }

    const role: ActorRoleForTransition = currentUser.roles.includes('ADMIN') ? 'ADMIN' : 'MODERATOR';
    const check = canTransitionQuizStatus(quiz, currentUser.uid, role, targetStatus);
    if (!check.allowed) return { ok: false, message: check.reason || 'Moderator transition blocked.' };
    setQuizzes((prev) => prev.map((q) => q.id === quizId ? {
      ...q, status: targetStatus,
      moderatorApproved: ['PUBLISHED', 'REGISTRATION_OPEN'].includes(targetStatus) ? true : q.moderatorApproved,
      moderationNote: note, updatedAtMs: Date.now(),
    } : q));
    appendAudit(`MODERATION_${targetStatus}`, quizId, note || `Moderator transitioned quiz to ${targetStatus}.`);
    return { ok: true, message: `Quiz transitioned to ${targetStatus.replace(/_/g, ' ')}.` };
  };

  const completeLiveAttempt: QuizareContextValue['completeLiveAttempt'] = (telemetry) => {
    const quiz = quizzes.find((q) => q.id === telemetry.quizId);
    if (!quiz) return { ok: false };
    const keys = answerKeysByQuiz[quiz.id] ?? [];
    const fairPlayCase = evaluateFairPlayRisk(telemetry);

    if (fairPlayCase.status === 'FLAGGED_FOR_REVIEW') {
      setFairPlayCases((prev) => [fairPlayCase, ...prev.filter((c) => c.attemptId !== fairPlayCase.attemptId)]);
    }

    const breakdown = calculateFeeBreakdown(quiz.entryFeeMinor, quiz.currency);
    const totalRegistrants = Math.max(quiz.registeredCount, 1);
    const netPoolMinor = breakdown.netPrizeContributionMinor * totalRegistrants;

    const existingSampleBoard = leaderboardsByQuiz[quiz.id] ?? [];
    const fallbackCompetitors = [
      {
        userId: 'user-tunde',
        userName: 'Tunde Balogun',
        handle: 'tunde_econ',
        completedAtMs: (telemetry.completedAtMs ?? Date.now()) + 1200,
        answers: keys.slice(0, Math.max(1, keys.length - 1)).map((k) => ({
          questionId: k.questionId,
          selectedOptionIndex: k.correctOptionIndex,
          responseMs: 3200,
          submittedAtMs: Date.now(),
          timedOut: false,
        })),
      },
      {
        userId: 'user-zainab',
        userName: 'Zainab Musa',
        handle: 'zainab_mod',
        completedAtMs: (telemetry.completedAtMs ?? Date.now()) + 2400,
        answers: keys.slice(0, Math.max(1, keys.length - 2)).map((k) => ({
          questionId: k.questionId,
          selectedOptionIndex: k.correctOptionIndex,
          responseMs: 3800,
          submittedAtMs: Date.now(),
          timedOut: false,
        })),
      },
      {
        userId: 'user-chinedu',
        userName: 'Chinedu Eze',
        handle: 'chinedu_admin',
        completedAtMs: (telemetry.completedAtMs ?? Date.now()) + 3100,
        answers: keys.slice(0, Math.max(1, keys.length - 1)).map((k) => ({
          questionId: k.questionId,
          selectedOptionIndex: k.correctOptionIndex,
          responseMs: 4100,
          submittedAtMs: Date.now(),
          timedOut: false,
        })),
      },
    ]
      .filter((c) => c.userId !== telemetry.userId && c.userId !== quiz.creatorId)
      .slice(0, 2);

    const syntheticCompetitors =
      existingSampleBoard.length > 0
        ? existingSampleBoard.filter((e) => e.userId !== telemetry.userId)
        : fallbackCompetitors;

    const submissions = [
      {
        userId: telemetry.userId,
        userName: telemetry.userName,
        handle: currentUser?.handle || 'competitor',
        answers: telemetry.answers,
        completedAtMs: telemetry.completedAtMs ?? Date.now(),
        flaggedForReview: fairPlayCase.status === 'FLAGGED_FOR_REVIEW',
      },
      ...syntheticCompetitors.map((c) => {
        if ('answers' in c) return c;
        return {
          userId: c.userId,
          userName: c.userName,
          handle: c.handle,
          answers: keys.slice(0, c.correctCount).map((k) => ({
            questionId: k.questionId,
            selectedOptionIndex: k.correctOptionIndex,
            responseMs: Math.round(c.totalResponseMs / Math.max(1, c.correctCount)),
            submittedAtMs: c.completedAtMs,
            timedOut: false,
          })),
          completedAtMs: c.completedAtMs,
          flaggedForReview: c.completionStatus === 'UNDER_REVIEW',
        };
      }),
    ];

    const leaderboard = buildLeaderboard(
      submissions,
      keys,
      quiz.scoringConfig,
      netPoolMinor,
      quiz.prizeSplit
    );

    setLeaderboardsByQuiz((prev) => ({ ...prev, [quiz.id]: leaderboard }));
    appendAudit(
      'ATTEMPT_COMPLETED',
      quiz.id,
      `${telemetry.userName} completed live round (FairPlay: ${fairPlayCase.status}).`
    );

    return { ok: true, leaderboard, fairPlayCase, answerKeys: keys };
  };

  const resolveFairPlayCase = (
    attemptId: string,
    decision: 'CLEARED_BY_MODERATOR' | 'DISQUALIFIED_BY_MODERATOR',
    note: string
  ) => {
    setFairPlayCases((prev) =>
      prev.map((c) =>
        c.attemptId === attemptId ? { ...c, status: decision, moderatorDecisionNote: note } : c
      )
    );
    appendAudit(`FAIRPLAY_${decision}`, attemptId, note || `Moderator resolved FairPlay flag.`);
    showToast('FairPlay review decision saved.', 'success');
  };

  const submitFairPlayAppeal = (attemptId: string, reason: string) => {
    setFairPlayCases((prev) =>
      prev.map((c) =>
        c.attemptId === attemptId ? { ...c, status: 'APPEAL_SUBMITTED', appealNote: reason } : c
      )
    );
    if (currentUser) {
      setReports((prev) => [
        {
          id: `rep_${Date.now()}`,
          targetType: 'FAIRPLAY_APPEAL',
          targetId: attemptId,
          targetLabel: `${currentUser.displayName} — FairPlay Appeal`,
          reporterId: currentUser.uid,
          reporterName: currentUser.displayName,
          reason,
          status: 'OPEN',
          createdAtMs: Date.now(),
        },
        ...prev,
      ]);
    }
    showToast('Appeal submitted to moderation team.', 'success');
  };

  const createDiscussionThread: QuizareContextValue['createDiscussionThread'] = async (params) => {
    if (!currentUser) { setAuthModalOpen(true); return; }
    if (firebaseUser) {
      try { const thread = await createDiscussionThroughApi(params); setDiscussions((prev) => [thread, ...prev.filter((item) => item.id !== thread.id)]); showToast('Discussion published.', 'success'); }
      catch (error) { showToast(error instanceof Error ? error.message : 'Discussion could not be published.', 'error'); }
      return;
    }
    const category = categories.find((item) => item.id === params.categoryId);
    const thread: DiscussionThread = { id: `disc_${Date.now().toString(36)}`, scope: params.scope, quizId: params.quizId, categoryId: params.categoryId, categoryName: category?.name || 'General Knowledge', title: params.title.trim(), body: params.body.trim(), authorId: currentUser.uid, authorName: currentUser.displayName, isPinned: false, isAnnouncement: false, followersCount: 1, createdAtMs: Date.now() };
    setDiscussions((prev) => [thread, ...prev]); showToast('Discussion published in demo mode.', 'success');
  };

  const addDiscussionComment = async (discussionId: string, body: string) => {
    if (!currentUser) { setAuthModalOpen(true); return; }
    if (firebaseUser) { try { const comment = await addDiscussionCommentThroughApi(discussionId, body); setComments((prev) => [...prev, comment]); } catch (error) { showToast(error instanceof Error ? error.message : 'Reply could not be posted.', 'error'); } return; }
    const comment: DiscussionComment = { id: `cmt_${Date.now().toString(36)}`, discussionId, authorId: currentUser.uid, authorName: currentUser.displayName, authorRole: currentUser.roles.includes('MODERATOR') ? 'Moderator' : undefined, body: body.trim(), createdAtMs: Date.now() };
    setComments((prev) => [...prev, comment]);
  };

  const toggleFollowDiscussion = async (discussionId: string) => {
    if (firebaseUser) { try { const result = await toggleDiscussionFollowThroughApi(discussionId); setFollowedDiscussionIds((prev) => result.following ? [...new Set([...prev, discussionId])] : prev.filter((id) => id !== discussionId)); setDiscussions((prev) => prev.map((item) => item.id === discussionId ? { ...item, followersCount: result.followersCount } : item)); } catch (error) { showToast(error instanceof Error ? error.message : 'Follow status could not be updated.', 'error'); } return; }
    const exists = followedDiscussionIds.includes(discussionId);
    setFollowedDiscussionIds((prev) => exists ? prev.filter((id) => id !== discussionId) : [...prev, discussionId]);
    setDiscussions((prev) => prev.map((item) => item.id === discussionId ? { ...item, followersCount: Math.max(0, item.followersCount + (exists ? -1 : 1)) } : item));
  };

  const createReport: QuizareContextValue['createReport'] = async (params) => {
    if (!currentUser) { setAuthModalOpen(true); return; }
    if (firebaseUser) { try { await createReportThroughApi(params); showToast('Report submitted for moderation review.', 'success'); } catch (error) { showToast(error instanceof Error ? error.message : 'Report could not be submitted.', 'error'); } return; }
    const report: ReportRecord = { id: `rep_${Date.now().toString(36)}`, ...params, reporterId: currentUser.uid, reporterName: currentUser.displayName, status: 'OPEN', createdAtMs: Date.now() };
    setReports((prev) => [report, ...prev]); showToast('Report submitted in demo mode.', 'neutral');
  };

  const resolveReport = async (reportId: string, status: 'RESOLVED' | 'DISMISSED') => {
    if (firebaseUser) { try { await updateReportThroughApi(reportId, status); setReports((prev) => prev.map((report) => report.id === reportId ? { ...report, status } : report)); showToast(`Report marked ${status.toLowerCase()}.`, 'success'); } catch (error) { showToast(error instanceof Error ? error.message : 'Report could not be updated.', 'error'); } return; }
    setReports((prev) => prev.map((report) => report.id === reportId ? { ...report, status } : report));
    appendAudit(`REPORT_${status}`, reportId, `Admin marked report ${status.toLowerCase()}.`);
  };

  const proposeCustomCategory = (name: string, description: string): Category => {
    const cleanName = name.trim();
    const id = `cat-${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32)}-${Date.now().toString(36).slice(-3)}`;
    const cat: Category = {
      id,
      name: cleanName,
      description: description.trim() || 'Community-proposed specialized category.',
      subcategories: ['Custom Topic'],
      tags: ['custom'],
      isOfficial: false,
      moderationStatus: 'PENDING_MODERATION',
      createdBy: currentUser?.uid || 'anonymous',
    };
    setCategories((prev) => [...prev, cat]);
    appendAudit('CUSTOM_CATEGORY_PROPOSED', id, `Proposed custom category "${cleanName}".`);
    return cat;
  };

  const moderateCategory = (categoryId: string, status: 'APPROVED' | 'REJECTED') => {
    setCategories((prev) =>
      prev.map((c) => (c.id === categoryId ? { ...c, moderationStatus: status } : c))
    );
    appendAudit(`CATEGORY_${status}`, categoryId, `Admin set category moderation status to ${status}.`);
  };

  const updateUserRoles = (uid: string, roles: UserRole[]) => {
    setUsers((prev) => prev.map((u) => (u.uid === uid ? { ...u, roles } : u)));
    appendAudit('USER_ROLES_UPDATED', uid, `Updated roles to ${roles.join(', ')}.`);
  };

  const toggleUserSuspension = (uid: string) => {
    setUsers((prev) =>
      prev.map((u) => (u.uid === uid ? { ...u, suspended: !u.suspended } : u))
    );
    appendAudit('USER_SUSPENSION_TOGGLED', uid, `Toggled account suspension status.`);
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
        authModalOpen,
        setAuthModalOpen,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        requestPasswordReset,
        resendVerificationEmail,
        refreshEmailVerificationStatus,
        signOutUser,
        switchDemoPersona,
        updateCurrentUserProfile,
        users,
        categories,
        quizzes,
        questionsByQuiz,
        registrations,
        transactions,
        leaderboardsByQuiz,
        fairPlayCases,
        discussions,
        comments,
        followedDiscussionIds,
        reports,
        achievements,
        auditLogs,
        getAnswerKeysForAuthorizedActor,
        registerForQuiz,
        createQuizWithQuestions,
        submitReviewerAction,
        submitModeratorAction,
        completeLiveAttempt,
        resolveFairPlayCase,
        submitFairPlayAppeal,
        createDiscussionThread,
        addDiscussionComment,
        toggleFollowDiscussion,
        createReport,
        resolveReport,
        proposeCustomCategory,
        moderateCategory,
        updateUserRoles,
        toggleUserSuspension,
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
