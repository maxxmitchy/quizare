import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle, ArrowLeft, ArrowRight, BookOpen, Calendar, Check, ChevronDown,
  ChevronRight, Compass, Copy, FileText, Flag, Gift, LockKeyhole, Play, Plus,
  Send, ShieldCheck, Sparkles, Trash2, Users, Wallet, XCircle, Zap,
} from 'lucide-react';
import { BRAND_CONFIG, formatMinorCurrency } from '../config/brand';
import { hasAdminRole } from '../domain/auth-claims';
import { computeEnforcedRegistrationDeadline } from '../domain/registration';
import { validateQuestionWithKey, validateQuizDraft } from '../domain/validation';
import { useQuizare } from '../services/QuizareContext';
import type { ChallengeType, CompetitionMode, DifficultyLevel, Quiz, QuizAnswerKey, QuizQuestionPublic, QuizVisibility } from '../types/domain';
import { ApiRequestError, cancelInstantCompetitionThroughApi, fetchQuizQuestionSet, submitCategoryProposal, submitQuizForReview, updateInstantCompetitionThroughApi, updateQuizQuestionChanges, updateQuizLearningLinks, createRewardFundingCheckout, verifyRewardFundingAttempt, softDeleteAdminContent } from '../services/quizareApi';
import { QuestionBankPanel } from './QuestionBankPanel';
import { SponsorManagerPanel } from './SponsorManagerPanel';
import { MasterQuestionPicker } from './MasterQuestionPicker';
import type { ApiMasterQuestion } from '../services/quizareApi';
import { parseQuestionCsv, QUESTION_AI_PROMPT } from '../domain/questionCsv';
import { createLearningTopic, fetchLearningCatalog, fetchLearningPath, fetchLearningTaxonomy, type LearningCatalog, type LearningLesson, type LearningTaxonomyNode } from '../services/learningApi';

function toLocalDatetimeInputValue(ms: number): string {
  const date = new Date(ms);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

interface EditableQuestionItem {
  id: string;
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  explanation: string;
  sourceReference: string;
  difficulty: DifficultyLevel;
  timerSeconds?: number;
  categoryTag: string;
  sourceBankId?: string;
  sourceMasterQuestionId?: string;
  sourceMasterQuestionVersion?: number;
  includeInPool: boolean;
}

const STEPS = [
  { id: 1, title: 'Basics', subtitle: 'Name your challenge', icon: FileText },
  { id: 2, title: 'Format', subtitle: 'Set the challenge format', icon: Flag },
  { id: 3, title: 'Questions', subtitle: 'Build the question set', icon: BookOpen },
  { id: 4, title: 'Rewards', subtitle: 'Define the prizes', icon: Gift },
  { id: 5, title: 'People', subtitle: 'Assign independent roles', icon: Users },
  { id: 6, title: 'Publish', subtitle: 'Review and submit', icon: ShieldCheck },
] as const;

const inputClass = 'mt-2 w-full rounded-xl border border-neutral-200 bg-white px-4 py-3 text-sm text-[var(--quizare-brand-ink)] outline-none transition placeholder:text-neutral-400 focus:border-[var(--quizare-accent-strong)] focus:ring-2 focus:ring-[var(--quizare-accent-ink)]/20 dark:border-white/10 dark:bg-[var(--quizare-surface-green-deep)] dark:text-white';
const labelClass = 'type-field-label text-neutral-700 dark:text-neutral-300';
const QUESTION_TIMER_OPTIONS = [5, 6, 7, 8, 9, 10, 15, 20, 25, 30, 45, 60] as const;
const QUESTION_EDIT_CUTOFF_MS = 24 * 60 * 60 * 1000;
const QUESTION_EDITABLE_STATUSES = new Set<string>([
  'DRAFT', 'CHANGES_REQUESTED', 'SUBMITTED_FOR_REVIEW', 'REVIEW_IN_PROGRESS',
  'APPROVED', 'PUBLISHED', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED',
]);

export const CreatorWorkspace: React.FC = () => {
  const {
    currentUser, authReady, users, categories, quizzes, hideDeletedQuiz, createQuizWithQuestions,
    setAuthModalOpen, navigate, showToast, refreshMyQuizWorkspace, refreshEligibleMembers,
  } = useQuizare();

  const [tab, setTab] = useState<'pipeline' | 'wizard' | 'store' | 'sponsors'>(() => {
    const value = new URLSearchParams(window.location.search).get('tab');
    return value === 'question-store' ? 'store' : value === 'pipeline' ? 'pipeline' : value === 'sponsors' ? 'sponsors' : 'wizard';
  });
  const changeTab = (next: 'pipeline' | 'wizard' | 'store' | 'sponsors') => {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === 'wizard') url.searchParams.delete('tab');
    else url.searchParams.set('tab', next === 'store' ? 'question-store' : next);
    window.history.pushState({ quizare: true }, '', url.pathname + url.search + url.hash);
  };
  useEffect(() => {
    const syncTabFromUrl = () => {
      const value = new URLSearchParams(window.location.search).get('tab');
      setTab(value === 'question-store' ? 'store' : value === 'pipeline' ? 'pipeline' : value === 'sponsors' ? 'sponsors' : 'wizard');
    };
    window.addEventListener('popstate', syncTabFromUrl);
    return () => window.removeEventListener('popstate', syncTabFromUrl);
  }, []);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4 | 5 | 6>(1);

  useEffect(() => {
    if (!authReady || !currentUser) { setLearningCatalog(null); setLearningLessons([]); setLearningCatalogLoading(false); return; }
    let active = true;
    setLearningCatalogLoading(true);
    Promise.all([fetchLearningCatalog(), fetchLearningPath(), fetchLearningTaxonomy()]).then(([catalog, path, taxonomy]) => {
      if (!active) return;
      setLearningCatalog(catalog);
      setLearningTaxonomy(taxonomy);
      setLearningLessons([...(catalog.lessons ?? []), ...path.lessons.filter((lesson) => !(catalog.lessons ?? []).some((existing) => existing.id === lesson.id) && !(catalog.archivedLessonIds ?? []).includes(lesson.id))]);
    }).catch((error: unknown) => {
      if (active) showToast(error instanceof Error ? error.message : 'The learning catalogue could not be loaded.', 'error');
    }).finally(() => { if (active) setLearningCatalogLoading(false); });
    return () => { active = false; };
  }, [authReady, currentUser?.uid, showToast]);

  // Hydrate the creator's trusted API workspace when this screen mounts. Public
  // discovery snapshots intentionally omit private/draft records, so relying
  // only on the public quiz subscription leaves "My challenges" empty.
  const workspaceRefreshForUid = useRef<string | null>(null);
  useEffect(() => {
    const uid = currentUser?.uid;
    if (!authReady || !uid || workspaceRefreshForUid.current === uid) return;
    workspaceRefreshForUid.current = uid;
    void refreshMyQuizWorkspace().catch((error: unknown) => {
      if (workspaceRefreshForUid.current === uid) workspaceRefreshForUid.current = null;
      showToast(error instanceof Error ? error.message : 'Your creator workspace could not be loaded. Please refresh.', 'error');
    });
  }, [authReady, currentUser?.uid, refreshMyQuizWorkspace, showToast]);
  // Reviewer choices are needed only in the People step of the new-challenge
  // wizard. Pipeline and question-store visits do not need this directory.
  const eligibleMembersRefreshForUid = useRef<string | null>(null);
  const [eligibleReviewersLoading, setEligibleReviewersLoading] = useState(false);
  const [eligibleReviewersError, setEligibleReviewersError] = useState('');
  const [eligibleReviewerReload, setEligibleReviewerReload] = useState(0);
  useEffect(() => {
    const uid = currentUser?.uid;
    if (!authReady || !uid || tab !== 'wizard' || wizardStep < 5
      || eligibleMembersRefreshForUid.current === uid) return;
    eligibleMembersRefreshForUid.current = uid;
    setEligibleReviewersLoading(true);
    setEligibleReviewersError('');
    void refreshEligibleMembers().catch((error: unknown) => {
      if (eligibleMembersRefreshForUid.current === uid) eligibleMembersRefreshForUid.current = null;
      setEligibleReviewersError(error instanceof Error ? error.message : 'Eligible reviewers could not be loaded.');
      console.warn('Eligible reviewers could not be loaded:', error);
    }).finally(() => setEligibleReviewersLoading(false));
  }, [authReady, currentUser?.uid, tab, wizardStep, refreshEligibleMembers, eligibleReviewerReload]);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [learningCatalog, setLearningCatalog] = useState<LearningCatalog | null>(null);
  const [learningLessons, setLearningLessons] = useState<LearningLesson[]>([]);
  const [learningTaxonomy, setLearningTaxonomy] = useState<LearningTaxonomyNode[]>([]);
  const [learningTopicIds, setLearningTopicIds] = useState<string[]>([]);
  const [editingOriginalLearningTopicIds, setEditingOriginalLearningTopicIds] = useState<string[]>([]);
  const [learningCourseIds, setLearningCourseIds] = useState<string[]>([]);
  const [editingOriginalLearningCourseIds, setEditingOriginalLearningCourseIds] = useState<string[]>([]);
  const [learningLessonIds, setLearningLessonIds] = useState<string[]>([]);
  const [editingOriginalLearningLessonIds, setEditingOriginalLearningLessonIds] = useState<string[]>([]);
  const [learningCatalogLoading, setLearningCatalogLoading] = useState(false);
  const [learningLinksOnly, setLearningLinksOnly] = useState(false);
  const [newLearningTopicName, setNewLearningTopicName] = useState('');
  const [newLearningTopicSubjectId, setNewLearningTopicSubjectId] = useState('');
  const [creatingLearningTopic, setCreatingLearningTopic] = useState(false);
  const createTopicFromQuiz = async () => {
    const name = newLearningTopicName.trim();
    if (!name || !newLearningTopicSubjectId || creatingLearningTopic) return;
    setCreatingLearningTopic(true);
    try {
      await createLearningTopic({ name, parentId: newLearningTopicSubjectId });
      const refreshed = await fetchLearningTaxonomy();
      setLearningTaxonomy(refreshed);
      setNewLearningTopicName('');
      showToast('Topic created. It will appear in quiz linking after it has approved, published practice questions.', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'The topic could not be created.', 'error');
    } finally {
      setCreatingLearningTopic(false);
    }
  };
  const selectedCourseLessonIds = useMemo(() => new Set(
    (learningCatalog?.courses ?? [])
      .filter((course) => learningCourseIds.includes(course.id))
      .flatMap((course) => (course.modules ?? []).flatMap((module) => module.lessonIds ?? [])),
  ), [learningCatalog, learningCourseIds]);
  const toggleLearningCourse = (courseId: string, checked: boolean) => {
    const course = learningCatalog?.courses.find((item) => item.id === courseId);
    const includedLessonIds = new Set((course?.modules ?? []).flatMap((module) => module.lessonIds ?? []));
    setLearningCourseIds((previous) => checked
      ? (previous.includes(courseId) || previous.length >= 30 ? previous : [...previous, courseId])
      : previous.filter((id) => id !== courseId));
    if (checked) setLearningLessonIds((previous) => previous.filter((id) => !includedLessonIds.has(id)));
  };
  useEffect(() => {
    if (!learningCatalog || selectedCourseLessonIds.size === 0) return;
    setLearningLessonIds((previous) => previous.filter((id) => !selectedCourseLessonIds.has(id)));
  }, [learningCatalog, selectedCourseLessonIds]);

  const isAdmin = hasAdminRole(currentUser?.roles);
  const [competitionMode, setCompetitionMode] = useState<CompetitionMode>('STANDARD');
  const isInstantMode = isAdmin && competitionMode === 'ADMIN_INSTANT_COMPETITION';
  const [closingDateInput, setClosingDateInput] = useState('');
  const [zeroReviewAcknowledged, setZeroReviewAcknowledged] = useState(false);
  const [publishedInstantBanner, setPublishedInstantBanner] = useState<{ quiz: Quiz; sharePath: string } | null>(null);
  const [scheduleEditQuizId, setScheduleEditQuizId] = useState<string | null>(null);
  const [scheduleEditStartInput, setScheduleEditStartInput] = useState('');
  const [scheduleEditCloseInput, setScheduleEditCloseInput] = useState('');
  const [scheduleEditBusy, setScheduleEditBusy] = useState(false);
  const [cancelQuizId, setCancelQuizId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelBusy, setCancelBusy] = useState(false);

  const [categoryId, setCategoryId] = useState(categories[0]?.id || 'cat-medical');
  const [customCategoryName, setCustomCategoryName] = useState('');
  const [customCategoryDesc, setCustomCategoryDesc] = useState('');
  const [categoryProposalBusy, setCategoryProposalBusy] = useState(false);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('INTERMEDIATE');
  const [visibility, setVisibility] = useState<QuizVisibility>('PUBLIC');
  const [inviteCode] = useState(() => `QZ${Math.random().toString(36).slice(2, 7).toUpperCase()}`);
  const defaultStart = toLocalDatetimeInputValue(Date.now() + 72 * 60 * 60 * 1000);
  const [startDateInput, setStartDateInput] = useState(defaultStart);
  const [questionTimerSeconds, setQuestionTimerSeconds] = useState<number>(BRAND_CONFIG.platformRules.defaultQuestionTimerSeconds);
  const [pointsPerCorrect, setPointsPerCorrect] = useState(10);
  const [firstPct, setFirstPct] = useState(50);
  const [secondPct, setSecondPct] = useState(30);
  const [thirdPct, setThirdPct] = useState(20);
  const [challengeType, setChallengeType] = useState<ChallengeType>('STANDARD');
  const [rewardAmountNaira, setRewardAmountNaira] = useState('');
  const [rewardEndDateInput, setRewardEndDateInput] = useState(() => toLocalDatetimeInputValue(Date.now() + 10 * 24 * 60 * 60 * 1000));

  const eligibleReviewers = users.filter((user) => user.uid !== currentUser?.uid);
  const [reviewerId, setReviewerId] = useState('');

  const [questions, setQuestions] = useState<EditableQuestionItem[]>([{
    id: `q_${Date.now().toString(36)}_1`, prompt: '', options: ['', '', '', ''],
    correctOptionIndex: 0, explanation: '', sourceReference: '', difficulty: 'INTERMEDIATE',
    timerSeconds: undefined, categoryTag: 'Core Concepts', includeInPool: true,
  }]);
  const [expandedQuestionIds, setExpandedQuestionIds] = useState<Set<string>>(() => new Set(questions[0] ? [questions[0].id] : []));
  const [questionSearch, setQuestionSearch] = useState('');
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [publishing, setPublishing] = useState(false);
  const publishInFlightRef = useRef(false);
  const [csvImportErrors, setCsvImportErrors] = useState<string[]>([]);
  const [csvImportCount, setCsvImportCount] = useState(0);
  const [editingQuizId, setEditingQuizId] = useState<string | null>(null);
  const [editingRevision, setEditingRevision] = useState(1);
  const [editingOriginalQuestions, setEditingOriginalQuestions] = useState<EditableQuestionItem[]>([]);
  const [editingOriginalTimerSeconds, setEditingOriginalTimerSeconds] = useState<number>(BRAND_CONFIG.platformRules.defaultQuestionTimerSeconds);
  const [editingBusy, setEditingBusy] = useState(false);
  const [resubmittingQuizId, setResubmittingQuizId] = useState<string | null>(null);
  const [editConflict, setEditConflict] = useState(false);
  const [editError, setEditError] = useState('');
  const [viewingQuestionSetQuizId, setViewingQuestionSetQuizId] = useState<string | null>(null);
  const [viewingQuestionSetQuestions, setViewingQuestionSetQuestions] = useState<EditableQuestionItem[]>([]);
  const [viewingQuestionSetBusyId, setViewingQuestionSetBusyId] = useState<string | null>(null);
  const [viewingQuestionSetError, setViewingQuestionSetError] = useState('');
  const [fundingBusyQuizId, setFundingBusyQuizId] = useState<string | null>(null);
  const [fundingVerifyBusy, setFundingVerifyBusy] = useState(false);
  const [fundingNotice, setFundingNotice] = useState<{ quizId: string; attemptId: string; message: string; status: string } | null>(null);
  const processedFundingReturn = useRef<string | null>(null);
  useEffect(() => {
    if (!eligibleReviewers.some((user) => user.uid === reviewerId)) {
      setReviewerId(eligibleReviewers[0]?.uid ?? '');
    }
  }, [eligibleReviewers, reviewerId]);



  const myQuizzes = useMemo(() => quizzes.filter((quiz) => currentUser && quiz.creatorId === currentUser.uid), [quizzes, currentUser]);
  const selectedCategory = categories.find((category) => category.id === categoryId);
  const verifyReturnedFunding = useCallback(async (quizId: string, attemptId: string) => {
    setFundingVerifyBusy(true);
    try {
      const result = await verifyRewardFundingAttempt(quizId, attemptId);
      const message = result.verified
        ? "Reward funding verified successfully. The challenge can now proceed through its remaining approval steps."
        : result.reconciliationRequired
          ? "The payment needs reconciliation. No further checkout will be opened until its provider status is confirmed."
          : result.status === "FAILED"
            ? "TransactPay confirmed that this payment failed. You can start a new funding attempt."
            : "Payment is not confirmed yet. You can check again shortly.";
      setFundingNotice({ quizId, attemptId, message, status: result.status });
      showToast(message, result.verified ? "success" : result.reconciliationRequired ? "error" : "neutral");
      try {
        await refreshMyQuizWorkspace();
      } catch {
        showToast("Payment status was checked, but the challenge list could not refresh. Reload the workspace to see the latest state.", "neutral");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to verify this payment right now.";
      setFundingNotice({ quizId, attemptId, message, status: "PENDING" });
      showToast(message, "error");
    } finally {
      setFundingVerifyBusy(false);
    }
  }, [refreshMyQuizWorkspace, showToast]);

  useEffect(() => {
    if (!authReady || !currentUser?.uid) return;
    const params = new URLSearchParams(window.location.search);
    const quizId = params.get("quizId");
    const attemptId = params.get("attemptId");
    if (!quizId || !attemptId || processedFundingReturn.current === `${quizId}:${attemptId}`) return;
    processedFundingReturn.current = `${quizId}:${attemptId}`;
    setTab("pipeline");
    void verifyReturnedFunding(quizId, attemptId).finally(() => {
      const url = new URL(window.location.href);
      url.searchParams.delete("quizId");
      url.searchParams.delete("attemptId");
      url.searchParams.set("tab", "pipeline");
      window.history.replaceState({ quizare: true }, "", url.pathname + url.search + url.hash);
    });
  }, [authReady, currentUser?.uid, verifyReturnedFunding]);

  const startRewardFunding = async (quizId: string) => {
    if (!currentUser?.phoneNumber) {
      showToast("Add your Nigerian mobile number to your profile before funding a reward.", "error");
      navigate("profile");
      return;
    }
    setFundingBusyQuizId(quizId);
    setFundingNotice(null);
    try {
      const idempotencyKey = typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `qrf_${Date.now()}_${Math.random().toString(36).slice(2)}`;
      const checkout = await createRewardFundingCheckout(quizId, idempotencyKey);
      if (!checkout.checkoutUrl || !checkout.checkoutUrl.startsWith("https://")) {
        throw new Error("The payment provider did not return a secure checkout link.");
      }
      window.location.assign(checkout.checkoutUrl);
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === "CHECKOUT_OUTCOME_UNKNOWN"
        && typeof error.details?.attemptId === "string") {
        const attemptId = error.details.attemptId;
        setFundingNotice({
          quizId, attemptId, status: "RECONCILIATION_REQUIRED",
          message: "The provider did not return a conclusive checkout response. Check the original payment attempt before trying again.",
        });
      }
      showToast(error instanceof Error ? error.message : "Unable to start reward funding.", "error");
      setFundingBusyQuizId(null);
    }
  };


  const mapWorkspaceQuestionSet = useCallback((publicQuestions: QuizQuestionPublic[], answerKeys: QuizAnswerKey[]): EditableQuestionItem[] => {
    const keysById = new Map(answerKeys.map((key) => [key.questionId, key]));
    if (!publicQuestions.length || publicQuestions.length !== answerKeys.length) {
      throw new Error('This quiz is missing questions or protected answer keys. Refresh the workspace or contact support.');
    }
    return [...publicQuestions].sort((a, b) => a.orderIndex - b.orderIndex).map((question) => {
      const key = keysById.get(question.id);
      if (!key) throw new Error(`Question ${question.id} is missing its protected answer key.`);
      return {
        id: question.id, prompt: question.prompt, options: [...question.options],
        correctOptionIndex: key.correctOptionIndex, explanation: key.explanation, sourceReference: key.sourceReference,
        difficulty: question.difficulty, timerSeconds: question.timerSeconds, categoryTag: question.categoryTag,
        sourceBankId: question.sourceBankId, sourceMasterQuestionId: question.sourceMasterQuestionId,
        sourceMasterQuestionVersion: question.sourceMasterQuestionVersion, includeInPool: question.includeInPool,
      };
    });
  }, []);

  const openQuestionSetViewer = useCallback(async (quizId: string) => {
    setViewingQuestionSetBusyId(quizId);
    setViewingQuestionSetError('');
    try {
      const questionSet = await fetchQuizQuestionSet(quizId);
      const quiz = questionSet.quiz;
      if (quiz.creatorId !== currentUser?.uid) {
        throw new Error('Only the owner can view this question set.');
      }
      const mapped = mapWorkspaceQuestionSet(questionSet.questions, questionSet.answerKeys);
      setViewingQuestionSetQuestions(mapped);
      setViewingQuestionSetQuizId(quizId);
      setTab('pipeline');
      const url = new URL(window.location.href);
      url.searchParams.set('tab', 'pipeline');
      url.searchParams.delete('manageQuizId');
      window.history.replaceState({ quizare: true }, '', url.pathname + url.search + url.hash);
    } catch (error) {
      setViewingQuestionSetError(error instanceof Error ? error.message : 'Unable to load this question set.');
    } finally {
      setViewingQuestionSetBusyId(null);
    }
  }, [currentUser?.uid, mapWorkspaceQuestionSet]);

  useEffect(() => {
    const requestedQuizId = new URLSearchParams(window.location.search).get('manageQuizId');
    if (!requestedQuizId || !authReady || !currentUser?.uid) return;
    void openQuestionSetViewer(requestedQuizId);
  }, [authReady, currentUser?.uid, openQuestionSetViewer]);

  const beginQuestionSetEdit = async (quizId: string, linksOnly = false) => {
    setEditingBusy(true);
    setEditError('');
    setEditConflict(false);
    try {
      const questionSet = await fetchQuizQuestionSet(quizId);
      const quiz = questionSet.quiz;
      if (quiz.creatorId !== currentUser?.uid) throw new Error('This quiz is not owned by the signed-in account.');
      if (!QUESTION_EDITABLE_STATUSES.has(String(quiz.status))) throw new Error('This quiz is not in an editable lifecycle stage.');
      if (quiz.startTimeMs - Date.now() <= QUESTION_EDIT_CUTOFF_MS) throw new Error('Question editing closes 24 hours before the scheduled quiz start. You can still view the questions.');
      setQuestions(mapWorkspaceQuestionSet(questionSet.questions, questionSet.answerKeys));
      setEditingOriginalQuestions(mapWorkspaceQuestionSet(questionSet.questions, questionSet.answerKeys));
      setExpandedQuestionIds(new Set());
      setQuestionSearch('');
      setQuestionTimerSeconds(quiz.questionTimerSeconds || BRAND_CONFIG.platformRules.defaultQuestionTimerSeconds);
      setEditingOriginalTimerSeconds(quiz.questionTimerSeconds || BRAND_CONFIG.platformRules.defaultQuestionTimerSeconds);
      setEditingRevision(quiz.questionSetRevision ?? 1);
      setLearningCourseIds(Array.isArray(quiz.learningCourseIds) ? [...quiz.learningCourseIds] : []);
      setEditingOriginalLearningCourseIds(Array.isArray(quiz.learningCourseIds) ? [...quiz.learningCourseIds] : []);
      setLearningLessonIds(Array.isArray(quiz.learningLessonIds) ? [...quiz.learningLessonIds] : []);
      setEditingOriginalLearningLessonIds(Array.isArray(quiz.learningLessonIds) ? [...quiz.learningLessonIds] : []);
      setLearningTopicIds(Array.isArray(quiz.learningTopicIds) ? [...quiz.learningTopicIds] : []);
      setEditingOriginalLearningTopicIds(Array.isArray(quiz.learningTopicIds) ? [...quiz.learningTopicIds] : []);
      setEditingQuizId(quizId);
      setLearningLinksOnly(linksOnly);
      setViewingQuestionSetQuizId(null);
      setWizardStep(3);
      setFormErrors([]);
      setCsvImportErrors([]);
      setCsvImportCount(0);
      changeTab('wizard');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to load this draft for editing.', 'error');
    } finally { setEditingBusy(false); }
  };

  const cancelQuestionSetEdit = () => {
    setEditingQuizId(null);
    setLearningLinksOnly(false);
    setLearningCourseIds([]);
    setEditingOriginalLearningCourseIds([]);
    setLearningLessonIds([]);
    setEditingOriginalLearningLessonIds([]);
    setLearningTopicIds([]);
    setEditingOriginalLearningTopicIds([]);
    setEditConflict(false);
    setEditError('');
    setFormErrors([]);
    setQuestions([{
      id: `q_${Date.now().toString(36)}_1`, prompt: '', options: ['', '', '', ''],
      correctOptionIndex: 0, explanation: '', sourceReference: '', difficulty: 'INTERMEDIATE',
      timerSeconds: undefined, categoryTag: 'Core Concepts', includeInPool: true,
    }]);
    setWizardStep(1);
    changeTab('pipeline');
  };

  const reloadLatestQuestionSet = async () => {
    if (!editingQuizId) return;
    setEditingBusy(true);
    try {
      const questionSet = await fetchQuizQuestionSet(editingQuizId);
      const quiz = questionSet.quiz;
      if (quiz.creatorId !== currentUser?.uid || !QUESTION_EDITABLE_STATUSES.has(String(quiz.status))
          || quiz.startTimeMs - Date.now() <= QUESTION_EDIT_CUTOFF_MS) {
        throw new Error('This quiz is no longer editable. Editing closes 24 hours before the scheduled start.');
      }
      setQuestions(mapWorkspaceQuestionSet(questionSet.questions, questionSet.answerKeys));
      setEditingOriginalQuestions(mapWorkspaceQuestionSet(questionSet.questions, questionSet.answerKeys));
      setEditingOriginalTimerSeconds(quiz.questionTimerSeconds || BRAND_CONFIG.platformRules.defaultQuestionTimerSeconds);
      setLearningCourseIds(Array.isArray(quiz.learningCourseIds) ? [...quiz.learningCourseIds] : []);
      setEditingOriginalLearningCourseIds(Array.isArray(quiz.learningCourseIds) ? [...quiz.learningCourseIds] : []);
      setLearningLessonIds(Array.isArray(quiz.learningLessonIds) ? [...quiz.learningLessonIds] : []);
      setEditingOriginalLearningLessonIds(Array.isArray(quiz.learningLessonIds) ? [...quiz.learningLessonIds] : []);
      setLearningTopicIds(Array.isArray(quiz.learningTopicIds) ? [...quiz.learningTopicIds] : []);
      setEditingOriginalLearningTopicIds(Array.isArray(quiz.learningTopicIds) ? [...quiz.learningTopicIds] : []);
      setEditingRevision(quiz.questionSetRevision ?? 1);
      setEditConflict(false);
      setEditError('');
      setExpandedQuestionIds(new Set());
      showToast('Latest saved question set loaded. Review it before making further changes.', 'success');
    } catch (error) {
      setEditError(error instanceof Error ? error.message : 'Unable to reload the latest draft.');
    } finally { setEditingBusy(false); }
  };

  const resubmitUpdatedDraft = async (quizId: string) => {
    setResubmittingQuizId(quizId);
    try {
      const result = await submitQuizForReview(quizId);
      showToast(result.message, 'success');
      await refreshMyQuizWorkspace();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to submit this updated draft for review.', 'error');
    } finally { setResubmittingQuizId(null); }
  };

  const saveLearningLinksOnly = async () => {
    if (!editingQuizId || !learningLinksOnly) return;
    setEditingBusy(true); setEditError('');
    try {
      const result = await updateQuizLearningLinks({ quizId: editingQuizId, expectedRevision: editingRevision, learningCourseIds, learningLessonIds, learningTopicIds });
      setEditingOriginalLearningCourseIds([...learningCourseIds]);
      setEditingOriginalLearningLessonIds([...learningLessonIds]);
      setEditingOriginalLearningTopicIds([...learningTopicIds]);
      showToast(result.message || 'Learn links saved to this quiz.', 'success');
      await refreshMyQuizWorkspace();
      cancelQuestionSetEdit();
    } catch (error) {
      setEditError(error instanceof Error ? error.message : 'Unable to save Learn links.');
    } finally { setEditingBusy(false); }
  };

  const saveQuestionSetEdits = async () => {
    if (!editingQuizId) return;
    const errors: string[] = [];
    if (questions.length < 1 || questions.length > 200) errors.push('Add between 1 and 200 questions.');
    if (new Set(questions.map((item) => item.id)).size !== questions.length) errors.push('Duplicate question identifiers found. Reload the saved draft before continuing.');
    const publicQuestions: QuizQuestionPublic[] = [];
    const answerKeys: QuizAnswerKey[] = [];
    questions.forEach((item, index) => {
      const question: QuizQuestionPublic = {
        id: item.id, quizId: editingQuizId, prompt: item.prompt, options: item.options, difficulty: item.difficulty,
        ...(item.timerSeconds !== undefined ? { timerSeconds: item.timerSeconds } : {}),
        orderIndex: index, categoryTag: item.categoryTag || 'General',
        ...(item.sourceBankId ? { sourceBankId: item.sourceBankId } : {}),
        ...(item.sourceMasterQuestionId ? { sourceMasterQuestionId: item.sourceMasterQuestionId, sourceMasterQuestionVersion: item.sourceMasterQuestionVersion } : {}),
        includeInPool: item.includeInPool,
      };
      const key: QuizAnswerKey = {
        questionId: item.id, quizId: editingQuizId, correctOptionIndex: item.correctOptionIndex,
        explanation: item.explanation, sourceReference: item.sourceReference,
      };
      const check = validateQuestionWithKey(question, key);
      if (!check.valid) errors.push(`Question ${index + 1}: ${check.errors.join(' ')}`);
      publicQuestions.push(question);
      answerKeys.push(key);
    });
    if (errors.length) { setFormErrors(errors); showToast('Correct the question issues before saving.', 'error'); return; }
    setEditingBusy(true);
    setEditError('');
    try {
      const originalById = new Map(editingOriginalQuestions.map((item) => [item.id, item]));
      const currentIds = questions.map((item) => item.id);
      const currentIdSet = new Set(currentIds);
      const removedQuestionIds = editingOriginalQuestions.filter((item) => !currentIdSet.has(item.id)).map((item) => item.id);
      const changedQuestions = questions.filter((item) => {
        const original = originalById.get(item.id);
        return !original || JSON.stringify(item) !== JSON.stringify(original);
      });
      const keyById = new Map(answerKeys.map((key) => [key.questionId, key]));
      const questionById = new Map(publicQuestions.map((question) => [question.id, question]));
      const questionChanges = changedQuestions.map((item) => {
        const question = questionById.get(item.id);
        const answerKey = keyById.get(item.id);
        if (!question || !answerKey) throw new Error("Question " + item.id + " is missing its update data.");
        return { question, answerKey };
      });
      const originalIds = editingOriginalQuestions.map((item) => item.id);
      const orderChanged = currentIds.length !== originalIds.length || currentIds.some((id, index) => id !== originalIds[index]);
      const timerChanged = questionTimerSeconds !== editingOriginalTimerSeconds;
      const learningLinksChanged = JSON.stringify([...learningLessonIds].sort()) !== JSON.stringify([...editingOriginalLearningLessonIds].sort()) || JSON.stringify([...learningCourseIds].sort()) !== JSON.stringify([...editingOriginalLearningCourseIds].sort()) || JSON.stringify([...learningTopicIds].sort()) !== JSON.stringify([...editingOriginalLearningTopicIds].sort());
      const questionSetChanged = questionChanges.length > 0 || removedQuestionIds.length > 0 || timerChanged || orderChanged;
      if (!questionSetChanged && !learningLinksChanged) {
        showToast('There are no changes to save.', 'neutral');
        setEditingBusy(false);
        return;
      }
      if (learningLinksChanged) await updateQuizLearningLinks({ quizId: editingQuizId, expectedRevision: editingRevision, learningCourseIds, learningLessonIds, learningTopicIds });
      const result = questionSetChanged ? await updateQuizQuestionChanges({
        quizId: editingQuizId, expectedRevision: editingRevision, questionChanges,
        ...(removedQuestionIds.length ? { removedQuestionIds } : {}),
        ...(orderChanged ? { questionOrder: currentIds } : {}),
        ...(timerChanged ? { questionTimerSeconds } : {}),
      }) : null;
      if (result) setEditingRevision(result.questionSetRevision);
      setEditingOriginalLearningCourseIds([...learningCourseIds]);
      setEditingOriginalLearningLessonIds([...learningLessonIds]);
      setEditingOriginalLearningTopicIds([...learningTopicIds]);
      setEditingOriginalQuestions(questions.map((item) => ({ ...item, options: [...item.options] })));
      setEditingOriginalTimerSeconds(questionTimerSeconds);
      setEditingQuizId(null);
      setViewingQuestionSetQuizId(null);
      setEditConflict(false);
      setFormErrors([]);
      changeTab('pipeline');
      showToast(result?.message ?? 'Preparation lessons updated.', 'success');
      try {
        await refreshMyQuizWorkspace();
      } catch {
        showToast('Your question set was saved, but the workspace could not refresh. Reload My quizzes to see the latest count.', 'neutral');
      }
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 409) {
        setEditConflict(true);
        setEditError(error.message);
      } else setEditError(error instanceof Error ? error.message : 'Unable to save the question set.');
    } finally { setEditingBusy(false); }
  };
  const startTimeMs = new Date(startDateInput).getTime();
  const closingTimeMs = closingDateInput.trim() ? new Date(closingDateInput).getTime() : NaN;
  const effectiveInstantClosingMs = Number.isFinite(closingTimeMs)
    ? closingTimeMs
    : Number.isFinite(startTimeMs)
      ? startTimeMs + 24 * 60 * 60 * 1000
      : NaN;
  const overallDurationSeconds = questions.reduce((total, question) => total + (question.timerSeconds ?? questionTimerSeconds), 0) + Math.max(0, questions.length - 1) * 3 + (questions.length > 0 ? 1 : 0);
  const overallDurationLabel = `${Math.floor(overallDurationSeconds / 60)}m ${overallDurationSeconds % 60}s`;
  const overallEndTimeMs = startTimeMs + overallDurationSeconds * 1000;
  const deadlineMs = isInstantMode
    ? effectiveInstantClosingMs
    : computeEnforcedRegistrationDeadline(startTimeMs);
  // Paid registration is intentionally unavailable until payment processing is implemented.
  const entryFeeMinor = 0;
  const prizeSum = firstPct + secondPct + thirdPct;
  const rewardAmountMinor = /^\d+(?:\.\d{1,2})?$/.test(rewardAmountNaira.trim()) ? Math.round(Number(rewardAmountNaira) * 100) : 0;
  const rewardEndsAtMs = new Date(rewardEndDateInput).getTime();
  const effectivePrizeSplit = isInstantMode || challengeType === 'REWARD'
    ? { firstPercent: 100, secondPercent: 0, thirdPercent: 0 }
    : { firstPercent: firstPct, secondPercent: secondPct, thirdPercent: thirdPct };
  const reviewer = users.find((user) => user.uid === reviewerId);

  const openInstantScheduleEditor = (quiz: Quiz) => {
    setScheduleEditQuizId(quiz.id);
    setScheduleEditStartInput(toLocalDatetimeInputValue(quiz.startTimeMs));
    const closeMs = quiz.instantCompetition?.closingTimeMs ?? quiz.registrationDeadlineMs;
    setScheduleEditCloseInput(Number.isFinite(closeMs) ? toLocalDatetimeInputValue(closeMs) : '');
    setCancelQuizId(null);
  };

  const saveInstantScheduleEdit = async (quizId: string) => {
    const nextStartMs = new Date(scheduleEditStartInput).getTime();
    const nextCloseMs = scheduleEditCloseInput.trim() ? new Date(scheduleEditCloseInput).getTime() : undefined;
    if (!Number.isFinite(nextStartMs) || nextStartMs < Date.now() + 60_000) {
      showToast('Choose a start time at least 1 minute in the future.', 'error');
      return;
    }
    if (nextCloseMs !== undefined && (!Number.isFinite(nextCloseMs) || nextCloseMs <= nextStartMs)) {
      showToast('Closing time must be after the scheduled start time.', 'error');
      return;
    }
    setScheduleEditBusy(true);
    try {
      const result = await updateInstantCompetitionThroughApi(quizId, {
        startTimeMs: nextStartMs,
        ...(nextCloseMs !== undefined ? { closingTimeMs: nextCloseMs } : {}),
      });
      showToast(result.message, 'success');
      setScheduleEditQuizId(null);
      if (publishedInstantBanner?.quiz.id === quizId) {
        setPublishedInstantBanner({ quiz: result.quiz, sharePath: publishedInstantBanner.sharePath });
      }
      await refreshMyQuizWorkspace();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to update schedule.', 'error');
    } finally {
      setScheduleEditBusy(false);
    }
  };

  const submitInstantCancellation = async (quizId: string) => {
    const reason = cancelReason.trim();
    if (reason.length < 5) {
      showToast('Provide a cancellation reason of at least 5 characters.', 'error');
      return;
    }
    setCancelBusy(true);
    try {
      const result = await cancelInstantCompetitionThroughApi(quizId, reason);
      showToast(result.message, 'success');
      setCancelQuizId(null);
      setCancelReason('');
      if (publishedInstantBanner?.quiz.id === quizId) {
        setPublishedInstantBanner(null);
      }
      await refreshMyQuizWorkspace();
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to cancel this competition.', 'error');
    } finally {
      setCancelBusy(false);
    }
  };

  const handleCategoryProposal = async () => {
    if (!currentUser) { setAuthModalOpen(true); return; }
    if (customCategoryName.trim().length < 3 || customCategoryDesc.trim().length < 15) {
      showToast('Enter a category name and a description of at least 15 characters.', 'error');
      return;
    }
    setCategoryProposalBusy(true);
    try {
      const proposal = await submitCategoryProposal({ name: customCategoryName.trim(), description: customCategoryDesc.trim() });
      showToast(`“${proposal.name}” has been submitted for moderator review.`, 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to submit this category proposal.', 'error');
    } finally { setCategoryProposalBusy(false); }
  };

  const importBankQuestion = (question: QuizQuestionPublic, answerKey: QuizAnswerKey) => {
    const prerequisiteErrors: string[] = [];
    if (title.trim().length < 5 || title.trim().length > 120) prerequisiteErrors.push('Basics: title must be 5–120 characters.');
    if (description.trim().length < 10 || description.trim().length > 1200) prerequisiteErrors.push('Basics: description must be 10–1,200 characters.');
    if (!categoryId) prerequisiteErrors.push('Basics: choose a subject area.');
    if (categoryId === 'cat-custom' && (customCategoryName.trim().length < 3 || customCategoryDesc.trim().length < 15)) prerequisiteErrors.push('Basics: complete the proposed category name and description.');
    if (!Number.isFinite(startTimeMs) || startTimeMs <= Date.now() + 24 * 60 * 60 * 1000) prerequisiteErrors.push('Competition: choose a start time more than 24 hours from now.');
    if (!QUESTION_TIMER_OPTIONS.some((seconds) => seconds === questionTimerSeconds)) prerequisiteErrors.push('Competition: choose a default timer from 5 to 60 seconds.');
    if (entryFeeMinor !== 0) prerequisiteErrors.push('Competition: paid registration is not available yet.');
    if (prerequisiteErrors.length) {
      setFormErrors(prerequisiteErrors);
      changeTab('wizard');
      setWizardStep(prerequisiteErrors.some((error) => error.startsWith('Basics:')) ? 1 : 2);
      showToast('Complete Basics and Competition before adding questions.', 'error');
      return;
    }
    setQuestions((previous) => [...previous, {
      id: question.id, prompt: question.prompt, options: question.options,
      correctOptionIndex: answerKey.correctOptionIndex, explanation: answerKey.explanation,
      sourceReference: answerKey.sourceReference, difficulty: question.difficulty,
      timerSeconds: undefined, categoryTag: question.categoryTag, sourceBankId: question.sourceBankId, includeInPool: true,
    }]);
    setExpandedQuestionIds((previous) => new Set([...previous, question.id]));
    changeTab('wizard');
    setWizardStep(3);
  };

  const addMasterQuestions = (selected: ApiMasterQuestion[]) => {
    const starterIsEmpty = questions.length === 1 && !questions[0]!.prompt.trim() && questions[0]!.options.every((option) => !option.trim()) && !questions[0]!.sourceReference.trim() && !questions[0]!.explanation.trim();
    const existing = starterIsEmpty ? [] : questions;
    const existingRefs = new Set(existing.filter((item) => item.sourceMasterQuestionId).map((item) => String(item.sourceMasterQuestionId) + ":" + String(item.sourceMasterQuestionVersion)));
    const additions = selected.filter((item) => !existingRefs.has(item.id + ":" + item.version));
    if (existing.length + additions.length > 200) { showToast("You can add only " + Math.max(0, 200 - existing.length) + " more question(s) to this quiz.", "error"); return; }
    if (!additions.length) { showToast("Those library questions are already in this quiz.", "neutral"); return; }
    const mapped: EditableQuestionItem[] = additions.map((item) => ({
      id: "q_master_" + item.id + "_v" + item.version + "_" + Date.now().toString(36),
      prompt: item.stem, options: item.options.map((option) => option.text), correctOptionIndex: 0,
      explanation: item.explanation, sourceReference: item.provenance.sourceReference || item.provenance.sourceTitle,
      difficulty: item.difficulty, timerSeconds: undefined, categoryTag: item.tags[0] || item.taxonomy.topicId,
      sourceMasterQuestionId: item.id, sourceMasterQuestionVersion: item.version, includeInPool: true,
    }));
    setQuestions([...existing, ...mapped]); setExpandedQuestionIds(new Set(mapped.map((item) => item.id)));
    setFormErrors([]); showToast(mapped.length + " reviewed question(s) added to your quiz.", "success");
  };

  const updateQuestion = (index: number, patch: Partial<EditableQuestionItem>) => {
    setQuestions((previous) => previous.map((question, i) => i === index ? { ...question, ...patch } : question));
  };

  const getQuestionValidationErrors = (item: EditableQuestionItem, index: number): string[] => {
    const question: QuizQuestionPublic = {
      id: item.id, quizId: 'pending', prompt: item.prompt, options: item.options,
      difficulty: item.difficulty, ...(item.timerSeconds !== undefined ? { timerSeconds: item.timerSeconds } : {}),
      orderIndex: index, categoryTag: item.categoryTag || 'General', includeInPool: item.includeInPool,
    };
    const answerKey: QuizAnswerKey = {
      questionId: item.id, quizId: 'pending', correctOptionIndex: item.correctOptionIndex,
      explanation: item.explanation, sourceReference: item.sourceReference,
    };
    return validateQuestionWithKey(question, answerKey).errors;
  };


  const questionValidationById = useMemo(
    () => new Map(questions.map((item, index) => [item.id, getQuestionValidationErrors(item, index)])),
    [questions],
  );

  const addQuestion = () => {
    if (questions.length >= 200) {
      showToast('A quiz can contain no more than 200 questions.', 'error');
      return;
    }
    const id = `q_${Date.now().toString(36)}_${questions.length + 1}`;
    setQuestions((previous) => [...previous, {
      id, prompt: '', options: ['', '', '', ''],
      correctOptionIndex: 0, explanation: '', sourceReference: '', difficulty,
      timerSeconds: undefined, categoryTag: 'General', includeInPool: true,
    }]);
    setExpandedQuestionIds((previous) => new Set([...previous, id]));
  };

  const handlePublishQuiz = async (submitImmediately: boolean) => {
    if (publishInFlightRef.current) return;
    if (!currentUser) {
      setAuthModalOpen(true);
      return;
    }

    const readinessErrors = validateWizardStep(6);
    if (readinessErrors.length) {
      setFormErrors(readinessErrors);
      showToast('The final review found items that must be corrected before submission.', 'error');
      return;
    }

    let finalCategoryId = categoryId;
    let finalCategoryName = selectedCategory?.name || 'General Knowledge';
    if (categoryId === 'cat-custom' && customCategoryName.trim()) {
      // The approved Custom Categories catalog entry is used as the parent discipline;
      // the creator's specialty label is stored on the quiz itself until category proposals are migrated.
      finalCategoryId = 'cat-custom';
      finalCategoryName = customCategoryName.trim().slice(0, 80);
    }

    const draftCheck = validateQuizDraft({
      title, description, categoryId: finalCategoryId, creatorId: currentUser.uid,
      reviewerId: isInstantMode ? '' : reviewerId, startTimeMs, registrationDeadlineMs: deadlineMs,
      questionTimerSeconds, entryFeeMinor, questionCount: questions.length,
      prizeSplit: effectivePrizeSplit,
      competitionMode: isInstantMode ? 'ADMIN_INSTANT_COMPETITION' : 'STANDARD',
      zeroModeratorReviewAcknowledged: isInstantMode ? zeroReviewAcknowledged : undefined,
      closingTimeMs: isInstantMode && Number.isFinite(closingTimeMs) ? closingTimeMs : undefined,
    });

    const allErrors = [...draftCheck.errors];
    const publicQuestions: QuizQuestionPublic[] = [];
    const answerKeys: QuizAnswerKey[] = [];
    questions.forEach((item, index) => {
      const publicQuestion: QuizQuestionPublic = {
        id: item.id, quizId: 'pending', prompt: item.prompt, options: item.options,
        difficulty: item.difficulty, ...(item.timerSeconds !== undefined ? { timerSeconds: item.timerSeconds } : {}), orderIndex: index,
        categoryTag: item.categoryTag || 'General', ...(item.sourceBankId ? { sourceBankId: item.sourceBankId } : {}), ...(item.sourceMasterQuestionId ? { sourceMasterQuestionId: item.sourceMasterQuestionId, sourceMasterQuestionVersion: item.sourceMasterQuestionVersion } : {}), includeInPool: item.includeInPool,
      };
      const answerKey: QuizAnswerKey = {
        questionId: item.id, quizId: 'pending', correctOptionIndex: item.correctOptionIndex,
        explanation: item.explanation, sourceReference: item.sourceReference,
      };
      const questionCheck = validateQuestionWithKey(publicQuestion, answerKey);
      if (!questionCheck.valid) allErrors.push(`Question ${index + 1}: ${questionCheck.errors.join(' ')}`);
      publicQuestions.push(publicQuestion);
      answerKeys.push(answerKey);
    });

    if (allErrors.length) {
      setFormErrors(allErrors);
      showToast('Please fix the validation issues before submitting.', 'error');
      return;
    }

    setFormErrors([]);
    publishInFlightRef.current = true;
    setPublishing(true);
    try {
      const effectiveSubmitImmediately = isInstantMode ? true : submitImmediately;
      const result = await createQuizWithQuestions({
        quiz: {
          title: title.trim(), description: description.trim(), categoryId: finalCategoryId,
          categoryName: finalCategoryName, difficulty, visibility,
          inviteCode: visibility === 'PRIVATE' ? inviteCode : undefined,
          status: isInstantMode ? 'REGISTRATION_OPEN' : (effectiveSubmitImmediately ? 'SUBMITTED_FOR_REVIEW' : 'DRAFT'),
          creatorId: currentUser.uid, creatorName: currentUser.displayName,
          reviewerId: isInstantMode ? '' : reviewerId,
          reviewerName: isInstantMode ? 'Zero Moderator Review (Admin)' : (reviewer?.displayName || 'Independent Reviewer'),
          startTimeMs, registrationDeadlineMs: deadlineMs, questionTimerSeconds,
          entryFeeMinor, currency: BRAND_CONFIG.defaultCurrency, questionCount: publicQuestions.length,
          prizeSplit: effectivePrizeSplit,
          challengeType: isInstantMode ? 'STANDARD' : challengeType,
          ...(isInstantMode ? {
            competitionMode: 'ADMIN_INSTANT_COMPETITION' as const,
            reviewMode: 'ADMIN_ZERO_REVIEW' as const,
            winnerPolicy: 'FIRST_PERFECT_COMPLETION' as const,
            zeroModeratorReviewAcknowledged: true,
            ...(Number.isFinite(closingTimeMs) ? { closingTimeMs } : {}),
          } : {}),
          ...(!isInstantMode && challengeType === 'REWARD' ? { rewardChallenge: {
            amountMinor: rewardAmountMinor, currency: BRAND_CONFIG.defaultCurrency,
            endsAtMs: rewardEndsAtMs, winnerRule: 'FIRST_PERFECT_SCORE' as const,
          } } : {}),
          scoringConfig: { pointsPerCorrect, negativeMarking: 0, tieBreakerRule: 'FASTEST_TOTAL_TIME' },
          tags: [finalCategoryName.toLowerCase().split(' ')[0]],
          learningCourseIds,
          learningLessonIds,
          learningTopicIds,
        },
        questions: publicQuestions, answerKeys, submitImmediately: effectiveSubmitImmediately,
      });

      if (result.ok) {
        showToast(result.message, 'success');
        if (isInstantMode && result.quiz) {
          setPublishedInstantBanner({
            quiz: result.quiz,
            sharePath: result.sharePath || `/quizzes/${result.quiz.id}`,
          });
        }
        changeTab('pipeline');
        setWizardStep(1);
        setTitle('');
        setDescription('');
        setLearningCourseIds([]);
        setLearningLessonIds([]);
        setLearningTopicIds([]);
        setChallengeType('STANDARD');
        setCompetitionMode('STANDARD');
        setZeroReviewAcknowledged(false);
        setClosingDateInput('');
        setRewardAmountNaira('');
        setQuestions([{
          id: `q_${Date.now().toString(36)}_1`, prompt: '', options: ['', '', '', ''],
          correctOptionIndex: 0, explanation: '', sourceReference: '', difficulty: 'INTERMEDIATE',
          timerSeconds: undefined, categoryTag: 'Core Concepts', includeInPool: true,
        }]);
      } else {
        showToast(result.message, 'error');
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Unable to save this challenge. Please retry.', 'error');
    } finally {
      publishInFlightRef.current = false;
      setPublishing(false);
    }
  };

  const validateWizardStep = (step: number): string[] => {
    const errors: string[] = [];
    if (step === 1 || step === 6) {
      if (title.trim().length < 5 || title.trim().length > 120) errors.push('Basics: title must be 5–120 characters.');
      if (description.trim().length < 10 || description.trim().length > 1200) errors.push('Basics: description must be 10–1,200 characters.');
      if (!categoryId) errors.push('Basics: choose a subject area.');
      if (categoryId === 'cat-custom' && (customCategoryName.trim().length < 3 || customCategoryDesc.trim().length < 15)) errors.push('Basics: complete the proposed category name and description.');
    }
    if (step === 2 || step === 6) {
      if (isInstantMode) {
        if (!Number.isFinite(startTimeMs) || startTimeMs < Date.now() + 60_000) {
          errors.push('Competition: choose a future start time at least 1 minute from now.');
        }
        if (closingDateInput.trim()) {
          if (!Number.isFinite(closingTimeMs) || closingTimeMs < startTimeMs + overallDurationSeconds * 1000) {
            errors.push('Competition: closing time must be after the scheduled start plus quiz duration.');
          }
        }
        if (!zeroReviewAcknowledged) {
          errors.push('Competition: acknowledge that this admin competition publishes without moderator review.');
        }
      } else {
        if (!Number.isFinite(startTimeMs) || startTimeMs <= Date.now() + 24 * 60 * 60 * 1000) {
          errors.push('Competition: choose a start time more than 24 hours from now.');
        }
      }
      if (!QUESTION_TIMER_OPTIONS.some((seconds) => seconds === questionTimerSeconds)) errors.push('Competition: choose a default timer from 5 to 60 seconds.');
      if (entryFeeMinor !== 0) errors.push('Competition: paid registration is not available yet.');
    }
    if (step === 3 || step === 6) {
      if (questions.length < 1 || questions.length > 200) errors.push('Questions: add between 1 and 200 questions.');
      questions.forEach((item, index) => {
        const question: QuizQuestionPublic = {
          id: item.id, quizId: 'pending', prompt: item.prompt, options: item.options,
          difficulty: item.difficulty, ...(item.timerSeconds !== undefined ? { timerSeconds: item.timerSeconds } : {}),
          orderIndex: index, categoryTag: item.categoryTag || 'General', includeInPool: item.includeInPool,
        };
        const key: QuizAnswerKey = { questionId: item.id, quizId: 'pending', correctOptionIndex: item.correctOptionIndex, explanation: item.explanation, sourceReference: item.sourceReference };
        const check = validateQuestionWithKey(question, key);
        if (!check.valid) errors.push(`Questions: item ${index + 1} — ${check.errors.join(' ')}`);
      });
    }
    if (step === 4 || step === 6) {
      if (!Number.isInteger(pointsPerCorrect) || pointsPerCorrect < 1 || pointsPerCorrect > 100) errors.push('Rewards: points per correct answer must be between 1 and 100.');
      if (!isInstantMode) {
        if (challengeType === 'REWARD') {
          if (!rewardAmountMinor || !Number.isSafeInteger(rewardAmountMinor) || rewardAmountMinor > 1_000_000_000_000) errors.push('Rewards: enter a valid positive reward amount with no more than two decimal places.');
          if (!Number.isFinite(rewardEndsAtMs) || rewardEndsAtMs <= startTimeMs) errors.push('Rewards: expiry must be after the scheduled challenge start.');
        } else if (prizeSum !== 100 || firstPct < secondPct || secondPct < thirdPct || [firstPct, secondPct, thirdPct].some((value) => !Number.isInteger(value) || value < 0 || value > 100)) {
          errors.push('Rewards: prize percentages must descend and total exactly 100%.');
        }
      }
    }
    if (step === 5 || step === 6) {
      if (!isInstantMode && (!reviewerId || reviewerId === currentUser?.uid)) errors.push('People: appoint an independent reviewer.');
    }
    return errors;
  };

  const finalReviewErrors = validateWizardStep(6);

  const focusValidationError = (error: string) => {
    const section = error.split(':', 1)[0] ?? '';
    const stepBySection: Record<string, 1 | 2 | 3 | 4 | 5> = {
      Basics: 1, Competition: 2, Questions: 3, Rewards: 4, People: 5,
    };
    const targetStep = stepBySection[section] ?? 1;
    const questionMatch = error.match(/(?:item|Question)\s+(\d+)/i);
    if (targetStep === 3 && questionMatch) {
      const question = questions[Number(questionMatch[1]) - 1];
      if (question) setExpandedQuestionIds((previous) => new Set([...previous, question.id]));
    }
    changeTab('wizard');
    setWizardStep(targetStep);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const nextStep = () => {
    const errors = validateWizardStep(wizardStep);
    if (errors.length) { setFormErrors(errors); showToast('Complete this section before continuing.', 'error'); return; }
    setFormErrors([]);
    setWizardStep((step) => {
      if (isInstantMode && step === 4) return 6;
      return Math.min(6, step + 1) as 1 | 2 | 3 | 4 | 5 | 6;
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const previousStep = () => {
    setFormErrors([]);
    setWizardStep((step) => {
      if (isInstantMode && step === 6) return 4;
      return Math.max(1, step - 1) as 1 | 2 | 3 | 4 | 5 | 6;
    });
  };

  const StepHeading: React.FC<{ eyebrow: string; title: string; description: string; compact?: boolean }> = ({ eyebrow, title: heading, description: helper, compact = false }) => (
    <div className={compact ? 'mb-5' : 'mb-7'}>
      <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">{eyebrow}</p>
      <h2 className={compact ? 'mt-2 text-[18px] font-semibold leading-tight tracking-tight text-[var(--quizare-brand-ink)] sm:text-2xl dark:text-white' : 'mt-2 type-section-title text-[var(--quizare-brand-ink)] dark:text-white'}>{heading}</h2>
      <p className={compact ? 'mt-2 max-w-2xl text-[12px] leading-[1.55] text-neutral-500 sm:text-sm sm:leading-6 dark:text-neutral-400' : 'mt-2 max-w-2xl text-sm leading-6 text-neutral-500 dark:text-neutral-400'}>{helper}</p>
    </div>
  );

  const StepFooter: React.FC<{ back?: boolean; nextLabel?: string; onNext?: () => void; disabled?: boolean }> = ({ back = true, nextLabel = 'Continue', onNext = nextStep, disabled = false }) => (
    <div className="mt-8 flex items-center justify-between border-t border-neutral-100 pt-5 dark:border-white/[0.07]">
      {back ? <button type="button" onClick={previousStep} className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-xs font-semibold text-neutral-500 transition hover:bg-neutral-100 dark:hover:bg-white/[0.05]"><ArrowLeft className="h-4 w-4" /> Back</button> : <span />}
      <button type="button" onClick={onNext} disabled={disabled} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-5 text-xs font-semibold text-white transition hover:bg-[var(--quizare-brand-hover)] disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)] dark:hover:bg-[var(--quizare-accent-hover)]">{nextLabel}<ArrowRight className="h-4 w-4" /></button>
    </div>
  );

  if (!authReady) {
    return <main className="flex min-h-[55vh] items-center justify-center text-sm text-neutral-500">Checking account access…</main>;
  }

  if (!currentUser) {
    return (
      <main className="mx-auto flex min-h-[55vh] max-w-xl flex-col items-center justify-center gap-4 px-5 text-center">
        <h1 className="font-display text-2xl font-semibold text-[var(--quizare-brand-ink)] dark:text-white">Sign in to enter Creator Studio</h1>
        <p className="text-sm text-neutral-500">Challenge creation is available to signed-in QUIZARE members.</p>
        <button type="button" onClick={() => setAuthModalOpen(true)} className="rounded-xl bg-[var(--quizare-brand-ink)] px-5 py-3 text-sm font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Sign in</button>
      </main>
    );
  }

  if (!currentUser.emailVerified) {
    return (
      <main className="mx-auto flex min-h-[55vh] max-w-xl flex-col items-center justify-center gap-4 px-5 text-center">
        <h1 className="font-display text-2xl font-semibold text-[var(--quizare-brand-ink)] dark:text-white">Verify your email first</h1>
        <p className="text-sm text-neutral-500">Email verification is required before you can create and submit a challenge.</p>
        <button type="button" onClick={() => setAuthModalOpen(true)} className="rounded-xl bg-[var(--quizare-brand-ink)] px-5 py-3 text-sm font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Open account</button>
      </main>
    );
  }

  return (
    <main className="quizare-workspace min-h-screen bg-[var(--quizare-canvas-warm)] px-3 py-6 text-[var(--quizare-brand-ink)] dark:bg-[var(--quizare-canvas-ink)] dark:text-[var(--quizare-text-on-ink)] sm:px-6 sm:py-8 lg:py-10">
      <div className="mx-auto max-w-[1120px]">
        <header className="mb-5 flex flex-col gap-4 sm:mb-7">
          <div>
            <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">QUIZARE / CHALLENGE CREATOR</p>
            <h1 className="mt-2 type-page-title">{editingQuizId ? (learningLinksOnly ? 'Manage challenge learning' : 'Edit question set') : 'Create and manage challenges'}</h1>
            <p className={editingQuizId ? 'mt-2 max-w-xl text-[12px] leading-[1.55] text-neutral-500 sm:text-sm sm:leading-6 dark:text-neutral-400' : 'mt-1 max-w-xl text-[10px] leading-4 text-neutral-500 dark:text-neutral-400'}>Create quizzes, manage challenges and reuse reviewed questions.</p>
            {!editingQuizId && currentUser?.roles.includes('ADMIN') && <button type="button" onClick={() => navigate('learn-studio')} className="mt-1.5 inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[var(--quizare-accent-strong)]/50 px-2.5 text-[10px] font-semibold text-[var(--quizare-accent-deep)] dark:border-[var(--quizare-accent-ink)]/30 dark:text-[var(--quizare-accent-ink)]"><BookOpen className="h-3.5 w-3.5"/>Open Learn Studio</button>}
          </div>
          {!editingQuizId && <nav aria-label="Creator workspace sections" className="quizare-workspace-tabs grid w-full grid-cols-2 gap-1 sm:grid-cols-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-1 shadow-sm">
            <button type="button" onClick={() => { setEditingQuizId(null); changeTab('wizard'); }} className={`min-w-0 rounded-lg px-2 py-2.5 text-center text-[11px] font-semibold transition sm:px-4 sm:text-xs ${tab === 'wizard' ? 'bg-[var(--quizare-brand-ink)] text-white shadow-sm dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]' : 'text-neutral-500 hover:bg-[var(--color-surface-soft)]'}`}>Create</button>
            <button type="button" onClick={() => { setEditingQuizId(null); changeTab('pipeline'); }} className={`min-w-0 rounded-lg px-2 py-2.5 text-center text-[11px] font-semibold transition sm:px-4 sm:text-xs ${tab === 'pipeline' ? 'bg-[var(--quizare-brand-ink)] text-white shadow-sm dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]' : 'text-neutral-500 hover:bg-[var(--color-surface-soft)]'}`}>My challenges <span className="ml-1 opacity-70">{myQuizzes.length}</span></button>
            <button type="button" onClick={() => changeTab('store')} className={`min-w-0 rounded-lg px-2 py-2.5 text-center text-[11px] font-semibold transition sm:px-4 sm:text-xs ${tab === 'store' ? 'bg-[var(--quizare-brand-ink)] text-white shadow-sm dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]' : 'text-neutral-500 hover:bg-[var(--color-surface-soft)]'}`}>Question Store</button>
            <button type="button" onClick={() => changeTab('sponsors')} className={`min-w-0 rounded-lg px-2 py-2.5 text-center text-[11px] font-semibold transition sm:px-4 sm:text-xs ${tab === 'sponsors' ? 'bg-[var(--quizare-brand-ink)] text-white shadow-sm dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]' : 'text-neutral-500 hover:bg-[var(--color-surface-soft)]'}`}>Sponsors</button>
          </nav>}
        </header>

        {!editingQuizId && (
          <section aria-label="Challenge pipeline overview" className="quizare-creator-overview">
            <div className="quizare-creator-overview-heading">
              <p className="type-eyebrow">Your workspace</p>
              <p className="text-xs ui-text-muted">A snapshot of your challenge pipeline</p>
            </div>
            <div className="quizare-creator-overview-grid">
              <div className="quizare-creator-metric">
                <span className="type-meta">Total challenges</span>
                <strong className="font-display text-xl tabular-nums">{myQuizzes.length}</strong>
              </div>
              <div className="quizare-creator-metric">
                <span className="type-meta">In preparation</span>
                <strong className="font-display text-xl tabular-nums">{myQuizzes.filter((quiz) => ['DRAFT', 'CHANGES_REQUESTED'].includes(String(quiz.status))).length}</strong>
              </div>
              <div className="quizare-creator-metric">
                <span className="type-meta">Under review</span>
                <strong className="font-display text-xl tabular-nums">{myQuizzes.filter((quiz) => ['SUBMITTED_FOR_REVIEW', 'REVIEW_IN_PROGRESS'].includes(String(quiz.status))).length}</strong>
              </div>
              <div className="quizare-creator-metric">
                <span className="type-meta">Published / scheduled</span>
                <strong className="font-display text-xl tabular-nums">{myQuizzes.filter((quiz) => ['APPROVED', 'PUBLISHED', 'REGISTRATION_OPEN', 'REGISTRATION_CLOSED', 'LIVE'].includes(String(quiz.status))).length}</strong>
              </div>
            </div>
          </section>
        )}

        {tab === 'sponsors' ? (
          <SponsorManagerPanel quizzes={myQuizzes} onSaved={async () => { await refreshMyQuizWorkspace(); }} showToast={showToast} />
        ) : tab === 'store' ? (
          <QuestionBankPanel categories={categories} isModerator={currentUser.roles.some((role) => role === 'MODERATOR' || role === 'ADMIN')} onImport={importBankQuestion} onAddMasterQuestions={addMasterQuestions} masterSelectedCount={questions.filter((item) => item.sourceMasterQuestionId).length} remainingCapacity={200 - questions.length} showToast={showToast} />
        ) : tab === 'pipeline' ? (
          <section className="space-y-3 sm:space-y-4">
          {publishedInstantBanner && (() => {
            const shareUrl = `${window.location.origin}${publishedInstantBanner.sharePath}`;
            const closeMs = publishedInstantBanner.quiz.instantCompetition?.closingTimeMs ?? publishedInstantBanner.quiz.registrationDeadlineMs;
            return (
              <section data-testid="instant-publish-confirmation" role="status" className="rounded-2xl border border-emerald-300 bg-emerald-50/90 p-5 dark:border-emerald-700/50 dark:bg-emerald-950/25">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-emerald-700 dark:text-emerald-300">Published immediately · Zero moderator review</p>
                    <h2 className="mt-1 font-display text-lg font-semibold text-neutral-950 dark:text-white">{publishedInstantBanner.quiz.title}</h2>
                    <p className="mt-1 text-xs text-neutral-700 dark:text-neutral-200">
                      Starts {new Date(publishedInstantBanner.quiz.startTimeMs).toLocaleString()} (local time)
                      {Number.isFinite(closeMs) ? ` · Closes ${new Date(closeMs).toLocaleString()}` : ''}
                    </p>
                    <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2 dark:border-emerald-800/60 dark:bg-[var(--quizare-surface-ink)]">
                      <code data-testid="instant-share-url" className="min-w-0 flex-1 truncate text-xs text-neutral-800 dark:text-neutral-200">{shareUrl}</code>
                      <button
                        type="button"
                        data-testid="copy-instant-share-link"
                        onClick={() => {
                          void navigator.clipboard?.writeText(shareUrl);
                          showToast('Competition link copied to clipboard.', 'success');
                        }}
                        className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--quizare-brand-ink)] px-3 text-[11px] font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"
                      >
                        <Copy className="h-3.5 w-3.5" /> Copy link
                      </button>
                    </div>
                  </div>
                  <button type="button" onClick={() => setPublishedInstantBanner(null)} className="rounded-lg px-2 py-1 text-xs font-semibold text-neutral-500 hover:bg-white/60 dark:hover:bg-white/10">Dismiss</button>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" data-testid="preview-published-instant-btn" onClick={() => navigate('live-arena', publishedInstantBanner.quiz.id)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 text-xs font-semibold text-emerald-900 dark:border-emerald-700 dark:bg-transparent dark:text-emerald-200"><Play className="h-3.5 w-3.5" /> Preview as participant</button>
                  <button type="button" onClick={() => navigate('quiz-details', publishedInstantBanner.quiz.id)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 text-xs font-semibold text-neutral-700 dark:border-white/15 dark:bg-transparent dark:text-neutral-200">Open challenge <ChevronRight className="h-3.5 w-3.5" /></button>
                </div>
              </section>
            );
          })()}

          {fundingNotice && (
            <div role="status" className="mb-5 rounded-2xl border border-[var(--quizare-accent-strong)]/30 bg-[var(--quizare-accent-ink)]/10 p-4 dark:border-[var(--quizare-accent-ink)]/20">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">Reward funding · {fundingNotice.status.replace(/_/g, " ")}</p>
                  <p className="mt-1 text-sm text-neutral-700 dark:text-neutral-200">{fundingNotice.message}</p>
                </div>
                {fundingNotice.status !== "VERIFIED" && fundingNotice.status !== "FAILED" && (
                  <button type="button" onClick={() => void verifyReturnedFunding(fundingNotice.quizId, fundingNotice.attemptId)} disabled={fundingVerifyBusy} className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-lg border border-[var(--quizare-accent-strong)]/50 px-3 text-xs font-semibold text-[var(--quizare-accent-deep)] disabled:opacity-50 dark:border-[var(--quizare-accent-ink)]/40 dark:text-[var(--quizare-accent-ink)]">
                    {fundingVerifyBusy ? "Checking…" : "Check payment"}
                  </button>
                )}
              </div>
            </div>
          )}

            {viewingQuestionSetError && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-300">{viewingQuestionSetError}</p>}
            {viewingQuestionSetQuizId && (() => {
              const viewedQuiz = myQuizzes.find((item) => item.id === viewingQuestionSetQuizId);
              if (!viewedQuiz) return null;
              const canEditViewedSet = QUESTION_EDITABLE_STATUSES.has(String(viewedQuiz.status))
                && viewedQuiz.startTimeMs - Date.now() > QUESTION_EDIT_CUTOFF_MS;
              return (
                <div className="overflow-hidden rounded-2xl border border-[var(--quizare-warning-border)] bg-white dark:border-[var(--quizare-accent-ink)]/20 dark:bg-[var(--quizare-surface-ink)]">
                  <div className="flex flex-col gap-3 border-b border-neutral-100 p-4 dark:border-white/[0.07] sm:flex-row sm:items-start sm:justify-between sm:p-5">
                    <div className="min-w-0">
                      <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">Question management · Revision {viewedQuiz.questionSetRevision ?? 1}</p>
                      <h2 className="mt-2 text-base font-semibold text-[var(--quizare-brand-ink)] dark:text-white">{viewedQuiz.title}</h2>
                      <p className="mt-1 text-xs leading-5 text-neutral-500 dark:text-neutral-400">
                        {canEditViewedSet
                          ? "You can review and edit the full question set until " + new Date(viewedQuiz.startTimeMs - QUESTION_EDIT_CUTOFF_MS).toLocaleString() + "."
                          : "Read-only view. Editing is locked 24 hours before the scheduled start."}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      {canEditViewedSet && <button type="button" onClick={() => void beginQuestionSetEdit(viewedQuiz.id)} disabled={editingBusy} className="inline-flex min-h-10 items-center justify-center rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Edit question set</button>}
                      <button type="button" onClick={() => { setViewingQuestionSetQuizId(null); setViewingQuestionSetQuestions([]); setViewingQuestionSetError(''); }} className="inline-flex min-h-10 items-center justify-center rounded-xl border border-neutral-200 px-4 text-xs font-semibold text-neutral-600 dark:border-white/10 dark:text-neutral-300">Close</button>
                    </div>
                  </div>
                  <div className="space-y-3 p-3 sm:p-5">
                    {viewingQuestionSetQuestions.map((question, index) => (
                      <article key={question.id} className="rounded-xl border border-neutral-200 p-3 dark:border-white/10 sm:p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="type-eyebrow text-neutral-400">Question {index + 1} · {question.timerSeconds ?? viewedQuiz.questionTimerSeconds}s</span>
                          <span className="text-[11px] text-neutral-400">{question.categoryTag || "General"}</span>
                        </div>
                        <h3 className="mt-3 whitespace-pre-wrap text-sm font-semibold leading-6 text-[var(--quizare-brand-ink)] dark:text-white">{question.prompt}</h3>
                        <div className="mt-3 grid gap-2 sm:grid-cols-2">
                          {question.options.map((option, optionIndex) => (
                            <div key={optionIndex} className={"rounded-lg border px-3 py-2.5 text-xs leading-5 " + (optionIndex === question.correctOptionIndex
                              ? "border-emerald-300 bg-emerald-50 font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/25 dark:text-emerald-300"
                              : "border-neutral-200 text-neutral-700 dark:border-white/10 dark:text-neutral-300")}>
                              <span className="mr-2 font-bold">{String.fromCharCode(65 + optionIndex)}.</span>{option}
                              {optionIndex === question.correctOptionIndex && <span className="ml-2 text-[10px] font-bold uppercase tracking-wide">Correct answer</span>}
                            </div>
                          ))}
                        </div>
                        <div className="mt-4 grid gap-3 border-t border-neutral-100 pt-3 dark:border-white/[0.06] sm:grid-cols-2">
                          <div><p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Post-quiz explanation</p><p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-neutral-700 dark:text-neutral-300">{question.explanation || "No explanation supplied."}</p></div>
                          <div><p className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">Source reference</p><p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-neutral-700 dark:text-neutral-300">{question.sourceReference || "No source supplied."}</p></div>
                        </div>
                      </article>
                    ))}
                  </div>
                </div>
              );
            })()}
            {myQuizzes.length === 0 ? (
              <div className="rounded-[24px] border border-dashed border-neutral-300 bg-white px-6 py-14 text-center dark:border-white/10 dark:bg-[var(--quizare-surface-ink)]">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--quizare-accent-ink)]/20 text-[var(--quizare-accent-deep)]"><BookOpen className="h-5 w-5" /></div>
                <h2 className="mt-4 font-display text-xl font-semibold">Your contribution starts here</h2>
                <p className="mt-2 text-sm text-neutral-500">Your saved drafts and submitted challenges will appear here.</p>
                <button type="button" onClick={() => changeTab('wizard')} className="mt-5 rounded-xl bg-[var(--quizare-brand-ink)] px-5 py-3 text-xs font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Create your first challenge</button>
              </div>
            ) : myQuizzes.map((quiz) => {
              const isQuizInstant = quiz.competitionMode === 'ADMIN_INSTANT_COMPETITION';
              const canEditInstantSchedule = isAdmin && isQuizInstant && quiz.status === 'REGISTRATION_OPEN' && Date.now() < quiz.startTimeMs && !quiz.instantCompetition?.winner;
              const canCancelInstant = isAdmin && isQuizInstant && !['CANCELLED', 'RESULTS_FINALIZED'].includes(String(quiz.status)) && !quiz.instantCompetition?.winner;
              const instantShareUrl = `${window.location.origin}/quizzes/${quiz.id}`;
              return (
              <article key={quiz.id} className="space-y-3 rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/[0.08] dark:bg-[var(--quizare-surface-ink)] sm:p-5">
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center sm:gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-400">
                    <span>{quiz.categoryName}</span>
                    {quiz.challengeType === 'REWARD' && <span className="rounded-full bg-[var(--quizare-accent-ink)]/20 px-2 py-0.5 text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">Reward Challenge</span>}
                    {isQuizInstant && <span className="rounded-full bg-[var(--quizare-brand-soft)] px-2 py-0.5 text-[var(--quizare-brand-ink)] dark:bg-[var(--quizare-accent-ink)]/20 dark:text-[var(--quizare-accent-ink)]">Instant · First Perfect Wins</span>}
                    <span>·</span>
                    <span className="text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">{quiz.status.replace(/_/g, ' ')}</span>
                    {quiz.visibility === 'PRIVATE' && <span>· Private</span>}
                  </div>
                  <h2 className="mt-2 max-w-3xl break-words font-display text-base font-semibold leading-snug text-[var(--quizare-brand-ink)] dark:text-white sm:text-lg">{quiz.title}</h2>
                  <p className="mt-1 text-xs text-neutral-500">
                    {quiz.questionCount} questions · {quiz.registeredCount} registered · Entry {formatMinorCurrency(quiz.entryFeeMinor, quiz.currency)}
                    {isQuizInstant && ` · Starts ${new Date(quiz.startTimeMs).toLocaleString()}`}
                  </p>
                  {isQuizInstant && quiz.instantCompetition?.winner && (
                    <p className="mt-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      Confirmed winner: {quiz.instantCompetition.winner.userName} (@{quiz.instantCompetition.winner.handle}) · {quiz.instantCompetition.winner.correctCount}/{quiz.instantCompetition.winner.totalQuestions}
                    </p>
                  )}
                  {isQuizInstant && quiz.status === 'CANCELLED' && quiz.instantCompetition?.cancelReason && (
                    <p className="mt-1.5 text-xs text-red-600 dark:text-red-300">Cancelled: {quiz.instantCompetition.cancelReason}</p>
                  )}
                  {quiz.challengeType === 'REWARD' && quiz.rewardChallenge && <p className="mt-2 text-xs font-medium text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">Reward: {formatMinorCurrency(quiz.rewardChallenge.amountMinor, quiz.rewardChallenge.currency)} · {quiz.rewardChallenge.status === 'EXPIRED' ? 'Expired — awaiting no-winner refund review' : quiz.rewardChallenge.fundingStatus === 'VERIFIED' ? 'Funding verified' : quiz.rewardChallenge.fundingStatus === 'REFUND_PENDING' ? 'Refund requested — awaiting independent confirmation' : quiz.rewardChallenge.fundingStatus === 'REFUNDED' ? 'Reward refunded' : quiz.rewardChallenge.fundingStatus === 'RECONCILIATION_REQUIRED' ? 'Funding requires reconciliation' : 'Funding pending — activation locked'}</p>}
                  {quiz.challengeType === 'REWARD' && quiz.rewardChallenge?.fundingStatus !== 'VERIFIED'
                    && quiz.status === 'APPROVED' && quiz.rewardChallenge?.status === 'AWAITING_FUNDING' && (
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <div className="flex min-w-[220px] flex-col gap-1">
                        <span className="text-[11px] font-medium text-neutral-500">Payment contact</span>
                        <span className="text-xs font-semibold text-[var(--quizare-brand-ink)] dark:text-white">{currentUser?.phoneNumber ?? "Add a phone number in your profile"}</span>
                      </div>
                      <button type="button" onClick={() => void startRewardFunding(quiz.id)} disabled={fundingBusyQuizId !== null || fundingVerifyBusy || !currentUser?.phoneNumber} className="mt-4 inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-[var(--quizare-brand-ink)] px-3 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">
                        <Wallet className="h-3.5 w-3.5" />{fundingBusyQuizId === quiz.id ? 'Preparing checkout…' : 'Fund reward'}
                      </button>
                      <span className="basis-full text-[11px] text-neutral-500">The full reward must be funded before registration can open.</span>
                    </div>
                  )}
                  {quiz.reviewNote && <p className="mt-2 text-xs text-neutral-500">Reviewer feedback: {quiz.reviewNote}</p>}
                  {quiz.visibility === 'PRIVATE' && quiz.inviteCode && <p className="mt-2 font-mono text-xs text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">Invite code: {quiz.inviteCode}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {isQuizInstant && (
                    <button type="button" onClick={() => { void navigator.clipboard?.writeText(instantShareUrl); showToast('Competition link copied.', 'success'); }} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-neutral-200 px-3 text-xs font-semibold text-neutral-700 dark:border-white/10 dark:text-neutral-200"><Copy className="h-3.5 w-3.5" /> Copy link</button>
                  )}
                  {canEditInstantSchedule && (
                    <button type="button" onClick={() => openInstantScheduleEditor(quiz)} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-neutral-200 px-3 text-xs font-semibold text-neutral-700 dark:border-white/10 dark:text-neutral-200"><Calendar className="h-3.5 w-3.5" /> Edit schedule</button>
                  )}
                  {canCancelInstant && (
                    <button type="button" onClick={() => { setCancelQuizId(quiz.id); setCancelReason(''); setScheduleEditQuizId(null); }} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-red-200 px-3 text-xs font-semibold text-red-700 dark:border-red-900/60 dark:text-red-300"><XCircle className="h-3.5 w-3.5" /> Cancel</button>
                  )}
                  <button type="button" onClick={() => void openQuestionSetViewer(quiz.id)} disabled={viewingQuestionSetBusyId !== null} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-neutral-200 px-4 text-xs font-semibold text-neutral-700 disabled:opacity-50 dark:border-white/10 dark:text-neutral-200">{viewingQuestionSetBusyId === quiz.id ? 'Loading questions…' : 'View questions'}</button>
                  {!isQuizInstant && QUESTION_EDITABLE_STATUSES.has(String(quiz.status)) && quiz.startTimeMs - Date.now() > QUESTION_EDIT_CUTOFF_MS && <button type="button" onClick={() => void beginQuestionSetEdit(quiz.id, true)} disabled={editingBusy} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-[var(--quizare-accent-strong)]/50 px-4 text-xs font-semibold text-[var(--quizare-accent-deep)] disabled:opacity-50 dark:border-[var(--quizare-accent-ink)]/30 dark:text-[var(--quizare-accent-ink)]">Manage Learn links</button>}
                  {!isQuizInstant && QUESTION_EDITABLE_STATUSES.has(String(quiz.status)) && quiz.startTimeMs - Date.now() > QUESTION_EDIT_CUTOFF_MS && <button type="button" onClick={() => void beginQuestionSetEdit(quiz.id)} disabled={editingBusy} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{editingBusy ? 'Loading…' : 'Edit questions'}</button>}
                  {!isQuizInstant && ['DRAFT', 'CHANGES_REQUESTED'].includes(quiz.status) && <button type="button" onClick={() => void resubmitUpdatedDraft(quiz.id)} disabled={resubmittingQuizId !== null} className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl border border-[var(--quizare-accent-strong)] px-4 text-xs font-semibold text-[var(--quizare-accent-deep)] disabled:opacity-50 dark:border-[var(--quizare-accent-ink)]/40 dark:text-[var(--quizare-accent-ink)]">{resubmittingQuizId === quiz.id ? 'Submitting…' : 'Submit for review'}</button>}
                  {hasAdminRole(currentUser?.roles ?? []) && <button type="button" onClick={async () => { const reason = window.prompt("Why are you deleting this challenge? (minimum 8 characters)"); if (!reason || reason.trim().length < 8) return; try { await softDeleteAdminContent("challenges", quiz.id, reason.trim()); hideDeletedQuiz(quiz.id); showToast("Challenge moved to Recently Deleted.", "success"); await refreshMyQuizWorkspace(); } catch (error) { showToast(error instanceof Error ? error.message : "Unable to delete challenge.", "error"); } }} className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border border-red-200 px-3 text-xs font-semibold text-red-700 dark:border-red-900/50 dark:text-red-300"><Trash2 className="h-3.5 w-3.5"/> Delete</button>}
                  <button type="button" onClick={() => navigate('quiz-details', quiz.id)} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-neutral-200 px-4 text-xs font-semibold transition hover:bg-neutral-50 dark:border-white/10 dark:hover:bg-white/[0.05]">Open challenge <ChevronRight className="h-4 w-4" /></button>
                </div>
                </div>
                {scheduleEditQuizId === quiz.id && (
                  <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4 dark:border-white/10 dark:bg-white/[0.03]">
                    <p className="text-xs font-semibold text-[var(--quizare-brand-ink)] dark:text-white">Update scheduled window (shown in your local time, stored in UTC)</p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-300">Start date &amp; time<input type="datetime-local" value={scheduleEditStartInput} onChange={(event) => setScheduleEditStartInput(event.target.value)} className={inputClass} /></label>
                      <label className="text-xs font-medium text-neutral-600 dark:text-neutral-300">Closing date &amp; time (optional)<input type="datetime-local" value={scheduleEditCloseInput} onChange={(event) => setScheduleEditCloseInput(event.target.value)} className={inputClass} /></label>
                    </div>
                    <div className="mt-3 flex flex-wrap justify-end gap-2">
                      <button type="button" onClick={() => setScheduleEditQuizId(null)} disabled={scheduleEditBusy} className="min-h-9 rounded-lg border border-neutral-200 px-3 text-xs font-semibold text-neutral-600 dark:border-white/10 dark:text-neutral-300">Cancel</button>
                      <button type="button" onClick={() => void saveInstantScheduleEdit(quiz.id)} disabled={scheduleEditBusy} className="min-h-9 rounded-lg bg-[var(--quizare-brand-ink)] px-4 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{scheduleEditBusy ? 'Saving…' : 'Save schedule'}</button>
                    </div>
                  </div>
                )}
                {cancelQuizId === quiz.id && (
                  <div className="rounded-xl border border-red-200 bg-red-50/70 p-4 dark:border-red-900/50 dark:bg-red-950/20">
                    <p className="text-xs font-semibold text-red-800 dark:text-red-200">Cancel this competition</p>
                    <p className="mt-1 text-[11px] text-red-700 dark:text-red-300">Cancelling blocks new participation and shows a cancellation banner on the shared challenge link.</p>
                    <textarea value={cancelReason} onChange={(event) => setCancelReason(event.target.value)} rows={2} maxLength={400} placeholder="State the reason for cancellation (minimum 5 characters)…" className="mt-2 w-full rounded-lg border border-red-200 bg-white px-3 py-2 text-xs text-neutral-900 dark:border-red-900 dark:bg-[var(--quizare-surface-ink)] dark:text-white" />
                    <div className="mt-3 flex flex-wrap justify-end gap-2">
                      <button type="button" onClick={() => setCancelQuizId(null)} disabled={cancelBusy} className="min-h-9 rounded-lg border border-neutral-200 bg-white px-3 text-xs font-semibold text-neutral-600 dark:border-white/10 dark:bg-transparent dark:text-neutral-300">Keep open</button>
                      <button type="button" onClick={() => void submitInstantCancellation(quiz.id)} disabled={cancelBusy || cancelReason.trim().length < 5} className="min-h-9 rounded-lg bg-red-600 px-4 text-xs font-semibold text-white disabled:opacity-40">{cancelBusy ? 'Cancelling…' : 'Confirm cancellation'}</button>
                    </div>
                  </div>
                )}
              </article>
              );
            })}
          </section>
        ) : (
          <div className={editingQuizId ? 'grid gap-4 lg:grid-cols-1' : 'grid gap-4 lg:grid-cols-[248px_minmax(0,1fr)] lg:gap-6'}>
            {!editingQuizId && <aside className="h-fit rounded-2xl border border-neutral-200 bg-white p-3 dark:border-white/[0.08] dark:bg-[var(--quizare-surface-ink)] sm:p-4 lg:sticky lg:top-24">
              <div className="mb-4 flex items-center justify-between px-2"><span className="type-eyebrow text-neutral-400">Your progress</span><span className="text-[11px] font-semibold tabular-nums text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">{wizardStep} of 6</span></div>
              <div className="mb-5 h-1.5 overflow-hidden rounded-full bg-neutral-100 dark:bg-white/10"><div className="h-full rounded-full bg-[var(--quizare-accent-ink)] transition-all" style={{ width: `${wizardStep / 6 * 100}%` }} /></div>
              <nav aria-label="Challenge creation steps" className="flex gap-1.5 overflow-x-auto pb-1 lg:flex-col lg:gap-1.5 lg:overflow-visible lg:pb-0">
                {STEPS.map((step) => {
                  const Icon = step.icon;
                  const skipped = isInstantMode && step.id === 5;
                  const active = wizardStep === step.id;
                  const complete = wizardStep > step.id && !skipped;
                  return <button key={step.id} type="button" aria-current={active ? 'step' : undefined} onClick={() => { if (!skipped && step.id <= wizardStep) { setWizardStep(step.id); setFormErrors([]); } }} disabled={skipped || step.id > wizardStep} className={`flex min-w-[64px] shrink-0 flex-col items-center gap-1 rounded-xl px-1.5 py-2 text-center transition sm:min-w-[76px] sm:gap-1.5 lg:w-full lg:min-w-0 lg:flex-row lg:gap-3 lg:px-3 lg:py-3 lg:text-left ${active ? 'bg-[var(--quizare-brand-soft)] dark:bg-[var(--quizare-accent-ink)]/10' : skipped || step.id > wizardStep ? 'cursor-not-allowed opacity-40' : 'hover:bg-neutral-50 dark:hover:bg-white/[0.04]'}`}>
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg sm:h-8 sm:w-8 lg:h-9 lg:w-9 lg:rounded-xl ${active ? 'bg-[var(--quizare-brand-ink)] text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]' : complete ? 'bg-[var(--quizare-success-soft)] text-[var(--quizare-success-strong)] dark:bg-[var(--quizare-success-strong)]/20 dark:text-[var(--quizare-success-text)]' : 'bg-neutral-100 text-neutral-400 dark:bg-white/[0.06]'}`}>{complete ? <Check className="h-4 w-4" /> : <Icon className="h-4 w-4" />}</span>
                    <span className="min-w-0 flex-1"><span className={`block text-[10px] font-semibold leading-tight sm:text-[11px] lg:text-xs ${active ? 'text-[var(--quizare-brand-ink)] dark:text-[var(--quizare-accent-ink)]' : 'text-neutral-700 dark:text-neutral-300'}`}>{step.title}</span><span className="mt-0.5 hidden text-xs text-neutral-400 lg:block">{skipped ? 'Skipped (Zero review)' : step.subtitle}</span></span>
                    {active && <ChevronRight className="hidden h-4 w-4 text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)] lg:block" />}
                  </button>;
                })}
              </nav>
              <div className="mt-3 hidden rounded-xl bg-[var(--quizare-canvas-warm)] p-3 dark:bg-white/[0.04] lg:block"><div className="flex items-center gap-2 text-[11px] font-semibold text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]"><Sparkles className="h-3.5 w-3.5" /> {isInstantMode ? 'ADMIN INSTANT MODE' : 'BUILT FOR FAIR PLAY'}</div><p className="mt-2 type-helper text-neutral-500">{isInstantMode ? 'Publishes immediately without moderator review. First eligible participant to complete every question with 100% accuracy wins.' : challengeType === 'REWARD' ? 'An independent reviewer checks your questions. The reward must also be fully funded and verified before activation.' : 'An independent reviewer checks your questions. A separate moderator oversees the competition before registration opens.'}</p></div>
            </aside>}

            <section className="min-w-0 rounded-2xl border border-neutral-200 bg-white p-4 shadow-sm shadow-neutral-900/[0.02] dark:border-white/[0.08] dark:bg-[var(--quizare-surface-ink)] sm:rounded-[24px] sm:p-6 lg:p-8">
              {formErrors.length > 0 && <div role="alert" aria-live="assertive" className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900/50 dark:bg-red-950/20"><div className="flex items-center gap-2 text-xs font-semibold text-red-700 dark:text-red-300"><AlertCircle className="h-4 w-4" /> {formErrors.length} item{formErrors.length === 1 ? '' : 's'} need your attention</div><p className="mt-1 text-[11px] text-red-600 dark:text-red-300">Select an issue to open the section where you can correct it.</p><ul className="mt-2 space-y-1.5 text-xs text-red-700 dark:text-red-300">{formErrors.map((error, index) => <li key={index}><button type="button" onClick={() => focusValidationError(error)} className="w-full rounded-lg px-2 py-1 text-left underline decoration-red-300 underline-offset-2 hover:bg-red-100 focus:outline-none focus:ring-2 focus:ring-red-400 dark:hover:bg-red-900/30">{error} <span aria-hidden="true">↗</span></button></li>)}</ul></div>}

              {wizardStep === 1 && <>
                <StepHeading eyebrow="01 / The foundation" title="What knowledge will this challenge explore?" description="Give your challenge a clear identity. A good title and scope help the right people find it." />
                <div className="space-y-5">
                  <label className={labelClass}>Challenge title<input className={inputClass} value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} placeholder="e.g. The National Clinical Knowledge Challenge" /><span className="mt-1 block text-right text-[11px] font-normal text-neutral-400">{title.length}/120</span></label>
                  <label className={labelClass}>Description and scope<textarea className={inputClass} rows={4} value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1200} placeholder="What knowledge will participants explore? Who is this challenge for? What should they know or study?" /><span className="mt-1 block text-right text-[11px] font-normal text-neutral-400">{description.length}/1,200</span></label>
                  <div className="grid gap-5 sm:grid-cols-2">
                    <label className={labelClass}>Subject area<select className={inputClass} value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
                    <label className={labelClass}>Difficulty<select className={inputClass} value={difficulty} onChange={(event) => setDifficulty(event.target.value as DifficultyLevel)}><option value="FOUNDATIONAL">Foundational</option><option value="INTERMEDIATE">Intermediate</option><option value="ADVANCED">Advanced</option><option value="EXPERT">Expert</option></select></label>
                  </div>
                  {categoryId === 'cat-custom' && <div className="rounded-xl bg-neutral-50 p-4 dark:bg-white/[0.04]"><div className="grid gap-5 sm:grid-cols-2"><label className={labelClass}>Proposed subject name<input className={inputClass} value={customCategoryName} onChange={(event) => setCustomCategoryName(event.target.value)} maxLength={70} placeholder="e.g. Actuarial Science" /></label><label className={labelClass}>Subject scope<input className={inputClass} value={customCategoryDesc} onChange={(event) => setCustomCategoryDesc(event.target.value)} maxLength={300} placeholder="What does this category cover?" /></label></div><div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><p className="text-[11px] leading-relaxed text-neutral-500">Submit this discipline to the moderation queue. It becomes an official selectable category only after approval.</p><button type="button" onClick={() => void handleCategoryProposal()} disabled={categoryProposalBusy} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-[var(--quizare-brand-ink)] px-4 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{categoryProposalBusy ? 'Submitting…' : 'Submit category proposal'}</button></div></div>}
                </div>
                <StepFooter back={false} nextLabel="Continue to format" />
              </>}

              {wizardStep === 2 && <>
                <StepHeading eyebrow="02 / The format" title="Set the challenge format." description="Choose when the challenge happens, how quickly participants answer, and whether entry is free or paid." />
                {isAdmin && (
                  <div data-testid="competition-mode-selector" className="mb-6 space-y-3 rounded-2xl border border-neutral-200 bg-[var(--quizare-canvas-warm)] p-4 dark:border-white/10 dark:bg-white/[0.03]">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">Administrator publishing mode</p>
                      <p className="mt-1 text-xs text-neutral-500">Standard creator quizzes always require independent review. Administrators may publish scheduled instant competitions directly.</p>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <button type="button" onClick={() => { setCompetitionMode('STANDARD'); setZeroReviewAcknowledged(false); }} className={`rounded-xl border p-3.5 text-left transition ${!isInstantMode ? 'border-[var(--quizare-accent-strong)] bg-white shadow-sm dark:bg-[var(--quizare-surface-ink)]' : 'border-neutral-200 bg-white/60 dark:border-white/10 dark:bg-transparent'}`}>
                        <span className="flex items-center gap-2 text-xs font-semibold text-[var(--quizare-brand-ink)] dark:text-white"><ShieldCheck className="h-4 w-4 text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]" /> Standard moderated quiz</span>
                        <span className="mt-1 block text-[11px] leading-5 text-neutral-500">Independent reviewer approval required before registration opens.</span>
                      </button>
                      <button type="button" data-testid="select-admin-instant-mode" onClick={() => { setCompetitionMode('ADMIN_INSTANT_COMPETITION'); setChallengeType('STANDARD'); }} className={`rounded-xl border p-3.5 text-left transition ${isInstantMode ? 'border-[var(--quizare-accent-strong)] bg-white shadow-sm dark:bg-[var(--quizare-surface-ink)]' : 'border-neutral-200 bg-white/60 dark:border-white/10 dark:bg-transparent'}`}>
                        <span className="flex items-center gap-2 text-xs font-semibold text-[var(--quizare-brand-ink)] dark:text-white"><Zap className="h-4 w-4 text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]" /> Admin Instant Competition</span>
                        <span className="mt-1 block text-[11px] leading-5 text-neutral-500">Zero moderator review · scheduled UTC start · first 100% completion wins.</span>
                      </button>
                    </div>
                    {isInstantMode && (
                      <div data-testid="zero-review-warning" className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-200">
                        <p className="font-semibold">Zero Moderator Review Warning</p>
                        <p className="mt-1 text-[11px] leading-5">This competition bypasses independent moderator review and publishes immediately with a shareable link. You are accountable for question accuracy, answer keys, and schedule integrity. Real-money payments and payouts remain disabled.</p>
                        <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-xs font-semibold">
                          <input data-testid="zero-review-ack" type="checkbox" checked={zeroReviewAcknowledged} onChange={(event) => setZeroReviewAcknowledged(event.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--quizare-brand-ink)]" />
                          <span>I acknowledge this admin competition publishes immediately without moderator review.</span>
                        </label>
                      </div>
                    )}
                  </div>
                )}
                <div className="grid gap-5 sm:grid-cols-2">
                  <label className={labelClass}>Start date and time<input data-testid="start-datetime-input" className={inputClass} type="datetime-local" value={startDateInput} onChange={(event) => setStartDateInput(event.target.value)} /><span className="mt-1 block text-[11px] font-normal text-neutral-400">{isInstantMode ? 'Shown in your local timezone, stored in UTC and enforced by the server. Schedule at least 1 minute from now.' : 'Registration closes automatically 24 hours before the start.'}</span></label>
                  {isInstantMode ? (
                    <label className={labelClass}>Closing date and time (optional)<input data-testid="instant-closing-input" className={inputClass} type="datetime-local" value={closingDateInput} onChange={(event) => setClosingDateInput(event.target.value)} /><span className="mt-1 block text-[11px] font-normal text-neutral-400">Defaults to 24 hours after start. Closes earlier as soon as the first 100% perfect score is confirmed.</span></label>
                  ) : (
                    <label className={labelClass}>Time per question<select className={inputClass} value={questionTimerSeconds} onChange={(event) => setQuestionTimerSeconds(Number(event.target.value))}>{QUESTION_TIMER_OPTIONS.map((seconds) => <option key={seconds} value={seconds}>{seconds} seconds</option>)}</select><span className="mt-1 block text-[11px] font-normal text-neutral-400">New challenges default to 15 seconds. Choose up to 60 seconds when a question needs more reading time.</span></label>
                  )}
                  {isInstantMode && (
                    <label className={labelClass}>Time per question<select className={inputClass} value={questionTimerSeconds} onChange={(event) => setQuestionTimerSeconds(Number(event.target.value))}>{QUESTION_TIMER_OPTIONS.map((seconds) => <option key={seconds} value={seconds}>{seconds} seconds</option>)}</select><span className="mt-1 block text-[11px] font-normal text-neutral-400">Participants must finish all questions in one continuous sitting.</span></label>
                  )}
                  <div className="rounded-xl border border-[var(--quizare-accent-strong)]/25 bg-[var(--quizare-accent-ink)]/[0.07] p-4 dark:border-[var(--quizare-accent-ink)]/20">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">{isInstantMode ? 'Sitting duration per participant' : 'Fixed overall time limit'}</p>
                    <p className="mt-2 text-lg font-semibold text-neutral-900 dark:text-white">{overallDurationLabel}</p>
                    <p className="mt-1 text-[11px] leading-5 text-neutral-500 dark:text-neutral-400">{isInstantMode ? 'Each participant completes every question in one sitting within the scheduled open window. First 100% accurate completion wins immediately.' : 'Calculated from every question timer, including the answer reveal and transition allowance. The deadline is anchored to the scheduled start and cannot be extended by refreshing.'}</p>
                    <p className="mt-2 text-xs font-semibold text-neutral-700 dark:text-neutral-200">{isInstantMode ? `Window closes: ${Number.isFinite(effectiveInstantClosingMs) ? new Date(effectiveInstantClosingMs).toLocaleString() : '—'}` : `Scheduled end: ${Number.isFinite(overallEndTimeMs) ? new Date(overallEndTimeMs).toLocaleString() : '—'}`}</p>
                  </div>
                  <label className={labelClass}>Entry fee<input className={inputClass} type="text" value="Free — ₦0" readOnly disabled /><span className="mt-1 block text-[11px] font-normal text-neutral-400">All challenges are currently free to enter. Paid registration will be enabled only after secure payment processing is available.</span></label>
                  <div><span className={labelClass}>Who can participate?</span><div className="mt-2 grid gap-2 sm:grid-cols-2">
                    <button type="button" onClick={() => setVisibility('PUBLIC')} className={`rounded-xl border p-4 text-left transition ${visibility === 'PUBLIC' ? 'border-[var(--quizare-accent-strong)] bg-[var(--quizare-accent-ink)]/10' : 'border-neutral-200 dark:border-white/10'}`}><Compass className="h-5 w-5 text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]" /><span className="mt-2 block text-xs font-semibold">Public</span><span className="mt-1 block text-[11px] text-neutral-500">Discoverable by everyone</span></button>
                    <button type="button" onClick={() => setVisibility('PRIVATE')} className={`rounded-xl border p-4 text-left transition ${visibility === 'PRIVATE' ? 'border-[var(--quizare-accent-strong)] bg-[var(--quizare-accent-ink)]/10' : 'border-neutral-200 dark:border-white/10'}`}><LockKeyhole className="h-5 w-5 text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]" /><span className="mt-2 block text-xs font-semibold">Private</span><span className="mt-1 block text-[11px] text-neutral-500">Invite-only access</span></button>
                  </div></div>
                </div>
                {visibility === 'PRIVATE' && <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-neutral-50 p-4 dark:bg-white/[0.04]"><div><p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-400">Invitation code</p><p className="mt-1 font-mono text-lg font-semibold tracking-wider">{inviteCode}</p></div><button type="button" onClick={() => { navigator.clipboard?.writeText(inviteCode); showToast('Invite code copied.', 'neutral'); }} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-neutral-200 px-3 text-xs font-semibold dark:border-white/10"><Copy className="h-3.5 w-3.5" /> Copy code</button></div>}
                <StepFooter nextLabel="Continue to questions" />
              </>}

              {wizardStep === 3 && <>
                {editConflict && <div role="alert" className="mb-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"><p className="font-semibold">This draft changed elsewhere</p><p className="mt-1 leading-relaxed">{editError || 'A newer revision exists. Your unsaved edits remain on screen but cannot overwrite it.'}</p><div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => void reloadLatestQuestionSet()} disabled={editingBusy} className="min-h-9 rounded-lg bg-[var(--quizare-brand-ink)] px-3 font-semibold text-white disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Reload latest saved version</button><button type="button" onClick={cancelQuestionSetEdit} className="min-h-9 rounded-lg border border-amber-400/60 px-3 font-semibold">Discard my edits</button></div></div>}
                {editingQuizId && editError && !editConflict && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-300">{editError}</div>}
                {learningLinksOnly && <div className="sticky top-2 z-20 mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--quizare-accent-strong)]/40 bg-white/95 p-3 shadow-lg backdrop-blur dark:border-[var(--quizare-accent-ink)]/30 dark:bg-[var(--quizare-surface-green-deep)]/95">
                  <div className="min-w-0"><p className="text-xs font-semibold text-[var(--quizare-brand-ink)] dark:text-white">Course links</p><p className="mt-0.5 text-[10px] text-neutral-500">{learningCourseIds.length} course{learningCourseIds.length === 1 ? '' : 's'} selected · {learningLessonIds.length} standalone lessons · {learningTopicIds.length} topics</p></div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button type="button" onClick={cancelQuestionSetEdit} disabled={editingBusy} className="inline-flex min-h-10 items-center rounded-lg px-3 text-xs font-semibold text-neutral-500 hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-white/[0.05]">Cancel</button>
                    <button type="button" onClick={() => void saveLearningLinksOnly()} disabled={editingBusy} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[var(--quizare-brand-ink)] px-4 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{editingBusy ? 'Saving…' : 'Save course links'}</button>
                  </div>
                </div>}
                {!learningLinksOnly && (<>{editingQuizId ? (
                  <details className="group mb-5">
                    <summary className="flex cursor-pointer list-none items-start gap-3 pb-4 [&::-webkit-details-marker]:hidden">
                      <div className="min-w-0 flex-1">
                        <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">DRAFT / QUESTION SET</p>
                        <h2 className="mt-2 text-[18px] font-semibold leading-tight tracking-tight text-[var(--quizare-brand-ink)] sm:text-2xl dark:text-white">Revise your questions.</h2>
                        <p className="mt-2 max-w-2xl text-[12px] leading-[1.55] text-neutral-500 sm:text-sm sm:leading-6 dark:text-neutral-400">Only the question set will change. Challenge settings and assigned oversight remain untouched. Your changes are saved as a new revision.</p>
                        <p className="mt-3 text-[11px] font-semibold text-neutral-500 dark:text-neutral-400">{questions.length} question{questions.length === 1 ? '' : 's'} currently in this set <span className="mx-1 text-neutral-300">·</span> <span className="text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">Tap to expand question tools</span></p>
                      </div>
                      <ChevronDown className="mt-1 h-5 w-5 shrink-0 text-neutral-500 transition-transform duration-200 group-open:rotate-180" />
                    </summary>
                    <div className="pt-1">
                      <MasterQuestionPicker selectedCount={questions.filter((item) => item.sourceMasterQuestionId).length} remainingCapacity={200 - questions.length} onAdd={addMasterQuestions} showToast={showToast} />
                    </div>
                  </details>
                ) : (
                  <>
                    <StepHeading eyebrow="03 / The content" title="Build a great question set." description="Select reviewed questions from the master pool or write your own. Library questions retain their approved version; your original questions still go through independent review." />
                    <MasterQuestionPicker selectedCount={questions.filter((item) => item.sourceMasterQuestionId).length} remainingCapacity={200 - questions.length} onAdd={addMasterQuestions} showToast={showToast} />
                  </>
                )}
                </>)}
                <section aria-labelledby="learning-links-title" className="mb-6 scroll-mt-6 rounded-2xl border border-[var(--quizare-warning-border)] bg-[var(--quizare-warning-surface)] p-4 dark:border-[var(--quizare-accent-ink)]/20 dark:bg-[var(--quizare-accent-ink)]/[0.04] sm:p-5">
                  <div className="flex items-start gap-3">
                    <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--quizare-accent-ink)]/20 text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]"><BookOpen className="h-4 w-4" /></div>
                    <div className="min-w-0 flex-1">
                      <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">LEARN · OPTIONAL PREPARATION</p>
                      <h3 id="learning-links-title" className="mt-1 text-sm font-semibold text-[var(--quizare-brand-ink)] dark:text-white">Add learning and practice to this quiz</h3>
                      <p className="mt-1 text-[11px] leading-5 text-neutral-600 dark:text-neutral-400">Choose a whole course or select individual lessons. Each lesson contains its own slides, so participants will see those slides when they open the linked lesson from the quiz page.</p>
                      <p className="mt-2 text-[11px] font-semibold text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">{learningLessonIds.length} lesson{learningLessonIds.length === 1 ? '' : 's'} selected · up to 30</p>
                    </div>
                  </div>
                  <div className="mt-4 rounded-xl border border-neutral-200 bg-white p-3.5 dark:border-white/10 dark:bg-[var(--quizare-surface-green-deep)]">
                    <div className="flex items-center justify-between gap-3"><div><p className="text-xs font-semibold text-[var(--quizare-brand-ink)] dark:text-white">Practice topics for this quiz</p><p className="mt-1 text-[10px] leading-4 text-neutral-500">Link approved question topics learners can practise from this challenge page, even when no course is linked.</p></div><span className="shrink-0 text-[10px] font-semibold tabular-nums text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">{learningTopicIds.length}/30</span></div>
                    <form onSubmit={(event) => { event.preventDefault(); void createTopicFromQuiz(); }} className="mt-3 grid gap-2 rounded-lg border border-dashed border-neutral-300 p-3 dark:border-white/15 sm:grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)_auto]">
                      <label className="space-y-1 text-[10px] font-semibold text-neutral-600 dark:text-neutral-300">New topic
                        <input value={newLearningTopicName} onChange={(event) => setNewLearningTopicName(event.target.value)} maxLength={100} placeholder="e.g. Cell biology" className="h-10 w-full rounded-lg border border-neutral-200 bg-transparent px-3 text-xs outline-none focus:border-[var(--quizare-accent-strong)] dark:border-white/15"/>
                      </label>
                      <label className="space-y-1 text-[10px] font-semibold text-neutral-600 dark:text-neutral-300">Subject
                        <select value={newLearningTopicSubjectId} onChange={(event) => setNewLearningTopicSubjectId(event.target.value)} className="h-10 w-full rounded-lg border border-neutral-200 bg-transparent px-3 text-xs outline-none focus:border-[var(--quizare-accent-strong)] dark:border-white/15">
                          <option value="">Choose subject</option>
                          {learningTaxonomy.filter((node) => node.level === "SUBJECT").map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
                        </select>
                      </label>
                      <button type="submit" disabled={creatingLearningTopic || !newLearningTopicName.trim() || !newLearningTopicSubjectId} className="mt-5 inline-flex min-h-10 items-center justify-center gap-1.5 rounded-lg bg-[var(--quizare-brand-ink)] px-3 text-[10px] font-semibold text-white disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"><Plus className="h-3.5 w-3.5"/>{creatingLearningTopic ? "Creating…" : "Create topic"}</button>
                    </form>
                    <p className="mt-2 text-[10px] leading-4 text-neutral-500">Verified creators can add topics under an existing subject. Topics appear here for linking only after at least one approved question has been published for them.</p>
                    {learningTaxonomy.filter((node) => node.level === "TOPIC" && (node.questionCount ?? 0) > 0).length ? <div className="mt-3 grid gap-2 sm:grid-cols-2">{learningTaxonomy.filter((node) => node.level === "TOPIC" && (node.questionCount ?? 0) > 0).map((topic) => {
                      const checked = learningTopicIds.includes(topic.id);
                      const subject = learningTaxonomy.find((node) => node.id === topic.parentId);
                      return <label key={topic.id} className={"flex min-w-0 cursor-pointer items-start gap-2 rounded-lg border p-2.5 " + (checked ? "border-[var(--quizare-accent-strong)] bg-[var(--quizare-accent-ink)]/10" : "border-neutral-200 dark:border-white/10")}>
                        <input type="checkbox" checked={checked} disabled={!checked && learningTopicIds.length >= 30} onChange={(event) => setLearningTopicIds((previous) => event.target.checked ? (previous.length < 30 ? [...previous, topic.id] : previous) : previous.filter((id) => id !== topic.id))} className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--quizare-brand-ink)]"/>
                        <span className="min-w-0"><span className="block text-[11px] font-semibold text-[var(--quizare-brand-ink)] dark:text-white">{topic.name}</span><span className="mt-0.5 block text-[10px] text-neutral-500">{subject?.name ?? "Subject"}</span></span>
                      </label>;
                    })}</div> : <p className="mt-3 text-xs text-neutral-500">No active topics are published in the taxonomy yet.</p>}
                  </div>
                  {learningCatalogLoading ? <p role="status" className="mt-4 text-xs text-neutral-500">Loading Learn courses…</p> : !learningCatalog?.courses.length ? <p className="mt-4 text-xs text-neutral-500">No published courses yet. You can still link standalone lessons below.</p> : <div className="mt-4 space-y-3">
                    {learningCatalog.courses.map((course) => {
                      const courseLessonIds = [...new Set((course.modules ?? []).flatMap((module) => module.lessonIds))].filter((id) => learningLessons.some((lesson) => lesson.id === id));
                      const selectedCount = courseLessonIds.filter((id) => learningLessonIds.includes(id)).length;
                      const courseLinked = learningCourseIds.includes(course.id);
                      const courseHasSelectedLessons = courseLessonIds.some((id) => learningLessonIds.includes(id));
                      return <details key={course.id} className="group rounded-xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-[var(--quizare-surface-green-deep)]">
                        <summary className="flex cursor-pointer list-none items-start gap-3 p-3.5 [&::-webkit-details-marker]:hidden">
                          <input aria-label={`Link the entire course ${course.title} to this quiz`} type="checkbox" checked={learningCourseIds.includes(course.id)} disabled={!learningCourseIds.includes(course.id) && learningCourseIds.length >= 30} onChange={(event) => toggleLearningCourse(course.id, event.target.checked)} onClick={(event) => event.stopPropagation()} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--quizare-brand-ink)]" />
                          <span className="min-w-0 flex-1"><span className="block text-xs font-semibold text-[var(--quizare-brand-ink)] dark:text-white">{course.title}</span><span className="mt-1 block text-[10px] leading-4 text-neutral-500">{course.summary}</span><span className="mt-2 block text-[10px] font-medium text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">{courseLinked ? "Entire course linked" : "Course not linked"} · {selectedCount} individual lessons selected · {course.estimatedMinutes} min</span>{courseLinked && <span className="mt-1 block text-[10px] leading-4 text-neutral-500">The course already includes its lessons. Deselect the course to link lessons individually.</span>}{!courseLinked && courseHasSelectedLessons && <span className="mt-1 block text-[10px] leading-4 text-amber-700 dark:text-amber-300">Some lessons are selected individually. Selecting this course will replace those lesson links.</span>}</span>
                          <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-neutral-400 transition-transform group-open:rotate-180" />
                        </summary>
                        <div className="space-y-3 border-t border-neutral-100 px-3.5 py-3 dark:border-white/10">
                          {(course.modules ?? []).map((module) => {
                            const moduleLessons = module.lessons?.length
                              ? module.lessons
                              : module.lessonIds.map((id) => learningLessons.find((lesson) => lesson.id === id)).filter((lesson): lesson is LearningLesson => Boolean(lesson));
                            if (!moduleLessons.length) return null;
                            return <div key={module.id}>
                              <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-neutral-500">{module.title}</p>
                              <div className="grid gap-2 sm:grid-cols-2">
                                {moduleLessons.map((lesson) => {
                                  const checked = learningLessonIds.includes(lesson.id);
                                  return <label key={lesson.id} className={`flex min-w-0 cursor-pointer items-start gap-2 rounded-lg border p-2.5 transition ${checked ? 'border-[var(--quizare-accent-strong)] bg-[var(--quizare-accent-ink)]/10' : 'border-neutral-200 dark:border-white/10'}`}>
                                    <input type="checkbox" checked={checked} onChange={(event) => setLearningLessonIds((previous) => event.target.checked ? (previous.length < 30 ? [...previous, lesson.id] : previous) : previous.filter((id) => id !== lesson.id))} disabled={selectedCourseLessonIds.has(lesson.id) || (!checked && learningLessonIds.length >= 30)} className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--quizare-brand-ink)]" />
                                    <span className="min-w-0"><span className="block text-[11px] font-semibold text-[var(--quizare-brand-ink)] dark:text-white">{lesson.title}</span><span className="mt-1 block text-[10px] leading-4 text-neutral-500">{selectedCourseLessonIds.has(lesson.id) ? "Included in selected course" : lesson.sections.length + " slides · " + lesson.estimatedMinutes + " min"}</span></span>
                                  </label>;
                                })}
                              </div>
                            </div>;
                          })}
                        </div>
                      </details>;
                    })}
                  </div>}
                  {learningLessons.filter((lesson) => !learningCatalog?.courses.some((course) => course.modules?.some((module) => module.lessonIds.includes(lesson.id)))).length > 0 && <div className="mt-4 border-t border-neutral-200 pt-3 dark:border-white/10">
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-neutral-500">Standalone lessons · not assigned to a course</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {learningLessons.filter((lesson) => !learningCatalog?.courses.some((course) => course.modules?.some((module) => module.lessonIds.includes(lesson.id)))).map((lesson) => {
                        const checked = learningLessonIds.includes(lesson.id);
                        return <label key={lesson.id} className={`flex min-w-0 cursor-pointer items-start gap-2 rounded-lg border p-2.5 ${checked ? 'border-[var(--quizare-accent-strong)] bg-[var(--quizare-accent-ink)]/10' : 'border-neutral-200 dark:border-white/10'}`}>
                          <input type="checkbox" checked={checked} onChange={(event) => setLearningLessonIds((previous) => event.target.checked ? (previous.length < 30 ? [...previous, lesson.id] : previous) : previous.filter((id) => id !== lesson.id))} disabled={!checked && learningLessonIds.length >= 30} className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--quizare-brand-ink)]" />
                          <span className="min-w-0"><span className="block text-[11px] font-semibold text-[var(--quizare-brand-ink)] dark:text-white">{lesson.title}</span><span className="mt-1 block text-[10px] text-neutral-500">{lesson.sections.length} slides · {lesson.estimatedMinutes} min · standalone</span></span>
                        </label>;
                      })}
                    </div>
                  </div>}
                  {learningLessons.filter((lesson) => !learningCatalog?.courses.some((course) => course.modules?.some((module) => module.lessonIds.includes(lesson.id)))).length > 0 && <div className="mt-4 border-t border-neutral-200 pt-3 dark:border-white/10">
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-neutral-500">Standalone lessons · not assigned to a course</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {learningLessons.filter((lesson) => !learningCatalog?.courses.some((course) => course.modules?.some((module) => module.lessonIds.includes(lesson.id)))).map((lesson) => {
                        const checked = learningLessonIds.includes(lesson.id);
                        return <label key={lesson.id} className={`flex min-w-0 cursor-pointer items-start gap-2 rounded-lg border p-2.5 ${checked ? 'border-[var(--quizare-accent-strong)] bg-[var(--quizare-accent-ink)]/10' : 'border-neutral-200 dark:border-white/10'}`}>
                          <input type="checkbox" checked={checked} onChange={(event) => setLearningLessonIds((previous) => event.target.checked ? (previous.length < 30 ? [...previous, lesson.id] : previous) : previous.filter((id) => id !== lesson.id))} disabled={!checked && learningLessonIds.length >= 30} className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--quizare-brand-ink)]" />
                          <span className="min-w-0"><span className="block text-[11px] font-semibold text-[var(--quizare-brand-ink)] dark:text-white">{lesson.title}</span><span className="mt-1 block text-[10px] text-neutral-500">{lesson.sections.length} slides · {lesson.estimatedMinutes} min · standalone</span></span>
                        </label>;
                      })}
                    </div>
                  </div>}
                  <p className="mt-3 text-[10px] leading-4 text-neutral-500">You can select up to 30 lessons across courses. Course selection links its lessons; slides remain grouped inside each lesson. Changes are saved with the quiz.</p>
                </section>
                {!learningLinksOnly && (<><div className="mb-5 rounded-2xl border border-[var(--quizare-warning-border)] bg-[var(--quizare-warning-surface)] p-4 dark:border-white/10 dark:bg-white/[0.03]">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div><p className="text-xs font-semibold">Generate questions with AI</p><p className="mt-1 text-[11px] leading-relaxed text-neutral-500">Copy the prompt, customize it in your preferred AI tool, download its CSV response, then upload it here.</p></div>
                    <button type="button" onClick={async () => { try { if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable.'); await navigator.clipboard.writeText(QUESTION_AI_PROMPT); showToast('AI question-generation prompt copied.', 'success'); } catch { showToast('Could not access the clipboard. Open the prompt below and copy it manually.', 'error'); } }} className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-[var(--quizare-brand-ink)] px-3 text-[11px] font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"><Copy className="h-3.5 w-3.5" /> Copy AI prompt</button>
                  </div>
                  <details className="mt-3"><summary className="cursor-pointer text-[11px] font-semibold text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">View prompt and CSV column requirements</summary><pre className="mt-3 max-h-56 overflow-auto whitespace-pre-wrap rounded-lg bg-white p-3 text-[11px] leading-relaxed text-neutral-600 dark:bg-[var(--quizare-surface-green-deep)] dark:text-neutral-300">{QUESTION_AI_PROMPT}</pre></details>
                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-neutral-300 px-3 text-[11px] font-semibold dark:border-white/10"><FileText className="h-3.5 w-3.5" /> Upload question CSV<input className="sr-only" type="file" accept=".csv,text/csv" onChange={async (event) => {
                      const file = event.target.files?.[0]; event.target.value = '';
                      if (!file) return;
                      if (file.size > 2_000_000) { setCsvImportErrors(['CSV file must be 2 MB or smaller.']); setCsvImportCount(0); return; }
                      try {
                        const parsed = parseQuestionCsv(await file.text());
                        const errors = [...parsed.errors];
                        const hasOnlyEmptyStarter = questions.length === 1 && !questions[0].prompt.trim() && questions[0].options.every((option) => !option.trim()) && !questions[0].sourceReference.trim() && !questions[0].explanation.trim();
                        const existingQuestionCount = hasOnlyEmptyStarter ? 0 : questions.length;
                        if (existingQuestionCount + parsed.questions.length > 200) errors.push('Import would exceed the 200-question quiz limit.');
                        const normalizePrompt = (prompt: string) => prompt.trim().toLocaleLowerCase().replace(/\s+/g, ' ');
                        const importedPrompts = parsed.questions.map((item) => normalizePrompt(item.prompt));
                        const duplicateImportedPrompts = importedPrompts.filter((prompt, index) => importedPrompts.indexOf(prompt) !== index);
                        const existingPrompts = new Set((hasOnlyEmptyStarter ? [] : questions).map((item) => normalizePrompt(item.prompt)).filter(Boolean));
                        const duplicatesAlreadyInQuiz = [...new Set(importedPrompts.filter((prompt) => existingPrompts.has(prompt)))];
                        if (duplicateImportedPrompts.length) errors.push(`${new Set(duplicateImportedPrompts).size} duplicate question prompt(s) were found inside this CSV. Remove duplicates and try again.`);
                        if (duplicatesAlreadyInQuiz.length) errors.push(`${duplicatesAlreadyInQuiz.length} imported question prompt(s) already exist in this quiz. Remove duplicates or edit the existing questions first.`);
                        if (errors.length || !parsed.questions.length) { setCsvImportErrors(errors.length ? errors : ['No valid questions were found.']); setCsvImportCount(0); return; }
                        const imported = parsed.questions.map((item, index) => ({
                          id: `csv_${Date.now().toString(36)}_${index + 1}`, ...item,
                          includeInPool: true,
                        }));
                        setQuestions((previous) => hasOnlyEmptyStarter && previous.length === 1 && previous[0].id === questions[0].id ? imported : [...previous, ...imported]);
                        setExpandedQuestionIds(new Set());
                        setQuestionSearch('');
                        setCsvImportErrors([]); setCsvImportCount(imported.length);
                        showToast(`${imported.length} questions imported. Review them before continuing.`, 'success');
                      } catch (error) { setCsvImportErrors([error instanceof Error ? error.message : 'Unable to read this CSV file.']); setCsvImportCount(0); }
                    }} /></label>
                    <span className="text-[11px] text-neutral-500">CSV only · max 2 MB · up to 200 questions total</span>
                    {csvImportCount > 0 && <span className="text-[11px] font-semibold text-[var(--quizare-success-strong)]">{csvImportCount} imported</span>}
                  </div>
                  {csvImportErrors.length > 0 && <ul role="alert" className="mt-3 list-disc space-y-1 pl-5 text-[11px] text-red-600">{csvImportErrors.map((error, index) => <li key={index}>{error}</li>)}</ul>}
                  <p className="mt-3 text-[11px] leading-relaxed text-neutral-500">Required columns: prompt, option_a–option_f, correct_option (A–F), explanation, source_reference, difficulty, topic_tag, timer_seconds. Leave timer_seconds blank to use the competition default.</p><p className="mt-2 text-[11px] leading-relaxed text-amber-700 dark:text-[var(--quizare-accent-ink)]">AI-generated source references are not verified automatically. Check them against the original material before submission.</p>
                </div>
                <div className="mb-5 flex flex-wrap items-end justify-between gap-3 rounded-xl bg-[var(--quizare-canvas-warm)] p-4 dark:bg-white/[0.04]">
                  <div><p className="text-xs font-semibold">{questions.length} question{questions.length === 1 ? '' : 's'} added</p><p className="mt-1 text-[11px] text-neutral-500">Questions stay compact until you open one to edit it.</p></div>
                  <div className="flex flex-wrap items-end gap-3">
                    {editingQuizId && <label className={labelClass}>Challenge default timer<select className="mt-1 min-h-10 rounded-xl border border-neutral-200 bg-white px-3 text-xs text-[var(--quizare-brand-ink)] outline-none focus:border-[var(--quizare-accent-strong)] dark:border-white/10 dark:bg-[var(--quizare-surface-green-deep)] dark:text-white" value={questionTimerSeconds} onChange={(event) => setQuestionTimerSeconds(Number(event.target.value))}>{QUESTION_TIMER_OPTIONS.map((seconds) => <option key={seconds} value={seconds}>{seconds} seconds</option>)}</select></label>}
                    <button type="button" onClick={addQuestion} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-xs font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"><Plus className="h-4 w-4" /> Add question</button>
                  </div>
                </div>
                <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><label className="min-w-0 flex-1"><span className="sr-only">Find a question</span><input value={questionSearch} onChange={(event) => setQuestionSearch(event.target.value)} className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-xs outline-none focus:border-[var(--quizare-accent-strong)] dark:border-white/10 dark:bg-[var(--quizare-surface-green-deep)]" placeholder="Find by question text or topic…" /></label><span className="text-[11px] text-neutral-400">Showing {questions.filter((item) => `${item.prompt} ${item.categoryTag}`.toLowerCase().includes(questionSearch.trim().toLowerCase())).length} of {questions.length}</span></div>
                <div className="space-y-2">
                  {questions.map((question, index) => ({ question, index })).filter(({ question }) => `${question.prompt} ${question.categoryTag}`.toLowerCase().includes(questionSearch.trim().toLowerCase())).map(({ question, index }) => <article key={question.id} className={`overflow-hidden rounded-xl border dark:border-white/10 ${(questionValidationById.get(question.id)?.length ?? 0) ? 'border-red-300 dark:border-red-900/60' : 'border-neutral-200'}`}>
                    <div className="flex items-center gap-2 p-3 sm:p-4"><button type="button" aria-expanded={expandedQuestionIds.has(question.id)} onClick={() => setExpandedQuestionIds((previous) => { const next = new Set(previous); if (next.has(question.id)) next.delete(question.id); else next.add(question.id); return next; })} className="flex min-w-0 flex-1 items-center gap-3 text-left"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--quizare-canvas-warm)] text-[11px] font-bold tabular-nums text-[var(--quizare-accent-deep)] dark:bg-white/[0.06] dark:text-[var(--quizare-accent-ink)]">{index + 1}</span><span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold text-[var(--quizare-brand-ink)] dark:text-white">{question.prompt.trim() || 'Untitled question'}</span><span className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-neutral-400"><span>{question.categoryTag || 'General'}</span>{question.sourceMasterQuestionId && <><span>·</span><span className="font-bold text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">MASTER LIBRARY v{question.sourceMasterQuestionVersion}</span></>}<span>·</span><span>{question.timerSeconds ? `${question.timerSeconds}s override` : `${questionTimerSeconds}s default`}</span></span></span><ChevronDown className={`h-4 w-4 shrink-0 text-neutral-400 transition-transform ${expandedQuestionIds.has(question.id) ? 'rotate-180' : ''}`} /></button>{questions.length > 1 && <button type="button" onClick={async () => { if (editingQuizId) { const reason = window.prompt("Why are you deleting this saved challenge question? (minimum 8 characters)"); if (!reason || reason.trim().length < 8) return; try { await softDeleteAdminContent("questions", question.id, reason.trim(), editingQuizId); showToast("Question moved to Recently Deleted. Existing attempts remain unchanged.", "success"); } catch (error) { showToast(error instanceof Error ? error.message : "Unable to delete question.", "error"); return; } } setQuestions((previous) => previous.filter((item) => item.id !== question.id)); setExpandedQuestionIds((previous) => { const next = new Set(previous); next.delete(question.id); return next; }); }} aria-label={`Remove question ${index + 1}`} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-neutral-400 transition hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30"><Trash2 className="h-4 w-4" /></button>}</div>
                    {expandedQuestionIds.has(question.id) && <div className="border-t border-neutral-100 p-3 dark:border-white/[0.06] sm:p-5">
                    {(questionValidationById.get(question.id)?.length ?? 0) > 0 && <div role="alert" className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-[11px] leading-5 text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-300"><p className="font-semibold">This question needs attention</p><ul className="mt-1 list-disc pl-4">{(questionValidationById.get(question.id) ?? []).map((message, errorIndex) => <li key={errorIndex}>{message}</li>)}</ul></div>}
                    <label className={labelClass}>Question prompt<textarea className={inputClass} rows={3} value={question.prompt} disabled={Boolean(question.sourceMasterQuestionId)} onChange={(event) => updateQuestion(index, { prompt: event.target.value })} placeholder="Write one clear question. Avoid ambiguous wording." /></label>
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">{question.options.map((option, optionIndex) => <div key={optionIndex} className={`flex items-center gap-2 rounded-xl border p-2 ${!question.sourceMasterQuestionId && question.correctOptionIndex === optionIndex ? 'border-[var(--quizare-accent-strong)] bg-[var(--quizare-accent-ink)]/10' : 'border-neutral-200 dark:border-white/10'}`}>{!question.sourceMasterQuestionId && <input type="radio" name={`correct-${question.id}`} checked={question.correctOptionIndex === optionIndex} onChange={() => updateQuestion(index, { correctOptionIndex: optionIndex })} aria-label={`Mark option ${optionIndex + 1} correct`} className="ml-1 h-4 w-4 accent-[var(--quizare-brand-ink)]" />}<input value={option} disabled={Boolean(question.sourceMasterQuestionId)} onChange={(event) => { const options = [...question.options]; options[optionIndex] = event.target.value; updateQuestion(index, { options }); }} aria-label={`Question ${index + 1} option ${optionIndex + 1}`} placeholder={`Option ${String.fromCharCode(65 + optionIndex)}`} className="min-w-0 flex-1 bg-transparent px-1 py-2 text-xs outline-none placeholder:text-neutral-400 disabled:opacity-80" />{!question.sourceMasterQuestionId && question.correctOptionIndex === optionIndex && <span className="pr-1 text-[11px] font-bold uppercase text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">Correct</span>}</div>)}</div>
                    <div className="mt-4 grid gap-3 sm:grid-cols-3"><label className={labelClass}>Verified source<input className={inputClass} value={question.sourceReference} disabled={Boolean(question.sourceMasterQuestionId)} onChange={(event) => updateQuestion(index, { sourceReference: event.target.value })} placeholder="Textbook, guideline, DOI" /></label><label className={labelClass}>Timer<select className={inputClass} value={question.timerSeconds ?? ''} onChange={(event) => updateQuestion(index, { timerSeconds: event.target.value ? Number(event.target.value) : undefined })}><option value="">Competition default ({questionTimerSeconds}s)</option>{QUESTION_TIMER_OPTIONS.map((seconds) => <option key={seconds} value={seconds}>{seconds}s</option>)}</select></label><label className={labelClass}>Topic tag<input className={inputClass} value={question.categoryTag} disabled={Boolean(question.sourceMasterQuestionId)} onChange={(event) => updateQuestion(index, { categoryTag: event.target.value })} placeholder="Core concepts" /></label></div>
                    <label className={`${labelClass} mt-4`}>Post-quiz explanation<input className={inputClass} value={question.explanation} disabled={Boolean(question.sourceMasterQuestionId)} onChange={(event) => updateQuestion(index, { explanation: event.target.value })} placeholder="Explain why the correct answer is right." /></label>
                    </div>}
                  </article>)}
                </div>
                {learningLinksOnly ? <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 pt-5 dark:border-white/[0.07]"><button type="button" onClick={cancelQuestionSetEdit} disabled={editingBusy} className="inline-flex min-h-11 items-center rounded-xl px-3 text-xs font-semibold text-neutral-500 hover:bg-neutral-100 dark:hover:bg-white/[0.05]">Cancel</button><button type="button" onClick={() => void saveLearningLinksOnly()} disabled={editingBusy} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-5 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{editingBusy ? 'Saving…' : 'Save Learn links'}</button></div> : (editingQuizId ? <div className="mt-8 flex flex-col-reverse justify-between gap-3 border-t border-neutral-100 pt-5 dark:border-white/[0.07] sm:flex-row sm:items-center"><button type="button" onClick={cancelQuestionSetEdit} disabled={editingBusy} className="inline-flex min-h-11 items-center justify-center rounded-xl px-3 text-xs font-semibold text-neutral-500 hover:bg-neutral-100 disabled:opacity-50 dark:hover:bg-white/[0.05]">Cancel</button><button type="button" onClick={() => void saveQuestionSetEdits()} disabled={editingBusy || editConflict} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{editingBusy ? 'Saving…' : 'Save question changes'}</button></div> : <StepFooter nextLabel="Continue to rewards" />)} </>)}
              </>}

              {wizardStep === 4 && <>
                <StepHeading eyebrow="04 / The rewards" title={isInstantMode ? 'Winner rule and scoring.' : 'Choose what makes this challenge matter.'} description={isInstantMode ? 'Admin Instant Competitions award the first eligible participant who completes every question with 100% accuracy.' : 'Keep the existing shared prize model, or create a Reward Challenge with one creator-funded reward and one winner.'} />
                {isInstantMode ? (
                  <div className="space-y-5">
                    <div className="rounded-2xl border border-[var(--quizare-accent-strong)]/30 bg-[var(--quizare-accent-ink)]/10 p-5 dark:border-[var(--quizare-accent-ink)]/20">
                      <p className="text-xs font-bold uppercase tracking-wider text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">Winner rule · First Perfect Completion Wins</p>
                      <p className="mt-2 text-xs leading-5 text-neutral-700 dark:text-neutral-200">The server records accepted submissions atomically. Exactly one verified participant who answers 100% of questions correctly in one sitting wins and closes the competition. Real-money payments and payouts are disabled.</p>
                    </div>
                    <div className="grid gap-5 sm:grid-cols-2">
                      <label className={labelClass}>Points per correct answer<input className={inputClass} type="number" min={1} max={100} value={pointsPerCorrect} onChange={(event) => setPointsPerCorrect(Number(event.target.value))} /><span className="mt-1 block text-[11px] font-normal text-neutral-400">No negative marking by default.</span></label>
                      <div className="rounded-xl bg-[var(--quizare-canvas-warm)] p-4 dark:bg-white/[0.04]"><div className="flex items-center gap-2 text-xs font-semibold"><Wallet className="h-4 w-4 text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]" /> Entry model</div><p className="mt-2 text-sm font-semibold">Free to enter</p><p className="mt-1 text-[11px] leading-relaxed text-neutral-500">No real-money fees or automated disbursements are active.</p></div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${challengeType === 'STANDARD' ? 'border-[var(--quizare-accent-strong)] bg-[var(--quizare-accent-ink)]/10' : 'border-neutral-200 dark:border-white/10'}`}><input type="radio" name="challengeType" checked={challengeType === 'STANDARD'} onChange={() => setChallengeType('STANDARD')} className="mt-1 accent-[var(--quizare-brand-ink)]" /><span><span className="block text-sm font-semibold">Standard challenge</span><span className="mt-1 block text-[11px] leading-relaxed text-neutral-500">Free entry with the existing top-three prize distribution.</span></span></label>
                      <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${challengeType === 'REWARD' ? 'border-[var(--quizare-accent-strong)] bg-[var(--quizare-accent-ink)]/10' : 'border-neutral-200 dark:border-white/10'}`}><input type="radio" name="challengeType" checked={challengeType === 'REWARD'} onChange={() => setChallengeType('REWARD')} className="mt-1 accent-[var(--quizare-brand-ink)]" /><span><span className="block text-sm font-semibold">Reward Challenge</span><span className="mt-1 block text-[11px] leading-relaxed text-neutral-500">One verified perfect-score winner receives the entire reward.</span></span></label>
                    </div>
                    <div className="mt-5 grid gap-5 sm:grid-cols-2">
                      <label className={labelClass}>Points per correct answer<input className={inputClass} type="number" min={1} max={100} value={pointsPerCorrect} onChange={(event) => setPointsPerCorrect(Number(event.target.value))} /><span className="mt-1 block text-[11px] font-normal text-neutral-400">No negative marking by default.</span></label>
                      <div className="rounded-xl bg-[var(--quizare-canvas-warm)] p-4 dark:bg-white/[0.04]"><div className="flex items-center gap-2 text-xs font-semibold"><Wallet className="h-4 w-4 text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]" /> Entry model</div><p className="mt-2 text-sm font-semibold">Free to enter</p><p className="mt-1 text-[11px] leading-relaxed text-neutral-500">Reward Challenges do not charge participants an entry fee.</p></div>
                    </div>
                    {challengeType === 'REWARD' ? <div className="mt-6 rounded-2xl border border-neutral-200 p-5 dark:border-white/10">
                      <div className="flex items-center gap-2 text-sm font-semibold"><Gift className="h-4 w-4 text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]" /> Creator-funded reward</div>
                      <div className="mt-4 grid gap-4 sm:grid-cols-2">
                        <label className={labelClass}>Reward amount (NGN)<input className={inputClass} type="number" min="1" step="0.01" inputMode="decimal" value={rewardAmountNaira} onChange={(event) => setRewardAmountNaira(event.target.value)} placeholder="e.g. 50000" /><span className="mt-1 block text-[11px] font-normal text-neutral-400">The full amount goes to one eligible winner. Enter naira; the platform stores kobo.</span></label>
                        <label className={labelClass}>Challenge closes<input className={inputClass} type="datetime-local" min={Number.isFinite(startTimeMs) ? new Date(startTimeMs + 60_000).toISOString().slice(0, 16) : undefined} value={rewardEndDateInput} onChange={(event) => setRewardEndDateInput(event.target.value)} /><span className="mt-1 block text-[11px] font-normal text-neutral-400">Must be after the scheduled start time.</span></label>
                      </div>
                      <div className="mt-4 rounded-xl bg-[var(--quizare-canvas-warm)] p-4 dark:bg-white/[0.04]"><p className="text-xs font-semibold">Winner rule: First perfect score wins</p><p className="mt-1 text-[11px] leading-relaxed text-neutral-500">The server records accepted submission order. One participant receives 100% of the reward, subject to integrity review. If nobody qualifies before expiry, the reward is eligible for refund under the published terms.</p></div>
                      <div className="mt-3 rounded-xl border border-[var(--quizare-warning-border)] bg-[var(--quizare-warning-surface)] p-3 text-[11px] leading-relaxed text-[var(--quizare-accent-deep)] dark:border-[var(--quizare-accent-ink)]/20 dark:bg-[var(--quizare-accent-ink)]/10 dark:text-[var(--quizare-accent-ink)]">Funding and payouts are not enabled yet. You can prepare and submit this challenge for review, but it cannot be activated or accept participants until verified funding is available.</div>
                    </div> : <div className="mt-6 rounded-2xl border border-neutral-200 p-5 dark:border-white/10">
                      <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-base font-semibold">Top-three distribution</h3><p className="mt-1 text-[11px] text-neutral-500">All percentages must total exactly 100%.</p></div><span className={`rounded-full px-3 py-1 text-[11px] font-bold ${prizeSum === 100 ? 'bg-[var(--quizare-success-soft)] text-[var(--quizare-success-strong)] dark:bg-[var(--quizare-success-strong)]/20 dark:text-[var(--quizare-success-text)]' : 'bg-red-50 text-red-600 dark:bg-red-950/30 dark:text-red-300'}`}>{prizeSum}% allocated</span></div>
                      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">{[{ rank: '1st place', value: firstPct, update: setFirstPct }, { rank: '2nd place', value: secondPct, update: setSecondPct }, { rank: '3rd place', value: thirdPct, update: setThirdPct }].map((prize) => <label key={prize.rank} className={labelClass}>{prize.rank}<div className="relative mt-2"><input type="number" min={0} max={100} value={prize.value} onChange={(event) => prize.update(Number(event.target.value))} className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-3 pr-8 text-lg font-semibold tabular-nums outline-none focus:border-[var(--quizare-accent-strong)] dark:border-white/10 dark:bg-[var(--quizare-surface-green-deep)]" /><span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-neutral-400">%</span></div></label>)}</div>
                      <div className="mt-5 flex h-3 overflow-hidden rounded-full bg-neutral-100 dark:bg-white/10"><div className="bg-[var(--quizare-brand-ink)] dark:bg-[var(--quizare-accent-ink)]" style={{ width: `${Math.max(0, firstPct)}%` }} /><div className="bg-[var(--quizare-accent-strong)]" style={{ width: `${Math.max(0, secondPct)}%` }} /><div className="bg-[var(--quizare-warning-border)]" style={{ width: `${Math.max(0, thirdPct)}%` }} /></div>
                      {prizeSum !== 100 && <p className="mt-3 text-xs text-red-600 dark:text-red-300">Adjust the percentages so the total is 100% before publishing.</p>}
                    </div>}
                  </>
                )}
                <StepFooter nextLabel={isInstantMode ? 'Review & publish' : 'Assign people'} disabled={!isInstantMode && challengeType === 'STANDARD' && prizeSum !== 100} />
              </>}

              {wizardStep === 5 && <>
                <StepHeading eyebrow="05 / Independent review" title="Choose an independent reviewer." description="One independent reviewer checks question accuracy, clarity, sources and fairness before registration opens." />
                <div className="grid max-w-xl gap-4">
                  <label className={labelClass}><span className="flex items-center gap-2"><BookOpen className="h-4 w-4 text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]" /> Independent reviewer</span><select className={inputClass} value={reviewerId} onChange={(event) => setReviewerId(event.target.value)}><option value="">{eligibleReviewersLoading ? 'Loading eligible reviewers…' : eligibleReviewers.length ? 'Select an independent reviewer' : 'No eligible reviewers found'}</option>{eligibleReviewers.map((user) => <option key={user.uid} value={user.uid}>{user.displayName} (@{user.handle})</option>)}</select><span className="mt-1 block text-[11px] font-normal text-neutral-400">Reviews question accuracy, clarity, and source references.</span>{eligibleReviewersError && <span role="alert" className="mt-1 block text-[11px] text-amber-700 dark:text-amber-300">{eligibleReviewersError} <button type="button" className="font-semibold underline" onClick={() => setEligibleReviewerReload((value) => value + 1)}>Retry</button></span>}</label>
                </div>
                <div className="mt-6 rounded-xl border border-[var(--quizare-success-soft)] bg-[var(--quizare-success-surface)] p-4 dark:border-[var(--quizare-success-strong)]/30 dark:bg-[var(--quizare-success-strong)]/10"><div className="flex items-start gap-3"><ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[var(--quizare-success-strong)] dark:text-[var(--quizare-success-text)]" /><div><p className="text-xs font-semibold text-[var(--quizare-success-strong)] dark:text-[var(--quizare-success-text)]">Independent approval is required</p><p className="mt-1 text-xs leading-relaxed text-[var(--quizare-success-muted)] dark:text-neutral-400">Your challenge is submitted to its appointed independent reviewer. Approval opens registration for standard challenges; Reward Challenges also require verified funding.</p></div></div></div>
                <StepFooter nextLabel="Review challenge" />
              </>}
 
              {wizardStep === 6 && <>
                <StepHeading eyebrow="06 / Final review" title={isInstantMode ? 'Ready to publish immediately?' : 'Ready to bring your challenge to life?'} description={isInstantMode ? 'Confirm the schedule, question set, and zero-review publication settings below.' : 'Check the details below. You can go back to any step to make changes before saving or submitting.'} />
                <div className={`mb-5 rounded-xl border p-4 ${finalReviewErrors.length ? 'border-red-200 bg-red-50 dark:border-red-900/50 dark:bg-red-950/20' : 'border-[var(--quizare-success-soft)] bg-[var(--quizare-success-surface)] dark:border-[var(--quizare-success-strong)]/30 dark:bg-[var(--quizare-success-strong)]/10'}`}>
                  <div className="flex items-center gap-2 text-xs font-semibold"><ShieldCheck className="h-4 w-4" /> {finalReviewErrors.length ? `${finalReviewErrors.length} checks need attention` : 'All required checks passed'}</div>
                  <p className="mt-1 text-[11px] leading-relaxed text-neutral-600 dark:text-neutral-400">{finalReviewErrors.length ? 'Resolve each item before saving or submitting. Select an issue to return to the relevant section.' : isInstantMode ? 'This admin competition will publish immediately with zero moderator review and generate a shareable link.' : 'Your challenge meets the current form requirements. Remember to verify all question sources before submission.'}</p>
                  {finalReviewErrors.length > 0 && <ul className="mt-2 space-y-1">{finalReviewErrors.map((error, index) => <li key={index}><button type="button" onClick={() => focusValidationError(error)} className="text-left text-[11px] font-medium text-red-700 underline decoration-red-300 underline-offset-2 dark:text-red-300">{error} ↗</button></li>)}</ul>}
                </div>
                <div className="space-y-3">
                  <div className="rounded-2xl bg-[var(--quizare-canvas-warm)] p-5 dark:bg-white/[0.04]"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">{selectedCategory?.name || customCategoryName || 'Challenge'} · {difficulty.toLowerCase()}</p><h3 className="mt-2 font-display text-xl font-semibold">{title || 'Untitled challenge'}</h3><p className="mt-2 max-w-xl text-xs leading-relaxed text-neutral-500">{description || 'Add a description in Basics.'}</p></div><span className="rounded-full bg-white px-3 py-1.5 text-[11px] font-semibold dark:bg-white/10">{visibility === 'PUBLIC' ? 'Public' : 'Private'}</span></div></div>
                  <div className="grid gap-3 sm:grid-cols-2"><div className="rounded-xl border border-neutral-200 p-4 dark:border-white/10"><p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-400">Challenge format</p><p className="mt-2 text-sm font-semibold">{questions.length} questions · {questionTimerSeconds}s timer</p><p className="mt-1 text-xs text-neutral-500">Starts {Number.isFinite(startTimeMs) ? new Date(startTimeMs).toLocaleString() : 'Date not set'}</p><p className="mt-1 text-xs text-neutral-500">Entry: {entryFeeMinor === 0 ? 'Free' : formatMinorCurrency(entryFeeMinor)}</p><p className="mt-1 text-xs text-neutral-500">{isInstantMode ? 'Window closes' : 'Registration closes'} {Number.isFinite(deadlineMs) ? new Date(deadlineMs).toLocaleString() : '—'}</p></div><div className="rounded-xl border border-neutral-200 p-4 dark:border-white/10"><p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-neutral-400">{isInstantMode ? 'Competition policy' : 'Prizes and oversight'}</p><p className="mt-2 text-sm font-semibold">{isInstantMode ? 'First 100% perfect completion wins' : challengeType === 'REWARD' ? formatMinorCurrency(rewardAmountMinor, BRAND_CONFIG.defaultCurrency) + ' · one perfect-score winner' : `${firstPct}% / ${secondPct}% / ${thirdPct}% prize split`}</p><p className="mt-1 text-xs text-neutral-500">{pointsPerCorrect} points per correct answer</p>{!isInstantMode && challengeType === 'REWARD' && <p className="mt-1 text-xs text-neutral-500">Closes {Number.isFinite(rewardEndsAtMs) ? new Date(rewardEndsAtMs).toLocaleString() : '—'} · funding pending</p>}<p className="mt-1 text-xs text-neutral-500">{isInstantMode ? 'Oversight: Zero moderator review (admin-acknowledged)' : `Reviewer: ${reviewer?.displayName || 'Not assigned'}`}</p></div></div>
                  <div className="rounded-xl border border-neutral-200 p-4 dark:border-white/10"><div className="flex items-center justify-between"><span className="text-xs font-semibold">Question set readiness</span><span className="text-xs font-semibold">{questions.length} questions</span></div><p className="mt-2 text-[11px] text-neutral-500">Every question will be checked for a prompt, distinct options, a correct answer, and a source. AI-generated source references still need human verification.</p><div className="mt-2">
                    <p className="text-[11px] text-neutral-500">{questions.filter((item) => item.timerSeconds !== undefined).length} custom timer overrides · all other questions use the {questionTimerSeconds}s challenge default.</p>
                    {questions.some((item) => item.timerSeconds !== undefined) && <div className="mt-2 flex flex-wrap gap-2">{questions.map((item, index) => item.timerSeconds !== undefined ? <button key={item.id} type="button" onClick={() => { setQuestionSearch(''); setExpandedQuestionIds(new Set([item.id])); setWizardStep(3); }} className="rounded-lg border border-[var(--quizare-warning-border)] bg-[var(--quizare-warning-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--quizare-accent-deep)] transition hover:bg-[var(--quizare-accent-ink)]/20 dark:border-[var(--quizare-accent-ink)]/20 dark:bg-[var(--quizare-accent-ink)]/10 dark:text-[var(--quizare-accent-ink)]">Q{index + 1} · {item.timerSeconds}s</button> : null)}</div>}
                  </div></div>
                </div>
                <div className="mt-6 flex flex-col-reverse justify-between gap-3 border-t border-neutral-100 pt-5 dark:border-white/[0.07] sm:flex-row sm:items-center">
                  <button type="button" onClick={previousStep} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 text-xs font-semibold text-neutral-500 hover:bg-neutral-100 dark:hover:bg-white/[0.05]"><ArrowLeft className="h-4 w-4" /> {isInstantMode ? 'Back to rewards' : 'Back to reviewer'}</button>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    {!isInstantMode && <button type="button" disabled={publishing} onClick={() => handlePublishQuiz(false)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-neutral-200 px-4 text-xs font-semibold transition hover:bg-neutral-50 dark:border-white/10 dark:hover:bg-white/[0.05]">Save draft</button>}
                    <button type="button" data-testid={isInstantMode ? 'publish-instant-competition-btn' : 'submit-review-btn'} disabled={publishing || finalReviewErrors.length > 0} onClick={() => handlePublishQuiz(true)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-5 text-xs font-semibold text-white transition hover:bg-[var(--quizare-brand-hover)] disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"><Send className="h-4 w-4" /> {publishing ? (isInstantMode ? 'Publishing…' : 'Submitting…') : (isInstantMode ? 'Publish immediately (Zero moderator review)' : 'Submit for review')}</button>
                  </div>
                </div>
              </>}
            </section>
          </div>
        )}
      </div>
    </main>
  );
};
