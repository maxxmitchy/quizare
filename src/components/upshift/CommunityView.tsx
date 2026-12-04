import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Flag, MessageCircle, ShieldCheck, Users } from "lucide-react";
import { auth } from "../../services/firebase";
import { useQuizare } from "../../services/QuizareContext";
import {
  createCommunityComment, createCommunityPost, fetchCommunityComments, fetchCommunityFeed,
  fetchCommunityModerationQueue, fetchMyCommunityPosts, moderateCommunityItem,
  reportCommunityItem, resolveCommunityReport, withdrawCommunityComment, withdrawCommunityPost,
  type CommunityComment, type CommunityModerationQueue, type CommunityPost,
  type CommunityReportReason, type CommunityTargetType,
} from "../../services/upshiftApi";

const REPORT_REASONS: CommunityReportReason[] = ["spam", "harassment", "misinformation", "privacy", "other"];

export const CommunityView: React.FC = () => {
  const { currentUser, setAuthModalOpen } = useQuizare();
  const [feed, setFeed] = useState<CommunityPost[]>([]);
  const [mine, setMine] = useState<CommunityPost[]>([]);
  const [comments, setComments] = useState<Record<string, CommunityComment[]>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [openComments, setOpenComments] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [visibility, setVisibility] = useState<"members" | "private">("members");
  const [tags, setTags] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [moderator, setModerator] = useState(false);
  const [queue, setQueue] = useState<CommunityModerationQueue | null>(null);
  const [reportTarget, setReportTarget] = useState<{ type: CommunityTargetType; id: string } | null>(null);
  const [reportReason, setReportReason] = useState<CommunityReportReason>("other");
  const [reportDetails, setReportDetails] = useState("");

  const refresh = useCallback(async () => {
    const [publicPosts, ownPosts] = await Promise.all([fetchCommunityFeed(), fetchMyCommunityPosts()]);
    setFeed(publicPosts);
    setMine(ownPosts);
  }, []);

  useEffect(() => {
    let active = true;
    if (!currentUser) { setLoading(false); return () => { active = false; }; }
    void (async () => {
      try {
        const [publicPosts, ownPosts, token] = await Promise.all([
          fetchCommunityFeed(), fetchMyCommunityPosts(), auth.currentUser?.getIdTokenResult(),
        ]);
        if (!active) return;
        setFeed(publicPosts);
        setMine(ownPosts);
        const roles = token?.claims.roles;
        const isModerator = token?.claims.admin === true || (Array.isArray(roles) && (roles.includes("MODERATOR") || roles.includes("ADMIN")));
        setModerator(isModerator);
        if (isModerator) setQueue(await fetchCommunityModerationQueue());
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Community could not be loaded.");
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [currentUser]);

  const posts = useMemo(() => {
    const byId = new Map<string, CommunityPost>();
    feed.forEach((post) => byId.set(post.id, post));
    mine.forEach((post) => byId.set(post.id, post));
    return [...byId.values()].sort((a, b) => b.createdAtMs - a.createdAtMs);
  }, [feed, mine]);

  const createPost = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true); setError(""); setNotice("");
    try {
      const post = await createCommunityPost({
        title, body, visibility,
        tags: tags.split(",").map((tag) => tag.trim().toLowerCase()).filter(Boolean),
      });
      setMine((values) => [post, ...values.filter((item) => item.id !== post.id)]);
      setTitle(""); setBody(""); setTags("");
      setNotice(post.status === "draft" ? "Private draft saved. Only you can see it." : "Discussion submitted for moderator review. It will appear in the member feed after approval.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The discussion could not be saved."); }
    finally { setBusy(false); }
  };

  const toggleComments = async (postId: string) => {
    if (openComments.includes(postId)) { setOpenComments((values) => values.filter((id) => id !== postId)); return; }
    setOpenComments((values) => [...values, postId]);
    if (!comments[postId]) {
      try { const loaded = await fetchCommunityComments(postId); setComments((values) => ({ ...values, [postId]: loaded })); }
      catch (cause) { setError(cause instanceof Error ? cause.message : "Comments could not be loaded."); }
    }
  };

  const submitComment = async (postId: string) => {
    const text = (commentDrafts[postId] ?? "").trim();
    if (!text) return;
    setBusy(true); setError("");
    try {
      const comment = await createCommunityComment(postId, text);
      setComments((values) => ({ ...values, [postId]: [...(values[postId] ?? []), { ...comment, isOwn: true }] }));
      setCommentDrafts((values) => ({ ...values, [postId]: "" }));
      setNotice("Reply submitted for moderator review.");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Your reply could not be submitted."); }
    finally { setBusy(false); }
  };

  const submitReport = async () => {
    if (!reportTarget) return;
    setBusy(true); setError("");
    try {
      await reportCommunityItem({ targetType: reportTarget.type, targetId: reportTarget.id, reason: reportReason, details: reportDetails });
      setNotice("Report sent to the moderation team.");
      setReportTarget(null); setReportDetails(""); setReportReason("other");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The report could not be submitted."); }
    finally { setBusy(false); }
  };

  const refreshModeration = async () => {
    if (moderator) setQueue(await fetchCommunityModerationQueue());
  };
  const moderate = async (type: CommunityTargetType, id: string, action: "approve" | "hide" | "restore") => {
    const reason = action === "approve" ? "Content reviewed and suitable for the member community." : "Content reviewed and action recorded by a moderator.";
    setBusy(true); setError("");
    try { await moderateCommunityItem(type, id, action, reason); await refresh(); await refreshModeration(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Moderation action failed."); }
    finally { setBusy(false); }
  };
  const resolveReport = async (id: string, decision: "dismiss" | "action_taken") => {
    setBusy(true); setError("");
    try { await resolveCommunityReport(id, decision, decision === "dismiss" ? "Reviewed; no further action required." : "Reviewed; the relevant content action has been taken."); await refreshModeration(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The report could not be resolved."); }
    finally { setBusy(false); }
  };
  const withdrawComment = async (postId: string, commentId: string) => {
    setBusy(true); setError("");
    try {
      const comment = await withdrawCommunityComment(commentId);
      setComments((values) => ({ ...values, [postId]: (values[postId] ?? []).map((item) => item.id === commentId ? { ...comment, isOwn: true } : item) }));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The reply could not be withdrawn."); }
    finally { setBusy(false); }
  };
  const withdraw = async (id: string) => {
    setBusy(true); setError("");
    try {
      const post = await withdrawCommunityPost(id);
      setMine((values) => values.map((item) => item.id === id ? post : item));
      setFeed((values) => values.filter((item) => item.id !== id));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The discussion could not be withdrawn."); }
    finally { setBusy(false); }
  };

  if (!currentUser) return (
    <main className="mx-auto max-w-3xl px-4 py-12">
      <section className="rounded-2xl border border-neutral-200 bg-white p-6 dark:border-white/10 dark:bg-[#111713]">
        <Users className="h-6 w-6 text-[#9A672F]" />
        <h1 className="mt-3 text-xl font-semibold text-[#172D29] dark:text-white">Community and collaboration</h1>
        <p className="mt-2 text-sm leading-6 text-neutral-600 dark:text-neutral-400">Join professional discussions, share practical lessons and learn from other members. Member discussions are moderated before publication.</p>
        <button type="button" onClick={() => setAuthModalOpen(true)} className="mt-5 rounded-xl bg-[#172D29] px-4 py-3 text-xs font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Sign in to join</button>
      </section>
    </main>
  );

  return (
    <main className="mx-auto w-full max-w-[1100px] px-4 py-7 sm:px-6 sm:py-9">
      <header className="max-w-3xl">
        <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#9A672F] dark:text-[#F3B76B]">UPSHIFT · COMMUNITY</p>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-[#172D29] dark:text-white">Learn with other professionals.</h1>
        <p className="mt-2 text-sm leading-6 text-neutral-600 dark:text-neutral-400">Share practical experiences, ask thoughtful questions and collaborate. Member posts and replies pass through moderation before appearing publicly in the community.</p>
      </header>

      {error && <p role="alert" className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">{error}</p>}
      {notice && <p role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">{notice}</p>}

      <div className="mt-7 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <section className="space-y-4">
          {loading ? <p className="text-sm text-neutral-500">Loading discussions…</p> : posts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-neutral-300 p-7 text-center dark:border-white/15"><MessageCircle className="mx-auto h-6 w-6 text-neutral-400" /><p className="mt-3 text-sm font-semibold text-[#172D29] dark:text-white">No discussions yet</p><p className="mt-1 text-xs text-neutral-500">Start a useful conversation with the community.</p></div>
          ) : posts.map((post) => (
            <article key={post.id} className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713] sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><h2 className="text-sm font-semibold text-[#172D29] dark:text-white">{post.title}</h2><p className="mt-1 text-[10px] text-neutral-500">{post.authorDisplayName} · @{post.authorHandle} · {new Date(post.createdAtMs).toLocaleDateString()}</p></div>
                {post.status !== "published" && <span className="rounded-full bg-neutral-100 px-2 py-1 text-[9px] font-semibold capitalize text-neutral-600 dark:bg-white/10 dark:text-neutral-300">{post.status.replaceAll("_", " ")}</span>}
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-6 text-neutral-700 dark:text-neutral-300">{post.body}</p>
              {post.tags.length > 0 && <div className="mt-3 flex flex-wrap gap-1.5">{post.tags.map((tag) => <span key={tag} className="rounded-full bg-[#F3B76B]/15 px-2 py-1 text-[9px] text-[#805322] dark:text-[#F3B76B]">#{tag}</span>)}</div>}
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-neutral-100 pt-3 dark:border-white/10">
                {post.status === "published" && <button type="button" onClick={() => void toggleComments(post.id)} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-neutral-200 px-3 text-[10px] font-semibold text-neutral-600 dark:border-white/10 dark:text-neutral-300"><MessageCircle className="h-3.5 w-3.5" /> {openComments.includes(post.id) ? "Hide replies" : "View replies"}</button>}
                {post.status === "published" && post.ownerUid !== currentUser.uid && <button type="button" onClick={() => setReportTarget({ type: "post", id: post.id })} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-neutral-200 px-3 text-[10px] font-semibold text-neutral-600 dark:border-white/10 dark:text-neutral-300"><Flag className="h-3.5 w-3.5" /> Report</button>}
                {post.ownerUid === currentUser.uid && post.status !== "withdrawn" && post.status !== "hidden" && <button type="button" disabled={busy} onClick={() => void withdraw(post.id)} className="min-h-9 rounded-lg border border-neutral-200 px-3 text-[10px] font-semibold text-neutral-600 dark:border-white/10 dark:text-neutral-300">Withdraw</button>}
              </div>
              {reportTarget?.type === "post" && reportTarget.id === post.id && <div className="mt-3 rounded-xl bg-neutral-50 p-3 dark:bg-white/5">
                <label className="block text-[10px] font-semibold text-neutral-700 dark:text-neutral-200">Reason<select value={reportReason} onChange={(event) => setReportReason(event.target.value as CommunityReportReason)} className="mt-1 w-full rounded-lg border border-neutral-300 bg-white p-2 text-xs dark:border-white/10 dark:bg-[#0C120F]">{REPORT_REASONS.map((reason) => <option key={reason} value={reason}>{reason}</option>)}</select></label>
                <textarea value={reportDetails} onChange={(event) => setReportDetails(event.target.value)} maxLength={500} rows={2} placeholder="Describe your concern…" className="mt-2 w-full rounded-lg border border-neutral-300 bg-white p-2 text-xs dark:border-white/10 dark:bg-[#0C120F]" />
                <div className="mt-2 flex gap-2"><button type="button" disabled={busy} onClick={() => void submitReport()} className="rounded-lg bg-[#172D29] px-3 py-2 text-[10px] font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Send report</button><button type="button" onClick={() => setReportTarget(null)} className="rounded-lg border border-neutral-300 px-3 py-2 text-[10px]">Cancel</button></div>
              </div>}
              {openComments.includes(post.id) && <div className="mt-4 space-y-3 border-t border-neutral-100 pt-3 dark:border-white/10">
                {(comments[post.id] ?? []).map((comment) => <div key={comment.id} className="rounded-lg bg-neutral-50 p-3 dark:bg-white/5"><p className="text-[10px] font-semibold text-neutral-700 dark:text-neutral-200">{comment.authorDisplayName} · @{comment.authorHandle} <span className="font-normal text-neutral-500">· {comment.status.replaceAll("_", " ")}</span></p><p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-neutral-600 dark:text-neutral-300">{comment.status === "withdrawn" ? "This reply was withdrawn by its author." : comment.body}</p>{comment.isOwn && comment.status !== "withdrawn" && comment.status !== "hidden" && <button type="button" disabled={busy} onClick={() => void withdrawComment(post.id, comment.id)} className="mt-2 text-[9px] font-semibold text-neutral-500 underline">Withdraw reply</button>}{!comment.isOwn && comment.status === "published" && <button type="button" onClick={() => setReportTarget({ type: "comment", id: comment.id })} className="mt-2 text-[9px] font-semibold text-neutral-500 underline">Report reply</button>}{reportTarget?.type === "comment" && reportTarget.id === comment.id && <div className="mt-2 rounded-lg bg-white p-2 dark:bg-[#0C120F]"><label className="block text-[10px] font-semibold">Reason<select value={reportReason} onChange={(event) => setReportReason(event.target.value as CommunityReportReason)} className="mt-1 w-full rounded border border-neutral-300 p-2 text-xs dark:border-white/10 dark:bg-[#111713]">{REPORT_REASONS.map((reason) => <option key={reason} value={reason}>{reason}</option>)}</select></label><textarea value={reportDetails} onChange={(event) => setReportDetails(event.target.value)} maxLength={500} rows={2} placeholder="Describe your concern…" className="mt-2 w-full rounded border border-neutral-300 p-2 text-xs dark:border-white/10 dark:bg-[#111713]" /><div className="mt-2 flex gap-2"><button type="button" disabled={busy} onClick={() => void submitReport()} className="rounded bg-[#172D29] px-3 py-2 text-[10px] font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Send report</button><button type="button" onClick={() => setReportTarget(null)} className="rounded border border-neutral-300 px-3 py-2 text-[10px]">Cancel</button></div></div>}</div>)}
                <div className="flex flex-col gap-2 sm:flex-row"><textarea value={commentDrafts[post.id] ?? ""} onChange={(event) => setCommentDrafts((values) => ({ ...values, [post.id]: event.target.value }))} rows={2} maxLength={2000} placeholder="Add a thoughtful reply…" className="min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white p-2 text-xs dark:border-white/10 dark:bg-[#0C120F]" /><button type="button" disabled={busy || !(commentDrafts[post.id] ?? "").trim()} onClick={() => void submitComment(post.id)} className="min-h-10 rounded-lg bg-[#172D29] px-3 text-[10px] font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Reply</button></div>
              </div>}
            </article>
          ))}
        </section>

        <aside className="space-y-5">
          <section className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713]">
            <h2 className="text-sm font-semibold text-[#172D29] dark:text-white">Start a discussion</h2>
            <form onSubmit={createPost} className="mt-3 space-y-3">
              <label className="block text-[10px] font-semibold text-neutral-700 dark:text-neutral-200">Title<input value={title} onChange={(event) => setTitle(event.target.value)} minLength={8} maxLength={120} required className="mt-1 w-full rounded-lg border border-neutral-300 bg-white p-2 text-xs dark:border-white/10 dark:bg-[#0C120F]" /></label>
              <label className="block text-[10px] font-semibold text-neutral-700 dark:text-neutral-200">Your discussion<textarea value={body} onChange={(event) => setBody(event.target.value)} minLength={20} maxLength={5000} rows={5} required className="mt-1 w-full rounded-lg border border-neutral-300 bg-white p-2 text-xs leading-5 dark:border-white/10 dark:bg-[#0C120F]" /></label>
              <label className="block text-[10px] font-semibold text-neutral-700 dark:text-neutral-200">Tags <span className="font-normal text-neutral-500">(comma-separated)</span><input value={tags} onChange={(event) => setTags(event.target.value)} placeholder="learning, pharmacy" className="mt-1 w-full rounded-lg border border-neutral-300 bg-white p-2 text-xs dark:border-white/10 dark:bg-[#0C120F]" /></label>
              <label className="block text-[10px] font-semibold text-neutral-700 dark:text-neutral-200">Visibility<select value={visibility} onChange={(event) => setVisibility(event.target.value as "members" | "private")} className="mt-1 w-full rounded-lg border border-neutral-300 bg-white p-2 text-xs dark:border-white/10 dark:bg-[#0C120F]"><option value="members">Community members (moderated)</option><option value="private">Private draft (only me)</option></select></label>
              <button type="submit" disabled={busy || title.trim().length < 8 || body.trim().length < 20} className="min-h-10 w-full rounded-lg bg-[#172D29] px-3 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]">{busy ? "Saving…" : "Save discussion"}</button>
            </form>
            <p className="mt-3 text-[10px] leading-4 text-neutral-500">Member-visible discussions are held for moderator review before appearing in the feed. Private drafts remain visible only to you.</p>
          </section>
          {moderator && queue && <section className="rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713]">
            <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-[#9A672F]" /><h2 className="text-sm font-semibold text-[#172D29] dark:text-white">Moderation queue</h2></div>
            <p className="mt-1 text-[10px] text-neutral-500">{queue.posts.length} posts · {queue.comments.length} replies · {queue.reports.length} reports</p>
            <div className="mt-3 space-y-3">
              {queue.posts.map((post) => <div key={post.id} className="rounded-lg border border-neutral-200 p-3 dark:border-white/10"><p className="text-xs font-semibold">{post.title}</p><p className="mt-1 line-clamp-3 text-[10px] text-neutral-500">{post.body}</p><p className="mt-1 text-[9px] capitalize text-neutral-500">{post.status.replaceAll("_", " ")}</p><div className="mt-2 flex gap-2">{post.status === "hidden" ? <button type="button" disabled={busy} onClick={() => void moderate("post", post.id, "restore")} className="rounded-md border border-neutral-300 px-2 py-1.5 text-[9px]">Restore</button> : <><button type="button" disabled={busy} onClick={() => void moderate("post", post.id, "approve")} className="rounded-md bg-[#172D29] px-2 py-1.5 text-[9px] font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Approve</button><button type="button" disabled={busy} onClick={() => void moderate("post", post.id, "hide")} className="rounded-md border border-neutral-300 px-2 py-1.5 text-[9px]">Hide</button></>}</div></div>)}
              {queue.comments.map((comment) => <div key={comment.id} className="rounded-lg border border-neutral-200 p-3 dark:border-white/10"><p className="text-xs">{comment.body}</p><p className="mt-1 text-[9px] capitalize text-neutral-500">{comment.status.replaceAll("_", " ")}</p><div className="mt-2 flex gap-2">{comment.status === "hidden" ? <button type="button" disabled={busy} onClick={() => void moderate("comment", comment.id, "restore")} className="rounded-md border border-neutral-300 px-2 py-1.5 text-[9px]">Restore reply</button> : <><button type="button" disabled={busy} onClick={() => void moderate("comment", comment.id, "approve")} className="rounded-md bg-[#172D29] px-2 py-1.5 text-[9px] font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Approve reply</button><button type="button" disabled={busy} onClick={() => void moderate("comment", comment.id, "hide")} className="rounded-md border border-neutral-300 px-2 py-1.5 text-[9px]">Hide</button></>}</div></div>)}
              {queue.reports.map((report) => <div key={report.id} className="rounded-lg border border-neutral-200 p-3 dark:border-white/10"><p className="text-[10px] font-semibold capitalize">{report.reason} report · {report.targetType}</p><p className="mt-1 text-[10px] text-neutral-500">{report.details}</p><div className="mt-2 flex gap-2"><button type="button" disabled={busy} onClick={() => void resolveReport(report.id, "dismiss")} className="rounded-md border border-neutral-300 px-2 py-1.5 text-[9px]">Dismiss</button><button type="button" disabled={busy} onClick={() => void resolveReport(report.id, "action_taken")} className="rounded-md bg-[#172D29] px-2 py-1.5 text-[9px] font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Mark action taken</button></div></div>)}
            </div>
          </section>}
        </aside>
      </div>
    </main>
  );
};
