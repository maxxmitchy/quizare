import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { BRAND_CONFIG, formatMinorCurrency } from '../config/brand';
import { computeEnforcedRegistrationDeadline } from '../domain/registration';
import { validateQuestionWithKey, validateQuizDraft } from '../domain/validation';
import { useQuizare } from '../services/QuizareContext';
import type { DifficultyLevel, QuizAnswerKey, QuizQuestionPublic, QuizVisibility } from '../types/domain';

interface EditableQuestionItem {
  id: string;
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  explanation: string;
  sourceReference: string;
  difficulty: DifficultyLevel;
  timerSeconds: number;
  categoryTag: string;
  includeInPool: boolean;
}

export const CreatorWorkspace: React.FC = () => {
  const {
    currentUser,
    users,
    categories,
    quizzes,
    createQuizWithQuestions,
    proposeCustomCategory,
    setAuthModalOpen,
    navigate,
    showToast,
  } = useQuizare();

  const [tab, setTab] = useState<'pipeline' | 'wizard'>('wizard');
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(1);

  // Step 1: Quiz Configuration
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || 'cat-medical');
  const [customCategoryName, setCustomCategoryName] = useState('');
  const [customCategoryDesc, setCustomCategoryDesc] = useState('');
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('INTERMEDIATE');
  const [visibility, setVisibility] = useState<QuizVisibility>('PUBLIC');
  const [inviteCode] = useState(() => `QZ${Math.random().toString(36).slice(2, 7).toUpperCase()}`);

  const defaultStart = new Date(Date.now() + 72 * 60 * 60 * 1000).toISOString().slice(0, 16);
  const [startDateInput, setStartDateInput] = useState(defaultStart);
  const [questionTimerSeconds, setQuestionTimerSeconds] = useState(8);
  const [entryFeeMajor, setEntryFeeMajor] = useState('1000');
  const [pointsPerCorrect, setPointsPerCorrect] = useState(10);
  const [firstPct, setFirstPct] = useState(50);
  const [secondPct, setSecondPct] = useState(30);
  const [thirdPct, setThirdPct] = useState(20);

  const eligibleReviewers = users.filter((u) => u.uid !== currentUser?.uid);
  const [reviewerId, setReviewerId] = useState(eligibleReviewers[0]?.uid || 'user-tunde');
  const [moderatorId, setModeratorId] = useState(
    eligibleReviewers[1]?.uid || eligibleReviewers[0]?.uid || 'user-zainab'
  );

  // Step 2: Question Editor
  const [questions, setQuestions] = useState<EditableQuestionItem[]>([
    {
      id: `q_${Date.now().toString(36)}_1`,
      prompt: '',
      options: ['', '', '', ''],
      correctOptionIndex: 0,
      explanation: '',
      sourceReference: '',
      difficulty: 'INTERMEDIATE',
      timerSeconds: 8,
      categoryTag: 'Core Concepts',
      includeInPool: true,
    },
  ]);

  const [formErrors, setFormErrors] = useState<string[]>([]);

  const myQuizzes = quizzes.filter((q) => currentUser && q.creatorId === currentUser.uid);

  const handleAddQuestion = () => {
    setQuestions((prev) => [
      ...prev,
      {
        id: `q_${Date.now().toString(36)}_${prev.length + 1}`,
        prompt: '',
        options: ['', '', '', ''],
        correctOptionIndex: 0,
        explanation: '',
        sourceReference: '',
        difficulty,
        timerSeconds: questionTimerSeconds,
        categoryTag: 'General',
        includeInPool: true,
      },
    ]);
  };

  const handleUpdateQuestion = (idx: number, patch: Partial<EditableQuestionItem>) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const handleRemoveQuestion = (idx: number) => {
    if (questions.length <= 1) return;
    setQuestions((prev) => prev.filter((_, i) => i !== idx));
  };

  const handlePublishQuiz = (submitImmediately: boolean) => {
    if (!currentUser) {
      setAuthModalOpen(true);
      return;
    }

    let finalCategoryId = categoryId;
    let finalCategoryName = categories.find((c) => c.id === categoryId)?.name || 'General Knowledge';

    if (categoryId === 'cat-custom' && customCategoryName.trim()) {
      const createdCat = proposeCustomCategory(customCategoryName, customCategoryDesc);
      finalCategoryId = createdCat.id;
      finalCategoryName = createdCat.name;
    }

    const startTimeMs = new Date(startDateInput).getTime();
    const enforcedDeadlineMs = computeEnforcedRegistrationDeadline(startTimeMs);
    const entryFeeMinor = Math.max(0, Math.round(Number(entryFeeMajor || '0') * BRAND_CONFIG.minorUnitFactor));

    const draftCheck = validateQuizDraft({
      title,
      description,
      categoryId: finalCategoryId,
      creatorId: currentUser.uid,
      reviewerId,
      moderatorId,
      startTimeMs,
      registrationDeadlineMs: enforcedDeadlineMs,
      questionTimerSeconds,
      entryFeeMinor,
      questionCount: questions.length,
      prizeSplit: {
        firstPercent: firstPct,
        secondPercent: secondPct,
        thirdPercent: thirdPct,
      },
    });

    const allErrors = [...draftCheck.errors];

    const publicQuestions: QuizQuestionPublic[] = [];
    const answerKeys: QuizAnswerKey[] = [];

    questions.forEach((item, idx) => {
      const pub: QuizQuestionPublic = {
        id: item.id,
        quizId: 'pending',
        prompt: item.prompt,
        options: item.options,
        difficulty: item.difficulty,
        timerSeconds: item.timerSeconds,
        orderIndex: idx,
        categoryTag: item.categoryTag || 'General',
        includeInPool: item.includeInPool,
      };
      const key: QuizAnswerKey = {
        questionId: item.id,
        quizId: 'pending',
        correctOptionIndex: item.correctOptionIndex,
        explanation: item.explanation,
        sourceReference: item.sourceReference,
      };
      const qCheck = validateQuestionWithKey(pub, key);
      if (!qCheck.valid) {
        allErrors.push(`Question ${idx + 1}: ${qCheck.errors.join(' ')}`);
      }
      publicQuestions.push(pub);
      answerKeys.push(key);
    });

    if (allErrors.length > 0) {
      setFormErrors(allErrors);
      showToast('Please fix validation errors before submitting.', 'error');
      return;
    }

    setFormErrors([]);
    const reviewerUser = users.find((u) => u.uid === reviewerId);
    const moderatorUser = users.find((u) => u.uid === moderatorId);

    const res = createQuizWithQuestions({
      quiz: {
        title: title.trim(),
        description: description.trim(),
        categoryId: finalCategoryId,
        categoryName: finalCategoryName,
        difficulty,
        visibility,
        inviteCode: visibility === 'PRIVATE' ? inviteCode : undefined,
        status: submitImmediately ? 'SUBMITTED_FOR_REVIEW' : 'DRAFT',
        creatorId: currentUser.uid,
        creatorName: currentUser.displayName,
        reviewerId,
        reviewerName: reviewerUser?.displayName || 'Independent Reviewer',
        moderatorId,
        moderatorName: moderatorUser?.displayName || 'Platform Moderator',
        startTimeMs,
        registrationDeadlineMs: enforcedDeadlineMs,
        questionTimerSeconds,
        entryFeeMinor,
        currency: BRAND_CONFIG.defaultCurrency,
        questionCount: publicQuestions.length,
        prizeSplit: {
          firstPercent: firstPct,
          secondPercent: secondPct,
          thirdPercent: thirdPct,
        },
        scoringConfig: {
          pointsPerCorrect,
          negativeMarking: 0,
          tieBreakerRule: 'FASTEST_TOTAL_TIME',
        },
        tags: [finalCategoryName.toLowerCase().split(' ')[0]],
      },
      questions: publicQuestions,
      answerKeys,
      submitImmediately,
    });

    if (res.ok) {
      showToast(res.message, 'success');
      setTab('pipeline');
      setWizardStep(1);
      setTitle('');
      setDescription('');
    } else {
      showToast(res.message, 'error');
    }
  };

  return (
    <main className="mx-auto max-w-[1100px] px-4 py-8 sm:px-6 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-neutral-200 pb-6 dark:border-neutral-800">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-neutral-950 dark:text-white">
            Creator Workspace
          </h1>
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
            Configure competitions, author verified questions, and track independent review approvals.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-lg bg-neutral-100 p-1 dark:bg-neutral-900 self-start">
          <button
            type="button"
            onClick={() => setTab('wizard')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === 'wizard'
                ? 'bg-white text-neutral-950 shadow-xs dark:bg-neutral-800 dark:text-white'
                : 'text-neutral-600 dark:text-neutral-400'
            }`}
          >
            Create Quiz
          </button>
          <button
            type="button"
            onClick={() => setTab('pipeline')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              tab === 'pipeline'
                ? 'bg-white text-neutral-950 shadow-xs dark:bg-neutral-800 dark:text-white'
                : 'text-neutral-600 dark:text-neutral-400'
            }`}
          >
            My Quizzes ({myQuizzes.length})
          </button>
        </div>
      </div>

      {tab === 'pipeline' ? (
        <section className="space-y-4">
          {myQuizzes.length === 0 ? (
            <div className="rounded-xl border border-neutral-200 bg-white p-10 text-center dark:border-neutral-800 dark:bg-[#111318]">
              <p className="font-display text-base font-semibold text-neutral-900 dark:text-white">
                You haven’t hosted any competitions yet
              </p>
              <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                Use the Create Quiz wizard to launch a public or private competition.
              </p>
              <button
                type="button"
                onClick={() => setTab('wizard')}
                className="mt-4 rounded-lg bg-neutral-950 px-4 py-2 text-xs font-medium text-white dark:bg-white dark:text-neutral-950"
              >
                Start First Quiz
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4">
              {myQuizzes.map((q) => (
                <div
                  key={q.id}
                  className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#111318] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                      <span>{q.categoryName}</span>
                      <span>·</span>
                      <span className="font-semibold text-blue-600 dark:text-blue-400">
                        {q.status.replace(/_/g, ' ')}
                      </span>
                      {q.visibility === 'PRIVATE' && q.inviteCode && (
                        <>
                          <span>·</span>
                          <span className="font-mono">Invite: {q.inviteCode}</span>
                        </>
                      )}
                    </div>
                    <h2 className="font-display text-base font-semibold text-neutral-950 dark:text-white">
                      {q.title}
                    </h2>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 tabular-nums">
                      {q.registeredCount} registered · Entry {formatMinorCurrency(q.entryFeeMinor, q.currency)} · Reviewer: {q.reviewerName} · Moderator: {q.moderatorName}
                    </p>
                    {q.reviewNote && (
                      <p className="text-xs text-neutral-600 dark:text-neutral-300">
                        Reviewer feedback: {q.reviewNote}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => navigate('quiz-details', q.id)}
                      className="rounded-lg border border-neutral-200 px-3 py-2 text-xs font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-900"
                    >
                      Open
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="space-y-6">
          {/* Wizard Step Indicator */}
          <div className="flex flex-wrap items-center gap-2">
            {[
              { step: 1, label: '01. Competition Setup' },
              { step: 2, label: '02. Question Editor' },
              { step: 3, label: '03. Governance & Submit' },
            ].map((s) => (
              <button
                key={s.step}
                type="button"
                onClick={() => setWizardStep(s.step as 1 | 2 | 3)}
                className={`rounded-lg border px-4 py-2 text-xs font-medium transition-colors ${
                  wizardStep === s.step
                    ? 'border-neutral-950 bg-neutral-950 text-white dark:border-white dark:bg-white dark:text-neutral-950'
                    : 'border-neutral-200 bg-white text-neutral-600 hover:text-neutral-950 dark:border-neutral-800 dark:bg-[#111318] dark:text-neutral-400'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {formErrors.length > 0 && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 p-4 dark:border-red-900/60 dark:bg-red-950/30 space-y-1"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-red-700 dark:text-red-300">
                <AlertCircle className="h-4 w-4" />
                Please resolve the following before submitting:
              </div>
              <ul className="list-disc pl-5 text-xs text-red-700 dark:text-red-300 space-y-0.5">
                {formErrors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {wizardStep === 1 && (
            <div className="rounded-xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-[#111318] space-y-5">
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="quiz-title-input" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Competition Title
                  </label>
                  <input
                    id="quiz-title-input"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Clinical Endocrinology & Metabolism Challenge"
                    className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-neutral-950 focus:border-blue-600 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="quiz-desc-input" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Description & Scope
                  </label>
                  <textarea
                    id="quiz-desc-input"
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Summarize syllabus, target audience, and reference standards..."
                    className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-neutral-950 focus:border-blue-600 focus:outline-none dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                  />
                </div>

                <div>
                  <label htmlFor="quiz-category-select" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Educational Category
                  </label>
                  <select
                    id="quiz-category-select"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2.5 text-sm text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="quiz-difficulty-select" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Difficulty Level
                  </label>
                  <select
                    id="quiz-difficulty-select"
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)}
                    className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2.5 text-sm text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                  >
                    <option value="FOUNDATIONAL">Foundational</option>
                    <option value="INTERMEDIATE">Intermediate</option>
                    <option value="ADVANCED">Advanced</option>
                    <option value="EXPERT">Expert</option>
                  </select>
                </div>

                {categoryId === 'cat-custom' && (
                  <>
                    <div>
                      <label htmlFor="custom-cat-name" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                        Proposed Custom Category Name
                      </label>
                      <input
                        id="custom-cat-name"
                        type="text"
                        value={customCategoryName}
                        onChange={(e) => setCustomCategoryName(e.target.value)}
                        placeholder="e.g. Actuarial Science"
                        className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                      />
                    </div>
                    <div>
                      <label htmlFor="custom-cat-desc" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                        Category Scope (Subject to Moderation)
                      </label>
                      <input
                        id="custom-cat-desc"
                        type="text"
                        value={customCategoryDesc}
                        onChange={(e) => setCustomCategoryDesc(e.target.value)}
                        placeholder="Brief scope for platform moderators..."
                        className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label htmlFor="quiz-start-input" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Start Date & Time (24h cutoff auto-enforced)
                  </label>
                  <input
                    id="quiz-start-input"
                    type="datetime-local"
                    value={startDateInput}
                    onChange={(e) => setStartDateInput(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                  />
                </div>

                <div>
                  <label htmlFor="quiz-timer-select" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Question Timer (5–10 seconds)
                  </label>
                  <select
                    id="quiz-timer-select"
                    value={questionTimerSeconds}
                    onChange={(e) => setQuestionTimerSeconds(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2.5 text-sm text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                  >
                    {[5, 6, 7, 8, 9, 10].map((s) => (
                      <option key={s} value={s}>
                        {s} seconds per question
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="quiz-fee-input" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Entry Fee ({BRAND_CONFIG.defaultCurrency}, 0 for Free)
                  </label>
                  <input
                    id="quiz-fee-input"
                    type="number"
                    min={0}
                    max={100000}
                    step={100}
                    value={entryFeeMajor}
                    onChange={(e) => setEntryFeeMajor(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-950 tabular-nums dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                  />
                </div>

                <div>
                  <label htmlFor="quiz-visibility-select" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Visibility
                  </label>
                  <select
                    id="quiz-visibility-select"
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as QuizVisibility)}
                    className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2.5 text-sm text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                  >
                    <option value="PUBLIC">Public Discovery</option>
                    <option value="PRIVATE">Private Invitation Link / Code</option>
                  </select>
                </div>

                {visibility === 'PRIVATE' && (
                  <div className="sm:col-span-2 flex items-center justify-between rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs dark:border-neutral-800 dark:bg-neutral-900">
                    <span>
                      Generated Private Invitation Code:{' '}
                      <strong className="font-mono text-neutral-950 dark:text-white">{inviteCode}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(inviteCode);
                        showToast('Invite code copied.', 'neutral');
                      }}
                      className="inline-flex items-center gap-1 font-medium text-blue-600 dark:text-blue-400"
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy
                    </button>
                  </div>
                )}
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setWizardStep(2)}
                  className="rounded-lg bg-neutral-950 px-5 py-2.5 text-xs font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950"
                >
                  Continue to Question Editor
                </button>
              </div>
            </div>
          )}

          {wizardStep === 2 && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-neutral-600 dark:text-neutral-400">
                  Correct answers and explanations are stored in isolated <code>answer_keys</code> documents—never exposed to participants during live play.
                </p>
                <button
                  type="button"
                  onClick={handleAddQuestion}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3.5 py-2 text-xs font-medium text-neutral-900 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-white whitespace-nowrap shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Question
                </button>
              </div>

              {questions.map((q, qIdx) => (
                <div
                  key={q.id}
                  className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-[#111318] space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-semibold text-neutral-950 dark:text-white">
                      Question {qIdx + 1}
                    </h3>
                    {questions.length > 1 && (
                      <button
                        type="button"
                        aria-label={`Remove question ${qIdx + 1}`}
                        onClick={() => handleRemoveQuestion(qIdx)}
                        className="text-xs text-red-600 hover:text-red-700 inline-flex items-center gap-1"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Remove
                      </button>
                    )}
                  </div>

                  <div>
                    <label htmlFor={`q-prompt-${qIdx}`} className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Question Prompt
                    </label>
                    <textarea
                      id={`q-prompt-${qIdx}`}
                      rows={2}
                      value={q.prompt}
                      onChange={(e) => handleUpdateQuestion(qIdx, { prompt: e.target.value })}
                      placeholder="Write a clear, unambiguous single-answer question..."
                      className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {q.options.map((opt, optIdx) => (
                      <div key={optIdx} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name={`correct-${q.id}`}
                          aria-label={`Mark option ${optIdx + 1} as correct for question ${qIdx + 1}`}
                          checked={q.correctOptionIndex === optIdx}
                          onChange={() => handleUpdateQuestion(qIdx, { correctOptionIndex: optIdx })}
                          className="h-4 w-4 accent-blue-600"
                        />
                        <input
                          type="text"
                          aria-label={`Question ${qIdx + 1} option ${optIdx + 1}`}
                          value={opt}
                          onChange={(e) => {
                            const updated = [...q.options];
                            updated[optIdx] = e.target.value;
                            handleUpdateQuestion(qIdx, { options: updated });
                          }}
                          placeholder={`Option ${String.fromCharCode(65 + optIdx)}`}
                          className="flex-1 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label htmlFor={`q-source-${qIdx}`} className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                        Verified Source / Reference
                      </label>
                      <input
                        id={`q-source-${qIdx}`}
                        type="text"
                        value={q.sourceReference}
                        onChange={(e) => handleUpdateQuestion(qIdx, { sourceReference: e.target.value })}
                        placeholder="Textbook, guideline, or DOI"
                        className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                      />
                    </div>
                    <div>
                      <label htmlFor={`q-timer-${qIdx}`} className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                        Timer (5–10s)
                      </label>
                      <select
                        id={`q-timer-${qIdx}`}
                        value={q.timerSeconds}
                        onChange={(e) => handleUpdateQuestion(qIdx, { timerSeconds: Number(e.target.value) })}
                        className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                      >
                        {[5, 6, 7, 8, 9, 10].map((s) => (
                          <option key={s} value={s}>
                            {s}s
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor={`q-tag-${qIdx}`} className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                        Topic Tag
                      </label>
                      <input
                        id={`q-tag-${qIdx}`}
                        type="text"
                        value={q.categoryTag}
                        onChange={(e) => handleUpdateQuestion(qIdx, { categoryTag: e.target.value })}
                        className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor={`q-exp-${qIdx}`} className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                      Post-Quiz Explanation
                    </label>
                    <input
                      id={`q-exp-${qIdx}`}
                      type="text"
                      value={q.explanation}
                      onChange={(e) => handleUpdateQuestion(qIdx, { explanation: e.target.value })}
                      placeholder="Explain why the correct answer is right..."
                      className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                    />
                  </div>
                </div>
              ))}

              <div className="flex justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setWizardStep(1)}
                  className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setWizardStep(3)}
                  className="rounded-lg bg-neutral-950 px-5 py-2.5 text-xs font-medium text-white dark:bg-white dark:text-neutral-950"
                >
                  Continue to Governance & Submit
                </button>
              </div>
            </div>
          )}

          {wizardStep === 3 && (
            <div className="rounded-xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-[#111318] space-y-5">
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="appoint-reviewer" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Appoint Independent Reviewer (must differ from host)
                  </label>
                  <select
                    id="appoint-reviewer"
                    value={reviewerId}
                    onChange={(e) => setReviewerId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                  >
                    {eligibleReviewers.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.displayName} (@{u.handle})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="appoint-moderator" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Appoint Competition Moderator (must differ from host)
                  </label>
                  <select
                    id="appoint-moderator"
                    value={moderatorId}
                    onChange={(e) => setModeratorId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-950 dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                  >
                    {eligibleReviewers.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.displayName} (@{u.handle})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="points-per-correct" className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Points per Correct Answer (No negative marking by default)
                  </label>
                  <input
                    id="points-per-correct"
                    type="number"
                    min={1}
                    max={100}
                    value={pointsPerCorrect}
                    onChange={(e) => setPointsPerCorrect(Number(e.target.value))}
                    className="mt-1 w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-950 tabular-nums dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                  />
                </div>

                <div>
                  <span className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">
                    Top-3 Prize Distribution (must total 100%)
                  </span>
                  <div className="mt-1 grid grid-cols-3 gap-2">
                    <input
                      type="number"
                      aria-label="1st place percentage"
                      value={firstPct}
                      onChange={(e) => setFirstPct(Number(e.target.value))}
                      className="rounded-lg border border-neutral-200 bg-white px-2.5 py-2 text-xs text-neutral-950 tabular-nums dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                    />
                    <input
                      type="number"
                      aria-label="2nd place percentage"
                      value={secondPct}
                      onChange={(e) => setSecondPct(Number(e.target.value))}
                      className="rounded-lg border border-neutral-200 bg-white px-2.5 py-2 text-xs text-neutral-950 tabular-nums dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                    />
                    <input
                      type="number"
                      aria-label="3rd place percentage"
                      value={thirdPct}
                      onChange={(e) => setThirdPct(Number(e.target.value))}
                      className="rounded-lg border border-neutral-200 bg-white px-2.5 py-2 text-xs text-neutral-950 tabular-nums dark:border-neutral-800 dark:bg-neutral-950 dark:text-white"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2 rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400 mt-0.5" />
                <span>
                  Quizzes cannot open registration until your appointed reviewer approves the question set and the moderator verifies competition rules.
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setWizardStep(2)}
                  className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-medium text-neutral-700 dark:border-neutral-800 dark:text-neutral-300"
                >
                  Back
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handlePublishQuiz(false)}
                    className="rounded-lg border border-neutral-300 px-4 py-2 text-xs font-medium text-neutral-800 hover:bg-neutral-50 dark:border-neutral-700 dark:text-neutral-200"
                  >
                    Save as Draft
                  </button>
                  <button
                    type="button"
                    onClick={() => handlePublishQuiz(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-5 py-2.5 text-xs font-medium text-white hover:bg-blue-700"
                  >
                    <Send className="h-3.5 w-3.5" />
                    Submit for Independent Review
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </main>
  );
};
