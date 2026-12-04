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
  },
  {
    id: "run-a-safe-and-reliable-community-pharmacy",
    title: "Run a safe and reliable community pharmacy",
    summary: "Build dependable daily operations for a Nigerian community pharmacy: premises readiness, supplier checks, receiving, stock control, storage, recalls and continuous improvement.",
    audience: "Community pharmacists, superintendent pharmacists, pharmacy owners and pharmacy teams working under pharmacist supervision.",
    outcomes: [
      "Translate applicable PCN premises requirements into a practical opening and daily-readiness checklist.",
      "Assess supplier and product legitimacy before accepting pharmaceutical stock.",
      "Receive, document, store and trace stock using batch, expiry and condition checks.",
      "Apply FEFO, stock-count and replenishment methods without compromising product quality.",
      "Quarantine and escalate expired, damaged, temperature-exposed, returned or recalled products.",
      "Use SOPs, incident records and self-inspection findings to improve operational reliability."
    ],
    level: "intermediate",
    estimatedMinutes: 96,
    topicIds: ["community-pharmacy", "pharmacy-operations", "inventory-management", "quality-assurance", "regulatory-compliance"],
    skillIds: ["premises-readiness", "supplier-due-diligence", "stock-receiving", "inventory-control", "cold-chain-awareness", "traceability", "quality-improvement"],
    prerequisiteCourseIds: [],
    relatedCourseIds: ["plan-and-deliver-a-bounded-professional-project"],
    modules: [
      { id: "premises-and-governance", title: "Set up a compliant operating environment", purpose: "Translate applicable premises standards into clear responsibilities, safe workflow and controlled procedures.", lessonIds: ["prepare-the-premises-and-daily-workflow", "build-operational-sops-and-records"] },
      { id: "procurement-and-receiving", title: "Buy and receive stock responsibly", purpose: "Use supplier due diligence and a repeatable receiving process to protect product quality and traceability.", lessonIds: ["qualify-suppliers-and-plan-replenishment", "receive-and-record-pharmaceutical-stock"] },
      { id: "stock-quality-and-control", title: "Protect stock throughout its life", purpose: "Control storage, stock rotation, counts, expiry, returns and recall actions.", lessonIds: ["organise-storage-and-control-inventory", "manage-expiry-returns-and-recalls"] },
      { id: "assurance-and-improvement", title: "Verify and improve operational performance", purpose: "Use practical measures, self-inspection and corrective action to sustain reliable service.", lessonIds: ["audit-performance-and-close-the-loop"] }
    ],
    lessons: [
      {
        id: "prepare-the-premises-and-daily-workflow",
        title: "Prepare the premises and daily workflow",
        summary: "Design the physical environment and daily opening checks around safe, orderly pharmaceutical service delivery.",
        estimatedMinutes: 14,
        objective: "Produce a premises-readiness checklist and a simple workflow map for a community pharmacy.",
        sections: [
          {
            heading: "Start with the applicable regulatory baseline",
            body: "The Pharmacy Council of Nigeria (PCN) regulates pharmaceutical premises and practice. Its Guidelines for Location, Structure and Inspection of Pharmaceutical Premises, effective 3 January 2025, describe requirements covering location, structure, facilities and inspection. Before applying a checklist, confirm the current version, the premises category and any later regulations or directions that apply to the specific site. A learning template is not a substitute for PCN approval, inspection or professional legal advice. Record the responsible Superintendent Pharmacist, current premises registration and relevant professional licences, and assign an owner to monitor renewal dates and regulatory notices.",
            takeaways: ["Check the current PCN requirements for the exact premises category.", "Keep premises registration and pharmacist licence status visible and current.", "Assign named owners to readiness checks and regulatory follow-up."]
          },
          {
            heading: "Make the layout support safe service",
            body: "Map the journey from prescription receipt and clinical assessment through dispensing, counselling, waiting and storage. PCN's 2025 premises guidance calls for demarcated dispensing, counselling and pharmaceutical-care, waiting and storage areas, and a layout that supports efficient service delivery. Check that shelves are orderly, the environment is clean, lighting and ventilation are adequate, and temperature and humidity monitoring equipment is available where required. Identify restricted areas and ensure scheduled prescription medicines are secured as required. Confirm that any refrigerator used for thermolabile preparations is functional and dedicated to that purpose. Do not invent a universal storage temperature: follow each product's approved label and applicable guidance.",
            takeaways: ["Keep dispensing, counselling, waiting and storage functions clearly arranged.", "Check environmental conditions against product-specific storage requirements.", "Secure restricted products and limit access to authorised personnel."]
          }
        ],
        exercise: { prompt: "Walk through a real or hypothetical community pharmacy. Map the patient and product journeys, then create a daily opening checklist covering premises condition, staff accountability, licences, environmental monitoring, refrigerator checks where applicable, restricted storage and housekeeping.", deliverable: "A one-page workflow map and a daily premises-readiness checklist with an owner and escalation route for each critical check." },
        sources: [
          { title: "Guidelines for Location, Structure and Inspection of Pharmaceutical Premises (effective 3 January 2025)", publisher: "Pharmacy Council of Nigeria", url: "https://pcn.gov.ng/wp-content/uploads/2025/05/Guidelines-for-Inspection-of-Pharmaceutical-Premises-January-2025.pdf", accessedAt: "2026-12-04" },
          { title: "Pharmacy Council of Nigeria Act and regulations", publisher: "Pharmacy Council of Nigeria", url: "https://pcn.gov.ng/about-pharmacy-council-nigeria/pcn-laws/", accessedAt: "2026-12-04" }
        ]
      },
      {
        id: "build-operational-sops-and-records",
        title: "Build operational SOPs and reliable records",
        summary: "Turn recurring pharmacy activities into controlled procedures, clear responsibilities and retrievable records.",
        estimatedMinutes: 12,
        objective: "Draft an SOP register and a minimum record set for the pharmacy's critical operating processes.",
        sections: [
          {
            heading: "Use SOPs to make critical work repeatable",
            body: "Start with activities where an error could affect product quality, patient safety, traceability or regulatory compliance: receiving, storage monitoring, stock rotation, controlled-product handling, returns, recalls, complaints, cleaning, incident escalation and disposal. Each SOP should identify its purpose, scope, responsible role, required materials, ordered steps, records, exception handling and review date. Keep version control, approval and training evidence. When a procedure changes, prevent staff from accidentally using superseded copies. Adapt the procedure to the premises and current national requirements rather than copying a wholesaler's process without review.",
            takeaways: ["Prioritise procedures by risk and operational importance.", "Give every SOP an owner, approval, version and review date.", "Train affected staff and retire superseded versions."]
          },
          {
            heading: "Make records useful and retrievable",
            body: "Records should allow the pharmacy to reconstruct what happened: which product, which batch, what quantity, when, from whom, to whom where applicable, and which staff member completed or authorised the action. PCN's premises guidance identifies purchase and sales records and patient medication-profile records where applicable. NAFDAC's 2024 Good Storage and Distribution Practices (GSDP) guidance describes documentation and traceability expectations for distribution activities and pharmacy retailers. Apply the retention period required by the relevant law, regulator and record type; do not assume one retention period applies to every pharmacy record. Restrict access, protect confidentiality and back up electronic records.",
            takeaways: ["Capture enough detail to trace a product and reconstruct an event.", "Apply the correct retention rule to each record type.", "Protect confidentiality, access and backup integrity."]
          }
        ],
        exercise: { prompt: "Create a controlled SOP register for receiving, temperature monitoring, stock rotation, returns and recalls. For one process, draft the purpose, responsible role, steps, exception route, record produced, approval and review date.", deliverable: "An SOP register and one review-ready operating procedure with a linked record template." },
        sources: [
          { title: "NAFDAC Good Storage and Distribution Practices Guidelines for Pharmaceutical Products (effective 26 November 2024)", publisher: "National Agency for Food and Drug Administration and Control", url: "https://www.nafdac.gov.ng/wp-content/uploads/Files/Resources/Guidelines/PMS_Guidelines_2024/NAFDAC-Good-Storage-and-Distribution-Practice-Guidelines-For-Pharmaceutical-Products-1.pdf", accessedAt: "2026-12-04" },
          { title: "Guidelines for Location, Structure and Inspection of Pharmaceutical Premises (effective 3 January 2025)", publisher: "Pharmacy Council of Nigeria", url: "https://pcn.gov.ng/wp-content/uploads/2025/05/Guidelines-for-Inspection-of-Pharmaceutical-Premises-January-2025.pdf", accessedAt: "2026-12-04" }
        ]
      },
      {
        id: "qualify-suppliers-and-plan-replenishment",
        title: "Qualify suppliers and plan replenishment",
        summary: "Reduce procurement risk by checking supplier legitimacy, product authorisation, demand and purchasing assumptions.",
        estimatedMinutes: 13,
        objective: "Build a supplier due-diligence checklist and a replenishment decision sheet for selected stock lines.",
        sections: [
          {
            heading: "Verify who you are buying from",
            body: "Do not treat a low price, familiar salesperson or urgent offer as evidence of legitimacy. NAFDAC's 2024 GSDP guidance calls for due diligence when entering arrangements with new suppliers, including checks on reputation, reliability, suspiciously large offers and out-of-range prices. Confirm the supplier's identity and relevant authorisation, retain documentary evidence, and verify that products intended for the Nigerian market have valid NAFDAC authorisation. Escalate unclear product status, unusual supply routes, damaged seals or suspected falsification to the responsible pharmacist and appropriate authority. Do not place questionable stock into saleable inventory while checks are unresolved.",
            takeaways: ["Verify supplier identity and relevant authorisation before purchase.", "Investigate unusually low prices, unusual quantities and inconsistent documentation.", "Check product authorisation and retain evidence of due diligence."]
          },
          {
            heading: "Replenish against demand and risk",
            body: "Use sales history, current usable stock, supplier lead time, seasonal variation, service criticality and cash constraints to inform orders. Separate stock that is available for sale from quarantined, expired, recalled or otherwise unusable stock. A simple reorder point can begin with expected demand during lead time plus a justified buffer, but the assumptions must be reviewed for volatile demand and unreliable supply. Avoid buying large quantities solely to obtain a discount when expiry exposure, storage capacity or working capital makes the purchase unsafe. For slow-moving products, consider smaller and more frequent orders where feasible.",
            takeaways: ["Base orders on usable stock and realistic demand during lead time.", "Include expiry risk, supplier reliability, storage capacity and cash flow.", "Document why an exception or unusually large order is justified."]
          }
        ],
        exercise: { prompt: "Select five frequently used stock lines. For each, document the supplier checks, average demand, lead time, usable stock, expiry exposure and proposed reorder point. Add an escalation rule for a suspicious offer or unverified product.", deliverable: "A supplier due-diligence checklist and a five-line replenishment worksheet with explicit assumptions." },
        sources: [
          { title: "NAFDAC Good Storage and Distribution Practices Guidelines for Pharmaceutical Products — supplier qualification and operational management", publisher: "National Agency for Food and Drug Administration and Control", url: "https://www.nafdac.gov.ng/wp-content/uploads/Files/Resources/Guidelines/PMS_Guidelines_2024/NAFDAC-Good-Storage-and-Distribution-Practice-Guidelines-For-Pharmaceutical-Products-1.pdf", accessedAt: "2026-12-04" },
          { title: "Drug Guidelines", publisher: "National Agency for Food and Drug Administration and Control", url: "https://nafdac.gov.ng/drugs/drug-guidelines/", accessedAt: "2026-12-04" }
        ]
      },
      {
        id: "receive-and-record-pharmaceutical-stock",
        title: "Receive and record pharmaceutical stock",
        summary: "Use a consistent receipt check to prevent damaged, unsuitable or untraceable stock entering saleable inventory.",
        estimatedMinutes: 14,
        objective: "Create a receiving checklist and demonstrate a traceable receipt record using a sample delivery.",
        sections: [
          {
            heading: "Inspect before accepting into saleable stock",
            body: "Match the delivery to the purchase order and supplier documentation. Check product name, dosage form, strength, pack size, quantity, batch number, expiry date, NAFDAC registration details where applicable, packaging integrity and evidence of tampering or damage. Confirm that transport and storage conditions were suitable for the product, including temperature-sensitive items. Record discrepancies and photograph or otherwise document damage where appropriate. If authenticity, identity, condition or required temperature history cannot be established, segregate the affected goods and refer the decision to the responsible pharmacist; do not quietly accept them into saleable stock.",
            takeaways: ["Match the goods received to the order and supplier records.", "Inspect identity, batch, expiry, packaging and transport condition.", "Quarantine unresolved discrepancies instead of making stock available."]
          },
          {
            heading: "Preserve batch-level traceability",
            body: "Record the date received, product identity and strength, quantity, supplier name and address, batch number, expiry or other date marking, receipt condition and the person who checked the delivery. NAFDAC's GSDP guidance specifies key receipt and dispatch information and expects records that support traceability. Where a system uses barcode scanning, confirm that the scanned data are accurate and that corrections remain auditable. A stock card or digital record should not erase the original transaction history. Reconcile accepted, rejected and quarantined quantities so the physical shelf and inventory record agree.",
            takeaways: ["Record batch and expiry information at receipt, not later from memory.", "Keep an audit trail for corrections and adjustments.", "Reconcile accepted, rejected and quarantined quantities."]
          }
        ],
        exercise: { prompt: "Use a sample supplier invoice and delivery note. Build a receipt record that captures product, strength, quantity, supplier, batch, expiry, condition, temperature evidence where relevant, discrepancies and disposition. Mark which items would be quarantined pending review.", deliverable: "A completed sample goods-received record and a receiving checklist suitable for staff training." },
        sources: [
          { title: "NAFDAC Good Storage and Distribution Practices Guidelines for Pharmaceutical Products — documentation, receipt and dispatch", publisher: "National Agency for Food and Drug Administration and Control", url: "https://www.nafdac.gov.ng/wp-content/uploads/Files/Resources/Guidelines/PMS_Guidelines_2024/NAFDAC-Good-Storage-and-Distribution-Practice-Guidelines-For-Pharmaceutical-Products-1.pdf", accessedAt: "2026-12-04" }
        ]
      },
      {
        id: "organise-storage-and-control-inventory",
        title: "Organise storage and control inventory",
        summary: "Protect product quality through suitable storage, FEFO rotation, routine counts and temperature-excursion response.",
        estimatedMinutes: 16,
        objective: "Design a stock-location and FEFO plan with an environmental monitoring and discrepancy-escalation routine.",
        sections: [
          {
            heading: "Store products according to their requirements",
            body: "Keep storage areas clean, dry, secure and within the limits specified for the products held. NAFDAC's 2024 GSDP guidance calls for orderly storage, products kept off the floor with space for cleaning and inspection, controlled access and clear segregation of quarantined, rejected, returned, recalled and suspected counterfeit products. Use suitable shelving and identify locations so staff can retrieve and inspect stock without mixing statuses. Monitor and document temperature and humidity where relevant, and use a dedicated functional refrigerator for thermolabile preparations in line with applicable PCN premises guidance. Follow product labelling and approved instructions; never improvise a storage range.",
            takeaways: ["Keep stock clean, secure, organised and protected from environmental hazards.", "Separate saleable stock from every non-saleable or uncertain status.", "Monitor conditions against product-specific requirements and act on excursions."]
          },
          {
            heading: "Rotate and count stock intelligently",
            body: "Use First-Expired, First-Out (FEFO): make the batch with the earliest expiry the next eligible batch for supply, provided it remains suitable and saleable. FEFO is not permission to supply an expired or compromised product. Place near-expiry items where they can be identified and reviewed without bypassing professional judgement or local policy. Conduct risk-based cycle counts, investigate variances and document adjustments with an authorised reason. Review stock-outs, dead stock, losses, expiry write-offs and supplier lead-time performance. Inventory software helps only when receipts, sales, returns, transfers and adjustments are recorded accurately and access is controlled.",
            takeaways: ["Use FEFO while checking that each product remains eligible for supply.", "Count high-risk and high-value lines more frequently where justified.", "Investigate variances instead of masking them with unexplained adjustments."]
          }
        ],
        exercise: { prompt: "Create a simple shelf map and FEFO routine for a sample inventory containing multiple batches and expiry dates. Add a weekly count plan, a temperature log review and a decision path for a recorded excursion.", deliverable: "A storage map, FEFO rotation checklist, cycle-count schedule and temperature-excursion escalation flow." },
        sources: [
          { title: "NAFDAC Good Storage and Distribution Practices Guidelines for Pharmaceutical Products — premises, warehousing, storage and storage", publisher: "National Agency for Food and Drug Administration and Control", url: "https://www.nafdac.gov.ng/wp-content/uploads/Files/Resources/Guidelines/PMS_Guidelines_2024/NAFDAC-Good-Storage-and-Distribution-Practice-Guidelines-For-Pharmaceutical-Products-1.pdf", accessedAt: "2026-12-04" },
          { title: "Guidelines for Location, Structure and Inspection of Pharmaceutical Premises (effective 3 January 2025)", publisher: "Pharmacy Council of Nigeria", url: "https://pcn.gov.ng/wp-content/uploads/2025/05/Guidelines-for-Inspection-of-Pharmaceutical-Premises-January-2025.pdf", accessedAt: "2026-12-04" }
        ]
      },
      {
        id: "manage-expiry-returns-and-recalls",
        title: "Manage expiry, returns and recalls",
        summary: "Prevent unsuitable products returning to circulation and respond to recalls with speed, evidence and accountability.",
        estimatedMinutes: 14,
        objective: "Prepare a quarantine and recall action record that can identify affected batches and document final disposition.",
        sections: [
          {
            heading: "Control products that cannot be supplied",
            body: "Expired, damaged, returned, recalled, suspected falsified or temperature-compromised products must not remain mixed with saleable stock. Identify the product and batch, segregate it physically or through a validated access-controlled electronic status, label the reason and date, and restrict access. A returned product should not automatically be returned to saleable stock: assess its history, integrity, storage conditions, security and the applicable policy before any authorised decision. Keep an exception register showing the responsible person, investigation, decision and disposition. Disposal must follow applicable law, regulator guidance and an approved process.",
            takeaways: ["Quarantine immediately when product suitability is uncertain.", "Do not resell returned stock without an authorised, documented assessment.", "Record the investigation and final disposition for each affected batch."]
          },
          {
            heading: "Make recall response traceable",
            body: "Maintain a process for receiving and verifying recall notices, identifying affected products and batches, stopping supply, segregating stock, notifying relevant parties and documenting quantities recovered or otherwise accounted for. Use purchase and sales records to trace stock movement as far as the available records allow. Escalate promptly to the Superintendent Pharmacist and follow the instructions of the relevant authority and marketing authorisation holder. After the immediate response, investigate why the product reached the pharmacy, whether similar batches are affected and what corrective action will prevent recurrence. Do not substitute an informal message thread for a controlled recall record.",
            takeaways: ["Identify affected batches and stop further supply promptly.", "Reconcile stock on hand and stock already supplied using traceable records.", "Document communications, decisions, outcomes and preventive actions."]
          }
        ],
        exercise: { prompt: "Run a tabletop recall exercise using a fictional product and batch. Trace receipts and sales, identify stock on hand, record who must be notified, quarantine affected units and document the final reconciliation and corrective action.", deliverable: "A recall action log, batch reconciliation and corrective/preventive action record." },
        sources: [
          { title: "NAFDAC Good Storage and Distribution Practices Guidelines for Pharmaceutical Products — complaints, recalls, returned products and disposal", publisher: "National Agency for Food and Drug Administration and Control", url: "https://www.nafdac.gov.ng/wp-content/uploads/Files/Resources/Guidelines/PMS_Guidelines_2024/NAFDAC-Good-Storage-and-Distribution-Practice-Guidelines-For-Pharmaceutical-Products-1.pdf", accessedAt: "2026-12-04" }
        ]
      },
      {
        id: "audit-performance-and-close-the-loop",
        title: "Audit performance and close the improvement loop",
        summary: "Use practical operating measures, independent checks and corrective action to make pharmacy operations more reliable.",
        estimatedMinutes: 13,
        objective: "Create a small pharmacy operations scorecard and a documented self-inspection action plan.",
        sections: [
          {
            heading: "Measure signals that lead to action",
            body: "Choose a small set of measures that reflect service reliability and product quality: stock-out frequency for priority lines, expiry and write-off value, inventory record accuracy, unresolved receipt discrepancies, temperature-log completion, recall reconciliation time and overdue corrective actions. Define each measure, its data source, review frequency, owner and threshold for escalation. Interpret results in context: a low expiry value is not evidence of good practice if stock-outs or unsafe purchasing are increasing. Use existing transaction and monitoring records where possible so reporting supports the work rather than creating a second administrative burden.",
            takeaways: ["Use clear definitions, owners and data sources for each measure.", "Balance availability, quality, loss and compliance indicators.", "Turn exceptions into decisions rather than reporting numbers without action."]
          },
          {
            heading: "Inspect, investigate and verify improvement",
            body: "NAFDAC's GSDP guidance describes self-inspection as a way to check implementation and compliance, record findings and trigger corrective and preventive actions. Use a planned checklist and an appropriately competent person; where independence is needed, avoid asking someone to sign off their own work without a second check. Record the observation, risk, likely cause, immediate containment, corrective action, owner and due date. Verify that the action worked before closing it. Repeated findings may indicate a process, training, staffing or system problem rather than an isolated staff mistake. Escalate significant patient-safety or regulatory concerns through the appropriate professional and regulatory channels.",
            takeaways: ["Record findings and risk, not just a pass/fail tick.", "Assign corrective actions with owners, dates and effectiveness checks.", "Look for system causes when the same issue recurs."]
          }
        ],
        exercise: { prompt: "Design a monthly scorecard with five operational measures and a short self-inspection checklist. Use three fictional findings to write a corrective-action plan with owners, deadlines and effectiveness checks.", deliverable: "A monthly pharmacy operations scorecard and a self-inspection report with a verified CAPA action plan." },
        sources: [
          { title: "NAFDAC Good Storage and Distribution Practices Guidelines for Pharmaceutical Products — self-inspection", publisher: "National Agency for Food and Drug Administration and Control", url: "https://www.nafdac.gov.ng/wp-content/uploads/Files/Resources/Guidelines/PMS_Guidelines_2024/NAFDAC-Good-Storage-and-Distribution-Practice-Guidelines-For-Pharmaceutical-Products-1.pdf", accessedAt: "2026-12-04" },
          { title: "Inspection, Monitoring and Quality Assurance Department", publisher: "Pharmacy Council of Nigeria", url: "https://pcn.gov.ng/about-pharmacy-council-nigeria/department-units/inspection-monitoring-and-quality-assurance-department/", accessedAt: "2026-12-04" }
        ]
      }
    ]
  }
];
