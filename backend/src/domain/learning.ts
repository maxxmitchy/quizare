export const LEARNING_PATH_VERSION = 1;

export type LearningSectionImage = { url: string; alt: string; caption?: string };

export type LearningLesson = {
  id: string;
  title: string;
  summary: string;
  estimatedMinutes: number;
  objective: string;
  sections: Array<{ heading: string; body: string; takeaways: string[]; images?: LearningSectionImage[] }>;
  exercise: { prompt: string; deliverable: string };
  sources?: Array<{ title: string; publisher: string; url: string; publishedAt?: string; accessedAt: string }>;
};

export const UPSHIFT_LESSONS: readonly LearningLesson[] = [
  {
    id: "find-a-real-problem",
    title: "Find a problem worth solving",
    summary: "Move from a broad skill or interest to a specific, observable problem someone already wants resolved.",
    estimatedMinutes: 8,
    objective: "Describe one buyer, one recurring problem and the cost of leaving it unresolved.",
    sections: [
      {
        heading: "Start with the person, not the idea",
        body: "A useful opportunity sits at the intersection of a person you can reach, a problem they recognise and an outcome they value. 'I want to offer consulting' is not yet an opportunity. 'Independent pharmacy owners lose time and money when stock records do not reveal slow-moving items' is a testable problem statement.",
        takeaways: ["Name a real type of buyer.", "Describe a situation they can recognise.", "Avoid assuming that your preferred solution is already wanted."]
      },
      {
        heading: "Look for evidence of friction",
        body: "Listen for repeated workarounds, delays, avoidable costs, compliance pressure, missed revenue or decisions made with poor information. Separate what a person actually said or did from your interpretation of why it happened.",
        takeaways: ["Record exact observations.", "Ask what happens when the problem is not solved.", "Treat one person's complaint as a lead, not market proof."]
      }
    ],
    exercise: {
      prompt: "Write a two-sentence problem statement naming the buyer, the situation and the consequence. Add one observation that supports it and one assumption you still need to test.",
      deliverable: "A problem statement with one observation and one explicit assumption."
    }
  },
  {
    id: "research-buyer-demand",
    title: "Research the buyer before building",
    summary: "Use direct conversations and credible sources to test whether the problem matters enough to act on.",
    estimatedMinutes: 10,
    objective: "Create a small, honest evidence log that distinguishes observation from inference.",
    sections: [
      {
        heading: "Ask neutral questions",
        body: "Ask people to describe the last time the problem occurred, what they did, what it cost and what they have already tried. Avoid leading questions such as 'Would you buy my service?' Compliments and hypothetical enthusiasm are weaker signals than past behaviour, budget allocation or a request for a concrete next step.",
        takeaways: ["Ask about the last real occurrence.", "Do not pitch before understanding the workflow.", "Capture the person's words without embellishment."]
      },
      {
        heading: "Keep a source trail",
        body: "For each finding, record who or what it came from, when it was captured, the relevant passage or observation, and its limitations. Public reports can describe a sector but rarely prove that a particular buyer will pay you. A small convenience sample cannot establish market size.",
        takeaways: ["Record source, date and context.", "Label assumptions and sample limitations.", "Do not turn an estimate into a verified fact."]
      }
    ],
    exercise: {
      prompt: "Prepare five neutral interview questions and identify three people who fit the buyer description. State what evidence would strengthen or weaken your current hypothesis.",
      deliverable: "A short interview guide and a falsifiable demand hypothesis."
    }
  },
  {
    id: "scope-a-clear-offer",
    title: "Turn the problem into a clear offer",
    summary: "Define a bounded outcome, deliverables and exclusions before discussing price.",
    estimatedMinutes: 9,
    objective: "Draft an offer a buyer can understand, evaluate and decline without ambiguity.",
    sections: [
      {
        heading: "Sell an outcome, not a list of skills",
        body: "A credible offer explains the buyer, the problem, the outcome, what you will deliver, how you will work and the timeframe. Keep the first version narrow enough to deliver consistently. A diagnostic, audit or short implementation sprint is often easier to explain than an open-ended promise.",
        takeaways: ["State the outcome in the buyer's language.", "List tangible deliverables.", "Make the timeframe and working method explicit."]
      },
      {
        heading: "Make the boundaries visible",
        body: "Write down what is excluded, what the buyer must provide, what depends on third parties and what would trigger a change in scope. Do not promise outcomes you cannot control. Price assumptions should be labelled as assumptions until tested with real buyers and delivery costs.",
        takeaways: ["Name exclusions and dependencies.", "Avoid guarantees outside your control.", "Explain the basis of any provisional price."]
      }
    ],
    exercise: {
      prompt: "Draft a one-page offer with buyer, problem, outcome, scope, deliverables, method, timeframe, exclusions and pricing assumptions.",
      deliverable: "A versioned offer draft ready for critical review."
    }
  },
  {
    id: "make-proof-before-promises",
    title: "Create proof before making promises",
    summary: "Build a small sample that demonstrates your method without exposing confidential or third-party information.",
    estimatedMinutes: 8,
    objective: "Choose a safe sample artifact and identify the claims it can and cannot support.",
    sections: [
      {
        heading: "Demonstrate the work",
        body: "A sample may be a worked example, a redacted process map, a short analysis using synthetic data or a clearly labelled demonstration. It should let a buyer inspect how you think and what they would receive. A polished sample is not evidence that a customer has achieved the result.",
        takeaways: ["Choose a sample that mirrors the proposed deliverable.", "Use synthetic or authorised data.", "Label demonstrations and illustrative results clearly."]
      },
      {
        heading: "Audit every claim",
        body: "For each statement in a sample, ask what source supports it, whether the source is current and whether the wording overstates what you know. Remove private data, credentials, patient information and confidential client material unless there is explicit authority and a safe handling process.",
        takeaways: ["Separate capability claims from outcome claims.", "Remove sensitive and unauthorised data.", "Record limitations alongside the sample."]
      }
    ],
    exercise: {
      prompt: "Outline one safe sample artifact. List three claims it demonstrates, the evidence behind each claim and one claim you must not make.",
      deliverable: "A sample brief with a claim-and-evidence check."
    }
  },
  {
    id: "run-a-responsible-market-test",
    title: "Run a responsible market test",
    summary: "Test one clear hypothesis with a defined audience, channel, schedule and success signal.",
    estimatedMinutes: 9,
    objective: "Design a small test that produces interpretable feedback without misleading or pressuring people.",
    sections: [
      {
        heading: "Decide what would count",
        body: "Choose one hypothesis and define the signal before starting. A reply, request for a proposal, paid pilot or referral are different levels of evidence. Record negative and neutral responses too. Do not report interest as revenue or a conversation as a sale.",
        takeaways: ["Choose one hypothesis per test.", "Define the success signal in advance.", "Record the denominator and all outcomes."]
      },
      {
        heading: "Respect the audience",
        body: "Use an appropriate channel, identify yourself honestly, explain why you are contacting the person and make it easy to decline. Follow applicable professional, privacy and marketing rules. Do not scrape private contact details, send repeated unwanted messages or imply endorsement where none exists.",
        takeaways: ["Use appropriate, permission-respecting channels.", "Be transparent about the offer and your role.", "Stop when someone declines or asks not to be contacted."]
      }
    ],
    exercise: {
      prompt: "Write a market-test card with hypothesis, audience, channel, dates, sample size, success signal, stop condition and how you will record negative responses.",
      deliverable: "A bounded test plan with an explicit stop condition."
    }
  },
  {
    id: "define-a-bounded-engagement",
    title: "Define a bounded professional engagement",
    summary: "Turn a broad request into a deliverable engagement with clear responsibilities, limits and decision points.",
    estimatedMinutes: 10,
    objective: "Write an engagement brief that both provider and client can evaluate before work begins.",
    sections: [
      { heading: "Translate the request into a result", body: "Start by restating the client's situation in observable terms. Separate the desired result from the activities they initially request. Agree what will exist at the end of the engagement: a diagnostic, prioritised report, working session, implementation plan or another inspectable deliverable. A deliverable is within your control; a business outcome may depend on the client's team, data, suppliers and decisions.", takeaways: ["Describe the starting situation and intended deliverable.", "Separate outputs you control from outcomes you influence.", "Agree how the client will decide whether the work is usable."] },
      { heading: "Make the working boundary explicit", body: "Document what is included, excluded, supplied by the client, dependent on others and likely to change the fee or schedule. Identify the decision-maker and the person who can provide access to information. A short written scope prevents assumptions from silently becoming obligations.", takeaways: ["List inclusions and exclusions.", "Name client inputs and decision owners by role.", "Agree a change process before scope expands."] }
    ],
    exercise: { prompt: "Draft a one-page engagement brief for a realistic professional service. Include the client situation, intended deliverable, scope, exclusions, client inputs, timeline, decision owner and acceptance criteria.", deliverable: "A bounded engagement brief ready for client review." }
  },
  {
    id: "request-data-responsibly",
    title: "Request and handle client data responsibly",
    summary: "Collect only the information needed for the agreed work and protect it throughout the engagement.",
    estimatedMinutes: 11,
    objective: "Create a minimum-data request with clear purpose, authority, handling and deletion expectations.",
    sections: [
      { heading: "Start with the question", body: "Do not request a dataset simply because it is available. Write down the decision the analysis must support, then identify the smallest fields and time period needed. Prefer aggregated, de-identified or synthetic examples where they can answer the question. Exclude personal, patient, payment or confidential third-party information unless there is a separately reviewed lawful and secure reason to process it.", takeaways: ["Tie every requested field to a defined analytical question.", "Prefer aggregated or de-identified data.", "Do not collect sensitive records for convenience."] },
      { heading: "Agree safe handling before access", body: "Confirm that the client is authorised to share the information and that the purpose is documented. Use an approved transfer and storage method, restrict access to named people, avoid personal email and public links, and record retention and deletion expectations. If the required safeguards are unavailable, pause and redesign the work rather than improvising.", takeaways: ["Confirm authority and purpose.", "Use approved access controls and transfer methods.", "Define retention, return and deletion before collection."] }
    ],
    exercise: { prompt: "Prepare a minimum-data request for a small operational diagnostic. For each field, state why it is needed, whether it can be aggregated, who authorises sharing and when it will be deleted.", deliverable: "A data request and handling checklist." }
  },
  {
    id: "check-data-quality-before-analysis",
    title: "Check data quality before analysis",
    summary: "Find missing, inconsistent and misleading records before drawing conclusions.",
    estimatedMinutes: 10,
    objective: "Produce a transparent data-quality note that states what the available records can and cannot support.",
    sections: [
      { heading: "Profile the dataset", body: "Check date coverage, duplicate rows, missing values, units, category consistency and whether key fields mean the same thing across files. Reconcile totals to a trusted source where possible. Keep an untouched source copy and document every transformation so another person can reproduce the work.", takeaways: ["Check completeness, duplicates and date coverage.", "Confirm units, definitions and source consistency.", "Preserve source data and document transformations."] },
      { heading: "Treat gaps as findings", body: "A missing expiry date is not evidence that stock is safe; an absent transaction is not proof that no sale occurred. Do not fill gaps with invented values. Mark exclusions, assumptions and uncertainty, then decide whether the analysis can proceed, needs clarification or must stop.", takeaways: ["Never convert missing values into convenient facts.", "Show exclusions and assumptions.", "Pause when a data gap changes the decision materially."] }
    ],
    exercise: { prompt: "Using a synthetic dataset or a small table you are authorised to inspect, write a data-quality note covering coverage, missingness, duplicates, unit consistency, exclusions and limitations.", deliverable: "A reproducible data-quality note with a proceed, clarify or stop recommendation." }
  },
  {
    id: "analyse-operational-signals",
    title: "Analyse operational signals without overclaiming",
    summary: "Use simple comparisons and transparent definitions to turn operational records into useful signals.",
    estimatedMinutes: 12,
    objective: "Build a small analysis that links each observation to a source, method and limitation.",
    sections: [
      { heading: "Define measures before calculating", body: "Write the numerator, denominator, time window and unit for every measure. Distinguish counts, rates, values and estimates. Compare like with like, and avoid combining records with incompatible definitions. A chart can make a pattern easier to see, but it cannot repair poor source data.", takeaways: ["Define each measure and time window.", "Keep units and denominators visible.", "Compare equivalent periods and categories."] },
      { heading: "Separate signal from explanation", body: "An unusual pattern is a prompt for investigation, not proof of its cause. State what the records show, what you infer, what else could explain it and what additional evidence would change your view. Where a sample is small or incomplete, say so in the same place as the finding.", takeaways: ["Label observations and interpretations separately.", "Offer plausible alternative explanations.", "State uncertainty beside the finding."] }
    ],
    exercise: { prompt: "Create three operational measures from synthetic or authorised data. For each, document its definition, result, source, limitation and one follow-up question before recommending action.", deliverable: "A short analysis note with three traceable findings." }
  },
  {
    id: "turn-analysis-into-priorities",
    title: "Turn analysis into practical priorities",
    summary: "Convert findings into proportionate actions with owners, timing and review signals.",
    estimatedMinutes: 9,
    objective: "Create a prioritised action plan that makes uncertainty and responsibility visible.",
    sections: [
      { heading: "Prioritise by decision value", body: "A useful recommendation connects a documented problem to an action that is feasible for the client. Consider impact, urgency, effort, reversibility and confidence in the evidence. Do not present a speculative saving as a forecast. Where confidence is low, recommend a small validation step before a costly or irreversible change.", takeaways: ["Connect each action to a specific finding.", "Consider effort, urgency and confidence.", "Validate uncertain assumptions before major changes."] },
      { heading: "Make follow-through observable", body: "Give each action an owner by role, a due date, a first step and a review signal. Identify dependencies and what would cause the action to be paused. Recommendations are not implementation: the client's authorised team decides what to adopt and remains responsible for operational changes.", takeaways: ["Assign an accountable role and review date.", "Define a practical measure of progress.", "Keep implementation decisions with the client."] }
    ],
    exercise: { prompt: "Select two findings from your analysis note and turn them into an action plan with priority, rationale, owner role, first step, due date, review signal and dependency.", deliverable: "A prioritised action plan ready for a client decision." }
  },
  {
    id: "present-findings-clearly",
    title: "Present findings people can act on",
    summary: "Structure a concise report or briefing around decisions, evidence and limitations.",
    estimatedMinutes: 9,
    objective: "Create a decision-focused briefing that a busy stakeholder can understand and challenge.",
    sections: [
      { heading: "Lead with the decision", body: "Open with the question the work was commissioned to answer, the most important findings and the decision required. Put supporting detail after the summary. Use plain language, meaningful labels and charts only where they clarify a comparison. Avoid decorative dashboards that obscure the source or denominator.", takeaways: ["State the question and decision first.", "Use plain language and descriptive labels.", "Make charts explain a comparison rather than decorate."] },
      { heading: "Show the evidence boundary", body: "For every material conclusion, identify the source and period, method, assumptions and limitation. Distinguish client-provided information, your analysis and independently verified facts. Include unresolved questions and avoid implying endorsement, certainty or measured impact that the work does not establish.", takeaways: ["Trace conclusions to sources and methods.", "Label client-provided information and your analysis.", "State limitations and unresolved questions plainly."] }
    ],
    exercise: { prompt: "Draft a two-page decision briefing with an executive summary, three findings, source notes, limitations, recommended actions and decisions required from the client.", deliverable: "A concise, evidence-traceable client briefing." }
  },
  {
    id: "manage-client-feedback",
    title: "Manage feedback and scope changes professionally",
    summary: "Use structured review to improve the work without losing control of scope or evidence.",
    estimatedMinutes: 8,
    objective: "Create a review process that records feedback, decisions and changes transparently.",
    sections: [
      { heading: "Ask for specific review", body: "Invite the client to check factual accuracy, usability and missing context. Ask them to distinguish corrections from preferences and new requests. Record the reviewer role, date, feedback, response and resulting version. A client's approval of a document does not independently verify every claim inside it.", takeaways: ["Request factual and usability feedback separately.", "Record feedback and how it was resolved.", "Keep version history and reviewer role visible."] },
      { heading: "Handle changes deliberately", body: "Compare each new request with the agreed scope. Explain its effect on time, cost, dependencies and quality before accepting it. Keep the original brief and record the approved change. If a requested change would make the work misleading or unsafe, decline that change and explain why.", takeaways: ["Assess impact before accepting scope changes.", "Record approvals and retain prior versions.", "Do not make unsupported or unsafe claims to satisfy a request."] }
    ],
    exercise: { prompt: "Write a change-request log with three sample requests: one correction, one preference and one out-of-scope addition. Record your response and any impact on delivery.", deliverable: "A feedback and change-control log." }
  },
  {
    id: "measure-delivery-and-follow-through",
    title: "Measure delivery and follow-through",
    summary: "Evaluate whether agreed work was delivered and whether the client acted on it.",
    estimatedMinutes: 10,
    objective: "Define a small close-out review that separates delivery quality from downstream outcomes.",
    sections: [
      { heading: "Measure what you control", body: "Track whether agreed deliverables were completed, accepted for review, delivered on time and usable by the intended audience. Record corrections and unresolved items. These measures describe delivery; they do not prove that a client's revenue, costs or operating performance changed.", takeaways: ["Measure delivery against agreed acceptance criteria.", "Record delays, corrections and open items.", "Do not confuse completed work with client outcomes."] },
      { heading: "Review outcomes with context", body: "If the client chooses to track an operational outcome, agree a baseline, measurement period, data source and factors that may influence it. Record whether the client implemented the recommendation and what else changed. Use cautious language about contribution unless the evaluation design supports a stronger conclusion.", takeaways: ["Agree baseline and measurement method in advance.", "Record implementation and external factors.", "Describe contribution cautiously and transparently."] }
    ],
    exercise: { prompt: "Create a close-out scorecard with delivery criteria, client adoption, baseline and follow-up measures, data source, review date and limitations.", deliverable: "A close-out and follow-through scorecard." }
  },
  {
    id: "build-a-repeatable-service",
    title: "Build a repeatable service workflow",
    summary: "Turn a successful engagement process into a consistent, improvable operating method.",
    estimatedMinutes: 9,
    objective: "Document a repeatable workflow without pretending every client or engagement is identical.",
    sections: [
      { heading: "Standardise the reliable parts", body: "Create reusable checklists, templates, quality checks and hand-off steps for work that repeats. Keep client-specific decisions and assumptions separate from the standard method. A template should make good practice easier, not force an unsuitable process onto a different context.", takeaways: ["Standardise repeatable steps and quality checks.", "Keep client-specific assumptions separate.", "Version templates when the method changes."] },
      { heading: "Improve from evidence", body: "After each engagement, review where time was spent, what was misunderstood, which inputs were missing and which deliverables were used. Use that evidence to refine the workflow. Do not treat one positive testimonial or a single successful project as proof that the service is universally effective.", takeaways: ["Review effort, friction and actual use.", "Improve the process from repeated observations.", "Avoid generalising from one engagement."] }
    ],
    exercise: { prompt: "Map your service from first enquiry to close-out. Mark reusable steps, client-specific decisions, quality checks, hand-offs and one improvement to test in the next engagement.", deliverable: "A versioned service delivery playbook." }
  },
  {
    id: "work-within-professional-boundaries",
    title: "Work within professional and ethical boundaries",
    summary: "Recognise when confidentiality, competence, regulation or conflicts require a pause or referral.",
    estimatedMinutes: 10,
    objective: "Prepare a practical boundary checklist for responsible professional work.",
    sections: [
      { heading: "Know the limits of your role", body: "Before accepting work, identify the competence, authority and permissions it requires. Check whether the task is regulated, whether a licence or specialist review is needed and whether you have a conflict of interest. Do not imply a qualification, approval or professional standing you do not hold. Refer or decline work outside your competence.", takeaways: ["Check competence, authority and applicable rules.", "Disclose relevant conflicts.", "Refer or decline work beyond your scope."] },
      { heading: "Protect people and trust", body: "Keep client and third-party information confidential, use it only for the agreed purpose and avoid unnecessary collection. Be transparent about AI assistance and verify material outputs before use. Never fabricate credentials, testimonials, results, client references or evidence. Escalate safety, privacy or legal concerns before continuing.", takeaways: ["Protect confidential and personal information.", "Review AI-assisted work before relying on it.", "Never invent proof, credentials or outcomes."] }
    ],
    exercise: { prompt: "Write a pre-engagement boundary checklist covering competence, authority, confidentiality, data, conflicts, AI use, review requirements, referral triggers and stop conditions.", deliverable: "A professional responsibility checklist for your service." }
  }

];

export type LearningProgressStatus = "not_started" | "in_progress" | "completed";

export type LearningProgressRecord = {
  id: string;
  uid: string;
  lessonId: string;
  pathVersion: number;
  status: Exclude<LearningProgressStatus, "not_started">;
  startedAtMs: number;
  completedAtMs: number | null;
  currentSlideIndex?: number;
  updatedAtMs: number;
  courseId?: string;
  contentVersion?: number;
  contentHash?: string;
};

export type LearningLessonWithProgress = LearningLesson & {
  progress: LearningProgressStatus;
  startedAtMs: number | null;
  completedAtMs: number | null;
  currentSlideIndex: number;
};

export function getLearningLesson(lessonId: string): LearningLesson | null {
  return UPSHIFT_LESSONS.find((lesson) => lesson.id === lessonId) ?? null;
}

export function isLearningLessonId(value: unknown): value is string {
  return typeof value === "string" && getLearningLesson(value) !== null;
}

export function projectLearningPath(
  records: readonly LearningProgressRecord[],
): LearningLessonWithProgress[] {
  const byLesson = new Map<string, LearningProgressRecord>();
  for (const record of records) {
    if (!isLearningLessonId(record.lessonId) || record.pathVersion !== LEARNING_PATH_VERSION) continue;
    const current = byLesson.get(record.lessonId);
    if (!current || record.updatedAtMs > current.updatedAtMs) byLesson.set(record.lessonId, record);
  }
  return UPSHIFT_LESSONS.map((lesson) => {
    const progress = byLesson.get(lesson.id);
    return {
      ...lesson,
      progress: progress?.status ?? "not_started",
      startedAtMs: progress?.startedAtMs ?? null,
      completedAtMs: progress?.completedAtMs ?? null,
      currentSlideIndex: progress?.currentSlideIndex ?? 0,
    };
  });
}
