import React, { useCallback, useEffect, useState } from "react";
import { BookOpen, Check, ChevronDown, CirclePlus, Pencil, Search, Upload, X } from "lucide-react";
import type { Category, DifficultyLevel, QuizAnswerKey, QuizQuestionPublic } from "../types/domain";
import { bulkReviewQuestionBankItems, fetchQuestionBank, fetchQuestionBankQuizPayload, reviewQuestionBankItem, submitQuestionBankItem, updateQuestionBankItem, type ApiQuestionBankItem, type ApiMasterQuestion } from "../services/quizareApi";
import { MasterQuestionPicker } from "./MasterQuestionPicker";

type Props = {
  categories: Category[];
  isModerator: boolean;
  onImport: (question: QuizQuestionPublic, answerKey: QuizAnswerKey) => void;
  onAddMasterQuestions: (questions: ApiMasterQuestion[]) => void;
  masterSelectedCount: number;
  remainingCapacity: number;
  showToast: (message: string, tone?: "neutral" | "success" | "error") => void;
};

const field = "w-full rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-[13px] text-[var(--quizare-brand-ink)] outline-none focus:border-[var(--quizare-accent-strong)] dark:border-white/10 dark:bg-[var(--quizare-surface-green-deep)] dark:text-white";
const difficulties: DifficultyLevel[] = ["FOUNDATIONAL", "INTERMEDIATE", "ADVANCED", "EXPERT"];

export const QuestionBankPanel: React.FC<Props> = ({ categories, isModerator, onImport, onAddMasterQuestions, masterSelectedCount, remainingCapacity, showToast }) => {
  const [questions, setQuestions] = useState<ApiQuestionBankItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [scope, setScope] = useState<"APPROVED" | "MINE" | "PENDING_REVIEW">("APPROVED");
  const [busy, setBusy] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [options, setOptions] = useState(["", "", "", ""]);
  const [correctOptionIndex, setCorrectOptionIndex] = useState(0);
  const [explanation, setExplanation] = useState("");
  const [sourceReference, setSourceReference] = useState("");
  const [topicTag, setTopicTag] = useState("");
  const [newCategoryId, setNewCategoryId] = useState(categories[0]?.id ?? "");
  const [newDifficulty, setNewDifficulty] = useState<DifficultyLevel>("INTERMEDIATE");
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const scopes: Array<"APPROVED" | "MINE" | "PENDING_REVIEW"> =
    isModerator ? ["APPROVED", "MINE", "PENDING_REVIEW"] : ["APPROVED", "MINE"];

  const load = useCallback(async (cursor?: string, append = false) => {
    if (scope === "APPROVED") { setQuestions([]); setNextCursor(null); setBusy(false); return; }
    setBusy(true);
    try {
      const result = await fetchQuestionBank({
        q: query.trim() || undefined, categoryId: categoryId || undefined,
        difficulty: difficulty || undefined, cursor,
        ...(scope === "MINE" ? { mine: true } : scope === "PENDING_REVIEW" ? { status: "PENDING_REVIEW" } : { status: "APPROVED" }),
      });
      setQuestions((current) => append ? [...current, ...result.questions] : result.questions);
      setNextCursor(result.nextCursor);
      if (!append) setSelectedIds([]);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Question Store could not be loaded.", "error");
    } finally { setBusy(false); }
  }, [query, categoryId, difficulty, scope, showToast]);

  useEffect(() => { void load(); }, [load]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const input = { prompt, options, correctOptionIndex, explanation, sourceReference, categoryId: newCategoryId, topicTag, difficulty: newDifficulty };
      const result = editingId ? await updateQuestionBankItem(editingId, input) : await submitQuestionBankItem(input);
      showToast(result.message, "success");
      setPrompt(""); setOptions(["", "", "", ""]); setCorrectOptionIndex(0);
      setExplanation(""); setSourceReference(""); setTopicTag(""); setFormOpen(false); setEditingId(null);
      setScope("MINE");
      await load();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Question could not be submitted.", "error");
    } finally { setBusy(false); }
  };

  const editQuestion = async (item: ApiQuestionBankItem) => {
    try {
      const payload = await fetchQuestionBankQuizPayload(item.id);
      setEditingId(item.id); setPrompt(payload.question.prompt); setOptions(payload.question.options);
      setCorrectOptionIndex(payload.answerKey.correctOptionIndex); setExplanation(payload.answerKey.explanation);
      setSourceReference(payload.answerKey.sourceReference); setTopicTag(payload.question.topicTag);
      setNewCategoryId(payload.question.categoryId); setNewDifficulty(payload.question.difficulty);
      setFormOpen(true);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "This submission could not be opened for editing.", "error");
    }
  };

  const importQuestion = async (item: ApiQuestionBankItem) => {
    try {
      const payload = await fetchQuestionBankQuizPayload(item.id);
      const questionId = `q_bank_${item.id}_${Date.now().toString(36)}`;
      const question: QuizQuestionPublic = {
        id: questionId, quizId: "pending", prompt: payload.question.prompt,
        options: payload.question.options, difficulty: payload.question.difficulty,
        timerSeconds: 8, orderIndex: 0, categoryTag: payload.question.topicTag, sourceBankId: payload.question.id, includeInPool: true,
      };
      const answerKey: QuizAnswerKey = {
        questionId, quizId: "pending",
        correctOptionIndex: payload.answerKey.correctOptionIndex,
        explanation: payload.answerKey.explanation,
        sourceReference: payload.answerKey.sourceReference,
      };
      onImport(question, answerKey);
      showToast("Question added to your quiz draft. It will be independently reviewed with the quiz.", "success");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "This question could not be added.", "error");
    }
  };

  const decideBulk = async (decision: "APPROVED" | "REJECTED" | "CHANGES_REQUESTED") => {
    const note = reviewNotes.__bulk?.trim() ?? "";
    if (selectedIds.length === 0) return;
    if (note.length < 8) { showToast("Add a bulk review note of at least eight characters.", "error"); return; }
    if (!window.confirm(`Confirm ${decision.toLowerCase().replaceAll("_", " ")} for ${selectedIds.length} selected questions? This records a moderation decision for each question.`)) return;
    setBusy(true);
    try {
      const result = await bulkReviewQuestionBankItems(selectedIds, decision, note);
      showToast(result.message, "success");
      setReviewNotes((old) => ({ ...old, __bulk: "" }));
      setSelectedIds([]);
      await load();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Bulk review could not be completed.", "error");
    } finally { setBusy(false); }
  };

  const decide = async (item: ApiQuestionBankItem, decision: "APPROVED" | "REJECTED" | "CHANGES_REQUESTED") => {
    const note = reviewNotes[item.id]?.trim() ?? "";
    if (note.length < 8) { showToast("Add a review note of at least eight characters.", "error"); return; }
    if (!window.confirm(`Confirm ${decision.toLowerCase().replaceAll("_", " ")} for “${item.prompt}”?`)) return;
    setBusy(true);
    try {
      const result = await reviewQuestionBankItem(item.id, decision, note);
      showToast(result.message, "success");
      await load();
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Review decision could not be saved.", "error");
    } finally { setBusy(false); }
  };

  return (
    <section className="space-y-4">
      <header className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">QUIZARE / CONTENT LIBRARY</p>
          <h2 className="mt-1 type-section-title">Question Store</h2>
          <p className="mt-1 max-w-xl text-xs leading-5 text-neutral-500">Find reviewed questions, build reusable knowledge sets, and contribute sourced questions to the library.</p>
        </div>
        <button type="button" onClick={() => setFormOpen((value) => !value)} className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-xs font-semibold text-white sm:w-auto dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">
          {formOpen ? <X className="h-4 w-4" /> : <CirclePlus className="h-4 w-4" />}{formOpen ? "Close form" : "Contribute a question"}
        </button>
      </header>

      {formOpen && <form onSubmit={(event) => void submit(event)} className="rounded-2xl border border-[var(--quizare-review-border)]/50 bg-[var(--quizare-review-surface)] p-4 dark:bg-[var(--quizare-review-surface-dark)] sm:p-5">
        <div className="mb-4 flex items-center gap-2"><Upload className="h-4 w-4 text-[var(--quizare-accent-text)]" /><h3 className="text-base font-semibold">{editingId ? "Revise returned question" : "Submit a question for review"}</h3></div>
        <label className="block text-xs font-semibold">Question prompt<textarea required minLength={12} maxLength={1000} rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} className={`${field} mt-1`} /></label>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">{options.map((option, index) => <div key={index} className="flex items-center gap-2 rounded-xl border border-neutral-200 bg-white p-2 dark:border-white/10 dark:bg-black/20"><input type="radio" name="bank-correct-answer" checked={correctOptionIndex === index} onChange={() => setCorrectOptionIndex(index)} aria-label={`Mark option ${index + 1} correct`} /><input required value={option} onChange={(e) => setOptions((old) => old.map((value, i) => i === index ? e.target.value : value))} placeholder={`Option ${String.fromCharCode(65 + index)}`} className="min-w-0 flex-1 bg-transparent px-1 py-2 text-xs outline-none" /></div>)}</div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs font-semibold">Discipline<select required value={newCategoryId} onChange={(e) => setNewCategoryId(e.target.value)} className={`${field} mt-1`}>{categories.filter((category) => category.moderationStatus === "APPROVED").map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label className="text-xs font-semibold">Topic<input required minLength={2} maxLength={100} value={topicTag} onChange={(e) => setTopicTag(e.target.value)} className={`${field} mt-1`} placeholder="e.g. Pharmacology" /></label><label className="text-xs font-semibold">Difficulty<select value={newDifficulty} onChange={(e) => setNewDifficulty(e.target.value as DifficultyLevel)} className={`${field} mt-1`}>{difficulties.map((item) => <option key={item} value={item}>{item.replace("_", " ")}</option>)}</select></label><label className="text-xs font-semibold">Source reference<input required minLength={3} maxLength={500} value={sourceReference} onChange={(e) => setSourceReference(e.target.value)} className={`${field} mt-1`} placeholder="Textbook, DOI, guideline or URL" /></label></div>
        <label className="mt-4 block text-xs font-semibold">Explanation<textarea required minLength={12} maxLength={1200} rows={2} value={explanation} onChange={(e) => setExplanation(e.target.value)} className={`${field} mt-1`} /></label>
        <div className="mt-4 flex justify-end"><button disabled={busy} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{editingId ? "Resubmit for review" : "Submit for review"}</button></div>
      </form>}

      <nav aria-label="Question store sections" className="grid w-full grid-cols-3 gap-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-1">
        {scopes.map((value) => <button key={value} type="button" onClick={() => setScope(value)} className={`min-w-0 rounded-lg border px-2 py-2.5 text-center text-[10px] font-semibold leading-tight sm:px-3 sm:text-xs ${scope === value ? "border-[var(--quizare-brand-ink)] bg-[var(--quizare-brand-ink)] text-white dark:border-[var(--quizare-accent-ink)] dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]" : "border-neutral-200 bg-white text-neutral-500 dark:border-white/10 dark:bg-white/[0.03]"}`}>{value === "APPROVED" ? "Approved library" : value === "MINE" ? "My submissions" : "Review queue"}</button>)}
      </nav>
      {scope === "APPROVED" ? (
        <MasterQuestionPicker selectedCount={masterSelectedCount} remainingCapacity={remainingCapacity} onAdd={onAddMasterQuestions} showToast={showToast} />
      ) : <>
      <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_220px_180px]">
        <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" /><input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void load(); }} aria-label="Search question store" placeholder="Search questions, options, topics, explanations or sources" className={`${field} pl-9`} /></div>
        <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={field}><option value="">All disciplines</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>
        <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className={field}><option value="">All levels</option>{difficulties.map((item) => <option key={item} value={item}>{item.replace("_", " ")}</option>)}</select>
      </div>
      <div className="flex items-center justify-between text-[11px] text-neutral-400"><span>{questions.length} questions loaded · all search terms must match</span><button type="button" onClick={() => void load()} className="font-semibold text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">Refresh library</button></div>
      {scope === "PENDING_REVIEW" && isModerator && selectedIds.length > 0 && <div className="sticky top-2 z-10 space-y-2 rounded-xl border border-[var(--quizare-accent-strong)]/30 bg-[var(--quizare-review-surface)] p-3 shadow-sm dark:bg-[var(--quizare-review-surface-dark)]">
        <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-semibold">{selectedIds.length} selected for review</span><button type="button" onClick={() => setSelectedIds([])} className="text-[11px] text-neutral-500">Clear selection</button></div>
        <textarea rows={2} value={reviewNotes.__bulk ?? ""} onChange={(e) => setReviewNotes((old) => ({ ...old, __bulk: e.target.value }))} placeholder="Shared review note (minimum 8 characters)" className={field} />
        <div className="flex flex-wrap justify-end gap-2">
          <button disabled={busy} type="button" onClick={() => void decideBulk("CHANGES_REQUESTED")} className="rounded-lg border border-neutral-200 px-3 py-2 text-xs font-semibold dark:border-white/10">Request changes</button>
          <button disabled={busy} type="button" onClick={() => void decideBulk("REJECTED")} className="rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-700 dark:border-red-900/40 dark:text-red-300">Reject selected</button>
          <button disabled={busy} type="button" onClick={() => void decideBulk("APPROVED")} className="rounded-lg bg-[var(--quizare-brand-ink)] px-3 py-2 text-xs font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Approve selected</button>
        </div>
      </div>}

      {busy && questions.length === 0 ? <div className="rounded-2xl border border-neutral-200 bg-white p-10 text-center text-xs text-neutral-500 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)]">Loading question library…</div> : questions.length === 0 ? <div className="rounded-2xl border border-dashed border-neutral-300 bg-white p-10 text-center dark:border-white/10 dark:bg-[var(--quizare-surface-ink)]"><BookOpen className="mx-auto h-7 w-7 text-[var(--quizare-accent-strong)]" /><h3 className="mt-3 text-base font-semibold">No questions here yet</h3><p className="mt-1 text-xs text-neutral-500">Try another filter or contribute the first question in this area.</p></div> : <div className="space-y-3">{questions.map((item) => <article key={item.id} className="rounded-xl border border-neutral-200 bg-white p-3 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] sm:p-4">
        <div className="flex items-center justify-between gap-3">
          {scope === "PENDING_REVIEW" && isModerator ? <label className="flex items-center gap-2 text-xs font-semibold text-neutral-500"><input type="checkbox" checked={selectedIds.includes(item.id)} onChange={(e) => setSelectedIds((old) => e.target.checked ? [...old, item.id] : old.filter((id) => id !== item.id))} /> Select</label> : <span />}
          <div className="flex flex-wrap items-center gap-2 type-eyebrow text-neutral-400"><span>{item.categoryName}</span><span>·</span><span>{item.topicTag}</span><span>·</span><span>{item.difficulty}</span><span className="rounded-full bg-[var(--quizare-accent-ink)]/15 px-2 py-1 text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">{item.status.replaceAll("_", " ")}</span></div></div>
        <button type="button" onClick={() => setExpandedId((id) => id === item.id ? null : item.id)} className="mt-2 flex w-full items-start justify-between gap-3 text-left"><span className="text-sm font-semibold leading-6">{item.prompt}</span><ChevronDown className={`mt-1 h-4 w-4 shrink-0 transition ${expandedId === item.id ? "rotate-180" : ""}`} /></button>
        {expandedId === item.id && <div className="mt-3 grid gap-2 sm:grid-cols-2">{item.options.map((option, index) => <div key={index} className="rounded-lg bg-neutral-50 px-3 py-2 text-xs text-neutral-600 dark:bg-white/[0.04] dark:text-neutral-300"><span className="mr-2 font-bold text-neutral-400">{String.fromCharCode(65 + index)}.</span>{option}</div>)}<p className="sm:col-span-2 text-[11px] leading-5 text-neutral-500">Source: {item.sourceReference}<br />Contributed by {item.createdByName}</p></div>}

        {scope === "MINE" && item.status === "CHANGES_REQUESTED" && <div className="mt-3 rounded-xl bg-[var(--quizare-accent-ink)]/10 p-3"><p className="text-[11px] leading-5 text-neutral-600 dark:text-neutral-300">{item.reviewNote || "The moderator requested changes before this question can be published."}</p><button type="button" onClick={() => void editQuestion(item)} className="mt-2 inline-flex min-h-9 items-center gap-2 rounded-lg border border-[var(--quizare-accent-strong)]/40 px-3 text-[11px] font-semibold text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]"><Pencil className="h-3 w-3" /> Edit and resubmit</button></div>}{scope === "PENDING_REVIEW" && isModerator && <div className="mt-3 space-y-2 border-t border-neutral-100 pt-3 dark:border-white/10"><textarea value={reviewNotes[item.id] ?? ""} onChange={(e) => setReviewNotes((old) => ({ ...old, [item.id]: e.target.value }))} rows={2} placeholder="Review note (minimum 8 characters)" className={field} /><div className="flex flex-wrap justify-end gap-2"><button type="button" onClick={() => void decide(item, "CHANGES_REQUESTED")} className="rounded-lg border border-neutral-200 px-3 py-2 text-[11px] font-semibold dark:border-white/10">Request changes</button><button type="button" onClick={() => void decide(item, "REJECTED")} className="rounded-lg border border-red-200 px-3 py-2 text-[11px] font-semibold text-red-700 dark:border-red-900/40 dark:text-red-300">Reject</button><button type="button" onClick={() => void decide(item, "APPROVED")} className="inline-flex items-center gap-1 rounded-lg bg-[var(--quizare-brand-ink)] px-3 py-2 text-[11px] font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"><Check className="h-3 w-3" /> Approve</button></div></div>}
      </article>)}</div>}
      {nextCursor && <div className="flex justify-center"><button type="button" disabled={busy} onClick={() => void load(nextCursor, true)} className="min-h-10 rounded-xl border border-neutral-200 px-5 text-xs font-semibold text-[var(--quizare-brand-ink)] disabled:opacity-50 dark:border-white/10 dark:text-white">{busy ? "Loading…" : "Load more questions"}</button></div>}
      </>}
    </section>
  );
};
