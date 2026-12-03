import React, { useEffect, useState } from "react";
import { ArrowLeft, BadgeCheck, BriefcaseBusiness, ExternalLink, MessageSquareText } from "lucide-react";
import { quizareApiBaseUrl } from "../../services/firebase";

type PublicProfile = {
  displayName: string;
  handle: string;
  professionalIdentity?: { profession?: string; role?: string; industry?: string; experienceLevel?: string };
  selfReportedSkills?: string[];
  interests?: string[];
  ambitions?: string[];
  completedWork?: Array<{ title: string; description: string; actionType: string; completedAtMs: number | null; evidence: Array<{ label: string; provenance: string; sourceSystem: string }> }>;
  verifiedCapabilities?: Array<{ label: string; provenance: string; sourceSystem: string }>;
  independentReviews?: Array<{ decision: string; summary: string; criteria: Array<{ name: string; result: string }>; submittedAtMs: number; provenance: string }>;
};

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="rounded-2xl border border-neutral-200 bg-white p-5 dark:border-white/10 dark:bg-[#111713]">
    <h2 className="text-sm font-semibold text-[#172D29] dark:text-white">{title}</h2>
    <div className="mt-3">{children}</div>
  </section>
);

export const PublicProfessionalProfileView: React.FC<{ handle: string }> = ({ handle }) => {
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setProfile(null);
    setUnavailable(false);
    void fetch(`${quizareApiBaseUrl}/v1/public/profiles/${encodeURIComponent(handle)}`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    }).then(async (response) => {
      if (!response.ok) throw new Error("Profile unavailable");
      return response.json() as Promise<{ profile: PublicProfile }>;
    }).then((result) => {
      if (active) setProfile(result.profile);
    }).catch(() => {
      if (active) setUnavailable(true);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [handle]);

  useEffect(() => {
    document.title = profile ? `${profile.displayName} · Professional profile · UPSHIFT` : "Professional profile · UPSHIFT";
    return () => { document.title = "UPSHIFT"; };
  }, [profile]);

  if (loading) {
    return <main role="status" className="mx-auto flex min-h-[55vh] max-w-3xl items-center justify-center px-5 text-sm text-neutral-500">Loading professional profile…</main>;
  }
  if (unavailable || !profile) {
    return (
      <main className="mx-auto flex min-h-[55vh] max-w-2xl flex-col items-center justify-center px-5 py-14 text-center">
        <div className="rounded-2xl bg-neutral-100 p-3 text-neutral-500 dark:bg-white/5"><BriefcaseBusiness className="h-6 w-6" /></div>
        <h1 className="mt-5 text-xl font-semibold text-[#172D29] dark:text-white">This profile is not available</h1>
        <p className="mt-2 max-w-md text-sm leading-6 text-neutral-500 dark:text-neutral-400">The owner may have made their professional profile private, or the link may no longer be valid.</p>
        <a href="/" className="mt-6 inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#172D29] px-4 py-2 text-xs font-semibold text-white dark:bg-[#F3B76B] dark:text-[#172D29]"><ArrowLeft className="h-3.5 w-3.5" />Explore UPSHIFT</a>
      </main>
    );
  }

  const identity = profile.professionalIdentity;
  const hasIdentity = Boolean(identity && Object.values(identity).some(Boolean));
  return (
    <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
      <div className="mb-6 flex items-center justify-between gap-3">
        <a href="/" className="inline-flex items-center gap-2 text-xs font-semibold text-neutral-500 hover:text-neutral-900 dark:hover:text-white"><ArrowLeft className="h-3.5 w-3.5" />UPSHIFT</a>
        <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-neutral-400">Professional profile</span>
      </div>
      <header className="rounded-3xl border border-[#172D29]/10 bg-[#172D29] px-6 py-8 text-white dark:border-[#F3B76B]/15 dark:bg-[#13241F] sm:px-8 sm:py-10">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[#F3B76B]">UPSHIFT professional profile</p>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">{profile.displayName}</h1>
        <p className="mt-1 text-sm text-white/65">@{profile.handle}</p>
        {hasIdentity && <div className="mt-5 flex flex-wrap gap-2">{Object.entries(identity ?? {}).filter(([, value]) => Boolean(value)).map(([key, value]) => <span key={key} className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] text-white/85">{value}</span>)}</div>}
      </header>

      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        {profile.selfReportedSkills && profile.selfReportedSkills.length > 0 && <Section title="Self-reported skills"><div className="flex flex-wrap gap-2">{profile.selfReportedSkills.map((skill) => <span key={skill} className="rounded-lg bg-neutral-100 px-2.5 py-1.5 text-xs text-neutral-700 dark:bg-white/5 dark:text-neutral-200">{skill}</span>)}</div><p className="mt-3 text-[10px] text-neutral-500">Skills identified by the profile owner; not independently assessed.</p></Section>}
        {profile.interests && profile.interests.length > 0 && <Section title="Interests"><div className="flex flex-wrap gap-2">{profile.interests.map((item) => <span key={item} className="rounded-lg bg-neutral-100 px-2.5 py-1.5 text-xs text-neutral-700 dark:bg-white/5 dark:text-neutral-200">{item}</span>)}</div></Section>}
        {profile.ambitions && profile.ambitions.length > 0 && <Section title="Professional ambitions"><ul className="space-y-2">{profile.ambitions.map((item) => <li key={item} className="text-xs leading-5 text-neutral-600 dark:text-neutral-300">{item}</li>)}</ul></Section>}
        {profile.verifiedCapabilities && profile.verifiedCapabilities.length > 0 && <Section title="Verified capabilities"><div className="space-y-3">{profile.verifiedCapabilities.map((item, index) => <div key={index} className="flex items-start gap-2"><BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" /><div><p className="text-xs font-medium text-neutral-800 dark:text-neutral-100">{item.label}</p><p className="mt-0.5 text-[10px] text-neutral-500">{item.sourceSystem} · {item.provenance.replaceAll("_", " ")}</p></div></div>)}</div><p className="mt-3 text-[10px] text-neutral-500">Evidence provenance is retained. This profile does not confer a licence or professional qualification.</p></Section>}
      </div>

      {profile.completedWork && profile.completedWork.length > 0 && <div className="mt-4"><Section title="Completed work"><div className="space-y-3">{profile.completedWork.map((item, index) => <article key={index} className="border-b border-neutral-100 pb-3 last:border-0 last:pb-0 dark:border-white/10"><p className="text-xs font-semibold text-neutral-800 dark:text-neutral-100">{item.title}</p><p className="mt-1 text-xs leading-5 text-neutral-600 dark:text-neutral-300">{item.description}</p><div className="mt-2 flex flex-wrap gap-2 text-[10px] text-neutral-500"><span>{item.actionType.replaceAll("_", " ")}</span>{item.completedAtMs && <span>· {new Date(item.completedAtMs).toLocaleDateString()}</span>}</div></article>)}</div></Section></div>}

      {profile.independentReviews && profile.independentReviews.length > 0 && <div className="mt-4"><Section title="Independent reviews"><div className="space-y-3">{profile.independentReviews.map((item, index) => <article key={index} className="rounded-xl border border-neutral-200 p-3 dark:border-white/10"><div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold capitalize text-neutral-800 dark:text-neutral-100">{item.decision.replaceAll("_", " ")}</span><span className="text-[10px] text-neutral-500">{new Date(item.submittedAtMs).toLocaleDateString()}</span></div><p className="mt-2 text-xs leading-5 text-neutral-600 dark:text-neutral-300">{item.summary}</p><div className="mt-2 flex flex-wrap gap-2">{item.criteria.map((criterion, criterionIndex) => <span key={criterionIndex} className="rounded-md bg-neutral-100 px-2 py-1 text-[10px] text-neutral-600 dark:bg-white/5 dark:text-neutral-300">{criterion.name}: {criterion.result.replaceAll("_", " ")}</span>)}</div><p className="mt-2 text-[10px] text-neutral-500">Independent assessment evidence, not a professional qualification.</p></article>)}</div></Section></div>}

      <footer className="mt-8 flex items-center justify-between gap-3 border-t border-neutral-200 pt-5 text-[10px] text-neutral-500 dark:border-white/10">
        <span>Shared by the profile owner through UPSHIFT</span>
        <a href="/" className="inline-flex items-center gap-1 font-semibold text-[#8A592A] hover:underline dark:text-[#F3B76B]">Explore UPSHIFT <ExternalLink className="h-3 w-3" /></a>
      </footer>
    </main>
  );
};
