import React, { useEffect, useState } from "react";
import { BrainCircuit, Send, ShieldCheck, Sparkles, Plus, Trash2 } from "lucide-react";
import { useQuizare } from "../../services/QuizareContext";
import {
  createCoachConversation, deleteCoachConversation, fetchCoachConversation, fetchCoachConversations,
  sendCoachConversationMessage, type CoachContextConsent, type CoachConversation,
  type CoachConversationSummary, type CoachMode,
} from "../../services/upshiftApi";
import { WorkforcePanel } from "./WorkforcePanel";

const MODES: Array<{ id: CoachMode; label: string; description: string }> = [
  { id: "ask", label: "Ask", description: "Understand a question or decision." },
  { id: "plan", label: "Plan", description: "Shape a realistic next step." },
  { id: "learn", label: "Learn", description: "Understand and practise a concept." },
  { id: "review", label: "Review", description: "Critically examine work and evidence." },
];
const initialContext: CoachContextConsent = { advancement: false, learning: false, build: false };
const toSummary = (conversation: CoachConversation): CoachConversationSummary => ({
  id: conversation.id, title: conversation.title, createdAtMs: conversation.createdAtMs,
  updatedAtMs: conversation.updatedAtMs, lastMode: conversation.lastMode,
});

export const CoachView: React.FC = () => {
  const { currentUser, setAuthModalOpen } = useQuizare();
  const [mode, setMode] = useState<CoachMode>("ask");
  const [message, setMessage] = useState("");
  const [context, setContext] = useState<CoachContextConsent>(initialContext);
  const [conversation, setConversation] = useState<CoachConversation | null>(null);
  const [conversationId, setConversationId] = useState("");
  const [conversations, setConversations] = useState<CoachConversationSummary[]>([]);
  const [busy, setBusy] = useState(false);
  const [loadingConversations, setLoadingConversations] = useState(false);
  const [error, setError] = useState("");
  const currentUserId = currentUser?.uid;
  const conversationFull = (conversation?.messages.length ?? 0) >= 40;

  useEffect(() => {
    let cancelled = false;
    setConversation(null);
    setConversationId("");
    setConversations([]);
    if (!currentUserId) {
      setConversations([]);
      setConversation(null);
      setConversationId("");
      return () => { cancelled = true; };
    }
    setLoadingConversations(true);
    void (async () => {
      const items = await fetchCoachConversations();
      if (cancelled) return;
      setConversations(items);
      if (items[0]) {
        const latest = await fetchCoachConversation(items[0].id);
        if (cancelled) return;
        setConversation(latest);
        setConversationId(latest.id);
        setMode(latest.lastMode);
      } else {
        setConversation(null);
        setConversationId("");
      }
    })().catch((cause: unknown) => {
      if (!cancelled) setError(cause instanceof Error ? cause.message : "Coach history could not be loaded.");
    }).finally(() => {
      if (!cancelled) setLoadingConversations(false);
    });
    return () => { cancelled = true; };
  }, [currentUserId]);

  const selectConversation = async (id: string) => {
    if (!id || busy) return;
    setLoadingConversations(true);
    setError("");
    try {
      const selected = await fetchCoachConversation(id);
      setConversation(selected);
      setConversationId(selected.id);
      setMode(selected.lastMode);
      setContext(initialContext);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "This conversation could not be opened.");
    } finally { setLoadingConversations(false); }
  };

  const startNewConversation = async () => {
    if (busy || loadingConversations) return;
    setLoadingConversations(true);
    setError("");
    try {
      const created = await createCoachConversation();
      setConversation(created);
      setConversationId(created.id);
      setConversations((items) => [toSummary(created), ...items.filter((item) => item.id !== created.id)]);
      setMode("ask");
      setContext(initialContext);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "A new conversation could not be started.");
    } finally { setLoadingConversations(false); }
  };

  const removeConversation = async () => {
    if (!conversation || busy || loadingConversations) return;
    setLoadingConversations(true);
    setError("");
    try {
      await deleteCoachConversation(conversation.id);
      const remaining = conversations.filter((item) => item.id !== conversation.id);
      setConversations(remaining);
      if (remaining[0]) {
        const selected = await fetchCoachConversation(remaining[0].id);
        setConversation(selected);
        setConversationId(selected.id);
        setMode(selected.lastMode);
      } else {
        setConversation(null);
        setConversationId("");
        setMode("ask");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "This conversation could not be deleted.");
    } finally { setLoadingConversations(false); }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const prompt = message.trim();
    if (!prompt || busy || !currentUser || conversationFull) return;
    setBusy(true);
    setError("");
    const selectedContext = { ...context };
    setContext(initialContext);
    try {
      let active = conversation;
      if (!active) {
        active = await createCoachConversation();
        setConversation(active);
        setConversationId(active.id);
        setConversations((items) => [toSummary(active!), ...items.filter((item) => item.id !== active!.id)]);
      }
      const result = await sendCoachConversationMessage(active.id, mode, prompt, selectedContext);
      setConversation(result.conversation);
      setConversationId(result.conversation.id);
      setConversations((items) => [toSummary(result.conversation), ...items.filter((item) => item.id !== result.conversation.id)]
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs).slice(0, 50));
      setMessage("");
    } catch (cause) {
      setMessage(prompt);
      setError(cause instanceof Error ? cause.message : "Coach could not complete this response.");
    } finally { setBusy(false); }
  };

  const toggleContext = (key: keyof CoachContextConsent, checked: boolean) =>
    setContext((value) => ({ ...value, [key]: checked }));

  return (
    <main className="mx-auto w-full max-w-[1040px] px-4 py-7 sm:px-6 sm:py-9">
      <header className="max-w-3xl">
        <p className="type-eyebrow text-[#9A672F] dark:text-[#F3B76B]">UPSHIFT · PERSONAL COACH</p>
        <h1 className="mt-3 type-page-title text-[#172D29] dark:text-white">A thinking partner for your next move.</h1>
        <p className="mt-3 text-sm leading-6 text-neutral-600 dark:text-neutral-400">Ask questions, shape plans, learn what you need and review your work. Coach only receives workspace areas you explicitly select for each message.</p>
      </header>
      {!currentUser ? (
        <section className="mt-7 rounded-2xl border border-neutral-200 bg-white p-6 dark:border-white/10 dark:bg-[#111713]">
          <ShieldCheck className="h-5 w-5 text-[#9A672F] dark:text-[#F3B76B]" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-[#172D29] dark:text-white">Sign in to use your Personal Coach.</h2>
          <p className="mt-2 text-sm leading-6 text-neutral-600 dark:text-neutral-400">Your workspace context is private and is never shared with Coach unless you select it.</p>
          <button type="button" onClick={() => setAuthModalOpen(true)} className="mt-5 min-h-11 rounded-xl bg-[#172D29] px-4 py-2.5 text-sm font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]">Sign in</button>
        </section>
      ) : (
        <div className="mt-7 grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
          <section className="min-w-0 rounded-2xl border border-neutral-200 bg-white dark:border-white/10 dark:bg-[#111713]">
            <div className="border-b border-neutral-200 p-4 dark:border-white/10 sm:p-5">
              <div className="flex items-center gap-2"><BrainCircuit className="h-5 w-5 text-[#9A672F] dark:text-[#F3B76B]" aria-hidden="true" /><h2 className="text-sm font-semibold text-[#172D29] dark:text-white">Your conversation</h2></div>
              <div className="mt-4 flex flex-wrap gap-2">
                <label className="sr-only" htmlFor="coach-conversation-select">Saved Coach conversations</label>
                <select id="coach-conversation-select" value={conversationId} disabled={loadingConversations || busy}
                  onChange={(event) => void selectConversation(event.target.value)}
                  className="min-h-10 min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-3 text-xs text-neutral-800 dark:border-white/15 dark:bg-[#0C120F] dark:text-white">
                  <option value="">{conversations.length ? "Select a conversation" : "No saved conversations yet"}</option>
                  {conversations.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
                </select>
                <button type="button" onClick={() => void startNewConversation()} disabled={loadingConversations || busy}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-neutral-300 px-3 text-xs font-semibold text-neutral-700 disabled:opacity-50 dark:border-white/15 dark:text-neutral-200"><Plus className="h-3.5 w-3.5" aria-hidden="true" /> New</button>
                {conversation && <button type="button" onClick={() => void removeConversation()} disabled={loadingConversations || busy}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-neutral-300 px-3 text-xs font-semibold text-neutral-600 disabled:opacity-50 dark:border-white/15 dark:text-neutral-300"><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> Delete</button>}
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Coach mode">
                {MODES.map((item) => <button key={item.id} type="button" aria-pressed={mode === item.id} onClick={() => setMode(item.id)}
                  className={`min-h-[68px] rounded-xl border px-3 py-2 text-left transition-colors ${mode === item.id ? "border-[#9A672F] bg-[#F3B76B]/15 text-[#172D29] dark:border-[#F3B76B] dark:text-white" : "border-neutral-200 text-neutral-600 hover:border-neutral-400 dark:border-white/10 dark:text-neutral-300"}`}>
                  <span className="block text-xs font-semibold">{item.label}</span><span className="mt-1 block text-[10px] leading-4 opacity-75">{item.description}</span>
                </button>)}
              </div>
            </div>
            <div className="min-h-[300px] space-y-4 p-4 sm:p-5" aria-live="polite">
              {!conversation?.messages.length ? <div className="flex min-h-[260px] flex-col items-center justify-center text-center">
                <Sparkles className="h-6 w-6 text-[#9A672F] dark:text-[#F3B76B]" aria-hidden="true" />
                <p className="mt-3 text-sm font-semibold text-[#172D29] dark:text-white">What would you like to work through?</p>
                <p className="mt-1 max-w-sm text-xs leading-5 text-neutral-500">Choose a mode, decide what context to share and ask your first question. Your conversation will be saved to your account.</p>
              </div> : conversation.messages.map((item) => <article key={item.id} className={`max-w-[92%] rounded-xl px-4 py-3 ${item.role === "user" ? "ml-auto bg-[#172D29] text-white dark:bg-[#243E37]" : "mr-auto border border-neutral-200 bg-neutral-50 text-neutral-800 dark:border-white/10 dark:bg-white/5 dark:text-neutral-100"}`}>
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wide opacity-65">{item.role === "user" ? "You" : `Coach · ${item.mode}`}</p>
                <p className="whitespace-pre-wrap text-sm leading-6">{item.content}</p>
              </article>)}
              {loadingConversations && <p className="text-xs text-neutral-500" role="status">Loading conversation…</p>}
              {busy && <p className="text-xs text-neutral-500" role="status">Coach is thinking…</p>}
            </div>
            <form onSubmit={submit} className="border-t border-neutral-200 p-4 dark:border-white/10 sm:p-5">
              {error && <p role="alert" className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">{error}</p>}
              <label htmlFor="coach-message" className="mb-2 block text-xs font-semibold text-neutral-700 dark:text-neutral-200">Your question or task</label>
              <textarea id="coach-message" value={message} onChange={(event) => setMessage(event.target.value)} maxLength={4000} rows={4} placeholder="Tell Coach what you are thinking about…"
                className="w-full resize-y rounded-xl border border-neutral-300 bg-white p-3 text-sm leading-6 text-neutral-900 outline-none focus:border-[#9A672F] focus:ring-2 focus:ring-[#9A672F]/15 dark:border-white/15 dark:bg-[#0C120F] dark:text-white" disabled={busy || loadingConversations} />
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <p className="text-[10px] text-neutral-500">{conversationFull ? "This conversation is full · Start a new conversation" : `${message.length}/4,000 characters · No actions are executed`}</p>
                <button type="submit" disabled={busy || loadingConversations || conversationFull || !message.trim()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#172D29] px-4 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45 dark:bg-[#F3B76B] dark:text-[#172D29]"><Send className="h-3.5 w-3.5" aria-hidden="true" /> Send to Coach</button>
              </div>
            </form>
          </section>
          <aside className="h-fit rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713]">
            <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-[#9A672F] dark:text-[#F3B76B]" aria-hidden="true" /><h2 className="text-sm font-semibold text-[#172D29] dark:text-white">Context permissions</h2></div>
            <p className="mt-2 text-xs leading-5 text-neutral-500">All options are off by default. Your choices apply to the next message only and can be changed at any time.</p>
            <div className="mt-4 space-y-3">
              <label className="flex items-start gap-2.5 text-xs leading-5 text-neutral-700 dark:text-neutral-200"><input type="checkbox" checked={context.advancement} onChange={(event) => toggleContext("advancement", event.target.checked)} className="mt-1 accent-[#9A672F]" /><span><strong className="block">Advancement</strong>Professional profile, active goal and approved plan</span></label>
              <label className="flex items-start gap-2.5 text-xs leading-5 text-neutral-700 dark:text-neutral-200"><input type="checkbox" checked={context.learning} onChange={(event) => toggleContext("learning", event.target.checked)} className="mt-1 accent-[#9A672F]" /><span><strong className="block">Learning</strong>Lesson titles, objectives and completion progress</span></label>
              <label className="flex items-start gap-2.5 text-xs leading-5 text-neutral-700 dark:text-neutral-200"><input type="checkbox" checked={context.build} onChange={(event) => toggleContext("build", event.target.checked)} className="mt-1 accent-[#9A672F]" /><span><strong className="block">Build</strong>Your opportunity briefs and current status</span></label>
            </div>
            <div className="mt-5 rounded-xl bg-neutral-50 p-3 dark:bg-white/5"><p className="text-[11px] font-semibold text-neutral-700 dark:text-neutral-200">Privacy and control</p>
              <ul className="mt-2 space-y-1.5 text-[10px] leading-4 text-neutral-500"><li>• No workspace context is shared unless selected.</li><li>• Context is read from your own authorised records.</li><li>• Coach cannot write to your workspace.</li><li>• Conversations are saved privately and can be deleted here.</li></ul>
            </div>
          </aside>
          <div className="lg:col-span-2"><WorkforcePanel /></div>
        </div>
      )}
    </main>
  );
};
