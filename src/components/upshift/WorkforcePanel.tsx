import React, { useEffect, useState } from "react";
import { Bot, Check, ClipboardList, X } from "lucide-react";
import {
  createAIWorkItem, decideAIWorkItem, fetchAIWorkItems,
  type AIWorkItem, type AIWorkerType, type CoachContextConsent,
} from "../../services/upshiftApi";

const TYPES: Array<{ id: AIWorkerType; label: string; description: string }> = [
  { id: "research", label: "Research", description: "Analyse supplied information and identify evidence gaps." },
  { id: "creation", label: "Creation", description: "Draft a brief, proposal, outline or work product." },
  { id: "review", label: "Review", description: "Assess a sample against your criteria." },
];
const emptyContext: CoachContextConsent = { advancement: false, learning: false, build: false };

export const WorkforcePanel: React.FC = () => {
  const [type, setType] = useState<AIWorkerType>("research");
  const [objective, setObjective] = useState("");
  const [sourceMaterial, setSourceMaterial] = useState("");
  const [context, setContext] = useState<CoachContextConsent>(emptyContext);
  const [items, setItems] = useState<AIWorkItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchAIWorkItems().then((values) => { if (active) setItems(values); })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : "Work history could not be loaded."); })
      .finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || objective.trim().length < 10) return;
    setBusy(true); setError("");
    const selectedContext = { ...context };
    setContext(emptyContext);
    try {
      const item = await createAIWorkItem({ type, objective: objective.trim(), sourceMaterial: sourceMaterial.trim(), context: selectedContext }, crypto.randomUUID());
      setItems((values) => [item, ...values.filter((value) => value.id !== item.id)]);
      setObjective(""); setSourceMaterial("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The worker could not complete this task."); }
    finally { setBusy(false); }
  };

  const decide = async (id: string, decision: "approve" | "dismiss") => {
    setBusy(true); setError("");
    try {
      const updated = await decideAIWorkItem(id, decision);
      setItems((values) => values.map((item) => item.id === id ? updated : item));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The decision could not be saved."); }
    finally { setBusy(false); }
  };

  return (
    <section className="mt-6 rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[#111713] sm:p-5">
      <div className="flex items-center gap-2"><Bot className="h-5 w-5 text-[#9A672F] dark:text-[#F3B76B]" aria-hidden="true" /><div><h2 className="text-sm font-semibold text-[#172D29] dark:text-white">AI Workforce</h2><p className="text-[10px] text-neutral-500">Bounded tasks · Owner-scoped outputs · Approval before acceptance</p></div></div>
      <div className="mt-4 grid gap-2 sm:grid-cols-3" role="group" aria-label="AI worker type">
        {TYPES.map((item) => <button key={item.id} type="button" aria-pressed={type === item.id} onClick={() => setType(item.id)} className={`rounded-xl border p-3 text-left ${type === item.id ? "border-[#9A672F] bg-[#F3B76B]/15" : "border-neutral-200 dark:border-white/10"}`}>
          <span className="block text-xs font-semibold text-[#172D29] dark:text-white">{item.label}</span><span className="mt-1 block text-[10px] leading-4 text-neutral-500">{item.description}</span>
        </button>)}
      </div>
      <form onSubmit={submit} className="mt-4 space-y-3">
        <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-200">Task objective<textarea value={objective} onChange={(event) => setObjective(event.target.value)} minLength={10} maxLength={1000} rows={2} placeholder="Describe the specific outcome you want from this worker…" className="mt-1 w-full rounded-xl border border-neutral-300 bg-white p-3 text-sm leading-5 dark:border-white/15 dark:bg-[#0C120F] dark:text-white" /></label>
        <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-200">Source material or draft to examine <span className="font-normal text-neutral-500">(optional, max 8,000 characters)</span><textarea value={sourceMaterial} onChange={(event) => setSourceMaterial(event.target.value)} maxLength={8000} rows={4} placeholder="Paste notes, source excerpts or the draft you want reviewed. Research does not browse the web in this release." className="mt-1 w-full rounded-xl border border-neutral-300 bg-white p-3 text-sm leading-5 dark:border-white/15 dark:bg-[#0C120F] dark:text-white" /></label>
        <div className="rounded-xl bg-neutral-50 p-3 dark:bg-white/5"><p className="text-[11px] font-semibold text-neutral-700 dark:text-neutral-200">Optional context permissions</p><p className="mt-1 text-[10px] text-neutral-500">Off by default; selected context is used for this task only.</p>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2">{(["advancement", "learning", "build"] as const).map((key) => <label key={key} className="flex items-center gap-1.5 text-[10px] capitalize text-neutral-600 dark:text-neutral-300"><input type="checkbox" checked={context[key]} onChange={(event) => setContext((value) => ({ ...value, [key]: event.target.checked }))} className="accent-[#9A672F]" />{key}</label>)}</div>
        </div>
        {error && <p role="alert" className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">{error}</p>}
        <button type="submit" disabled={busy || objective.trim().length < 10} className="min-h-10 rounded-xl bg-[#172D29] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]">{busy ? "Working…" : `Start ${type} task`}</button>
      </form>
      <div className="mt-6 border-t border-neutral-200 pt-4 dark:border-white/10"><div className="flex items-center gap-2"><ClipboardList className="h-4 w-4 text-neutral-500" /><h3 className="text-xs font-semibold text-neutral-800 dark:text-neutral-100">Your work items</h3></div>
        {!loaded ? <p className="mt-3 text-xs text-neutral-500">Loading work history…</p> : items.length === 0 ? <p className="mt-3 text-xs text-neutral-500">No worker tasks yet.</p> : <div className="mt-3 space-y-3">
          {items.map((item) => <article key={item.id} className="rounded-xl border border-neutral-200 p-3 dark:border-white/10">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-semibold capitalize text-neutral-800 dark:text-neutral-100">{item.type} · {item.status.replaceAll("_", " ")}</p><span className="text-[10px] text-neutral-500">{new Date(item.createdAtMs).toLocaleString()}</span></div>
            <p className="mt-1 text-xs leading-5 text-neutral-600 dark:text-neutral-300">{item.objective}</p>
            {item.model && <p className="mt-1 text-[10px] text-neutral-500">{item.model}{item.usage ? ` · ${item.usage.inputTokens ?? "?"} input / ${item.usage.outputTokens ?? "?"} output tokens` : ""}</p>}
            {item.output && <details className="mt-3" open={item.status === "needs_user_approval"}><summary className="cursor-pointer text-[11px] font-semibold text-[#8A592A] dark:text-[#F3B76B]">Review generated draft</summary><div className="mt-2 whitespace-pre-wrap rounded-lg bg-neutral-50 p-3 text-xs leading-5 text-neutral-700 dark:bg-white/5 dark:text-neutral-200">{item.output}</div></details>}
            {item.status === "needs_user_approval" && <div className="mt-3 flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={() => void decide(item.id, "approve")} className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-[#172D29] px-3 text-[11px] font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]"><Check className="h-3.5 w-3.5" /> Accept draft</button><button type="button" disabled={busy} onClick={() => void decide(item.id, "dismiss")} className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-neutral-300 px-3 text-[11px] font-semibold text-neutral-600 dark:border-white/15 dark:text-neutral-300"><X className="h-3.5 w-3.5" /> Dismiss</button></div>}
            {item.status === "completed" && <p className="mt-2 text-[10px] text-emerald-700 dark:text-emerald-400">Draft accepted by you. No external action was taken.</p>}
            {item.status === "failed" && <p className="mt-2 text-[10px] text-amber-700 dark:text-amber-400">Task failed. Adjust the input and try again.</p>}
          </article>)}
        </div>}
      </div>
      <p className="mt-4 text-[10px] leading-4 text-neutral-500">Workers can analyse supplied material, draft and review. They cannot browse, send, publish, purchase, change account data or execute transactions. Accepting a draft records your decision; it does not publish or apply the output.</p>
    </section>
  );
};
