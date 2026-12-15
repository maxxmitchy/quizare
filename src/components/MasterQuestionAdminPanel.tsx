import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, FileUp, Loader2, Plus, RefreshCw, Search, SlidersHorizontal, Upload, X } from "lucide-react";
import {
  createMasterQuestionDraft, decideMasterQuestionReview, fetchMasterQuestionAdminDetail,
  fetchMasterQuestionImportBatch, fetchMasterQuestionImportBatches,
  fetchMasterQuestionAdminList, fetchMasterQuestionTaxonomy, previewMasterQuestionCsv,
  publishMasterQuestion, reviseMasterQuestionDraft, stageMasterQuestionImport,
  submitMasterQuestionForReview,
  type ApiCanonicalQuestionDraft, type ApiMasterQuestionAdminDetail,
  type ApiMasterQuestionAdminRow, type ApiQuestionTaxonomyNode, type ApiMasterQuestionStageResult, type ApiMasterQuestionImportBatch,
} from "../services/quizareApi";
import { PageBreadcrumb } from "./PageBreadcrumb";

type Props = { isAdmin: boolean; isReviewer: boolean };
type QuestionType = ApiCanonicalQuestionDraft["questionType"];
type Difficulty = ApiCanonicalQuestionDraft["difficulty"];
type Rights = ApiCanonicalQuestionDraft["provenance"]["rightsState"];
const field = "w-full rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-[13px] text-[var(--quizare-brand-ink)] outline-none focus:border-[var(--quizare-accent-strong)] dark:border-white/10 dark:bg-[var(--quizare-surface-green-deep)] dark:text-white";
const panel = "rounded-2xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]";
const initialDraft = (): ApiCanonicalQuestionDraft => ({
  questionType: "SINGLE_CHOICE", stem: "", options: [{ id: "option_a", text: "" }, { id: "option_b", text: "" }, { id: "option_c", text: "" }, { id: "option_d", text: "" }],
  explanation: "", difficulty: "INTERMEDIATE", taxonomy: { subjectId: "", topicId: "" }, tags: [],
  provenance: { sourceTitle: "", rightsState: "ORIGINAL" },
});

export const MasterQuestionAdminPanel: React.FC<Props> = ({ isAdmin, isReviewer }) => {
  const reviewerOnly = isReviewer && !isAdmin;
  const [tab, setTab] = useState<"library" | "author" | "review" | "imports">(reviewerOnly ? "review" : "library");
  const [rows, setRows] = useState<ApiMasterQuestionAdminRow[]>([]);
  const [nodes, setNodes] = useState<ApiQuestionTaxonomyNode[]>([]);
  const [status, setStatus] = useState("ALL");
  const [subjectFilter, setSubjectFilter] = useState("ALL");
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<ApiMasterQuestionAdminDetail | null>(null);
  const [draft, setDraft] = useState<ApiCanonicalQuestionDraft>(initialDraft);
  const [correctIds, setCorrectIds] = useState<string[]>(["option_a"]);
  const [changeSummary, setChangeSummary] = useState("Initial editorial draft");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [reviewSelectedOptionIds, setReviewSelectedOptionIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<Awaited<ReturnType<typeof previewMasterQuestionCsv>> | null>(null);
  const [stageResult, setStageResult] = useState<ApiMasterQuestionStageResult | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [importBatches, setImportBatches] = useState<ApiMasterQuestionImportBatch[]>([]);

  const refresh = useCallback(async (cursor?: string, append = false) => {
    setBusy(true); setError("");
    try {
      const [page, taxonomy] = await Promise.all([
        fetchMasterQuestionAdminList({ status: status === "ALL" ? undefined : status, q: appliedQuery || undefined, cursor }),
        fetchMasterQuestionTaxonomy(),
      ]);
      setRows((current) => append ? [...current, ...page.questions] : page.questions);
      setNextCursor(page.nextCursor);
      setNodes(taxonomy);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Editorial workspace could not be loaded."); }
    finally { setBusy(false); }
  }, [status, appliedQuery]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => {
    const handle = window.setTimeout(() => setAppliedQuery(query.trim()), 280);
    return () => window.clearTimeout(handle);
  }, [query]);
  const loadMore = () => { if (nextCursor && !busy) void refresh(nextCursor, true); };
  const subjects = useMemo(() => nodes.filter((n) => n.level === "SUBJECT"), [nodes]);
  const topics = useMemo(() => nodes.filter((n) => n.level === "TOPIC" && n.parentId === draft.taxonomy.subjectId), [nodes, draft.taxonomy.subjectId]);
  const subtopics = useMemo(() => nodes.filter((n) => n.level === "SUBTOPIC" && n.parentId === draft.taxonomy.topicId), [nodes, draft.taxonomy.topicId]);
  const visibleRows = useMemo(() => subjectFilter === "ALL" ? rows : rows.filter((row) => row.taxonomy.subjectId === subjectFilter), [rows, subjectFilter]);

  const openQuestion = async (row: ApiMasterQuestionAdminRow, startNewRevision = false) => {
    setBusy(true); setError(""); setSuccess("");
    try {
      const detail = await fetchMasterQuestionAdminDetail(row.id);
      setSelected(detail);
      if (reviewerOnly) {
        setReviewNote("");
        setReviewSelectedOptionIds([]);
        setTab("review");
      } else if (isAdmin && ((["DRAFT", "CHANGES_REQUESTED"].includes(detail.question.reviewState) && (detail.question.publicationState === "UNPUBLISHED" || (detail.question.publicationState === "PUBLISHED" && detail.question.publishedVersion != null && detail.question.publishedVersion < detail.question.version))) || (startNewRevision && detail.question.reviewState === "APPROVED" && detail.question.publicationState === "PUBLISHED" && detail.question.publishedVersion === detail.question.version))) {
        setEditingId(row.id);
        setDraft({
          ...detail.version.content, options: detail.version.content.options.map((o) => ({ ...o })),
          taxonomy: { ...detail.version.content.taxonomy }, tags: [...detail.version.content.tags],
          provenance: { ...detail.version.provenance },
        });
        setCorrectIds(detail.correctOptionIds ?? []);
        setChangeSummary("Editorial revision");
        setTab("author");
      } else if (isAdmin) {
        setTab("library");
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Question details could not be loaded."); }
    finally { setBusy(false); }
  };

  const updateDraft = (patch: Partial<ApiCanonicalQuestionDraft>) => setDraft((old) => ({ ...old, ...patch }));
  const saveDraft = async () => {
    setError(""); setSuccess("");
    if (!draft.taxonomy.subjectId || !draft.taxonomy.topicId) { setError("Choose an active subject and topic."); return; }
    if (changeSummary.trim().length < 8) { setError("Change summary must contain at least eight characters."); return; }
    if (!correctIds.length) { setError("Select at least one correct option."); return; }
    setBusy(true);
    try {
      if (editingId && selected) {
        await reviseMasterQuestionDraft(editingId, selected.question.version, draft, correctIds, changeSummary.trim());
        setSuccess("A new immutable draft version has been saved.");
      } else {
        await createMasterQuestionDraft(draft, correctIds, changeSummary.trim());
        setSuccess("Canonical question draft created. It is not yet visible to creators.");
      }
      setEditingId(null); setSelected(null); setDraft(initialDraft()); setCorrectIds(["option_a"]);
      setTab("library"); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Question draft could not be saved."); }
    finally { setBusy(false); }
  };

  const submitForReview = async (row: ApiMasterQuestionAdminRow) => {
    setBusy(true); setError(""); setSuccess("");
    try {
      await submitMasterQuestionForReview(row.id, row.version);
      setSuccess("Question version submitted to the independent reviewer queue.");
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Question could not be submitted."); }
    finally { setBusy(false); }
  };
  const publish = async (row: ApiMasterQuestionAdminRow) => {
    const reason = window.prompt("Explain why this independently approved question version should be published (minimum 8 characters):") ?? "";
    if (reason.trim().length < 8) return;
    if (!window.confirm("Publish this exact independently approved version to the creator-facing question pool?")) return;
    setBusy(true); setError(""); setSuccess("");
    try {
      await publishMasterQuestion(row.id, row.version, reason.trim());
      setSuccess("Approved version published to the creator question pool.");
      await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Question could not be published. Check its rights and approval evidence."); }
    finally { setBusy(false); }
  };
  const decide = async (decision: "APPROVED" | "REJECTED" | "CHANGES_REQUESTED") => {
    if (!selected) return;
    if (reviewSelectedOptionIds.length < 1) { setError("Select the answer option(s) you believe are correct before submitting."); return; }
    if (reviewNote.trim().length < 8) { setError("A review note of at least eight characters is required."); return; }
    if (!window.confirm("Your answer selection and review decision will be recorded once for this question version and cannot be resubmitted. Continue?")) return;
    setBusy(true); setError(""); setSuccess("");
    try {
      const result = await decideMasterQuestionReview(
        selected.question.id, selected.question.version, decision, reviewNote.trim(), reviewSelectedOptionIds,
      );
      if (result.decision.answerVerification === "MISMATCH" && result.decision.requestedDecision === "APPROVED") {
        setSuccess("Your selected answer did not match the protected answer key. Approval was blocked and this version was automatically routed to CHANGES REQUESTED. The correct option remains hidden.");
      } else {
        setSuccess(`Review recorded: ${result.decision.decision.replace(/_/g, " ")}. Independent answer check: ${result.decision.answerVerification.toLowerCase()}.`);
      }
      setSelected(null); setReviewNote(""); setReviewSelectedOptionIds([]); await refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Review decision could not be recorded."); }
    finally { setBusy(false); }
  };

  const loadImportBatches = async () => {
    setImportBusy(true); setError("");
    try { setImportBatches(await fetchMasterQuestionImportBatches()); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Import history could not be loaded."); }
    finally { setImportBusy(false); }
  };
  const resumeImportBatch = async (batchId: string) => {
    setImportBusy(true); setError(""); setSuccess("");
    try {
      const batch = await fetchMasterQuestionImportBatch(batchId);
      setImportPreview(batch);
      setStageResult({
        status: batch.status,
        stagingSummary: batch.stagingSummary,
        rows: batch.rows.map((row) => ({
          rowNumber: row.rowNumber, status: row.status,
          questionId: row.questionId ?? null, stagingError: row.stagingError ?? null,
        })),
      });
      setCsvFile(null);
      setSuccess("Recovered import batch " + batch.sourceName + ". You can inspect its rows or retry failed staging.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Import batch could not be recovered."); }
    finally { setImportBusy(false); }
  };

  const previewCsv = async () => {
    if (!csvFile) { setError("Choose a CSV file first."); return; }
    setImportBusy(true); setError(""); setImportPreview(null); setStageResult(null);
    try {
      const csv = await csvFile.text();
      setImportPreview(await previewMasterQuestionCsv(csv, csvFile.name));
      await loadImportBatches();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "CSV preview failed."); }
    finally { setImportBusy(false); }
  };
  const stageCsv = async () => {
    if (!importPreview) return;
    setImportBusy(true); setError("");
    try {
      const result = await stageMasterQuestionImport(importPreview.batchId);
      setStageResult(result);
      setSuccess("Import staging run complete: " + result.stagingSummary.staged + " staged, " + result.stagingSummary.failed + " failed, " + result.stagingSummary.remaining + " remaining.");
      await Promise.all([refresh(), loadImportBatches()]);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Import staging failed."); }
    finally { setImportBusy(false); }
  };

  const downloadCsvTemplate = () => {
    const headers = ["questionType","stem","optionA","optionB","optionC","optionD","optionE","optionF","optionG","optionH","correctOptions","explanation","difficulty","subjectId","topicId","subtopicId","tags","sourceTitle","sourceUrl","sourceReference","authorOrPublisher","rightsState","licenceName","licenceUrl","attributionText","permissionEvidenceRef"];
    const example = ["SINGLE_CHOICE","Which medicine is commonly used to relieve mild pain?","Paracetamol","Amoxicillin","Metformin","Insulin","","","","","A","Paracetamol is an analgesic used for mild to moderate pain.","FOUNDATIONAL","pharmacology","analgesics","","pain|analgesia","WHO Model Formulary","","","WHO","PUBLIC_DOMAIN","","","",""];
    const csv = [headers, example].map((row) => row.map((value) => '"' + value.replace(/"/g, '""') + '"').join(",")).join("\r\n") + "\r\n";
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = "quizare-master-question-template.csv";
    document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
  };

  const tabs = reviewerOnly
    ? [{ id: "review" as const, label: "Review queue" }]
    : [{ id: "library" as const, label: "Question library" }, { id: "author" as const, label: "Create / edit" }, { id: "review" as const, label: "Awaiting review" }, { id: "imports" as const, label: "Bulk CSV import" }];

  const selectedIndex = selected ? visibleRows.findIndex((row) => row.id === selected.question.id) : -1;
  const navigateInspector = (direction: -1 | 1) => {
    const target = visibleRows[selectedIndex + direction];
    if (target && !busy) void openQuestion(target);
  };
  useEffect(() => {
    if (!selected || reviewerOnly) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelected(null);
      if (event.key === "ArrowLeft") navigateInspector(-1);
      if (event.key === "ArrowRight") navigateInspector(1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selected, reviewerOnly, selectedIndex, visibleRows, busy]);

  const inspectorContent = selected && !reviewerOnly ? (
    <div className="rounded-xl border border-[var(--quizare-review-border)]/50 bg-[var(--quizare-review-surface)] p-4 dark:border-white/10 dark:bg-[var(--quizare-review-surface-dark)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wide text-neutral-500">EDITORIAL INSPECTOR · VERSION {selected.question.version}</p>
          <h3 className="mt-1 text-base font-semibold">{selected.version.content.stem}</h3>
          <p className="mt-1 break-all text-[11px] text-neutral-500">{selected.question.id} · {selected.question.reviewState} · {selected.question.publicationState}</p>
        </div>
        <button type="button" onClick={() => setSelected(null)} aria-label="Close question inspector" className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-neutral-500 hover:bg-black/5 dark:hover:bg-white/10"><X className="h-4 w-4"/></button>
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div><p className="text-[11px] font-bold uppercase text-neutral-400">Options</p>{selected.version.content.options.map((option) => <p key={option.id} className="mt-1 text-xs leading-5">{option.id}. {option.text} {selected.correctOptionIds?.includes(option.id) ? <strong className="text-emerald-700 dark:text-emerald-400">· Correct</strong> : null}</p>)}</div>
        <div><p className="text-[11px] font-bold uppercase text-neutral-400">Explanation and source</p><p className="mt-1 text-xs leading-5">{selected.version.content.explanation}</p><p className="mt-2 text-[11px] text-neutral-500">{selected.version.provenance.sourceTitle} · {selected.version.provenance.rightsState}</p>{selected.version.provenance.sourceReference && <p className="mt-1 break-words text-[11px] text-neutral-500">{selected.version.provenance.sourceReference}</p>}</div>
      </div>
      {selected.reviews.length > 0 && <div className="mt-3 border-t border-[var(--quizare-review-border)]/30 pt-3"><p className="text-[11px] font-bold uppercase text-neutral-400">Review history</p>{selected.reviews.map((review) => <p key={review.id} className="mt-1 text-[11px] leading-5 text-neutral-600 dark:text-neutral-300">{review.decision}{review.answerVerification ? ` · Answer check: ${review.answerVerification}` : ""} · {review.note}</p>)}</div>}
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-[var(--quizare-review-border)]/30 pt-3">
        <button type="button" onClick={() => navigateInspector(-1)} disabled={selectedIndex <= 0 || busy} className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-neutral-200 bg-white px-3 text-[11px] font-semibold text-[var(--quizare-brand-ink)] disabled:cursor-not-allowed disabled:opacity-35 dark:border-white/10 dark:bg-white/[0.04] dark:text-white"><ChevronLeft className="h-3.5 w-3.5"/> Previous</button>
        <span className="text-[11px] tabular-nums text-neutral-400">{selectedIndex >= 0 ? selectedIndex + 1 : "—"} of {visibleRows.length}</span>
        <button type="button" onClick={() => navigateInspector(1)} disabled={selectedIndex < 0 || selectedIndex >= visibleRows.length - 1 || busy} className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-[var(--quizare-brand-ink)] px-3 text-[11px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-35 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Next <ChevronRight className="h-3.5 w-3.5"/></button>
      </div>
    </div>
  ) : null;

  return <section className="space-y-5">
    <header className="flex items-start justify-between gap-3">
      <div><p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">QUIZARE / MASTER QUESTION POOL</p><h2 className="mt-1 type-section-title">Canonical question operations</h2><p className="mt-1 max-w-2xl text-xs leading-5 text-neutral-500">Create sourced questions, preserve immutable versions, obtain independent review, and publish only approved content with traceable rights.</p></div>
      
    </header>
    {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</div>}
    {success && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">{success}</div>}
    <nav className="flex gap-1 overflow-x-auto rounded-xl bg-neutral-100 p-1 dark:bg-neutral-900">{tabs.map((item) => <button key={item.id} type="button" onClick={() => { setTab(item.id); setError(""); if (item.id === "imports") void loadImportBatches(); }} className={"shrink-0 rounded-lg px-3 py-2 text-xs font-semibold " + (tab === item.id ? "bg-white text-[var(--quizare-brand-ink)] shadow-sm dark:bg-neutral-800 dark:text-white" : "text-neutral-500")}>{item.label}</button>)}</nav>

    {tab === "library" && <div className={panel + " space-y-4"}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold tracking-[-0.01em] text-[var(--quizare-brand-ink)] dark:text-white">Question library</h3>
          <p className="mt-1 text-xs leading-4 text-neutral-500">Search, inspect and manage approved canonical content</p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--quizare-review-success-surface)] px-2.5 py-1.5 text-[11px] font-bold tracking-wide text-[var(--quizare-review-success)] dark:bg-emerald-950/40 dark:text-emerald-300"><span className="h-1.5 w-1.5 rounded-full bg-[var(--quizare-review-success-dot)]"/> LIVE LIBRARY</span>
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"/>
        <input className={field + " h-10 rounded-xl bg-[var(--quizare-review-canvas)] pl-10 pr-10 text-xs placeholder:text-neutral-400 dark:bg-[var(--quizare-surface-green-deep)]"} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by question, ID, subject or tag…" aria-label="Search canonical questions"/>
        {query && <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-lg leading-none text-neutral-400 hover:text-neutral-700">×</button>}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_40px] gap-2">
        <select className={field + " h-10 min-w-0 rounded-xl bg-[var(--quizare-review-canvas)] text-xs text-neutral-600 dark:bg-[var(--quizare-surface-green-deep)]"} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status"><option value="ALL">All statuses</option>{["DRAFT","PENDING_REVIEW","CHANGES_REQUESTED","APPROVED","REJECTED","PUBLISHED"].map((s) => <option key={s} value={s}>{s.replaceAll("_"," ").toLowerCase().replace(/\b\w/g,(c)=>c.toUpperCase())}</option>)}</select>
        <select className={field + " h-10 min-w-0 rounded-xl bg-[var(--quizare-review-canvas)] text-xs text-neutral-600 dark:bg-[var(--quizare-surface-green-deep)]"} value={subjectFilter} onChange={(e) => setSubjectFilter(e.target.value)} aria-label="Filter by subject"><option value="ALL">All subjects</option>{subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}</select>
        <button type="button" onClick={() => { setStatus("ALL"); setSubjectFilter("ALL"); setQuery(""); }} aria-label="Clear filters" title="Clear filters" className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-neutral-200 bg-white text-neutral-500 transition hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900"><SlidersHorizontal className="h-4 w-4"/></button>
      </div>
      <div className="flex items-center justify-between text-[11px] text-neutral-400">
        <span>{visibleRows.length} {visibleRows.length === 1 ? "question" : "questions"} in this view</span>
        <button type="button" onClick={() => void refresh()} disabled={busy} className="inline-flex items-center gap-1.5 font-semibold text-[var(--quizare-review-muted)] hover:text-[var(--quizare-brand-ink)] disabled:opacity-50 dark:text-neutral-300"><RefreshCw className={busy ? "h-3 w-3 animate-spin" : "h-3 w-3"}/> Sync list</button>
      </div>
      <div className="mt-4 divide-y divide-neutral-100 dark:divide-neutral-800">{visibleRows.map((row) => <article key={row.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-neutral-400"><span>{row.reviewState.replaceAll("_"," ")}</span><span>·</span><span>{row.publicationState}</span><span>·</span><span>v{row.version}</span><span>·</span><span>{row.difficulty}</span></div><p className="mt-1 text-xs font-semibold leading-5 text-[var(--quizare-brand-ink)] dark:text-white">{row.stem}</p><p className="mt-1 text-[11px] text-neutral-400">{row.id} · {row.provenance.sourceTitle} · {row.provenance.rightsState}</p></div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => void openQuestion(row)} className="rounded-lg border border-neutral-200 px-3 py-2 text-[11px] font-semibold dark:border-neutral-700">Inspect</button>{row.reviewState === "DRAFT" && (row.publicationState === "UNPUBLISHED" || (row.publicationState === "PUBLISHED" && row.publishedVersion != null && row.publishedVersion < row.version)) && <button type="button" onClick={() => void submitForReview(row)} disabled={busy} className="rounded-lg bg-[var(--quizare-brand-ink)] px-3 py-2 text-[11px] font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">Submit for review</button>}{row.reviewState === "APPROVED" && row.publicationState === "PUBLISHED" && row.publishedVersion === row.version && <button type="button" onClick={() => void openQuestion(row, true)} disabled={busy} className="rounded-lg border border-[var(--quizare-review-border)] px-3 py-2 text-[11px] font-semibold text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">New revision</button>}{row.reviewState === "APPROVED" && (row.publicationState === "UNPUBLISHED" || (row.publicationState === "PUBLISHED" && Number(row.publishedVersion) < row.version)) && <button type="button" onClick={() => void publish(row)} disabled={busy} className="rounded-lg bg-emerald-700 px-3 py-2 text-[11px] font-semibold text-white">Publish</button>}</div></article>)}{!visibleRows.length && <p className="py-8 text-center text-xs text-neutral-500">{busy ? "Loading editorial records…" : "No canonical questions match this view."}</p>}</div>
      {nextCursor && <div className="flex justify-center pt-3"><button type="button" onClick={loadMore} disabled={busy} className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-semibold disabled:opacity-40 dark:border-neutral-700">{busy ? "Loading…" : "Load more questions"}</button></div>}
      {inspectorContent && <aside className="mt-5 hidden sm:block">{inspectorContent}</aside>}
      {inspectorContent && <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/55 p-0 backdrop-blur-[2px] sm:hidden" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelected(null); }}>
        <section role="dialog" aria-modal="true" aria-label="Question inspector" className="max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl border border-[var(--quizare-review-border)]/40 bg-white p-3 pb-[max(12px,env(safe-area-inset-bottom))] shadow-2xl dark:bg-[var(--quizare-surface-ink)]">
          <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-neutral-200 dark:bg-neutral-700"/>
          {inspectorContent}
        </section>
      </div>}
    </div>}

    {tab === "author" && isAdmin && <div className={panel + " space-y-4"}>
      <div className="flex items-center justify-between"><div><h3 className="text-base font-semibold">{editingId ? "Create a new immutable revision" : "Author canonical question"}</h3><p className="mt-1 text-[11px] text-neutral-500">Answer keys remain in the protected server store and are never exposed to creators or reviewers.</p></div><button type="button" onClick={() => { setTab("library"); setSelected(null); setEditingId(null); }} aria-label="Close editor"><X className="h-4 w-4"/></button></div>
      <div className="grid gap-3 sm:grid-cols-3"><label className="type-field-label">Format<select className={field} value={draft.questionType} onChange={(e) => { const type=e.target.value as QuestionType; updateDraft({questionType:type, options:type==="TRUE_FALSE"?[{id:"option_a",text:"True"},{id:"option_b",text:"False"}]:draft.options.length<4?[...draft.options,...Array.from("abcdefgh").map((letter)=>"option_"+letter).filter((id)=>!draft.options.some((option)=>option.id===id)).slice(0,Math.max(0,4-draft.options.length)).map((id)=>({id,text:""}))]:draft.options}); setCorrectIds(["option_a"]); }}>{(["SINGLE_CHOICE","MULTIPLE_CHOICE","TRUE_FALSE"] as QuestionType[]).map((v)=><option key={v}>{v}</option>)}</select></label><label className="type-field-label">Difficulty<select className={field} value={draft.difficulty} onChange={(e)=>updateDraft({difficulty:e.target.value as Difficulty})}>{(["FOUNDATIONAL","INTERMEDIATE","ADVANCED","EXPERT"] as Difficulty[]).map((v)=><option key={v}>{v}</option>)}</select></label><label className="type-field-label">Subject<select className={field} value={draft.taxonomy.subjectId} onChange={(e)=>updateDraft({taxonomy:{subjectId:e.target.value,topicId:""}})}><option value="">Select subject</option>{subjects.map((n)=><option key={n.id} value={n.id}>{n.name}</option>)}</select></label><label className="type-field-label">Topic<select className={field} value={draft.taxonomy.topicId} disabled={!draft.taxonomy.subjectId} onChange={(e)=>updateDraft({taxonomy:{...draft.taxonomy,topicId:e.target.value,subtopicId:undefined}})}><option value="">Select topic</option>{topics.map((n)=><option key={n.id} value={n.id}>{n.name}</option>)}</select></label><label className="type-field-label">Subtopic (optional)<select className={field} value={draft.taxonomy.subtopicId??""} disabled={!draft.taxonomy.topicId} onChange={(e)=>updateDraft({taxonomy:{...draft.taxonomy,subtopicId:e.target.value||undefined}})}><option value="">No subtopic</option>{subtopics.map((n)=><option key={n.id} value={n.id}>{n.name}</option>)}</select></label><label className="type-field-label">Tags (comma separated)<input className={field} value={draft.tags.join(", ")} onChange={(e)=>updateDraft({tags:Array.from(new Set(e.target.value.split(",").map((v)=>v.trim()).filter(Boolean)))})} placeholder="anatomy, physiology"/></label></div>
      <label className="block type-field-label">Question stem<textarea className={field+" mt-1"} rows={3} value={draft.stem} onChange={(e)=>updateDraft({stem:e.target.value})}/></label>
      <div className="grid gap-2 sm:grid-cols-2">{draft.options.map((option,index)=><div key={option.id} className="flex items-center gap-2 rounded-xl border border-neutral-200 p-2 dark:border-neutral-700"><input type={draft.questionType==="MULTIPLE_CHOICE"?"checkbox":"radio"} name="master-correct-answer" checked={correctIds.includes(option.id)} onChange={(e)=>setCorrectIds((old)=>draft.questionType==="MULTIPLE_CHOICE"?(e.target.checked?[...old,option.id]:old.filter((v)=>v!==option.id)):[option.id])} aria-label={"Mark option "+option.id+" correct"}/><span className="w-4 text-[11px] font-bold">{String.fromCharCode(65+index)}</span><input className="min-w-0 flex-1 bg-transparent text-xs outline-none" value={option.text} disabled={draft.questionType==="TRUE_FALSE"} onChange={(e)=>updateDraft({options:draft.options.map((v,i)=>i===index?{...v,text:e.target.value}:v)})} placeholder={"Option "+String.fromCharCode(65+index)}/>{draft.questionType!=="TRUE_FALSE" && draft.options.length>2 && <button type="button" onClick={()=>{updateDraft({options:draft.options.filter((v)=>v.id!==option.id)});setCorrectIds((old)=>old.filter((v)=>v!==option.id));}} aria-label={"Remove option "+option.id}><X className="h-3.5 w-3.5 text-neutral-400"/></button>}</div>)}</div>
      {draft.questionType !== "TRUE_FALSE" && <div className="flex justify-end"><button type="button" disabled={draft.options.length >= 8} onClick={()=>{const id=Array.from("abcdefgh").map((letter)=>"option_"+letter).find((candidate)=>!draft.options.some((option)=>option.id===candidate));if(id)updateDraft({options:[...draft.options,{id,text:""}]});}} className="rounded-lg border border-neutral-200 px-3 py-2 text-[11px] font-semibold disabled:opacity-40 dark:border-neutral-700">Add option ({draft.options.length}/8)</button></div>}
      <label className="block type-field-label">Explanation<textarea className={field+" mt-1"} rows={3} value={draft.explanation} onChange={(e)=>updateDraft({explanation:e.target.value})}/></label>
      <div className="grid gap-3 sm:grid-cols-2"><label className="type-field-label">Source title<input className={field} value={draft.provenance.sourceTitle} onChange={(e)=>updateDraft({provenance:{...draft.provenance,sourceTitle:e.target.value}})} /></label><label className="type-field-label">Source reference<input className={field} value={draft.provenance.sourceReference??""} onChange={(e)=>updateDraft({provenance:{...draft.provenance,sourceReference:e.target.value||undefined}})} /></label><label className="type-field-label">Source URL<input className={field} value={draft.provenance.sourceUrl??""} onChange={(e)=>updateDraft({provenance:{...draft.provenance,sourceUrl:e.target.value||undefined}})} /></label><label className="type-field-label">Author / publisher<input className={field} value={draft.provenance.authorOrPublisher??""} onChange={(e)=>updateDraft({provenance:{...draft.provenance,authorOrPublisher:e.target.value||undefined}})} /></label><label className="type-field-label">Rights status<select className={field} value={draft.provenance.rightsState} onChange={(e)=>updateDraft({provenance:{...draft.provenance,rightsState:e.target.value as Rights}})}>{(["ORIGINAL","PUBLIC_DOMAIN","CC_BY","CC_BY_SA","CC_BY_NC","LICENSED","PERMISSION_PENDING","UNKNOWN"] as Rights[]).map((v)=><option key={v}>{v}</option>)}</select></label><label className="type-field-label">Licence name<input className={field} value={draft.provenance.licenceName??""} onChange={(e)=>updateDraft({provenance:{...draft.provenance,licenceName:e.target.value||undefined}})} /></label><label className="type-field-label">Attribution text<input className={field} value={draft.provenance.attributionText??""} onChange={(e)=>updateDraft({provenance:{...draft.provenance,attributionText:e.target.value||undefined}})} /></label><label className="type-field-label">Permission evidence reference<input className={field} value={draft.provenance.permissionEvidenceRef??""} onChange={(e)=>updateDraft({provenance:{...draft.provenance,permissionEvidenceRef:e.target.value||undefined}})} /></label></div>
      <label className="block type-field-label">Change summary<input className={field+" mt-1"} value={changeSummary} onChange={(e)=>setChangeSummary(e.target.value)} placeholder="Describe why this version was created"/></label>
      <div className="flex flex-wrap justify-end gap-2"><button type="button" onClick={()=>{setDraft(initialDraft());setCorrectIds(["option_a"]);setEditingId(null);setSelected(null);}} className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-semibold dark:border-neutral-700">Reset</button><button type="button" disabled={busy} onClick={()=>void saveDraft()} className="inline-flex items-center gap-2 rounded-lg bg-[var(--quizare-brand-ink)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{busy?<Loader2 className="h-3.5 w-3.5 animate-spin"/>:<Check className="h-3.5 w-3.5"/>} Save immutable draft</button></div>
    </div>}

    {tab === "review" && <div className={panel}>
      {selected && reviewerOnly ? <div className="space-y-5">
        <PageBreadcrumb label="Review queue" mobileLabel="Queue" onBack={() => setSelected(null)} />
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wide text-neutral-400">Independent review · Version {selected.question.version} · {selected.version.content.difficulty} · {selected.version.content.questionType.replace(/_/g, " ")}</p>
          <h3 className="mt-2 text-base font-semibold leading-6">{selected.version.content.stem}</h3>
          <p className="mt-2 text-xs leading-5 text-neutral-600 dark:text-neutral-300">{selected.version.content.explanation}</p>
        </div>
        <section className="rounded-xl border border-[var(--quizare-review-border)]/50 p-4 dark:border-white/10">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h4 className="text-xs font-semibold">Your independent answer</h4>
              <p className="mt-1 text-[11px] leading-4 text-neutral-500">Select the option(s) you believe are correct. The protected answer key is never shown; the server checks your selection when you submit your one-time decision.</p>
            </div>
            <span className="text-[11px] text-neutral-400">{reviewSelectedOptionIds.length} selected</span>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {selected.version.content.options.map((option, index) => {
              const checked = reviewSelectedOptionIds.includes(option.id);
              return <label key={option.id} className={"flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-xs transition " + (checked ? "border-[var(--quizare-accent-strong)] bg-[var(--quizare-review-surface)] dark:bg-[var(--quizare-review-surface-dark)]" : "border-neutral-200 dark:border-white/10")}>
                <input
                  type={selected.version.content.questionType === "MULTIPLE_CHOICE" ? "checkbox" : "radio"}
                  name="independent-review-answer"
                  checked={checked}
                  onChange={() => setReviewSelectedOptionIds((current) =>
                    selected.version.content.questionType === "MULTIPLE_CHOICE"
                      ? (current.includes(option.id) ? current.filter((id) => id !== option.id) : [...current, option.id])
                      : [option.id]
                  )}
                  aria-label={"Select option " + String.fromCharCode(65 + index)}
                  className="mt-0.5 accent-[var(--quizare-brand-ink)]"
                />
                <span className="w-4 shrink-0 font-bold">{String.fromCharCode(65 + index)}.</span>
                <span className="leading-5">{option.text}</span>
              </label>;
            })}
          </div>
          <p className="mt-3 text-[11px] leading-4 text-neutral-500">A mismatch prevents approval and automatically records CHANGES REQUESTED. No correct option is disclosed, and this version cannot be reviewed a second time.</p>
        </section>
        <section className="rounded-xl border border-neutral-200 p-4 dark:border-white/10">
          <h4 className="text-xs font-semibold">Source and rights evidence</h4>
          <p className="mt-2 text-xs font-medium">{selected.version.provenance.sourceTitle}</p>
          <p className="mt-1 text-[11px] text-neutral-500">{selected.version.provenance.authorOrPublisher || "Publisher not recorded"} · Rights: {selected.version.provenance.rightsState}</p>
          {selected.version.provenance.sourceUrl
            ? <a href={selected.version.provenance.sourceUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block break-all text-[11px] font-semibold text-[var(--quizare-accent-deep)] underline dark:text-[var(--quizare-accent-ink)]">Open source document</a>
            : <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-300">No source URL supplied.</p>}
          {selected.version.provenance.sourceReference && <p className="mt-2 break-words text-[11px] leading-4 text-neutral-500">Reference: {selected.version.provenance.sourceReference}</p>}
          {selected.version.provenance.licenceName && <p className="mt-1 text-[11px] text-neutral-500">Licence: {selected.version.provenance.licenceName}</p>}
          {selected.version.provenance.licenceUrl && <a href={selected.version.provenance.licenceUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block break-all text-[11px] text-[var(--quizare-accent-deep)] underline dark:text-[var(--quizare-accent-ink)]">View licence</a>}
          {selected.version.provenance.attributionText && <p className="mt-2 text-[11px] leading-4 text-neutral-500">Attribution: {selected.version.provenance.attributionText}</p>}
          {selected.version.provenance.permissionEvidenceRef && <p className="mt-1 break-all text-[11px] text-neutral-500">Permission evidence: {selected.version.provenance.permissionEvidenceRef}</p>}
        </section>
        <label className="block type-field-label">Independent review note
          <textarea className={field + " mt-1"} rows={3} maxLength={800} value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} placeholder="Assess accuracy, clarity, answerability, answer-key agreement and source quality."/>
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy || reviewSelectedOptionIds.length === 0 || reviewNote.trim().length < 8} onClick={() => void decide("APPROVED")} className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white disabled:opacity-40">Approve version</button>
          <button type="button" disabled={busy || reviewSelectedOptionIds.length === 0 || reviewNote.trim().length < 8} onClick={() => void decide("CHANGES_REQUESTED")} className="rounded-lg border border-amber-400 px-4 py-2 text-xs font-semibold text-amber-700 disabled:opacity-40">Request changes</button>
          <button type="button" disabled={busy || reviewSelectedOptionIds.length === 0 || reviewNote.trim().length < 8} onClick={() => void decide("REJECTED")} className="rounded-lg border border-red-300 px-4 py-2 text-xs font-semibold text-red-700 disabled:opacity-40">Reject</button>
        </div>
      </div> : <div className="divide-y divide-neutral-100 dark:divide-neutral-800">{rows.filter((r)=>r.reviewState==="PENDING_REVIEW" && (r.publicationState==="UNPUBLISHED" || (r.publicationState==="PUBLISHED" && r.publishedVersion != null && r.publishedVersion<r.version))).map((row)=><article key={row.id} className="flex items-center justify-between gap-3 py-4"><div className="min-w-0"><p className="text-xs font-semibold">{row.stem}</p><p className="mt-1 text-[11px] text-neutral-400">{row.id} · v{row.version} · {row.difficulty}</p></div><button type="button" onClick={()=>void openQuestion(row)} className="shrink-0 rounded-lg bg-[var(--quizare-brand-ink)] px-3 py-2 text-[11px] font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{reviewerOnly ? "Open review" : "Inspect"}</button></article>)}{!rows.some((r)=>r.reviewState==="PENDING_REVIEW" && (r.publicationState==="UNPUBLISHED" || (r.publicationState==="PUBLISHED" && Number(r.publishedVersion)<r.version))) && <p className="py-8 text-center text-xs text-neutral-500">No questions are awaiting independent review.</p>}</div>}{nextCursor && <div className="flex justify-center pt-3"><button type="button" onClick={loadMore} disabled={busy} className="rounded-lg border border-neutral-200 px-4 py-2 text-xs font-semibold disabled:opacity-40 dark:border-neutral-700">{busy ? "Loading…" : "Load more reviews"}</button></div>}
    </div>}

    {tab === "imports" && isAdmin && <div className={panel+" space-y-4"}><div><h3 className="text-base font-semibold">Bulk master-question import</h3><p className="mt-1 text-xs leading-5 text-neutral-500">Preview validates the full CSV, checks the existing library for exact and likely duplicates, and stores correct answers separately. Staging creates unpublished drafts only; every question still requires independent review and publication.</p></div>
      <div className="rounded-xl border border-neutral-200 p-3 dark:border-neutral-700"><div className="flex items-center justify-between gap-2"><div><h4 className="text-xs font-semibold">Recent import batches</h4><p className="mt-1 text-[11px] text-neutral-500">Resume a preview or recover a partially staged batch after leaving this page.</p></div><button type="button" onClick={()=>void loadImportBatches()} disabled={importBusy} className="rounded-lg border border-neutral-200 px-3 py-2 text-[11px] font-semibold dark:border-neutral-700">Refresh history</button></div><div className="mt-2 divide-y divide-neutral-100 dark:divide-neutral-800">{importBatches.map((batch)=><div key={batch.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"><div className="min-w-0"><p className="truncate text-xs font-semibold">{batch.sourceName}</p><p className="mt-1 text-[11px] text-neutral-500">{batch.id} · {batch.status} · {batch.counts.ready} ready · {batch.stagingSummary.staged} staged · {batch.stagingSummary.failed} failed · {batch.stagingSummary.remaining} remaining</p></div><button type="button" onClick={()=>void resumeImportBatch(batch.id)} disabled={importBusy} className="shrink-0 rounded-lg border border-[var(--quizare-review-border)] px-3 py-2 text-[11px] font-semibold text-[var(--quizare-accent-deep)] dark:text-[var(--quizare-accent-ink)]">Resume batch</button></div>)}{!importBatches.length && <p className="py-4 text-center text-[11px] text-neutral-500">{importBusy ? "Loading import history…" : "No previous import batches."}</p>}</div></div><label className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--quizare-review-border)] bg-[var(--quizare-review-surface)] p-5 text-center dark:bg-[var(--quizare-review-surface-dark)]"><FileUp className="h-6 w-6 text-[var(--quizare-accent-deep)]"/><span className="text-xs font-semibold">{csvFile?.name??"Choose a CSV file"}</span><span className="text-[11px] text-neutral-500">CSV up to 1 MB · answer keys are not exposed in preview</span><input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e)=>{setCsvFile(e.target.files?.[0]??null);setImportPreview(null);setStageResult(null);}}/></label><button type="button" onClick={downloadCsvTemplate} className="rounded-lg border border-neutral-200 px-3 py-2 text-[11px] font-semibold dark:border-neutral-700">Download CSV template</button><button type="button" disabled={!csvFile||importBusy} onClick={()=>void previewCsv()} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[var(--quizare-brand-ink)] px-4 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{importBusy?<Loader2 className="h-4 w-4 animate-spin"/>:<Upload className="h-4 w-4"/>} Preview import</button>{importPreview&&<div className="space-y-3 rounded-xl border border-neutral-200 p-4 dark:border-neutral-700"><div className="grid grid-cols-2 gap-2 sm:grid-cols-5">{Object.entries(importPreview.counts).map(([key,value])=><div key={key} className="rounded-lg bg-neutral-50 p-3 dark:bg-neutral-900"><p className="text-[11px] uppercase text-neutral-500">{key}</p><p className="mt-1 text-lg font-semibold tabular-nums">{value}</p></div>)}</div><div className="max-h-80 space-y-2 overflow-y-auto">{importPreview.rows.slice(0,200).map((row)=><div key={row.rowNumber} className="rounded-lg border border-neutral-100 p-2 dark:border-neutral-800"><div className="flex gap-2 text-[11px]"><span className="w-12 shrink-0 text-neutral-400">Row {row.rowNumber}</span><span className="min-w-0 flex-1">{row.stem ?? row.draft?.stem ?? "Question content unavailable"}</span><span className={row.status==="READY"||row.status==="STAGED"?"text-emerald-700":"text-amber-700"}>{row.status}</span></div>{row.issues.length>0 && <ul className="ml-12 mt-1 list-disc space-y-1 pl-3 text-[11px] text-red-700 dark:text-red-300">{row.issues.map((issue,index)=><li key={issue.code+"-"+index}>{issue.path}: {issue.message}</li>)}</ul>}{row.libraryMatches?.exact.map((match)=><p key={match.questionId} className="ml-12 mt-1 text-[11px] font-semibold text-red-700 dark:text-red-300">Exact library match · {match.questionId} · {match.publicationState}: {match.stem}</p>)}{row.libraryMatches?.possible.map((match)=><p key={match.questionId} className="ml-12 mt-1 text-[11px] text-amber-700 dark:text-amber-300">Possible match · {Math.round(match.similarity*100)}% similarity · {match.questionId}: {match.stem}</p>)}{row.stagingError && <p className="ml-12 mt-1 text-[11px] text-red-700 dark:text-red-300">{row.stagingError.code}: {row.stagingError?.message}</p>}</div>)}</div><button type="button" disabled={importBusy || (stageResult ? stageResult.stagingSummary.failed===0 && stageResult.stagingSummary.remaining===0 : importPreview.counts.ready===0)} onClick={()=>void stageCsv()} className="rounded-lg bg-emerald-700 px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-40">{importBusy ? "Staging…" : stageResult ? "Retry failed / remaining rows" : "Stage "+importPreview.counts.ready+" ready rows as drafts"}</button>{stageResult && <div className="space-y-2 rounded-lg bg-neutral-50 p-3 text-[11px] dark:bg-neutral-900"><p className="font-semibold">Staging result · {stageResult.status}</p><p>{stageResult.stagingSummary.staged} staged · {stageResult.stagingSummary.failed} failed · {stageResult.stagingSummary.remaining} remaining</p>{stageResult.rows.filter((row)=>row.stagingError).map((row)=><p key={row.rowNumber} className="text-red-700 dark:text-red-300">Row {row.rowNumber}: {row.stagingError?.message}</p>)}</div>}</div>}</div>}
  </section>;
};
