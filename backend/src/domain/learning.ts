export const LEARNING_PATH_VERSION = 1;

export type LearningLesson = {
  id: string;
  title: string;
  summary: string;
  estimatedMinutes: number;
  objective: string;
  sections: Array<{ heading: string; body: string; takeaways: string[] }>;
  exercise: { prompt: string; deliverable: string };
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
