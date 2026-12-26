import React, { useEffect, useState } from 'react';
import { ImagePlus, Plus, Save, Trash2, X } from 'lucide-react';
import type { Quiz, QuizSponsor } from '../types/domain';
import { discardChallengeSponsorLogo, saveChallengeSponsors, uploadChallengeSponsorLogo } from '../services/quizareApi';

type SponsorDraft = QuizSponsor;
interface Props { quizzes: Quiz[]; onSaved: (quizId: string, sponsors: QuizSponsor[]) => void; showToast: (message: string, tone?: 'neutral' | 'success' | 'error') => void; }
const field = 'mt-1 w-full rounded-xl border border-neutral-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-[var(--quizare-accent-strong)] dark:border-white/10 dark:bg-[var(--quizare-surface-green-deep)] dark:text-white';

export const SponsorManagerPanel: React.FC<Props> = ({ quizzes, onSaved, showToast }) => {
  const [quizId, setQuizId] = useState(quizzes[0]?.id ?? '');
  const selected = quizzes.find((quiz) => quiz.id === quizId);
  const [drafts, setDrafts] = useState<SponsorDraft[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [name, setName] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [logo, setLogo] = useState<SponsorDraft | null>(null);
  const [fileKey, setFileKey] = useState(0);
  useEffect(() => { setDrafts((selected?.sponsors ?? []).map((sponsor) => ({ ...sponsor }))); setLogo(null); setName(''); setWebsiteUrl(''); }, [quizId, selected?.updatedAtMs]);
  const validWebsite = (() => { try { const url = new URL(websiteUrl.trim()); return url.protocol === 'https:' && !url.username && !url.password; } catch { return false; } })();
  const canAdd = Boolean(name.trim().length >= 2 && validWebsite && logo && !uploading);
  const canSave = !busy && (drafts.length > 0 || (selected?.sponsors?.length ?? 0) > 0);
  const addSponsor = () => {
    if (!canAdd || !logo || drafts.length >= 10) return;
    setDrafts((items) => [...items, { ...logo, name: name.trim(), websiteUrl: websiteUrl.trim() }]);
    setName(''); setWebsiteUrl(''); setLogo(null); setFileKey((value) => value + 1);
  };
  const upload = async (file?: File) => {
    if (!file || !selected) return;
    setUploading(true);
    try {
      const uploaded = await uploadChallengeSponsorLogo(selected.id, file);
      setLogo({ ...uploaded, name: '', websiteUrl: '' });
      showToast('Logo uploaded and verified. Add the sponsor name and website.', 'success');
    } catch (error) { showToast(error instanceof Error ? error.message : 'Logo upload failed.', 'error'); }
    finally { setUploading(false); }
  };
  const save = async () => {
    if (!selected || busy) return;
    setBusy(true);
    try {
      const result = await saveChallengeSponsors(selected.id, drafts);
      const savedSponsors = result.sponsors.map((sponsor) => ({ ...sponsor }));
      setDrafts(savedSponsors);
      await onSaved(selected.id, savedSponsors);
      showToast(`Saved ${savedSponsors.length} sponsor${savedSponsors.length === 1 ? '' : 's'} to this challenge.`, 'success');
    }
    catch (error) { showToast(error instanceof Error ? error.message : 'Sponsors could not be saved.', 'error'); }
    finally { setBusy(false); }
  };
  return <section className="space-y-5 rounded-2xl border border-neutral-200 bg-white p-4 dark:border-white/10 dark:bg-[var(--quizare-surface-ink)] sm:p-6">
    <div><p className="type-eyebrow text-[var(--quizare-accent-text)] dark:text-[var(--quizare-accent-ink)]">PARTNERSHIPS</p><h2 className="mt-1 text-lg font-semibold">Challenge sponsors</h2><p className="mt-1 text-xs leading-5 text-neutral-500">Upload each sponsor’s logo, name and website. Sponsors appear on the selected challenge’s public details page.</p></div>
    {!quizzes.length ? <p className="rounded-xl bg-neutral-50 p-4 text-sm text-neutral-500 dark:bg-white/5">Create a challenge before adding sponsors.</p> : <>
      <label className="block text-xs font-semibold">Challenge<select className={field} value={quizId} onChange={(event) => setQuizId(event.target.value)}>{quizzes.map((quiz) => <option key={quiz.id} value={quiz.id}>{quiz.title}</option>)}</select></label>
      <div className="grid gap-4 rounded-xl border border-dashed border-neutral-300 p-4 dark:border-white/15 sm:grid-cols-[150px_1fr]">
        <div className="flex min-h-[130px] items-center justify-center rounded-xl bg-neutral-50 dark:bg-white/5">{logo ? <img src={logo.logoUrl} alt="Sponsor logo preview" className="max-h-28 max-w-full object-contain" /> : <div className="text-center text-neutral-400"><ImagePlus className="mx-auto h-7 w-7"/><span className="mt-2 block text-[11px]">Logo preview</span></div>}</div>
        <div className="space-y-3"><label className="block text-xs font-semibold">Sponsor logo <input key={fileKey} type="file" accept="image/png,image/jpeg,image/webp,image/gif" disabled={uploading} onChange={(event) => void upload(event.target.files?.[0])} className="mt-2 block w-full text-xs file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--quizare-brand-ink)] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-white"/><span className="mt-1 block text-[10px] font-normal text-neutral-500">PNG, JPG, WebP or GIF · maximum 10 MB</span></label>
          <label className="block text-xs font-semibold">Sponsor name<input className={field} value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder="e.g. Acme Health"/></label>
          <label className="block text-xs font-semibold">Sponsor website<input className={field} type="url" value={websiteUrl} onChange={(event) => setWebsiteUrl(event.target.value)} maxLength={2048} placeholder="https://example.com"/></label>
          <div className="flex flex-wrap items-center gap-2"><button type="button" disabled={!canAdd || drafts.length >= 10} onClick={addSponsor} aria-describedby="sponsor-add-requirements" className="inline-flex min-h-9 items-center gap-2 rounded-lg bg-[var(--quizare-brand-ink)] px-3 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"><Plus className="h-3.5 w-3.5"/>Add sponsor</button><span id="sponsor-add-requirements" aria-live="polite" className="text-[11px] text-neutral-500">{drafts.length >= 10 ? 'Maximum of 10 sponsors reached.' : uploading ? 'Wait for logo verification to finish.' : !logo ? 'Upload a logo first, then enter the sponsor name and an HTTPS website.' : name.trim().length < 2 ? 'Enter a sponsor name (at least 2 characters).' : !validWebsite ? 'Enter a valid HTTPS website, e.g. https://example.com.' : 'Ready to add this sponsor.'}</span>{logo && <button type="button" onClick={() => setLogo(null)} className="inline-flex min-h-9 items-center gap-1 rounded-lg border px-3 text-xs"><X className="h-3.5 w-3.5"/>Clear logo</button>}{uploading && <span className="self-center text-xs text-neutral-500">Uploading and verifying…</span>}</div>
        </div>
      </div>
      <div className="space-y-2"><div className="flex items-center justify-between"><h3 className="text-sm font-semibold">Sponsors on this challenge</h3><span className="text-[11px] text-neutral-500">{drafts.length}/10</span></div>{drafts.length ? drafts.map((sponsor) => <div key={sponsor.id} className="flex items-center gap-3 rounded-xl border border-neutral-200 p-3 dark:border-white/10"><img src={sponsor.logoUrl} alt="" className="h-12 w-16 rounded-lg bg-neutral-50 object-contain p-1 dark:bg-white/5"/><div className="min-w-0 flex-1 grid gap-2 sm:grid-cols-2"><label className="text-[10px] font-semibold text-neutral-500">Name<input className={field} value={sponsor.name} maxLength={80} onChange={(event) => setDrafts((items) => items.map((item) => item.id === sponsor.id ? { ...item, name: event.target.value } : item))}/></label><label className="text-[10px] font-semibold text-neutral-500">Website<input className={field} type="url" value={sponsor.websiteUrl} maxLength={2048} onChange={(event) => setDrafts((items) => items.map((item) => item.id === sponsor.id ? { ...item, websiteUrl: event.target.value } : item))}/></label></div><button type="button" aria-label={`Remove ${sponsor.name}`} onClick={() => { setDrafts((items) => items.filter((item) => item.id !== sponsor.id)); if (selected && !selected.sponsors?.some((item) => item.logoAssetId === sponsor.logoAssetId)) void discardChallengeSponsorLogo(selected.id, sponsor.logoAssetId).catch(() => undefined); }} className="rounded-lg p-2 text-neutral-400 hover:bg-red-50 hover:text-red-600"><Trash2 className="h-4 w-4"/></button></div>) : <p className="rounded-xl bg-neutral-50 p-4 text-xs text-neutral-500 dark:bg-white/5">No sponsors added yet.</p>}</div>
      <div className="flex justify-end"><button type="button" disabled={!canSave} onClick={() => void save()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--quizare-brand-ink)] px-4 py-2.5 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[var(--quizare-accent-ink)] dark:text-[var(--quizare-brand-ink)]"><Save className="h-4 w-4"/>{busy ? 'Saving…' : 'Save sponsors'}</button></div>
    </>}
  </section>;
};
