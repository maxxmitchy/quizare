import React, { useEffect, useState } from "react";
import { ExternalLink, LoaderCircle, ShieldCheck } from "lucide-react";
import { quizareApiBaseUrl } from "../../services/firebase";
import {
  fetchAccountPublicIdentity,
  fetchProfessionalProfileSharing,
  saveProfessionalProfileSharing,
  type ProfessionalProfileSharing,
} from "../../services/upshiftApi";

const defaults: ProfessionalProfileSharing = {
  visibility: "private",
  fields: {
    professionalIdentity: false,
    selfReportedSkills: false,
    interests: false,
    ambitions: false,
    completedWork: false,
    verifiedCapabilities: false,
    independentReviews: false,
  },
};

const options: Array<{ key: keyof ProfessionalProfileSharing["fields"]; label: string; description: string }> = [
  { key: "professionalIdentity", label: "Professional identity", description: "Profession, role, industry and experience level" },
  { key: "selfReportedSkills", label: "Self-reported skills", description: "Skills you have chosen to identify" },
  { key: "interests", label: "Interests", description: "Professional and learning interests" },
  { key: "ambitions", label: "Professional ambitions", description: "What you are working towards" },
  { key: "completedWork", label: "Completed work", description: "Titles, descriptions and completion dates of finished actions" },
  { key: "verifiedCapabilities", label: "Verified capabilities", description: "Only system-recorded or independently verified evidence" },
  { key: "independentReviews", label: "Independent reviews", description: "Review decisions, summaries and criteria; never reviewer account details" },
];

export const ProfessionalProfileSharing: React.FC = () => {
  const [sharing, setSharing] = useState<ProfessionalProfileSharing>(defaults);
  const [handle, setHandle] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let active = true;
    void Promise.all([fetchProfessionalProfileSharing(), fetchAccountPublicIdentity()])
      .then(([settings, identity]) => {
        if (!active) return;
        setSharing(settings);
        setHandle(identity.handle);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Profile sharing settings could not be loaded.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const updateField = (key: keyof ProfessionalProfileSharing["fields"], checked: boolean) => {
    setSharing((current) => ({ ...current, fields: { ...current.fields, [key]: checked } }));
  };

  const save = async () => {
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const saved = await saveProfessionalProfileSharing(sharing);
      setSharing(saved);
      setNotice(saved.visibility === "public"
        ? "Your selected professional profile sections are now public."
        : "Your professional profile is private. Public access has been revoked.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Profile sharing settings could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const profileUrl = handle ? `${quizareApiBaseUrl}/v1/public/profiles/${encodeURIComponent(handle)}` : "";

  return (
    <section className="mt-5 rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-[#111713] sm:p-6" aria-labelledby="profile-sharing-title">
      <div className="flex items-start gap-3">
        <div className="rounded-xl bg-[#F3B76B]/15 p-2 text-[#8A592A] dark:text-[#F3B76B]"><ShieldCheck className="h-4 w-4" /></div>
        <div className="min-w-0">
          <h3 id="profile-sharing-title" className="text-sm font-semibold text-[#172D29] dark:text-white">Professional profile sharing</h3>
          <p className="mt-1 text-xs leading-5 text-neutral-500 dark:text-neutral-400">Your profile starts private. Choose exactly which sections may appear on your public professional profile. Private planning context is never included.</p>
        </div>
      </div>

      {loading ? <p role="status" className="mt-4 flex items-center gap-2 text-xs text-neutral-500"><LoaderCircle className="h-3.5 w-3.5 animate-spin" /> Loading sharing controls…</p> : <>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <label className="text-xs font-medium text-neutral-700 dark:text-neutral-200" htmlFor="professional-profile-visibility">Profile visibility</label>
          <select id="professional-profile-visibility" value={sharing.visibility} onChange={(event) => setSharing((current) => ({ ...current, visibility: event.target.value as ProfessionalProfileSharing["visibility"] }))} className="min-h-9 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-semibold text-neutral-800 dark:border-white/15 dark:bg-[#0B100D] dark:text-white">
            <option value="private">Private</option>
            <option value="public">Public</option>
          </select>
        </div>
        <div className="mt-4 divide-y divide-neutral-100 rounded-xl border border-neutral-200 px-3 dark:divide-white/10 dark:border-white/10">
          {options.map((option) => (
            <label key={option.key} className="flex cursor-pointer items-start gap-3 py-3">
              <input type="checkbox" checked={sharing.fields[option.key]} onChange={(event) => updateField(option.key, event.target.checked)} className="mt-0.5 h-4 w-4 rounded border-neutral-300 accent-[#172D29]" />
              <span className="min-w-0"><span className="block text-xs font-semibold text-neutral-800 dark:text-neutral-100">{option.label}</span><span className="mt-0.5 block text-[10px] leading-4 text-neutral-500 dark:text-neutral-400">{option.description}</span></span>
            </label>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <button type="button" onClick={() => void save()} disabled={saving} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#172D29] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 dark:bg-[#F3B76B] dark:text-[#172D29]">{saving ? "Saving…" : "Save sharing settings"}</button>
          {sharing.visibility === "public" && profileUrl && <a href={profileUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#8A592A] hover:underline dark:text-[#F3B76B]">Open public profile data <ExternalLink className="h-3.5 w-3.5" /></a>}
        </div>
      </>}
      {error && <p role="alert" className="mt-3 text-xs text-red-700 dark:text-red-300">{error}</p>}
      {notice && <p role="status" className="mt-3 text-xs text-emerald-700 dark:text-emerald-300">{notice}</p>}
      <p className="mt-4 text-[10px] leading-4 text-neutral-500">Your name and handle identify a public profile. Email, phone number, available time, constraints, goals, plans, private artifacts and account identifiers are never exposed by this profile endpoint. You can revoke access at any time.</p>
    </section>
  );
};
