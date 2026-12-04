import type { EditorialCourseInput } from "../../services/upshiftApi";

export const EDITORIAL_COURSE_TEMPLATES: readonly EditorialCourseInput[] = [
  {
    id: "run-a-responsible-user-research-sprint",
    title: "Run a responsible user research sprint",
    summary: "Plan a focused research round, recruit participants ethically, run useful sessions and turn observations into decisions.",
    audience: "Product, service and professional teams who need reliable evidence about user needs and behaviour.",
    outcomes: [
      "Turn a broad assumption into a focused research objective and answerable questions.",
      "Select a proportionate method and recruit participants who represent the people affected.",
      "Obtain informed consent and handle research data within the agreed purpose.",
      "Separate observed evidence from interpretation and convert findings into prioritised actions."
    ],
    level: "introductory",
    estimatedMinutes: 48,
    topicIds: ["user-research", "service-design", "research-ethics"],
    skillIds: ["research-planning", "interviewing", "evidence-synthesis", "data-responsibility"],
    prerequisiteCourseIds: [],
    relatedCourseIds: [],
    modules: [
      { id: "plan-and-prepare", title: "Plan and prepare", purpose: "Define what the team needs to learn and prepare an ethical, inclusive research round.", lessonIds: ["frame-research-objectives", "recruit-and-consent-participants"] },
      { id: "learn-and-act", title: "Learn and act", purpose: "Run sessions, analyse observations and turn findings into practical next steps.", lessonIds: ["run-sessions-and-synthesize"] }
    ],
    lessons: [
      {
        id: "frame-research-objectives",
        title: "Frame research objectives and questions",
        summary: "Start with a decision the team needs to make, then identify what evidence would make that decision clearer.",
        estimatedMinutes: 14,
        objective: "Produce a one-page research brief with an objective, three answerable questions and a proportionate method.",
        sections: [
          {
            heading: "Start with a decision, not a preferred method",
            body: "Research is useful when it reduces uncertainty that matters. Name the decision the team needs to make, the people affected and the assumptions behind the current proposal. Convert each important assumption into a question that can be investigated. Avoid questions that merely invite participants to approve an idea; ask about recent behaviour, workarounds, constraints and the consequences of the problem.",
            takeaways: ["Name the decision the evidence should inform.", "Separate assumptions from things already observed.", "Write questions that can be answered with evidence."]
          },
          {
            heading: "Choose a proportionate research method",
            body: "Match the method to the question. Interviews can explore experiences and context; usability sessions can reveal where people struggle with a task; surveys can describe patterns across a larger group when the questions are already understood. State what the method cannot establish. A small qualitative round can uncover useful problems, but it does not by itself estimate how common those problems are in a whole population.",
            takeaways: ["Choose methods because they fit the question.", "Include access needs and participant constraints in the plan.", "Record limitations before interpreting findings."]
          }
        ],
        exercise: { prompt: "Choose one service or professional workflow. Write the decision the team must make, three research questions and the method you would use to answer each question.", deliverable: "A one-page research brief with objective, questions, method and limitations." },
        sources: [
          { title: "Plan user research for your service", publisher: "GOV.UK Service Manual", url: "https://www.gov.uk/service-manual/user-research/plan-user-research-for-your-service", accessedAt: "2026-12-04" },
          { title: "Plan a round of user research", publisher: "GOV.UK Service Manual", url: "https://www.gov.uk/service-manual/user-research/plan-round-of-user-research", accessedAt: "2026-12-04" }
        ]
      },
      {
        id: "recruit-and-consent-participants",
        title: "Recruit participants and obtain informed consent",
        summary: "Recruit a useful mix of participants, make sessions accessible and explain clearly how their information will be used.",
        estimatedMinutes: 16,
        objective: "Prepare a recruitment brief and a participant information and consent checklist.",
        sections: [
          {
            heading: "Recruit for the question you are asking",
            body: "Describe the people whose experience is relevant to the research and why. Consider different levels of experience, devices, environments, language and access needs. Be transparent about incentives and selection criteria. Do not treat convenience samples as representative of everyone. Plan enough time to recruit and confirm participants, and provide practical information about the session in advance.",
            takeaways: ["Recruit against explicit criteria linked to the research question.", "Plan for access needs and reasonable adjustments.", "Explain the session and any incentive before participation."]
          },
          {
            heading: "Consent is an ongoing agreement",
            body: "Before collecting notes or recordings, explain the research purpose, what data will be collected, who will see it, how it will be stored and when it will be deleted. Participation must be voluntary. Explain that a participant can pause or withdraw, and stop collecting or using material when consent is withdrawn. Collect only information needed for the agreed purpose and protect identifying details in notes and recordings.",
            takeaways: ["Obtain informed consent before the research activity begins.", "Use data only in ways participants have agreed to.", "Keep consent records and research data secure and reviewable."]
          }
        ],
        exercise: { prompt: "Write a short recruitment brief and a participant checklist covering purpose, activities, recording, access needs, data use, retention and withdrawal.", deliverable: "A recruitment brief and an informed-consent checklist ready for local privacy review." },
        sources: [
          { title: "Getting informed consent for user research", publisher: "GOV.UK Service Manual", url: "https://www.gov.uk/service-manual/user-research/getting-users-consent-for-research", accessedAt: "2026-12-04" },
          { title: "Taking notes and recording user research sessions", publisher: "GOV.UK Service Manual", url: "https://www.gov.uk/service-manual/user-research/taking-notes-and-recording-user-research-sessions", accessedAt: "2026-12-04" }
        ]
      },
      {
        id: "run-sessions-and-synthesize",
        title: "Run research sessions and synthesize findings",
        summary: "Facilitate focused sessions, capture what happened and move from observations to evidence-backed actions.",
        estimatedMinutes: 18,
        objective: "Create a short findings summary that distinguishes direct observations, interpretations and proposed actions.",
        sections: [
          {
            heading: "Facilitate without leading the participant",
            body: "Use a discussion guide as a flexible aid rather than a script that forces a predetermined answer. Ask participants to describe what they did, what they expected and what happened. Give them time to think. Avoid praising or correcting responses in ways that signal a preferred answer. Record what was seen or heard as accurately as possible, and keep recordings only where consent and local policy permit.",
            takeaways: ["Ask neutral questions about real tasks and recent experiences.", "Capture direct observations separately from your interpretation.", "Respect participant comfort and consent throughout the session."]
          },
          {
            heading: "Turn observations into findings and actions",
            body: "Review notes soon after each session. Write one observation per note, group related observations and look for patterns as well as differences. A finding should explain what the evidence suggests, identify uncertainty and avoid claiming more than the sample supports. Translate findings into actions, owners and questions that need further research. Share a concise account with the team so evidence informs the next decision.",
            takeaways: ["Analyse close to the research while details are fresh.", "Distinguish repeated patterns from isolated observations.", "Link every recommendation to evidence and stated limitations."]
          }
        ],
        exercise: { prompt: "Use a small set of anonymised observations from a workflow. Group them into themes, write two evidence-backed findings and propose one next action for each.", deliverable: "A concise findings note with observations, themes, limitations and prioritised actions." },
        sources: [
          { title: "Analyse a research session", publisher: "GOV.UK Service Manual", url: "https://www.gov.uk/service-manual/user-research/analyse-a-research-session", accessedAt: "2026-12-04" },
          { title: "Taking notes and recording user research sessions", publisher: "GOV.UK Service Manual", url: "https://www.gov.uk/service-manual/user-research/taking-notes-and-recording-user-research-sessions", accessedAt: "2026-12-04" }
        ]
      }
    ]
  },
  {
    id: "plan-and-deliver-a-bounded-professional-project",
    title: "Plan and deliver a bounded professional project",
    summary: "Translate an intended outcome into a realistic plan, deliver work in manageable increments and report progress using evidence.",
    audience: "Professionals leading a small service improvement, client engagement or cross-functional project.",
    outcomes: [
      "Define a clear outcome, measurable objectives and boundaries for a piece of work.",
      "Create a visible roadmap that reflects dependencies, capacity and uncertainty.",
      "Break delivery into manageable increments with clear acceptance criteria.",
      "Use evidence to report progress, adapt priorities and communicate risks."
    ],
    level: "introductory",
    estimatedMinutes: 46,
    topicIds: ["project-delivery", "planning", "measurement"],
    skillIds: ["scoping", "prioritisation", "roadmapping", "progress-reporting"],
    prerequisiteCourseIds: [],
    relatedCourseIds: ["run-a-responsible-user-research-sprint"],
    modules: [
      { id: "define-and-plan", title: "Define and plan", purpose: "Set the outcome, boundaries and delivery approach before committing to detailed work.", lessonIds: ["define-project-outcomes-and-scope", "build-a-practical-roadmap"] },
      { id: "deliver-and-adapt", title: "Deliver and adapt", purpose: "Make progress visible, learn from delivery and adjust the plan responsibly.", lessonIds: ["measure-progress-and-adapt"] }
    ],
    lessons: [
      {
        id: "define-project-outcomes-and-scope",
        title: "Define project outcomes and scope",
        summary: "Create a shared definition of success and make explicit what the project will and will not deliver.",
        estimatedMinutes: 14,
        objective: "Write a project brief with an outcome, measurable objectives, boundaries and acceptance criteria.",
        sections: [
          {
            heading: "Describe the outcome before listing activities",
            body: "An activity is something the team does; an outcome is the change the work is intended to create. Write a short statement of the intended benefit, then identify a small number of measurable objectives that would indicate progress. Record the baseline where possible and state what evidence will be used. Avoid treating completion of tasks as proof that the intended benefit has been achieved.",
            takeaways: ["Describe the change the work is intended to create.", "Use measurable objectives rather than vague aspirations.", "Separate delivery outputs from downstream outcomes."]
          },
          {
            heading: "Make the boundary explicit",
            body: "List what is included, what is excluded, who makes decisions and who must contribute. Define acceptance criteria for the deliverables and record dependencies, constraints and material risks. A bounded project is not a promise that nothing will change; it is a shared starting point for deciding whether a change is necessary and what it means for time, cost and quality.",
            takeaways: ["State inclusions and exclusions.", "Agree decision rights and acceptance criteria.", "Record dependencies and assumptions early."]
          }
        ],
        exercise: { prompt: "Choose a small improvement project. Define its intended outcome, three measurable objectives, in-scope work, exclusions, key dependencies and acceptance criteria.", deliverable: "A one-page project brief that another team member can understand and challenge." },
        sources: [
          { title: "Planning in agile", publisher: "GOV.UK Service Manual", url: "https://www.gov.uk/service-manual/agile-delivery/planning-agile", accessedAt: "2026-12-04" },
          { title: "Agile delivery", publisher: "GOV.UK Service Manual", url: "https://www.gov.uk/service-manual/agile-delivery", accessedAt: "2026-12-04" }
        ]
      },
      {
        id: "build-a-practical-roadmap",
        title: "Build a practical roadmap",
        summary: "Turn objectives into a visible sequence of work that can adapt as evidence and constraints change.",
        estimatedMinutes: 16,
        objective: "Create a prioritised roadmap with an immediate delivery increment, dependencies and review points.",
        sections: [
          {
            heading: "Plan at the right level of detail",
            body: "Describe the long-term direction at a high level and make the next increment more specific. Break outcomes into deliverables or user stories that can be completed and checked. Prioritise work by value, urgency, risk and dependencies rather than by whoever asks most loudly. Keep the roadmap visible and revisit it when new evidence changes what matters.",
            takeaways: ["Keep near-term plans more detailed than distant work.", "Prioritise by value, risk and dependencies.", "Make the roadmap visible to the people doing and relying on the work."]
          },
          {
            heading: "Plan for capacity and uncertainty",
            body: "Estimate work with the people who will deliver it. Include time for review, coordination, testing and unexpected issues. Identify external decisions or inputs that could block progress. Avoid treating a roadmap as a guaranteed date-by-date promise when important assumptions are unresolved. Use regular planning points to update sequence and scope while preserving the intended outcome.",
            takeaways: ["Plan with the delivery team, not around them.", "Make dependencies and uncertainty visible.", "Revisit scope and sequence as evidence changes."]
          }
        ],
        exercise: { prompt: "Break your project brief into a small roadmap. Identify the first deliverable, later work, dependencies, capacity assumptions and the next review point.", deliverable: "A one-page roadmap with a clearly defined first increment and visible dependencies." },
        sources: [
          { title: "Planning in agile", publisher: "GOV.UK Service Manual", url: "https://www.gov.uk/service-manual/agile-delivery/planning-agile", accessedAt: "2026-12-04" }
        ]
      },
      {
        id: "measure-progress-and-adapt",
        title: "Measure progress and adapt",
        summary: "Report delivery honestly, use evidence to identify blockers and adjust priorities without creating unnecessary reporting overhead.",
        estimatedMinutes: 16,
        objective: "Prepare a short progress update with completed outcomes, evidence, risks, decisions and next steps.",
        sections: [
          {
            heading: "Report progress that supports decisions",
            body: "A useful update tells stakeholders what changed, what evidence supports the status, what is blocked and which decision is needed. Show progress against the agreed objectives and deliverables. Distinguish work completed from benefits observed. Use existing delivery information where possible so reporting does not become a separate activity that takes time away from the work.",
            takeaways: ["Report evidence, not optimism.", "Separate completed work from achieved outcomes.", "Make decisions and blockers explicit."]
          },
          {
            heading: "Adapt the plan without losing accountability",
            body: "When new information arrives, explain what changed and why. Revisit priorities, capacity, risks and dependencies with the people affected. Record decisions and their consequences for scope or timing. Keep the original objective visible so adaptation improves the route to the outcome rather than quietly replacing the goal.",
            takeaways: ["Explain why priorities changed.", "Record the impact of scope and timing decisions.", "Keep the intended outcome visible as the plan evolves."]
          }
        ],
        exercise: { prompt: "Write a weekly update for your project. Include the objective, completed evidence, current risks, a decision needed and the next increment.", deliverable: "A concise, evidence-led progress update that supports a real decision." },
        sources: [
          { title: "Measuring and reporting progress", publisher: "GOV.UK Service Manual", url: "https://www.gov.uk/service-manual/agile-delivery/measuring-reporting-progress", accessedAt: "2026-12-04" },
          { title: "Planning in agile", publisher: "GOV.UK Service Manual", url: "https://www.gov.uk/service-manual/agile-delivery/planning-agile", accessedAt: "2026-12-04" }
        ]
      }
    ]
  }
];
