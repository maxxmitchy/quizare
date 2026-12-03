import React, { useCallback, useEffect, useState } from "react";
import { useQuizare } from "../../services/QuizareContext";
import {
  acceptPeerReviewInvitation, declinePeerReviewInvitation, fetchPeerReviewArtifact,
  fetchPeerReviewInvitations, submitPeerReview,
  type PeerReviewArtifact, type PeerReviewAssignment,
} from "../../services/upshiftApi";

const field = "mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2.5 text-sm text-neutral-900 outline-none focus:border-[#9A672F] focus:ring-2 focus:ring-[#9A672F]/15 dark:border-white/15 dark:bg-[#0B100D] dark:text-white";
const primary = "inline-flex min-h-9 items-center justify-center rounded-lg bg-[#172D29] px-3 py-2 text-xs font-semibold text-white hover:bg-[#294A41] disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]";
const secondary = "inline-flex min-h-9 items-center justify-center rounded-lg border border-neutral-300 px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 dark:border-white/15 dark:text-neutral-200 dark:hover:bg-white/5";

export const PeerReviewInbox: React.FC = () => {
  const { currentUser } = useQuizare();
  const [invitations, setInvitations] = useState<PeerReviewAssignment[]>([]);
  const [activeId, setActiveId] = useState("");
  const [artifact, setArtifact] = useState<PeerReviewArtifact | null>(null);
  const [decision, setDecision] = useState<"accepted" | "changes_requested">("changes_requested");
  const [summary, setSummary] = useState("");
  const [criterion, setCriterion] = useState("Evidence quality");
  const [result, setResult] = useState<"pass" | "needs_work" | "not_applicable">("needs_work");
  const [notes, setNotes] = useState("");
  const [unsupportedClaims, setUnsupportedClaims] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const refresh = useCallback(async () => {
    if (!currentUser) { setInvitations([]); return; }
    const rows = await fetchPeerReviewInvitations();
    setInvitations(rows);
    if (activeId && !rows.some((item) => item.id === activeId)) {
      setActiveId(""); setArtifact(null);
    }
  }, [currentUser, activeId]);

  useEffect(() => {
    let active = true;
    if (!currentUser) { setInvitations([]); setActiveId(""); setArtifact(null); return; }
    void fetchPeerReviewInvitations().then((rows) => { if (active) setInvitations(rows); })
      .catch((err) => { if (active) setError(err instanceof Error ? err.message : "Invitations could not be loaded."); });
    return () => { active = false; };
  }, [currentUser]);

  const openReview = async (assignmentId: string, acceptFirst = false) => {
    setBusy(true); setError(""); setNotice("");
    try {
      if (acceptFirst) await acceptPeerReviewInvitation(assignmentId);
      const response = await fetchPeerReviewArtifact(assignmentId);
      setActiveId(assignmentId); setArtifact(response.artifact);
      await refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "The review could not be opened."); }
    finally { setBusy(false); }
  };

  const decline = async (assignmentId: string) => {
    setBusy(true); setError(""); setNotice("");
    try { await declinePeerReviewInvitation(assignmentId); await refresh(); setNotice("Invitation declined."); }
    catch (err) { setError(err instanceof Error ? err.message : "The invitation could not be declined."); }
    finally { setBusy(false); }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!activeId) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await submitPeerReview(activeId, {
        decision, summary: summary.trim(),
        criteria: [{ name: criterion.trim(), result, notes: notes.trim() }],
        unsupportedClaims: unsupportedClaims.split(",").map((item) => item.trim()).filter(Boolean),
      });
      setActiveId(""); setArtifact(null); setSummary(""); setNotes(""); setUnsupportedClaims("");
      await refresh(); setNotice("Independent review submitted to the artifact owner.");
    } catch (err) { setError(err instanceof Error ? err.message : "The review could not be submitted."); }
    finally { setBusy(false); }
  };

  if (!currentUser || (invitations.length === 0 && !artifact && !error && !notice)) return null;

  return (
    <section aria-label="Independent review invitations" className="mb-5 rounded-xl border border-[#D9C5A8] bg-[#FBF8F2] p-4 dark:border-[#7A5B37]/50 dark:bg-[#171A16]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8A592A] dark:text-[#F3B76B]">UPSHIFT · PEER REVIEW</p>
          <h3 className="mt-1 text-sm font-semibold text-[#172D29] dark:text-white">Reviews shared with you</h3>
          <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">You only see the specific artifact version the owner consented to share.</p>
        </div>
        <button type="button" onClick={() => void refresh()} disabled={busy} className={secondary}>Refresh</button>
      </div>
      {error && <p role="alert" className="mt-3 text-xs text-red-700 dark:text-red-300">{error}</p>}
      {notice && <p role="status" className="mt-3 text-xs text-emerald-700 dark:text-emerald-300">{notice}</p>}
      {invitations.length > 0 && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {invitations.map((item) => (
            <article key={item.id} className="rounded-lg border border-neutral-200 bg-white p-3 dark:border-white/10 dark:bg-[#101511]">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-neutral-800 dark:text-neutral-100">Artifact review invitation</p>
                <span className="text-[10px] capitalize text-neutral-500">{item.status}</span>
              </div>
              <p className="mt-1 text-[10px] text-neutral-500">Expires {new Date(item.expiresAtMs).toLocaleDateString()}</p>
              {item.status === "invited" ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => void openReview(item.id, true)} className={primary}>Accept & review</button>
                  <button type="button" disabled={busy} onClick={() => void decline(item.id)} className={secondary}>Decline</button>
                </div>
              ) : (
                <button type="button" disabled={busy} onClick={() => void openReview(item.id)} className={primary + " mt-3"}>Continue review</button>
              )}
            </article>
          ))}
        </div>
      )}
      {artifact && activeId && (
        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.9fr)]">
          <article className="min-w-0 rounded-lg border border-neutral-200 bg-white p-3 dark:border-white/10 dark:bg-[#101511]">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-neutral-500">Shared artifact · {artifact.kind}</p>
            <h4 className="mt-1 text-sm font-semibold text-[#172D29] dark:text-white">{artifact.title}</h4>
            <p className="mt-2 text-xs leading-5 text-neutral-600 dark:text-neutral-400">{artifact.summary}</p>
            <pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap rounded-lg bg-neutral-50 p-3 text-[11px] leading-5 text-neutral-700 dark:bg-black/20 dark:text-neutral-300">{artifact.content}</pre>
            <button type="button" onClick={() => { setActiveId(""); setArtifact(null); }} className={secondary + " mt-3"}>Close artifact</button>
          </article>
          <form onSubmit={submit} className="rounded-lg border border-neutral-200 bg-white p-3 dark:border-white/10 dark:bg-[#101511]">
            <h4 className="text-sm font-semibold text-[#172D29] dark:text-white">Submit your independent assessment</h4>
            <label className="mt-3 block text-xs font-medium text-neutral-700 dark:text-neutral-300">Decision
              <select value={decision} onChange={(e) => setDecision(e.target.value as typeof decision)} className={field}>
                <option value="changes_requested">Changes requested</option><option value="accepted">Accept this version</option>
              </select>
            </label>
            <label className="mt-3 block text-xs font-medium text-neutral-700 dark:text-neutral-300">Summary
              <textarea required minLength={5} maxLength={1600} value={summary} onChange={(e) => setSummary(e.target.value)} className={field} rows={3} />
            </label>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">Criterion
                <input required maxLength={100} value={criterion} onChange={(e) => setCriterion(e.target.value)} className={field} />
              </label>
              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300">Result
                <select value={result} onChange={(e) => setResult(e.target.value as typeof result)} className={field}>
                  <option value="needs_work">Needs work</option><option value="pass">Pass</option><option value="not_applicable">Not applicable</option>
                </select>
              </label>
            </div>
            <label className="mt-3 block text-xs font-medium text-neutral-700 dark:text-neutral-300">Notes
              <textarea maxLength={400} value={notes} onChange={(e) => setNotes(e.target.value)} className={field} rows={2} />
            </label>
            <label className="mt-3 block text-xs font-medium text-neutral-700 dark:text-neutral-300">Unsupported claims (comma-separated)
              <input value={unsupportedClaims} onChange={(e) => setUnsupportedClaims(e.target.value)} className={field} />
            </label>
            <button type="submit" disabled={busy || !summary.trim() || !criterion.trim()} className={primary + " mt-4"}>{busy ? "Submitting…" : "Submit independent review"}</button>
          </form>
        </div>
      )}
    </section>
  );
};
