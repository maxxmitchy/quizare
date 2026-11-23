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
import { OFFICIAL_CATEGORIES } from '../data/categories';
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
  const [selectedQuizId, setSelectedQuizId] = useState<string>('');

  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Production state is empty until authoritative Firebase/API records arrive.
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [categories, setCategories] = useState<Category[]>(OFFICIAL_CATEGORIES);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [questionsByQuiz, setQuestionsByQuiz] = useState<Record<string, QuizQuestionPublic[]>>({});
  const [answerKeysByQuiz, setAnswerKeysByQuiz] = useState<Record<string, QuizAnswerKey[]>>({});
  const [registrations, setRegistrations] = useState<QuizRegistration[]>([]);
  const [transactions] = useState<PaymentTransaction[]>([]);
  const [leaderboardsByQuiz, setLeaderboardsByQuiz] = useState<Record<string, LeaderboardEntry[]>>({});
  const [fairPlayCases, setFairPlayCases] = useState<FairPlayReviewCase[]>([]);
  const [discussions, setDiscussions] = useState<DiscussionThread[]>([]);
  const [comments, setComments] = useState<DiscussionComment[]>([]);
  const [followedDiscussionIds, setFollowedDiscussionIds] = useState<string[]>([]);
  const [reports, setReports] = useState<ReportRecord[]>([]);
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

  // Public published quizzes are discoverable without signing in.
  useEffect(() => {
    if (!authReady) return;

    const publicQuizzesQuery = query(collection(db, 'quizzes'), where('visibility', '==', 'PUBLIC'));
    const unsubQuizzes = onSnapshot(
      publicQuizzesQuery,
      (snapshot) => {
        const remoteQuizzes: Quiz[] = snapshot.docs.map((d) => d.data() as Quiz).filter((quiz) => quiz.id && quiz.title);
        setQuizzes((previous) => {
          const privateWorkspace = firebaseUser
            ? previous.filter((quiz) => quiz.visibility === 'PRIVATE' && [quiz.creatorId, quiz.reviewerId, quiz.moderatorId].includes(firebaseUser.uid))
            : [];
          const merged = new Map(remoteQuizzes.map((quiz) => [quiz.id, quiz]));
          privateWorkspace.forEach((quiz) => merged.set(quiz.id, quiz));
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
    if (!firebaseUser) return null;
    return users.find((user) => user.uid === firebaseUser.uid) ?? null;
  }, [firebaseUser, users]);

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
    showToast('Signed out.', 'neutral');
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

    if (!firebaseUser) return { ok: false, message: 'Sign in with a real QUIZARE account to register.' };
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
    return { ok: false, message: 'Registration must be confirmed by the QUIZARE server.' };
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

    if (!firebaseUser) return { ok: false, message: 'Sign in with a real QUIZARE account to create a quiz.' };
    const id = `quiz-${Date.now().toString(36)}`;
    const now = Date.now();
    const newQuiz: Quiz = {
      ...quiz, id, status: submitImmediately ? 'SUBMITTED_FOR_REVIEW' : 'DRAFT',
      registeredCount: 0, reviewerApproved: false, moderatorApproved: false,
      questionFlags: [], createdAtMs: now, updatedAtMs: now,
    };
    return { ok: false, message: 'Quiz creation must be persisted by the QUIZARE server.' };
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

    if (!firebaseUser) return { ok: false, message: 'Reviewer actions require the trusted API.' };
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

    if (!firebaseUser) return { ok: false, message: 'Moderator actions require the trusted API.' };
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

  const completeLiveAttempt: QuizareContextValue['completeLiveAttempt'] = () => {
    // The browser must never calculate or fabricate competition results.
    return { ok: false };
  };

  const resolveFairPlayCase = (
    attemptId: string,
    decision: 'CLEARED_BY_MODERATOR' | 'DISQUALIFIED_BY_MODERATOR',
    note: string
  ) => {
    if (!firebaseUser) { showToast('FairPlay decisions require the trusted moderation API.', 'error'); return; }
    setFairPlayCases((prev) => prev.map((c) => c.attemptId === attemptId ? { ...c, status: decision, moderatorDecisionNote: note } : c));
    appendAudit(`FAIRPLAY_${decision}`, attemptId, note || `Moderator resolved FairPlay flag.`);
    showToast('FairPlay review decision saved.', 'success');
  };

  const submitFairPlayAppeal = (attemptId: string, reason: string) => {
    if (!firebaseUser) { setAuthModalOpen(true); return; }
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
    if (!firebaseUser) { showToast('Sign in to publish a discussion.', 'error'); return; }
    const category = categories.find((item) => item.id === params.categoryId);
    const thread: DiscussionThread = { id: `disc_${Date.now().toString(36)}`, scope: params.scope, quizId: params.quizId, categoryId: params.categoryId, categoryName: category?.name || 'General Knowledge', title: params.title.trim(), body: params.body.trim(), authorId: currentUser.uid, authorName: currentUser.displayName, isPinned: false, isAnnouncement: false, followersCount: 1, createdAtMs: Date.now() };
    setDiscussions((prev) => [thread, ...prev]); showToast('Discussion published in demo mode.', 'success');
  };

  const addDiscussionComment = async (discussionId: string, body: string) => {
    if (!currentUser) { setAuthModalOpen(true); return; }
    if (firebaseUser) { try { const comment = await addDiscussionCommentThroughApi(discussionId, body); setComments((prev) => [...prev, comment]); } catch (error) { showToast(error instanceof Error ? error.message : 'Reply could not be posted.', 'error'); } return; }
    if (!firebaseUser) { showToast('Sign in to reply to a discussion.', 'error'); return; }
    const comment: DiscussionComment = { id: `cmt_${Date.now().toString(36)}`, discussionId, authorId: currentUser.uid, authorName: currentUser.displayName, authorRole: currentUser.roles.includes('MODERATOR') ? 'Moderator' : undefined, body: body.trim(), createdAtMs: Date.now() };
    setComments((prev) => [...prev, comment]);
  };

  const toggleFollowDiscussion = async (discussionId: string) => {
    if (firebaseUser) { try { const result = await toggleDiscussionFollowThroughApi(discussionId); setFollowedDiscussionIds((prev) => result.following ? [...new Set([...prev, discussionId])] : prev.filter((id) => id !== discussionId)); setDiscussions((prev) => prev.map((item) => item.id === discussionId ? { ...item, followersCount: result.followersCount } : item)); } catch (error) { showToast(error instanceof Error ? error.message : 'Follow status could not be updated.', 'error'); } return; }
    if (!firebaseUser) { setAuthModalOpen(true); return; }
    const exists = followedDiscussionIds.includes(discussionId);
    setFollowedDiscussionIds((prev) => exists ? prev.filter((id) => id !== discussionId) : [...prev, discussionId]);
    setDiscussions((prev) => prev.map((item) => item.id === discussionId ? { ...item, followersCount: Math.max(0, item.followersCount + (exists ? -1 : 1)) } : item));
  };

  const createReport: QuizareContextValue['createReport'] = async (params) => {
    if (!currentUser) { setAuthModalOpen(true); return; }
    if (firebaseUser) { try { await createReportThroughApi(params); showToast('Report submitted for moderation review.', 'success'); } catch (error) { showToast(error instanceof Error ? error.message : 'Report could not be submitted.', 'error'); } return; }
    if (!firebaseUser) { showToast('Sign in to submit a report.', 'error'); return; }
    const report: ReportRecord = { id: `rep_${Date.now().toString(36)}`, ...params, reporterId: currentUser.uid, reporterName: currentUser.displayName, status: 'OPEN', createdAtMs: Date.now() };
    setReports((prev) => [report, ...prev]); showToast('Report submitted in demo mode.', 'neutral');
  };

  const resolveReport = async (reportId: string, status: 'RESOLVED' | 'DISMISSED') => {
    if (firebaseUser) { try { await updateReportThroughApi(reportId, status); setReports((prev) => prev.map((report) => report.id === reportId ? { ...report, status } : report)); showToast(`Report marked ${status.toLowerCase()}.`, 'success'); } catch (error) { showToast(error instanceof Error ? error.message : 'Report could not be updated.', 'error'); } return; }
    showToast('Report decisions must be recorded by the trusted moderation API.', 'error');
  };

  const proposeCustomCategory = (name: string, description: string): Category => {
    if (!firebaseUser || !currentUser) throw new Error('Sign in to propose a category.');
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
    if (!firebaseUser) { showToast('Category moderation requires the trusted admin API.', 'error'); return; }
    setCategories((prev) =>
      prev.map((c) => (c.id === categoryId ? { ...c, moderationStatus: status } : c))
    );
    appendAudit(`CATEGORY_${status}`, categoryId, `Admin set category moderation status to ${status}.`);
  };

  const updateUserRoles = (uid: string, roles: UserRole[]) => {
    if (!firebaseUser) { showToast('Role changes require the trusted admin API.', 'error'); return; }
    setUsers((prev) => prev.map((u) => (u.uid === uid ? { ...u, roles } : u)));
    appendAudit('USER_ROLES_UPDATED', uid, `Updated roles to ${roles.join(', ')}.`);
  };

  const toggleUserSuspension = (uid: string) => {
    if (!firebaseUser) { showToast('Account suspension requires the trusted admin API.', 'error'); return; }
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
