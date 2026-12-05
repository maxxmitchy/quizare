import React, { useCallback, useEffect, useState } from "react";
import { PeerReviewInbox } from "./PeerReviewInbox";
import { BriefcaseBusiness, LoaderCircle, Plus, ShieldCheck } from "lucide-react";
import { useQuizare } from "../../services/QuizareContext";
import {
  addOpportunityMarketFeedback, addOpportunityResearch, createOpportunity, createOpportunityArtifact,
  createOpportunityMarketTest, createOpportunityOfferVersion, fetchOpportunities,
  fetchOpportunityWorkspace, fetchAdvancementToday, createAdvancementAction,
  fetchArtifactFiles, uploadArtifactFile, downloadArtifactFile, deleteArtifactFile,
  reviewOpportunityArtifact, transitionAdvancementAction, transitionOpportunity,
  transitionOpportunityMarketTest, findPeerReviewer, createPeerReviewAssignment,
  fetchPeerReviewAssignments, fetchPeerReviewSubmissions, revokePeerReviewAssignment,
  type PeerReviewReviewer, type PeerReviewAssignment, type PeerReviewSubmission,
  type ArtifactKind, type MarketFeedbackType,
  type MarketTestStatus, type OpportunityBrief, type OpportunityEvidence, type ArtifactFile,
  type OpportunityWorkspace as OpportunityWorkspaceData,
} from "../../services/upshiftApi";

const fieldClass = "mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm text-neutral-900 outline-none transition focus:border-[#9A672F] focus:ring-2 focus:ring-[#9A672F]/15 dark:border-white/15 dark:bg-[#0B100D] dark:text-white";
const labelClass = "block text-xs font-medium text-neutral-700 dark:text-neutral-300";
const buttonClass = "inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[#172D29] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#294A41] disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]";
const secondaryClass = "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50 dark:border-white/15 dark:text-neutral-200 dark:hover:bg-white/5";
const split = (value: string) => value.split(",").map((item) => item.trim()).filter(Boolean);
const asLocalDateTime = (offsetHours: number) => new Date(Date.now() + offsetHours * 3_600_000).toISOString().slice(0, 16);

type Tab = "research" | "offer" | "samples" | "market" | "evidence";
const tabs: Array<{ id: Tab; label: string }> = [
  { id: "research", label: "Research" }, { id: "offer", label: "Offer" },
  { id: "samples", label: "Samples & review" }, { id: "market", label: "Market test" },
  { id: "evidence", label: "Evidence" },
];

export const OpportunityWorkspace: React.FC = () => {
  const { currentUser, setAuthModalOpen } = useQuizare();
  const [opportunities, setOpportunities] = useState<OpportunityBrief[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [workspace, setWorkspace] = useState<OpportunityWorkspaceData | null>(null);
  const [tab, setTab] = useState<Tab>("research");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [recordingId, setRecordingId] = useState("");
  const [recordedEvidenceIds, setRecordedEvidenceIds] = useState<string[]>([]);
  const [reviewerHandle, setReviewerHandle] = useState("");
  const [reviewerLookup, setReviewerLookup] = useState<PeerReviewReviewer | null>(null);
  const [reviewerAssignments, setReviewerAssignments] = useState<PeerReviewAssignment[]>([]);
  const [peerReviewSubmissions, setPeerReviewSubmissions] = useState<PeerReviewSubmission[]>([]);
  const [artifactFiles, setArtifactFiles] = useState<Record<string, ArtifactFile[]>>({});
  const [reviewerLookupBusy, setReviewerLookupBusy] = useState(false);
  const [peerReviewConsent, setPeerReviewConsent] = useState(false);

  const [briefTitle, setBriefTitle] = useState("");
  const [briefAudience, setBriefAudience] = useState("Independent community pharmacy owners");
  const [briefProblem, setBriefProblem] = useState("");
  const [briefOutcome, setBriefOutcome] = useState("");
  const [briefContext, setBriefContext] = useState("");

  const [researchType, setResearchType] = useState("customer_interview");
  const [researchTitle, setResearchTitle] = useState("");
  const [researchUrl, setResearchUrl] = useState("");
  const [researchPublisher, setResearchPublisher] = useState("");
  const [researchSummary, setResearchSummary] = useState("");
  const [researchFindings, setResearchFindings] = useState("");
  const [researchLimitations, setResearchLimitations] = useState("");

  const [buyer, setBuyer] = useState("Independent community pharmacy owner");
  const [offerProblem, setOfferProblem] = useState("");
  const [offerOutcome, setOfferOutcome] = useState("");
  const [offerScope, setOfferScope] = useState("");
  const [offerExclusions, setOfferExclusions] = useState("No patient-level data, No live inventory changes");
  const [offerDeliverables, setOfferDeliverables] = useState("Baseline report, 30-day action plan");
  const [offerMethod, setOfferMethod] = useState("");
  const [offerTimeframe, setOfferTimeframe] = useState("Two weeks");
  const [offerCapacity, setOfferCapacity] = useState("One pharmacy at a time");
  const [priceBasis, setPriceBasis] = useState("Pricing hypothesis to validate with prospective buyers");
  const [priceAssumptions, setPriceAssumptions] = useState("Scope and data quality affect delivery effort");
  const [proofReferences, setProofReferences] = useState("");

  const [artifactVersionId, setArtifactVersionId] = useState("");
  const [artifactTitle, setArtifactTitle] = useState("");
  const [artifactKind, setArtifactKind] = useState<ArtifactKind>("sample");
  const [artifactSummary, setArtifactSummary] = useState("");
  const [artifactContent, setArtifactContent] = useState("");
  const [artifactEvidence, setArtifactEvidence] = useState("");

  const [reviewArtifactId, setReviewArtifactId] = useState("");
  const [reviewVersionId, setReviewVersionId] = useState("");
  const [reviewDecision, setReviewDecision] = useState<"accepted" | "changes_requested">("changes_requested");
  const [reviewSummary, setReviewSummary] = useState("");
  const [reviewCriterion, setReviewCriterion] = useState("Evidence quality");
  const [reviewResult, setReviewResult] = useState<"pass" | "needs_work" | "not_applicable">("needs_work");
  const [reviewNotes, setReviewNotes] = useState("");
  const [unsupportedClaims, setUnsupportedClaims] = useState("");

  const [testVersionId, setTestVersionId] = useState("");
  const [testHypothesis, setTestHypothesis] = useState("");
  const [testAudience, setTestAudience] = useState("Independent pharmacy owners");
  const [testChannel, setTestChannel] = useState("direct_conversation");
  const [testStart, setTestStart] = useState(asLocalDateTime(1));
  const [testEnd, setTestEnd] = useState(asLocalDateTime(24));
  const [testSuccessSignal, setTestSuccessSignal] = useState("Three discovery conversations with documented responses");
  const [feedbackTestId, setFeedbackTestId] = useState("");
  const [feedbackType, setFeedbackType] = useState<MarketFeedbackType>("positive");
  const [feedbackSummary, setFeedbackSummary] = useState("");
  const [feedbackRefs, setFeedbackRefs] = useState("");

  const loadList = useCallback(async () => {
    if (!currentUser) return;
    const rows = await fetchOpportunities();
    setOpportunities(rows);
    setSelectedId((current) => current || rows[0]?.id || "");
  }, [currentUser]);

  const loadWorkspace = useCallback(async (id: string) => {
    if (!id) { setWorkspace(null); return; }
    setLoading(true);
    setArtifactFiles({});
    try {
      const [value, assignments, submissions] = await Promise.all([
        fetchOpportunityWorkspace(id),
        fetchPeerReviewAssignments(id),
        fetchPeerReviewSubmissions(id),
      ]);
      const fileEntries = await Promise.all(value.artifacts.map(async (artifact) => [
        artifact.id, await fetchArtifactFiles(id, artifact.id),
      ] as const));
      setArtifactFiles(Object.fromEntries(fileEntries));
      setWorkspace(value);
      setReviewerAssignments(assignments);
      setPeerReviewSubmissions(submissions);
      if (submissions.length > 0) setTab("samples");
      setArtifactVersionId((current) => current || value.offerVersions.at(-1)?.id || "");
      setReviewArtifactId((current) => current || value.artifacts[0]?.id || "");
      setReviewVersionId((current) => current || value.artifacts[0]?.offerVersionId || "");
      setTestVersionId((current) => current || value.offerVersions.at(-1)?.id || "");
      setFeedbackTestId((current) => current || value.marketTests.find((item) => item.status === "in_progress" || item.status === "completed")?.id || "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The opportunity workspace could not be loaded.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    if (!currentUser) {
      setOpportunities([]); setSelectedId(""); setWorkspace(null); setArtifactFiles({}); setLoading(false); return;
    }
    setLoading(true); setError("");
    void loadList().catch((err) => setError(err instanceof Error ? err.message : "Your opportunities could not be loaded."))
      .finally(() => setLoading(false));
  }, [currentUser, loadList]);

  useEffect(() => { if (selectedId) void loadWorkspace(selectedId); else setWorkspace(null); }, [selectedId, loadWorkspace]);

  const runSave = async (work: () => Promise<void>) => {
    setSaving(true); setError(""); setNotice("");
    try { await work(); }
    catch (err) { setError(err instanceof Error ? err.message : "The change could not be saved."); }
    finally { setSaving(false); }
  };

  const refreshSelected = async () => {
    if (selectedId) await loadWorkspace(selectedId);
    await loadList();
  };

  const uploadAttachment = (artifactId: string, file: File) => {
    if (!selectedId) return;
    void runSave(async () => {
      if (file.size > 20 * 1024 * 1024) throw new Error("Files must be 20 MB or smaller.");
      await uploadArtifactFile(selectedId, artifactId, file);
      await refreshSelected();
      setNotice("Private attachment uploaded and verified.");
    });
  };

  const downloadAttachment = (artifactId: string, file: ArtifactFile) => {
    if (!selectedId) return;
    void runSave(async () => {
      const blob = await downloadArtifactFile(selectedId, artifactId, file.id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = file.fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice("Private attachment download started.");
    });
  };

  const removeAttachment = (artifactId: string, file: ArtifactFile) => {
    if (!selectedId || !window.confirm(`Delete "${file.fileName}" from this artifact?`)) return;
    void runSave(async () => {
      await deleteArtifactFile(selectedId, artifactId, file.id);
      await refreshSelected();
      setNotice("Attachment deleted from private storage.");
    });
  };

  const submitBrief = (event: React.FormEvent) => {
    event.preventDefault();
    void runSave(async () => {
      const today = await fetchAdvancementToday();
      const created = await createOpportunity({
        title: briefTitle.trim(), audience: briefAudience.trim(), problem: briefProblem.trim(),
        desiredOutcome: briefOutcome.trim(), ...(briefContext.trim() ? { context: briefContext.trim() } : {}),
        ...(today.primaryGoal ? { linkedGoalId: today.primaryGoal.id } : {}),
      });
      setBriefTitle(""); setBriefProblem(""); setBriefOutcome(""); setBriefContext("");
      setSelectedId(created.id); setNotice("Opportunity saved. Add sourced research before qualifying it.");
      await loadList();
    });
  };

  const submitResearch = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedId) return;
    void runSave(async () => {
      await addOpportunityResearch(selectedId, {
        sourceType: researchType as "public_url" | "customer_interview" | "first_party_data" | "observation" | "document" | "other",
        title: researchTitle.trim(), ...(researchUrl.trim() ? { sourceUrl: researchUrl.trim() } : {}),
        ...(researchPublisher.trim() ? { publisher: researchPublisher.trim() } : {}),
        capturedAtMs: Date.now(), summary: researchSummary.trim(),
        findings: split(researchFindings), limitations: split(researchLimitations),
      });
      setResearchTitle(""); setResearchUrl(""); setResearchPublisher(""); setResearchSummary(""); setResearchFindings(""); setResearchLimitations("");
      await refreshSelected(); setNotice("Research record saved with its source and limitations.");
    });
  };

  const submitOffer = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedId) return;
    void runSave(async () => {
      const offer = await createOpportunityOfferVersion(selectedId, {
        buyer: buyer.trim(), problem: offerProblem.trim(), outcome: offerOutcome.trim(), scope: offerScope.trim(),
        exclusions: split(offerExclusions), deliverables: split(offerDeliverables), method: offerMethod.trim(),
        timeframe: offerTimeframe.trim(), capacity: offerCapacity.trim(),
        pricingHypothesis: { basis: priceBasis.trim(), assumptions: split(priceAssumptions) },
        proofReferences: split(proofReferences),
      });
      setArtifactVersionId(offer.id); setTestVersionId(offer.id);
      await refreshSelected(); setNotice("Offer version " + offer.version + " saved. Previous versions remain unchanged.");
    });
  };

  const submitArtifact = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedId) return;
    void runSave(async () => {
      const artifact = await createOpportunityArtifact(selectedId, {
        offerVersionId: artifactVersionId, title: artifactTitle.trim(), kind: artifactKind,
        summary: artifactSummary.trim(), content: artifactContent.trim(), evidenceReferences: split(artifactEvidence),
      });
      setReviewArtifactId(artifact.id); setReviewVersionId(artifact.offerVersionId);
      setArtifactTitle(""); setArtifactSummary(""); setArtifactContent(""); setArtifactEvidence("");
      await refreshSelected(); setNotice("Sample content saved privately. Review it before using it in a market test.");
    });
  };

  const submitReview = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedId) return;
    void runSave(async () => {
      await reviewOpportunityArtifact(selectedId, {
        artifactId: reviewArtifactId, offerVersionId: reviewVersionId, reviewerMode: "self",
        decision: reviewDecision, summary: reviewSummary.trim(),
        criteria: [{ name: reviewCriterion.trim(), result: reviewResult, notes: reviewNotes.trim() }],
        unsupportedClaims: split(unsupportedClaims),
      });
      setReviewSummary(""); setReviewNotes(""); setUnsupportedClaims("");
      await refreshSelected(); setNotice("Self-review saved. Unsupported claims are explicitly recorded.");
    });
  };

  const lookupPeerReviewer = async (event: React.FormEvent) => {
    event.preventDefault();
    setReviewerLookupBusy(true); setError(""); setNotice(""); setReviewerLookup(null); setPeerReviewConsent(false);
    try {
      const reviewer = await findPeerReviewer(reviewerHandle.trim());
      setReviewerLookup(reviewer);
    } catch (err) {
      setError(err instanceof Error ? err.message : "That reviewer could not be found.");
    } finally { setReviewerLookupBusy(false); }
  };

  const invitePeerReviewer = () => {
    if (!selectedId || !reviewArtifactId || !reviewerLookup) return;
    void runSave(async () => {
      await createPeerReviewAssignment(selectedId, {
        artifactId: reviewArtifactId,
        reviewerUid: reviewerLookup.uid,
        expiresAtMs: Date.now() + 7 * 24 * 60 * 60 * 1000,
        consentToLimitedArtifactAccess: true,
      });
      setReviewerLookup(null); setReviewerHandle(""); setPeerReviewConsent(false);
      await refreshSelected();
      setNotice("The seven-day invitation is now available in the reviewer’s inbox. They will see only this artifact version after accepting.");
    });
  };

  const revokePeerReviewer = (assignmentId: string) => {
    void runSave(async () => {
      await revokePeerReviewAssignment(assignmentId);
      await refreshSelected();
      setNotice("Peer review access revoked.");
    });
  };

  const submitMarketTest = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedId) return;
    void runSave(async () => {
      const created = await createOpportunityMarketTest(selectedId, {
        offerVersionId: testVersionId, hypothesis: testHypothesis.trim(), audience: testAudience.trim(),
        channel: testChannel as "direct_conversation" | "email" | "community" | "event" | "survey" | "other",
        plannedStartAtMs: new Date(testStart).getTime(), plannedEndAtMs: new Date(testEnd).getTime(),
        successSignal: testSuccessSignal.trim(),
      });
      setFeedbackTestId(created.id); setTestHypothesis("");
      await refreshSelected(); setNotice("Market test plan saved. You control whether and how it is carried out.");
    });
  };

  const submitFeedback = (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedId) return;
    void runSave(async () => {
      await addOpportunityMarketFeedback(selectedId, feedbackTestId, {
        feedbackType, summary: feedbackSummary.trim(), collectedAtMs: Date.now(), evidenceReferences: split(feedbackRefs),
      });
      setFeedbackSummary(""); setFeedbackRefs("");
      await refreshSelected(); setNotice("Feedback recorded as user-reported evidence, not independently verified demand.");
    });
  };

  const recordEvidence = async (item: OpportunityEvidence) => {
    if (!workspace) return;
    setRecordingId(item.resourceId); setError(""); setNotice("");
    try {
      const today = await fetchAdvancementToday();
      if (!today.primaryGoal || !today.approvedPlan) {
        throw new Error("Create and approve an Advancement plan first. The evidence will remain saved in this opportunity workspace.");
      }
      const action = await createAdvancementAction({
        goalId: today.primaryGoal.id, planId: today.approvedPlan.id,
        title: "Record: " + item.label,
        description: "Record this completed opportunity work in the Advancement history.",
        actionType: item.resourceType === "research" ? "research" : item.resourceType === "market_feedback" ? "outreach" : "build",
      });
      await transitionAdvancementAction(action.id, "accept");
      await transitionAdvancementAction(action.id, "start");
      await transitionAdvancementAction(action.id, "complete", [{
        sourceSystem: item.sourceSystem, resourceType: item.resourceType, resourceId: item.resourceId, label: item.label,
      }]);
      setRecordedEvidenceIds((current) => [...current, item.resourceId]);
      setNotice("Evidence linked to a completed Advancement action. Its provenance remains " + item.provenance + ".");
    } catch (err) {
      setError(err instanceof Error ? err.message : "The evidence could not be linked to Advancement.");
    } finally { setRecordingId(""); }
  };

  if (!currentUser) {
    return (
      <section className="mt-8 rounded-2xl border border-neutral-200 bg-white p-6 dark:border-white/10 dark:bg-[#111713]">
        <BriefcaseBusiness className="h-5 w-5 text-[#9A672F] dark:text-[#F3B76B]" />
        <h2 className="mt-3 text-base font-semibold text-[#172D29] dark:text-white">Turn an opportunity into evidence.</h2>
        <p className="mt-2 text-sm leading-6 text-neutral-600 dark:text-neutral-400">Sign in to keep research, offers, sample work and market feedback in your private workspace.</p>
        <button type="button" onClick={() => setAuthModalOpen(true)} className={buttonClass + " mt-4"}>Sign in</button>
      </section>
    );
  }

  return (
    <section className="mt-0" aria-labelledby="opportunity-workspace-title" aria-label="Turn an idea into evidence." role="region">
      <PeerReviewInbox />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-3xl">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8A592A] dark:text-[#F3B76B]">UPSHIFT · BUILD</p>
          <h2 id="opportunity-workspace-title" className="mt-2 text-xl font-semibold tracking-tight text-[#172D29] dark:text-white">Turn an idea into evidence.</h2>
          <p className="mt-2 text-sm leading-6 text-neutral-600 dark:text-neutral-400">Research a problem, shape an offer, test it with real people and keep the evidence together.</p>
        </div>
      </header>

      {error && <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-800 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-200">{error}</p>}
      {notice && <p role="status" className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">{notice}</p>}

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(250px,0.8fr)_minmax(0,1.8fr)]">
        <aside className="space-y-4">
          <form onSubmit={submitBrief} className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713]">
            <h3 className="text-sm font-semibold text-[#172D29] dark:text-white">Start an opportunity</h3>
            <label className={labelClass + " mt-3"}>Opportunity title<input required minLength={3} maxLength={120} value={briefTitle} onChange={(e) => setBriefTitle(e.target.value)} className={fieldClass} placeholder="e.g. Pharmacy stock reliability sprint" /></label>
            <label className={labelClass + " mt-3"}>Who has this problem?<input required minLength={3} maxLength={500} value={briefAudience} onChange={(e) => setBriefAudience(e.target.value)} className={fieldClass} /></label>
            <label className={labelClass + " mt-3"}>Problem<textarea required minLength={5} maxLength={1200} rows={2} value={briefProblem} onChange={(e) => setBriefProblem(e.target.value)} className={fieldClass} /></label>
            <label className={labelClass + " mt-3"}>Desired outcome<textarea required minLength={5} maxLength={1200} rows={2} value={briefOutcome} onChange={(e) => setBriefOutcome(e.target.value)} className={fieldClass} /></label>
            <label className={labelClass + " mt-3"}>Context (optional)<textarea maxLength={2000} rows={2} value={briefContext} onChange={(e) => setBriefContext(e.target.value)} className={fieldClass} /></label>
            <button type="submit" disabled={saving} className={buttonClass + " mt-4 w-full"}><Plus className="h-3.5 w-3.5" /> Save opportunity</button>
          </form>
          <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713]">
            <h3 className="text-sm font-semibold text-[#172D29] dark:text-white">Your opportunities</h3>
            {opportunities.length === 0 ? <p className="mt-2 text-xs leading-5 text-neutral-500">Your first opportunity will appear here after you save it.</p> : (
              <div className="mt-3 space-y-2">
                {opportunities.map((item) => (
                  <button key={item.id} type="button" onClick={() => { setSelectedId(item.id); setTab("research"); }}
                    className={"w-full rounded-lg border p-3 text-left transition " + (selectedId === item.id ? "border-[#9A672F] bg-[#F8F3EC] dark:border-[#F3B76B]/60 dark:bg-[#2A2117]" : "border-neutral-200 hover:bg-neutral-50 dark:border-white/10 dark:hover:bg-white/5")}>
                    <span className="block text-xs font-semibold text-[#172D29] dark:text-white">{item.title}</span>
                    <span className="mt-1 block text-[10px] capitalize text-neutral-500">{item.status.replace("_", " ")}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>

        <div className="min-w-0">
          {!workspace || workspace.opportunity.id !== selectedId ? (
            <div className="flex min-h-64 items-center justify-center rounded-xl border border-dashed border-neutral-300 text-xs text-neutral-500 dark:border-white/15">
              {loading ? <><LoaderCircle className="mr-2 h-4 w-4 animate-spin" /> Loading opportunity…</> : "Select an opportunity or create one to begin."}
            </div>
          ) : (
            <>
              <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713]">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-500">Opportunity brief</p><h3 className="mt-1 text-base font-semibold text-[#172D29] dark:text-white">{workspace.opportunity.title}</h3><p className="mt-1 text-xs leading-5 text-neutral-600 dark:text-neutral-400">{workspace.opportunity.problem}</p></div>
                  <select aria-label="Opportunity status" value={workspace.opportunity.status} onChange={(e) => void runSave(async () => { await transitionOpportunity(selectedId, e.target.value as OpportunityBrief["status"]); await refreshSelected(); })}
                    className="rounded-lg border border-neutral-300 bg-white px-2.5 py-2 text-[11px] text-neutral-800 dark:border-white/15 dark:bg-[#0B100D] dark:text-white">
                    {(["draft", "researching", "qualified", "parked", "closed"] as const).map((status) => <option key={status} value={status}>{status.replace("_", " ")}</option>)}
                  </select>
                </div>
                <div className="mt-3 flex flex-wrap gap-2 text-[10px] text-neutral-500">
                  <span>{workspace.research.length} research records</span><span>·</span><span>{workspace.offerVersions.length} offer versions</span><span>·</span><span>{workspace.artifacts.length} sample artifacts</span><span>·</span><span>{workspace.marketTests.length} market tests</span>
                </div>
              </div>

              <nav className="mt-4 flex flex-wrap gap-1.5" aria-label="Opportunity workflow">
                {tabs.map((item) => <button key={item.id} type="button" onClick={() => setTab(item.id)} aria-pressed={tab === item.id}
                  className={"min-h-9 rounded-lg px-3 py-2 text-[11px] font-semibold " + (tab === item.id ? "bg-[#172D29] text-white dark:bg-[#F3B76B] dark:text-[#172D29]" : "border border-neutral-200 text-neutral-600 dark:border-white/10 dark:text-neutral-300")}>{item.label}</button>)}
              </nav>

              {tab === "research" && (
                <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
                  <form onSubmit={submitResearch} className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713]">
                    <h3 className="text-sm font-semibold text-[#172D29] dark:text-white">Capture research</h3>
                    <label className={labelClass + " mt-3"}>Source type<select value={researchType} onChange={(e) => setResearchType(e.target.value)} className={fieldClass}><option value="customer_interview">Customer interview</option><option value="public_url">Public URL</option><option value="first_party_data">First-party data</option><option value="observation">Observation</option><option value="document">Document</option><option value="other">Other</option></select></label>
                    <label className={labelClass + " mt-3"}>Source title<input required minLength={3} maxLength={160} value={researchTitle} onChange={(e) => setResearchTitle(e.target.value)} className={fieldClass} /></label>
                    <label className={labelClass + " mt-3"}>Source URL (required for public URL)<input type="url" value={researchUrl} onChange={(e) => setResearchUrl(e.target.value)} className={fieldClass} placeholder="https://" /></label>
                    <label className={labelClass + " mt-3"}>Publisher / interview reference<input maxLength={160} value={researchPublisher} onChange={(e) => setResearchPublisher(e.target.value)} className={fieldClass} /></label>
                    <label className={labelClass + " mt-3"}>Summary<textarea required minLength={10} maxLength={2000} rows={3} value={researchSummary} onChange={(e) => setResearchSummary(e.target.value)} className={fieldClass} /></label>
                    <label className={labelClass + " mt-3"}>Findings (comma-separated)<textarea required value={researchFindings} onChange={(e) => setResearchFindings(e.target.value)} className={fieldClass} rows={2} /></label>
                    <label className={labelClass + " mt-3"}>Limitations (comma-separated)<textarea value={researchLimitations} onChange={(e) => setResearchLimitations(e.target.value)} className={fieldClass} rows={2} /></label>
                    <button type="submit" disabled={saving} className={buttonClass + " mt-4"}>Save research</button>
                  </form>
                  <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713]">
                    <h3 className="text-sm font-semibold text-[#172D29] dark:text-white">Research trail</h3>
                    <div className="mt-3 space-y-3">
                      {workspace.research.length === 0 ? <p className="text-xs text-neutral-500">No research captured yet. Add the source and its limitations before treating an assumption as evidence.</p> : workspace.research.map((item) => <article key={item.id} className="border-b border-neutral-100 pb-3 last:border-0 dark:border-white/10"><p className="text-xs font-semibold text-neutral-800 dark:text-neutral-100">{item.title}</p><p className="mt-1 text-[10px] text-neutral-500">{item.sourceType.replace("_", " ")} · {new Date(item.capturedAtMs).toLocaleDateString()} · ID: {item.id}</p><p className="mt-2 text-xs leading-5 text-neutral-600 dark:text-neutral-400">{item.summary}</p><p className="mt-1 text-[10px] text-neutral-500">Limitations: {item.limitations.join(" · ") || "Not specified"}</p></article>)}
                    </div>
                  </div>
                </div>
              )}

              {tab === "offer" && (
                <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
                  <form onSubmit={submitOffer} className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713]">
                    <h3 className="text-sm font-semibold text-[#172D29] dark:text-white">Define an offer version</h3>
                    <p className="mt-1 text-[10px] text-neutral-500">Saving again creates a new immutable version; it never overwrites the previous offer.</p>
                    <label className={labelClass + " mt-3"}>Who is the buyer?<input required value={buyer} onChange={(e) => setBuyer(e.target.value)} className={fieldClass} /></label>
                    <label className={labelClass + " mt-3"}>Buyer problem<textarea required minLength={5} value={offerProblem} onChange={(e) => setOfferProblem(e.target.value)} className={fieldClass} rows={2} /></label>
                    <label className={labelClass + " mt-3"}>Outcome<textarea required minLength={5} value={offerOutcome} onChange={(e) => setOfferOutcome(e.target.value)} className={fieldClass} rows={2} /></label>
                    <label className={labelClass + " mt-3"}>Scope<textarea required minLength={5} value={offerScope} onChange={(e) => setOfferScope(e.target.value)} className={fieldClass} rows={2} /></label>
                    <label className={labelClass + " mt-3"}>Exclusions (comma-separated)<input value={offerExclusions} onChange={(e) => setOfferExclusions(e.target.value)} className={fieldClass} /></label>
                    <label className={labelClass + " mt-3"}>Deliverables (comma-separated)<input required value={offerDeliverables} onChange={(e) => setOfferDeliverables(e.target.value)} className={fieldClass} /></label>
                    <label className={labelClass + " mt-3"}>Method<textarea required minLength={5} value={offerMethod} onChange={(e) => setOfferMethod(e.target.value)} className={fieldClass} rows={2} /></label>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2"><label className={labelClass}>Timeframe<input required value={offerTimeframe} onChange={(e) => setOfferTimeframe(e.target.value)} className={fieldClass} /></label><label className={labelClass}>Capacity<input required value={offerCapacity} onChange={(e) => setOfferCapacity(e.target.value)} className={fieldClass} /></label></div>
                    <label className={labelClass + " mt-3"}>Pricing basis<input required value={priceBasis} onChange={(e) => setPriceBasis(e.target.value)} className={fieldClass} /></label>
                    <label className={labelClass + " mt-3"}>Pricing assumptions (comma-separated)<input value={priceAssumptions} onChange={(e) => setPriceAssumptions(e.target.value)} className={fieldClass} /></label>
                    <label className={labelClass + " mt-3"}>Research / proof record IDs (comma-separated)<input value={proofReferences} onChange={(e) => setProofReferences(e.target.value)} className={fieldClass} /></label>
                    <button type="submit" disabled={saving} className={buttonClass + " mt-4"}>Save new offer version</button>
                  </form>
                  <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713]">
                    <h3 className="text-sm font-semibold text-[#172D29] dark:text-white">Offer history</h3>
                    <div className="mt-3 space-y-3">
                      {workspace.offerVersions.length === 0 ? <p className="text-xs text-neutral-500">No offer versions yet. Keep scope and exclusions explicit.</p> : workspace.offerVersions.map((item) => <article key={item.id} className="rounded-lg border border-neutral-200 p-3 dark:border-white/10"><div className="flex justify-between gap-2"><p className="text-xs font-semibold text-neutral-800 dark:text-neutral-100">Version {item.version}</p><span className="text-[10px] text-neutral-500">{new Date(item.createdAtMs).toLocaleDateString()}</span></div><p className="mt-2 text-xs text-neutral-700 dark:text-neutral-300">{item.outcome}</p><p className="mt-1 text-[10px] text-neutral-500">Scope: {item.scope}</p><p className="mt-1 text-[10px] text-neutral-500">Excludes: {item.exclusions.join(" · ") || "None recorded"}</p></article>)}
                    </div>
                  </div>
                </div>
              )}

              {tab === "samples" && (
                <div className="mt-4 grid gap-4 xl:grid-cols-2">
                  <div className="space-y-4">
                    <form onSubmit={submitArtifact} className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713]">
                      <h3 className="text-sm font-semibold text-[#172D29] dark:text-white">Create sample work</h3>
                      <p className="mt-1 text-[10px] text-neutral-500">Text content is stored in your private workspace. Do not include patient-identifiable or confidential third-party data.</p>
                      <label className={labelClass + " mt-3"}>Offer version<select required value={artifactVersionId} onChange={(e) => setArtifactVersionId(e.target.value)} className={fieldClass}><option value="">Choose version</option>{workspace.offerVersions.map((item) => <option key={item.id} value={item.id}>Version {item.version}</option>)}</select></label>
                      <label className={labelClass + " mt-3"}>Artifact title<input required minLength={3} value={artifactTitle} onChange={(e) => setArtifactTitle(e.target.value)} className={fieldClass} /></label>
                      <label className={labelClass + " mt-3"}>Artifact type<select value={artifactKind} onChange={(e) => setArtifactKind(e.target.value as ArtifactKind)} className={fieldClass}><option value="sample">Sample</option><option value="proposal">Proposal</option><option value="process">Process</option><option value="worksheet">Worksheet</option><option value="report">Report</option><option value="other">Other</option></select></label>
                      <label className={labelClass + " mt-3"}>Summary<textarea required minLength={10} value={artifactSummary} onChange={(e) => setArtifactSummary(e.target.value)} className={fieldClass} rows={2} /></label>
                      <label className={labelClass + " mt-3"}>Sample content<textarea required minLength={10} maxLength={20000} value={artifactContent} onChange={(e) => setArtifactContent(e.target.value)} className={fieldClass} rows={7} placeholder="Write the actual sample deliverable or a representative excerpt." /></label>
                      <label className={labelClass + " mt-3"}>Research / evidence record IDs (comma-separated)<input value={artifactEvidence} onChange={(e) => setArtifactEvidence(e.target.value)} className={fieldClass} /></label>
                      <button type="submit" disabled={saving || !artifactVersionId} className={buttonClass + " mt-4"}>Save private sample</button>
                    </form>
                    <form onSubmit={submitReview} className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713]">
                      <h3 className="text-sm font-semibold text-[#172D29] dark:text-white">Review your sample</h3>
                      <label className={labelClass + " mt-3"}>Sample<select required value={reviewArtifactId} onChange={(e) => { setReviewArtifactId(e.target.value); setReviewVersionId(workspace.artifacts.find((item) => item.id === e.target.value)?.offerVersionId || ""); setPeerReviewConsent(false); }} className={fieldClass}><option value="">Choose sample</option>{workspace.artifacts.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
                      <label className={labelClass + " mt-3"}>Decision<select value={reviewDecision} onChange={(e) => setReviewDecision(e.target.value as typeof reviewDecision)} className={fieldClass}><option value="changes_requested">Needs changes</option><option value="accepted">Accept this version</option></select></label>
                      <label className={labelClass + " mt-3"}>Review summary<textarea required minLength={5} value={reviewSummary} onChange={(e) => setReviewSummary(e.target.value)} className={fieldClass} rows={2} /></label>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2"><label className={labelClass}>Criterion<input required value={reviewCriterion} onChange={(e) => setReviewCriterion(e.target.value)} className={fieldClass} /></label><label className={labelClass}>Result<select value={reviewResult} onChange={(e) => setReviewResult(e.target.value as typeof reviewResult)} className={fieldClass}><option value="needs_work">Needs work</option><option value="pass">Pass</option><option value="not_applicable">Not applicable</option></select></label></div>
                      <label className={labelClass + " mt-3"}>Notes<textarea value={reviewNotes} onChange={(e) => setReviewNotes(e.target.value)} className={fieldClass} rows={2} /></label>
                      <label className={labelClass + " mt-3"}>Unsupported claims to remove or prove (comma-separated)<input value={unsupportedClaims} onChange={(e) => setUnsupportedClaims(e.target.value)} className={fieldClass} /></label>
                      <button type="submit" disabled={saving || !reviewArtifactId || !reviewVersionId} className={buttonClass + " mt-4"}>Save self-review</button>
                    </form>
                  </div>
                  <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713]">
                    <h3 className="text-sm font-semibold text-[#172D29] dark:text-white">Sample work and review history</h3>
                    <div className="mt-3 space-y-3">{workspace.artifacts.length === 0 ? <p className="text-xs text-neutral-500">No sample work yet.</p> : workspace.artifacts.map((item) => <article key={item.id} className="rounded-lg border border-neutral-200 p-3 dark:border-white/10"><div className="flex flex-wrap justify-between gap-2"><p className="text-xs font-semibold text-neutral-800 dark:text-neutral-100">{item.title}</p><span className="text-[10px] capitalize text-neutral-500">{item.reviewStatus.replace("_", " ")}</span></div><p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">{item.summary}</p><details className="mt-2"><summary className="cursor-pointer text-[10px] font-semibold text-[#8A592A] dark:text-[#F3B76B]">Read sample content</summary><pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-neutral-50 p-3 text-[11px] leading-5 text-neutral-700 dark:bg-black/20 dark:text-neutral-300">{item.content}</pre></details><div className="mt-3 border-t border-neutral-200 pt-3 dark:border-white/10"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-[10px] font-semibold text-neutral-700 dark:text-neutral-200">Private attachments</p><label className={secondaryClass + " cursor-pointer"}>Attach file<input type="file" className="sr-only" accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.csv,.docx,.xlsx" disabled={saving} onChange={(event) => { const file = event.target.files?.[0]; if (file) uploadAttachment(item.id, file); event.currentTarget.value = ""; }} /></label></div><div className="mt-2 space-y-2">{(artifactFiles[item.id] ?? []).filter((file) => file.status !== "deleted").length === 0 ? <p className="text-[10px] text-neutral-500">No supporting files attached.</p> : (artifactFiles[item.id] ?? []).filter((file) => file.status !== "deleted").map((file) => <div key={file.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-neutral-50 px-2.5 py-2 dark:bg-white/5"><div className="min-w-0"><p className="truncate text-[10px] font-medium text-neutral-700 dark:text-neutral-200">{file.fileName}</p><p className="text-[9px] text-neutral-500">{(file.sizeBytes / 1024).toFixed(0)} KB · {file.status.replace("_", " ")}</p></div>{file.status === "available" && <div className="flex gap-1.5"><button type="button" disabled={saving} onClick={() => downloadAttachment(item.id, file)} className={secondaryClass}>Download</button><button type="button" disabled={saving} onClick={() => removeAttachment(item.id, file)} className={secondaryClass}>Delete</button></div>}</div>)}</div><p className="mt-2 text-[9px] leading-4 text-neutral-500">Private to your account. PDF, images, text, CSV, DOCX and XLSX · 20 MB maximum. Files are downloaded as attachments and are not shared with peer reviewers.</p></div></article>)}</div>
                    <h4 className="mt-5 text-xs font-semibold text-neutral-700 dark:text-neutral-200">Reviews</h4>
                    <div className="mt-2 space-y-2">{workspace.reviews.length === 0 ? <p className="text-[10px] text-neutral-500">No reviews recorded yet.</p> : workspace.reviews.map((item) => <div key={item.id} className="border-l-2 border-[#9A672F] pl-3"><p className="text-[11px] font-semibold text-neutral-800 dark:text-neutral-100">{item.decision.replace("_", " ")}</p><p className="mt-1 text-[10px] text-neutral-500">{item.summary}</p></div>)}</div>
                    <div className="mt-5 border-t border-neutral-200 pt-4 dark:border-white/10">
                      <h4 className="text-xs font-semibold text-neutral-800 dark:text-neutral-100">Invite an independent reviewer</h4>
                      <p className="mt-1 text-[10px] leading-4 text-neutral-500">The reviewer receives access to this artifact snapshot only. Your research, offer history and other workspace records remain private.</p>
                      <form onSubmit={lookupPeerReviewer} className="mt-3 flex flex-wrap gap-2">
                        <input aria-label="QUIZARE reviewer handle" value={reviewerHandle} onChange={(e) => { setReviewerHandle(e.target.value); setReviewerLookup(null); setPeerReviewConsent(false); }} className={fieldClass + " mt-0 min-w-0 flex-1"} placeholder="Enter QUIZARE handle" />
                        <button type="submit" disabled={reviewerLookupBusy || saving || !reviewerHandle.trim()} className={secondaryClass}>{reviewerLookupBusy ? "Searching…" : "Find reviewer"}</button>
                      </form>
                      {reviewerLookup && (
                        <div className="mt-3 rounded-lg bg-neutral-50 p-3 dark:bg-white/5">
                          <div><p className="text-xs font-semibold text-neutral-800 dark:text-neutral-100">{reviewerLookup.displayName}</p><p className="text-[10px] text-neutral-500">@{reviewerLookup.handle}</p></div>
                          <label className="mt-3 flex items-start gap-2 text-[10px] leading-4 text-neutral-600 dark:text-neutral-300">
                            <input type="checkbox" checked={peerReviewConsent} onChange={(e) => setPeerReviewConsent(e.target.checked)} className="mt-0.5 accent-[#9A672F]" />
                            I consent to sharing only the selected artifact snapshot with this reviewer for up to seven days. My other workspace records remain private.
                          </label>
                          <button type="button" onClick={invitePeerReviewer} disabled={saving || !reviewArtifactId || !peerReviewConsent} className={buttonClass + " mt-3"}>Invite for 7 days</button>
                        </div>
                      )}
                      <div className="mt-3 space-y-2">
                        {reviewerAssignments.length === 0 ? <p className="text-[10px] text-neutral-500">No independent review invitations yet.</p> : reviewerAssignments.map((item) => (
                          <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-200 px-3 py-2 dark:border-white/10">
                            <div><p className="text-[10px] font-medium text-neutral-700 dark:text-neutral-200">Artifact {item.artifactId.slice(0, 8)} · {item.status.replace("_", " ")}</p><p className="text-[10px] text-neutral-500">Expires {new Date(item.expiresAtMs).toLocaleDateString()}</p></div>
                            {(item.status === "invited" || item.status === "accepted") && <button type="button" onClick={() => revokePeerReviewer(item.id)} disabled={saving} className={secondaryClass}>Revoke access</button>}
                          </div>
                        ))}
                      </div>
                      <h4 className="mt-4 text-xs font-semibold text-neutral-800 dark:text-neutral-100">Independent feedback received</h4>
                      <div className="mt-2 space-y-2">
                        {peerReviewSubmissions.length === 0 ? <p className="text-[10px] text-neutral-500">No independent submissions yet.</p> : peerReviewSubmissions.map((item) => (
                          <article key={item.id} className="rounded-lg border border-[#D9C5A8] p-3 dark:border-[#7A5B37]/50">
                            <div className="flex flex-wrap justify-between gap-2"><p className="text-[11px] font-semibold text-neutral-800 dark:text-neutral-100">{item.decision.replace("_", " ")}</p><span className="text-[10px] text-[#8A592A] dark:text-[#F3B76B]">Independent reviewer</span></div>
                            <p className="mt-1 text-[10px] leading-4 text-neutral-600 dark:text-neutral-400">{item.summary}</p>
                            {item.unsupportedClaims.length > 0 && <p className="mt-2 text-[10px] text-neutral-500">Claims to review: {item.unsupportedClaims.join(", ")}</p>}
                          </article>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {tab === "market" && (
                <div className="mt-4 grid gap-4 xl:grid-cols-2">
                  <div className="space-y-4">
                    <form onSubmit={submitMarketTest} className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713]">
                      <h3 className="text-sm font-semibold text-[#172D29] dark:text-white">Plan a market test</h3>
                      <p className="mt-1 text-[10px] text-neutral-500">This records your plan only. It does not send messages or contact anyone.</p>
                      <label className={labelClass + " mt-3"}>Offer version<select required value={testVersionId} onChange={(e) => setTestVersionId(e.target.value)} className={fieldClass}><option value="">Choose version</option>{workspace.offerVersions.map((item) => <option key={item.id} value={item.id}>Version {item.version}</option>)}</select></label>
                      <label className={labelClass + " mt-3"}>Hypothesis<textarea required minLength={10} value={testHypothesis} onChange={(e) => setTestHypothesis(e.target.value)} className={fieldClass} rows={2} /></label>
                      <label className={labelClass + " mt-3"}>Audience<input required value={testAudience} onChange={(e) => setTestAudience(e.target.value)} className={fieldClass} /></label>
                      <label className={labelClass + " mt-3"}>Channel<select value={testChannel} onChange={(e) => setTestChannel(e.target.value)} className={fieldClass}><option value="direct_conversation">Direct conversation</option><option value="email">Email (manual)</option><option value="community">Community</option><option value="event">Event</option><option value="survey">Survey</option><option value="other">Other</option></select></label>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2"><label className={labelClass}>Start<input type="datetime-local" required value={testStart} onChange={(e) => setTestStart(e.target.value)} className={fieldClass} /></label><label className={labelClass}>End<input type="datetime-local" required value={testEnd} onChange={(e) => setTestEnd(e.target.value)} className={fieldClass} /></label></div>
                      <label className={labelClass + " mt-3"}>Success signal<input required value={testSuccessSignal} onChange={(e) => setTestSuccessSignal(e.target.value)} className={fieldClass} /></label>
                      <button type="submit" disabled={saving || !testVersionId} className={buttonClass + " mt-4"}>Save market test</button>
                    </form>
                    <form onSubmit={submitFeedback} className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713]">
                      <h3 className="text-sm font-semibold text-[#172D29] dark:text-white">Record actual feedback</h3>
                      <label className={labelClass + " mt-3"}>Market test<select required value={feedbackTestId} onChange={(e) => setFeedbackTestId(e.target.value)} className={fieldClass}><option value="">Choose test</option>{workspace.marketTests.filter((item) => item.status === "in_progress" || item.status === "completed").map((item) => <option key={item.id} value={item.id}>{item.hypothesis}</option>)}</select></label>
                      <label className={labelClass + " mt-3"}>Feedback type<select value={feedbackType} onChange={(e) => setFeedbackType(e.target.value as MarketFeedbackType)} className={fieldClass}><option value="positive">Positive</option><option value="negative">Negative</option><option value="mixed">Mixed</option><option value="no_response">No response</option><option value="meeting">Meeting</option><option value="proposal_requested">Proposal requested</option><option value="paid_commitment">Paid commitment (user-reported)</option><option value="other">Other</option></select></label>
                      <label className={labelClass + " mt-3"}>What happened?<textarea required minLength={5} value={feedbackSummary} onChange={(e) => setFeedbackSummary(e.target.value)} className={fieldClass} rows={3} /></label>
                      <label className={labelClass + " mt-3"}>Supporting references (comma-separated)<input value={feedbackRefs} onChange={(e) => setFeedbackRefs(e.target.value)} className={fieldClass} /></label>
                      <button type="submit" disabled={saving || !feedbackTestId} className={buttonClass + " mt-4"}>Save feedback</button>
                    </form>
                  </div>
                  <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713]">
                    <h3 className="text-sm font-semibold text-[#172D29] dark:text-white">Test history</h3>
                    <div className="mt-3 space-y-3">{workspace.marketTests.length === 0 ? <p className="text-xs text-neutral-500">No tests planned yet.</p> : workspace.marketTests.map((item) => <article key={item.id} className="rounded-lg border border-neutral-200 p-3 dark:border-white/10"><p className="text-xs font-semibold text-neutral-800 dark:text-neutral-100">{item.hypothesis}</p><p className="mt-1 text-[10px] text-neutral-500">{item.channel.replace("_", " ")} · {new Date(item.plannedStartAtMs).toLocaleDateString()} · {item.status}</p><p className="mt-2 text-[11px] text-neutral-600 dark:text-neutral-400">Success signal: {item.successSignal}</p><div className="mt-2 flex flex-wrap gap-2">{item.status === "planned" && <button type="button" className={secondaryClass} onClick={() => void runSave(async () => { await transitionOpportunityMarketTest(selectedId, item.id, "in_progress"); await refreshSelected(); })}>Start test</button>}{item.status === "in_progress" && <button type="button" className={secondaryClass} onClick={() => void runSave(async () => { await transitionOpportunityMarketTest(selectedId, item.id, "completed"); await refreshSelected(); })}>Complete test</button>}</div></article>)}</div>
                    <h4 className="mt-5 text-xs font-semibold text-neutral-700 dark:text-neutral-200">Feedback</h4>
                    <div className="mt-2 space-y-2">{workspace.feedback.map((item) => <div key={item.id} className="border-l-2 border-[#9A672F] pl-3"><p className="text-[11px] font-semibold text-neutral-800 dark:text-neutral-100">{item.feedbackType.replace("_", " ")}</p><p className="mt-1 text-[10px] text-neutral-500">{item.summary}</p></div>)}</div>
                  </div>
                </div>
              )}

              {tab === "evidence" && (
                <div className="mt-4 rounded-xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713]">
                  <div className="flex items-start gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 text-[#8A592A] dark:text-[#F3B76B]" /><div><h3 className="text-sm font-semibold text-[#172D29] dark:text-white">Your evidence trail</h3><p className="mt-1 text-[10px] leading-5 text-neutral-500">These are records of work and user-reported feedback. They are not independently verified credentials, sales or proof of market demand.</p></div></div>
                  <div className="mt-4 space-y-2">{workspace.evidence.length === 0 ? <p className="text-xs text-neutral-500">Research, offers, sample work and market feedback will appear here.</p> : workspace.evidence.map((item) => <article key={item.resourceType + item.resourceId} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 p-3 dark:border-white/10"><div className="min-w-0"><p className="text-xs font-semibold text-neutral-800 dark:text-neutral-100">{item.label}</p><p className="mt-1 text-[10px] text-neutral-500">{item.resourceType.replace("_", " ")} · {item.provenance.replace("_", " ")} · {item.verification.replaceAll("_", " ")}</p></div><button type="button" className={secondaryClass} disabled={saving || recordingId === item.resourceId || recordedEvidenceIds.includes(item.resourceId)} onClick={() => void recordEvidence(item)}>{recordingId === item.resourceId ? "Linking…" : recordedEvidenceIds.includes(item.resourceId) ? "Added to Advancement" : "Add to my Advancement record"}</button></article>)}</div>
                  <p className="mt-4 text-[10px] leading-5 text-neutral-500">Linking creates a completed Advancement action with a reference to the selected record. It does not change the underlying research, offer, review or feedback.</p>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
};
