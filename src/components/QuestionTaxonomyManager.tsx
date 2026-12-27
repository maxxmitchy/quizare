import React, { useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Plus, RefreshCw, Search } from "lucide-react";
import {
  createQuestionTaxonomyNode, fetchAdminQuestionTaxonomy, updateQuestionTaxonomyNode, softDeleteAdminContent,
  type ApiQuestionTaxonomyNode,
} from "../services/quizareApi";

type Level = ApiQuestionTaxonomyNode["level"];
const field = "w-full rounded-lg border border-neutral-200 bg-white px-3 py-2.5 text-xs text-neutral-900 outline-none focus:border-[var(--quizare-accent-strong)] dark:border-neutral-700 dark:bg-neutral-900 dark:text-white";
const panel = "rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-[var(--quizare-surface-deep)]";
const slugify = (value: string) => value.trim().toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 75);
const title = (level: Level) => level === "SUBJECT" ? "Subject" : level === "TOPIC" ? "Topic" : "Subtopic";

export const QuestionTaxonomyManager: React.FC = () => {
  const [nodes, setNodes] = useState<ApiQuestionTaxonomyNode[]>([]);
  const [query, setQuery] = useState("");
  const [includeInactive, setIncludeInactive] = useState(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [level, setLevel] = useState<Level>("SUBJECT");
  const [parentId, setParentId] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [sortOrder, setSortOrder] = useState("0");
  const [showForm, setShowForm] = useState(false);

  const refresh = async () => {
    setLoading(true); setError("");
    try { setNodes(await fetchAdminQuestionTaxonomy()); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The taxonomy could not be loaded."); }
    finally { setLoading(false); }
  };
  useEffect(() => { void refresh(); }, []);
  const visibleNodes = useMemo(() => {
    const eligible = nodes.filter((node) => includeInactive || node.active);
    const term = query.trim().toLowerCase();
    if (!term) return eligible;
    const matching = new Set(eligible.filter((node) =>
      [node.name, node.id, node.description ?? "", node.level].some((value) => value.toLowerCase().includes(term))
    ).map((node) => node.id));
    // Keep the full ancestry visible when a search matches a nested topic.
    for (const node of eligible) {
      if (!matching.has(node.id)) continue;
      let parentId = node.parentId;
      while (parentId) {
        matching.add(parentId);
        parentId = eligible.find((candidate) => candidate.id === parentId)?.parentId ?? null;
      }
    }
    return eligible.filter((node) => matching.has(node.id));
  }, [nodes, query, includeInactive]);
  const childrenOf = (id: string) => visibleNodes.filter((node) => node.parentId === id).sort((a,b) => a.sortOrder-b.sortOrder || a.name.localeCompare(b.name));
  const roots = visibleNodes.filter((node) => node.level === "SUBJECT").sort((a,b) => a.sortOrder-b.sortOrder || a.name.localeCompare(b.name));
  const resetForm = () => { setEditingId(null); setLevel("SUBJECT"); setParentId(""); setName(""); setDescription(""); setSortOrder("0"); setShowForm(false); };
  const beginCreate = (nextLevel: Level, parent: string | null) => {
    resetForm(); setLevel(nextLevel); setParentId(parent ?? ""); setSortOrder(String(nodes.filter((node) => node.level === nextLevel && node.parentId === parent).length)); setShowForm(true);
  };
  const beginEdit = (node: ApiQuestionTaxonomyNode) => {
    setEditingId(node.id); setLevel(node.level); setParentId(node.parentId ?? ""); setName(node.name);
    setDescription(node.description ?? ""); setSortOrder(String(node.sortOrder)); setShowForm(true);
  };
  const save = async () => {
    const cleanName = name.trim(), reason = window.prompt(editingId ? "Reason for this taxonomy change (at least 8 characters):" : "Reason for creating this taxonomy node (at least 8 characters):") ?? "";
    if (!cleanName || reason.trim().length < 8) return;
    const order = Number(sortOrder);
    if (!Number.isSafeInteger(order) || order < 0) { setError("Display order must be a non-negative whole number."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      if (editingId) {
        const updated = await updateQuestionTaxonomyNode(editingId, { name: cleanName, description: description.trim(), sortOrder: order }, reason.trim());
        setNodes(current => current.map(node => node.id === editingId ? { ...node, ...updated } : node));
        setNotice(title(level) + " updated.");
      } else {
        const base = slugify(cleanName);
        if (!base) { setError("Use a name containing letters or numbers."); return; }
        const id = base + (nodes.some(node => node.id === base) ? "_" + Math.random().toString(36).slice(2,7) : "");
        const created = await createQuestionTaxonomyNode({ id, name: cleanName, slug: base.replaceAll("_","-"), level, parentId: level === "SUBJECT" ? null : parentId, description: description.trim(), active: true, sortOrder: order, reason: reason.trim() });
        setNodes(current => [...current, created]);
        setExpanded(current => new Set([...current, ...(created.parentId ? [created.parentId] : []), created.id]));
        setNotice(title(level) + " created.");
      }
      resetForm();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The taxonomy change could not be saved."); }
    finally { setBusy(false); }
  };
  const toggleActive = async (node: ApiQuestionTaxonomyNode) => {
    const reason = window.prompt((node.active ? "Reason for deactivating " : "Reason for reactivating ") + node.name + " (at least 8 characters):") ?? "";
    if (reason.trim().length < 8) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const updated = await updateQuestionTaxonomyNode(node.id, { active: !node.active }, reason.trim());
      setNodes(current => current.map(item => item.id === node.id ? { ...item, ...updated } : item));
      setNotice(node.name + (updated.active ? " reactivated." : " deactivated. Existing question associations are preserved."));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The taxonomy status could not be changed."); }
    finally { setBusy(false); }
  };
  const move = async (node: ApiQuestionTaxonomyNode, direction: -1 | 1) => {
    const siblings = nodes.filter(item => item.level === node.level && item.parentId === node.parentId).sort((a,b) => a.sortOrder-b.sortOrder || a.name.localeCompare(b.name));
    const index = siblings.findIndex(item => item.id === node.id), target = siblings[index + direction];
    if (!target) return;
    const reason = "Reorder taxonomy siblings for clearer navigation.";
    setBusy(true); setError("");
    try {
      const [a,b] = await Promise.all([
        updateQuestionTaxonomyNode(node.id, { sortOrder: target.sortOrder }, reason),
        updateQuestionTaxonomyNode(target.id, { sortOrder: node.sortOrder }, reason),
      ]);
      setNodes(current => current.map(item => item.id === a.id ? { ...item, ...a } : item.id === b.id ? { ...item, ...b } : item));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The display order could not be changed."); await refresh(); }
    finally { setBusy(false); }
  };
  const renderNode = (node: ApiQuestionTaxonomyNode, depth: number): React.ReactNode => {
    const children = childrenOf(node.id), isOpen = expanded.has(node.id) || Boolean(query.trim());
    return <div key={node.id} className="min-w-0">
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-neutral-100 px-3 py-3 dark:border-neutral-800" style={{ marginLeft: depth * 14 }}>
        <button type="button" aria-label={isOpen ? "Collapse " + node.name : "Expand " + node.name} onClick={() => setExpanded(current => { const next = new Set(current); if (next.has(node.id)) next.delete(node.id); else next.add(node.id); return next; })} className="text-neutral-400">{children.length ? (isOpen ? <ChevronDown size={16}/> : <ChevronRight size={16}/>) : <span className="inline-block w-4"/>}</button>
        <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><span className="text-xs font-semibold text-neutral-900 dark:text-white">{node.name}</span><span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[9px] font-semibold text-neutral-500 dark:bg-neutral-800">{title(node.level)}</span>{!node.active && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-semibold text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">Inactive</span>}</div><p className="mt-1 text-[10px] text-neutral-500">{node.description || node.id}</p></div>
        <span className="whitespace-nowrap text-[10px] tabular-nums text-neutral-500">{node.questionCount ?? 0} questions</span>
        <div className="flex items-center gap-1"><button type="button" disabled={busy} onClick={() => void move(node,-1)} aria-label={"Move "+node.name+" up"} className="rounded p-1.5 text-neutral-500 hover:bg-neutral-100 disabled:opacity-30 dark:hover:bg-neutral-800"><ArrowUp size={14}/></button><button type="button" disabled={busy} onClick={() => void move(node,1)} aria-label={"Move "+node.name+" down"} className="rounded p-1.5 text-neutral-500 hover:bg-neutral-100 disabled:opacity-30 dark:hover:bg-neutral-800"><ArrowDown size={14}/></button><button type="button" disabled={busy} onClick={() => beginEdit(node)} className="rounded-lg border border-neutral-200 px-2.5 py-1.5 text-[10px] font-semibold dark:border-neutral-700">Edit</button><button type="button" disabled={busy} onClick={() => void toggleActive(node)} className="rounded-lg border border-neutral-200 px-2.5 py-1.5 text-[10px] font-semibold dark:border-neutral-700">{node.active ? "Deactivate" : "Activate"}</button><button type="button" disabled={busy} onClick={async()=>{const reason=window.prompt("Why are you deleting this taxonomy item? Existing question associations will be retained. (minimum 8 characters)");if(!reason||reason.trim().length<8)return;setBusy(true);setError("");try{await softDeleteAdminContent("taxonomy",node.id,reason.trim());setNotice("Taxonomy item moved to Recently Deleted. Existing question associations were retained.");await refresh();}catch(e){setError(e instanceof Error?e.message:"Unable to delete taxonomy item.");}finally{setBusy(false);}}} className="rounded-lg border border-red-200 px-2.5 py-1.5 text-[10px] font-semibold text-red-700 dark:border-red-900/50 dark:text-red-300">Delete</button>{node.level !== "SUBTOPIC" && <button type="button" disabled={busy || !node.active} onClick={() => beginCreate(node.level === "SUBJECT" ? "TOPIC" : "SUBTOPIC",node.id)} className="inline-flex items-center gap-1 rounded-lg bg-[var(--quizare-brand-ink)] px-2.5 py-1.5 text-[10px] font-semibold text-white disabled:opacity-30 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"><Plus size={12}/> Add {node.level === "SUBJECT" ? "topic" : "subtopic"}</button>}</div>
      </div>
      {isOpen && children.length > 0 && <div className="mt-1 space-y-1">{children.map(child => renderNode(child,depth+1))}</div>}
    </div>;
  };
  return <section className="space-y-4">
    <div className={panel}><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-base font-semibold text-neutral-950 dark:text-white">Question taxonomy</h2><p className="mt-1 max-w-2xl text-xs leading-5 text-neutral-500">Manage the shared subject, topic and subtopic hierarchy used by the master question bank and challenge linking. Learn Studio courses reference this taxonomy but do not own it.</p></div><div className="flex gap-2"><button type="button" onClick={() => void refresh()} disabled={loading||busy} className="inline-flex items-center gap-2 rounded-lg border border-neutral-200 px-3 py-2 text-xs font-semibold dark:border-neutral-700"><RefreshCw size={14}/> Refresh</button><button type="button" onClick={() => beginCreate("SUBJECT",null)} className="inline-flex items-center gap-2 rounded-lg bg-[var(--quizare-brand-ink)] px-3 py-2 text-xs font-semibold text-white dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"><Plus size={14}/> New subject</button></div></div>
      <div className="mt-4 grid gap-2 sm:grid-cols-3"><div className="rounded-lg bg-neutral-50 p-3 dark:bg-neutral-900"><p className="text-[10px] text-neutral-500">Subjects</p><p className="mt-1 text-lg font-semibold">{nodes.filter(n=>n.level==="SUBJECT").length}</p></div><div className="rounded-lg bg-neutral-50 p-3 dark:bg-neutral-900"><p className="text-[10px] text-neutral-500">Topics</p><p className="mt-1 text-lg font-semibold">{nodes.filter(n=>n.level==="TOPIC").length}</p></div><div className="rounded-lg bg-neutral-50 p-3 dark:bg-neutral-900"><p className="text-[10px] text-neutral-500">Subtopics</p><p className="mt-1 text-lg font-semibold">{nodes.filter(n=>n.level==="SUBTOPIC").length}</p></div></div>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row"><div className="relative min-w-0 flex-1"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search subjects, topics, subtopics or descriptions" className={field+" pl-9"}/></div><label className="flex items-center gap-2 px-2 text-xs text-neutral-600 dark:text-neutral-300"><input type="checkbox" checked={includeInactive} onChange={e=>setIncludeInactive(e.target.checked)}/> Show inactive</label></div>
    </div>
    {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">{error}</p>}
    {notice && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">{notice}</p>}
    {showForm && <div className={panel+" space-y-3"}><div className="flex items-center justify-between"><h3 className="text-sm font-semibold">{editingId ? "Edit "+title(level).toLowerCase() : "Create "+title(level).toLowerCase()}</h3><button type="button" onClick={resetForm} className="text-xs text-neutral-500">Cancel</button></div>
      <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-[11px] font-semibold">Name<input value={name} onChange={e=>setName(e.target.value)} className={field} maxLength={100}/></label><label className="space-y-1 text-[11px] font-semibold">Parent{level==="SUBJECT" ? <input value="No parent (root subject)" disabled className={field}/> : <select value={parentId} onChange={e=>setParentId(e.target.value)} className={field}><option value="">Select parent</option>{nodes.filter(n=>n.level===(level==="TOPIC"?"SUBJECT":"TOPIC") && n.active).map(n=><option key={n.id} value={n.id}>{n.name}</option>)}</select>}</label><label className="space-y-1 text-[11px] font-semibold">Description<textarea value={description} onChange={e=>setDescription(e.target.value)} rows={2} maxLength={500} className={field}/></label><label className="space-y-1 text-[11px] font-semibold">Display order<input type="number" min={0} step={1} value={sortOrder} onChange={e=>setSortOrder(e.target.value)} className={field}/></label></div>
      <div className="flex justify-end"><button type="button" disabled={busy||!name.trim()||(level!=="SUBJECT"&&!parentId)} onClick={()=>void save()} className="rounded-lg bg-[var(--quizare-brand-ink)] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]">{busy?"Saving…":editingId?"Save changes":"Create "+title(level).toLowerCase()}</button></div>
    </div>}
    <div className={panel+" space-y-2"}>{loading ? <p className="py-8 text-center text-xs text-neutral-500">Loading taxonomy…</p> : roots.length ? roots.map(node=>renderNode(node,0)) : <p className="py-8 text-center text-xs text-neutral-500">No matching taxonomy nodes found.</p>}</div>
    <p className="text-[10px] leading-4 text-neutral-500">Question counts include all canonical master-question records, including drafts and unpublished revisions. Deactivation preserves IDs and all existing question associations; inactive nodes are excluded from learner-facing taxonomy selection.</p>
  </section>;
};
