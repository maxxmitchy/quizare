import React, { useEffect, useMemo, useState } from "react";
import { BookOpen, Check, ChevronDown, Loader2, Plus, Search } from "lucide-react";
import { fetchMasterQuestionTaxonomy, searchMasterQuestions, type ApiMasterQuestion, type ApiQuestionTaxonomyNode } from "../services/quizareApi";
import type { DifficultyLevel } from "../types/domain";

type Props = {
  selectedCount: number;
  remainingCapacity: number;
  onAdd: (questions: ApiMasterQuestion[]) => void;
  showToast: (message: string, tone?: "neutral" | "success" | "error") => void;
};

const field = "w-full rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-xs text-[var(--quizare-brand-ink)] outline-none focus:border-[var(--quizare-accent-strong)] dark:border-white/10 dark:bg-[var(--quizare-surface-green-deep)] dark:text-white";
const levels: DifficultyLevel[] = ["FOUNDATIONAL", "INTERMEDIATE", "ADVANCED", "EXPERT"];

export const MasterQuestionPicker: React.FC<Props> = ({ selectedCount, remainingCapacity, onAdd, showToast }) => {
  const [nodes, setNodes] = useState<ApiQuestionTaxonomyNode[]>([]);
  const [query, setQuery] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [topicId, setTopicId] = useState("");
  const [subtopicId, setSubtopicId] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [questionType, setQuestionType] = useState<"SINGLE_CHOICE" | "TRUE_FALSE">("SINGLE_CHOICE");
  const [results, setResults] = useState<ApiMasterQuestion[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<Record<string, ApiMasterQuestion>>({});
  const [busy, setBusy] = useState(false);
  const [taxonomyError, setTaxonomyError] = useState("");

  const subjects = useMemo(() => nodes.filter((node) => node.level === "SUBJECT"), [nodes]);
  const topics = useMemo(() => nodes.filter((node) => node.level === "TOPIC" && node.parentId === subjectId), [nodes, subjectId]);
  const subtopics = useMemo(() => nodes.filter((node) => node.level === "SUBTOPIC" && node.parentId === topicId), [nodes, topicId]);
  const selectedQuestions = Object.values(selected);

  useEffect(() => {
    let active = true;
    void fetchMasterQuestionTaxonomy().then((items) => { if (active) setNodes(items); })
      .catch((error) => { if (active) setTaxonomyError(error instanceof Error ? error.message : "Question taxonomy could not be loaded."); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setBusy(true);
    setCursor(null);
    setResults([]);
    const timer = window.setTimeout(() => {
      void searchMasterQuestions({
        q: query.trim() || undefined, subjectId: subjectId || undefined,
        topicId: topicId || undefined, subtopicId: subtopicId || undefined,
        difficulty: difficulty || undefined, questionType,
      }).then((page) => {
        if (!active) return;
        setResults(page.questions);
        setCursor(page.nextCursor);
      }).catch((error) => {
        if (active) showToast(error instanceof Error ? error.message : "Master question search failed.", "error");
      }).finally(() => { if (active) setBusy(false); });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [query, subjectId, topicId, subtopicId, difficulty, questionType, showToast]);

  const loadMore = async () => {
    if (!cursor || busy) return;
    setBusy(true);
    try {
      const page = await searchMasterQuestions({
        q: query.trim() || undefined, subjectId: subjectId || undefined,
        topicId: topicId || undefined, subtopicId: subtopicId || undefined,
        difficulty: difficulty || undefined, questionType, cursor,
      });
      setResults((old) => [...old, ...page.questions]);
      setCursor(page.nextCursor);
    } catch (error) {
      showToast(error instanceof Error ? error.message : "More questions could not be loaded.", "error");
    } finally { setBusy(false); }
  };

  const toggle = (item: ApiMasterQuestion) => {
    const key = item.id + ":" + item.version;
    setSelected((old) => {
      if (old[key]) {
        const next = { ...old };
        delete next[key];
        return next;
      }
      if (Object.keys(old).length >= remainingCapacity) {
        showToast("Your quiz has reached its 200-question limit.", "error");
        return old;
      }
      return { ...old, [key]: item };
    });
  };

  return (
    <section className="mb-6 overflow-hidden rounded-2xl border border-[var(--quizare-review-border)]/50 bg-[var(--quizare-review-surface)] dark:border-[var(--quizare-accent-ink)]/20 dark:bg-[var(--quizare-review-surface-dark)]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--quizare-review-border)]/30 p-4 dark:border-white/10">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--quizare-brand-ink)] text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"><BookOpen className="h-4 w-4" /></span>
          <div><p className="text-xs font-semibold">Reviewed master question pool</p><p className="mt-1 max-w-xl text-[11px] leading-5 text-neutral-500">Search approved, published questions and add several at once. Their reviewed wording and answer keys are locked to the selected version.</p></div>
        </div>
        <span className="text-xs font-semibold text-neutral-500">{selectedCount} already in quiz · {selectedQuestions.length} selected</span>
      </div>
      <div className="grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="relative sm:col-span-2 lg:col-span-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search question pool…" aria-label="Search master question pool" className={field + " pl-9"} /></div>
        <select aria-label="Subject filter" value={subjectId} onChange={(event) => { setSubjectId(event.target.value); setTopicId(""); setSubtopicId(""); }} className={field}><option value="">All subjects</option>{subjects.map((node) => <option key={node.id} value={node.id}>{node.name}</option>)}</select>
        <select aria-label="Topic filter" value={topicId} onChange={(event) => { setTopicId(event.target.value); setSubtopicId(""); }} disabled={!subjectId} className={field}><option value="">All topics</option>{topics.map((node) => <option key={node.id} value={node.id}>{node.name}</option>)}</select>
        <select aria-label="Subtopic filter" value={subtopicId} onChange={(event) => setSubtopicId(event.target.value)} disabled={!topicId} className={field}><option value="">All subtopics</option>{subtopics.map((node) => <option key={node.id} value={node.id}>{node.name}</option>)}</select>
        <select aria-label="Difficulty filter" value={difficulty} onChange={(event) => setDifficulty(event.target.value)} className={field}><option value="">All difficulty levels</option>{levels.map((level) => <option key={level} value={level}>{level.replaceAll("_", " ")}</option>)}</select>
        <select aria-label="Question format" value={questionType} onChange={(event) => setQuestionType(event.target.value as "SINGLE_CHOICE" | "TRUE_FALSE")} className={field}><option value="SINGLE_CHOICE">Single correct answer</option><option value="TRUE_FALSE">True / False</option></select>
      </div>
      {taxonomyError && <p role="alert" className="px-4 pb-3 text-[11px] text-red-600">{taxonomyError}</p>}
      <div className="space-y-2 px-4 pb-4">
        {results.length === 0 && !busy ? <div className="rounded-xl border border-dashed border-[var(--quizare-review-border)]/60 p-6 text-center text-xs text-neutral-500">No published questions match these filters. Try a broader search.</div> : results.map((item) => {
          const key = item.id + ":" + item.version;
          const checked = Boolean(selected[key]);
          return <article key={key} className="rounded-xl border border-[var(--quizare-review-border)]/40 bg-white p-3 dark:border-white/10 dark:bg-[var(--quizare-surface-green-deep)]">
            <div className="flex items-start gap-3">
              <button type="button" role="checkbox" aria-checked={checked} aria-label={checked ? "Remove question from selection" : "Select question"} onClick={() => toggle(item)} className={"mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border " + (checked ? "border-[var(--quizare-brand-ink)] bg-[var(--quizare-brand-ink)] text-white dark:border-[var(--quizare-accent-ink)] dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]" : "border-neutral-300 dark:border-white/20")}>{checked && <Check className="h-3.5 w-3.5" />}</button>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-neutral-400"><span>{item.difficulty}</span><span>·</span><span>{item.questionType.replaceAll("_", " ")}</span><span>·</span><span>v{item.version}</span></div>
                <p className="mt-1 text-xs font-semibold leading-5 text-[var(--quizare-brand-ink)] dark:text-white">{item.stem}</p>
                <div className="mt-2 grid gap-1 sm:grid-cols-2">{item.options.map((option, index) => <p key={option.id} className="text-[11px] leading-5 text-neutral-500"><span className="mr-1 font-semibold text-neutral-400">{String.fromCharCode(65 + index)}.</span>{option.text}</p>)}</div>
                <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-neutral-400"><span>{nodes.find((node) => node.id === item.taxonomy.subjectId)?.name || item.taxonomy.subjectId}</span><span>{nodes.find((node) => node.id === item.taxonomy.topicId)?.name || item.taxonomy.topicId}</span><span>Source: {item.provenance.sourceTitle}</span></div>
                <details className="mt-2"><summary className="cursor-pointer text-[11px] font-semibold text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">View explanation and source details</summary><p className="mt-2 text-[11px] leading-5 text-neutral-500">{item.explanation}</p>{item.provenance.authorOrPublisher && <p className="mt-1 text-[11px] text-neutral-400">Author / publisher: {item.provenance.authorOrPublisher}</p>}{item.provenance.attributionText && <p className="mt-1 text-[11px] text-neutral-400">{item.provenance.attributionText}</p>}</details>
              </div>
            </div>
          </article>;
        })}
        {busy && <div className="flex items-center justify-center gap-2 py-3 text-[11px] text-neutral-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Searching reviewed questions…</div>}
        {cursor && !busy && <div className="flex justify-center"><button type="button" onClick={() => void loadMore()} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-neutral-200 px-4 text-[11px] font-semibold dark:border-white/10"><ChevronDown className="h-3.5 w-3.5" /> Load more</button></div>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--quizare-review-border)]/30 p-4 dark:border-white/10">
        <p className="text-[11px] text-neutral-500">{selectedQuestions.length} selected · {Math.max(0, remainingCapacity)} spaces available</p>
        <button type="button" disabled={!selectedQuestions.length || remainingCapacity <= 0} onClick={() => { onAdd(selectedQuestions); setSelected({}); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"><Plus className="h-4 w-4" /> Add selected questions</button>
      </div>
    </section>
  );
};
