# UPSHIFT on Quizare — Product and Integration Blueprint

**Document ID:** UPSHIFT-INT-001  
**Status:** Living product and engineering source of truth  
**Version:** 1.8.49  
**Prepared:** 5 December 2026  
**Implementation repository:** maxxmitchy/quizare  
**Product:** UPSHIFT  
**Product references:** Original Google Primer product; maxxmitchy/Primer (read-only conceptual/reference prototype)  
**Implementation branch:** main (all implementation and verification changes are committed directly to main; no delivery branches or pull requests)

| Baseline | Commit / result |
|---|---|
| Quizare main after UPSHIFT shell and Advancement backend merges | `4685b7b08016ddf3059917985ba6d8c1664e704e` |
| Quizare main after persisted Today/Build journey (PR #8) | `b8aacba1be4e2945c88be508158da6df901aa04f` |
| Current persisted Today delivery | PR #8 merged to `main`; merge commit `b8aacba1be4e2945c88be508158da6df901aa04f` |
| Quizare local quality baseline | Passed on 1 December 2026; see section 1.2 |

This blueprint defines how the existing Quizare application evolves into UPSHIFT. It is the shared product and engineering authority for accepted decisions, proposed work, implementation progress and verification.

**This is not a code merge between the Quizare and Primer repositories.** Quizare is the only implementation home for UPSHIFT. Google Primer is a product-design precedent. `maxxmitchy/Primer` is a reference prototype that helps us examine and reason about selected learning and practical-development ideas. Neither Primer is an implementation dependency, target runtime, target database, migration source or second application to maintain.

The blueprint does not authorise production data changes, payment activation, external integrations or irreversible operations without the relevant jointly accepted decision and release gate.

---

## 0. Executive decision

### 0.1 The accepted product direction

**Evolve Quizare into the foundation of UPSHIFT. UPSHIFT—not Primer—is the product we are building.**

The work is to bring the Quizare application and the UPSHIFT vision together into one coherent platform. We are not trying to reproduce Google Primer as a standalone product, and we are not merging two codebases.

Quizare gives UPSHIFT an existing application foundation: authentication, trusted backend, user and role infrastructure, assessment and competition workflows, question governance, results and operational safeguards.

UPSHIFT supplies the wider product proposition: a platform that helps people become more capable, productive and successful through a combination of personal coaching, structured advancement, learning, practical execution and an AI workforce.

The intended experience is one product:

- One product identity: UPSHIFT.
- One primary application and account foundation, built on Quizare.
- One coherent personal advancement profile and goal system.
- One Today experience that helps a user decide what matters next.
- One integrated learning experience.
- One environment for doing useful work and building evidence.
- One trusted challenge and assessment engine, retained from Quizare.
- One globally accessible Coach experience.
- A bounded AI Workforce that helps users research, create and review work under clear user control.
- One evidence model connecting learning, execution, assessment and meaningful outcomes.

The four destinations proposed for the main learner experience are **Today, Learn, Build and Challenges**. Coach should be reachable throughout the experience rather than treated as a fifth disconnected application. This information architecture remains subject to the joint decision protocol in section 22.

### 0.2 Product definition

UPSHIFT is a personal advancement platform. Its central purpose is to help an individual become a more successful person by helping them understand their ambitions, identify priorities, develop capabilities, execute valuable work and make measurable progress towards outcomes that matter to them.

The platform relationship is a combination of:

- **Coach:** a persistent, context-aware partner that helps the user think, decide, plan, learn, reflect and improve.
- **AI Workforce:** a set of bounded AI capabilities that can carry out useful tasks—initially Research, Creation and Review—under user direction and appropriate approval controls.

The platform should help a user move through a connected cycle:

> Understand the goal → decide what matters → learn what is needed → practise → do useful work → review evidence → improve the next decision.

UPSHIFT is not primarily a course catalogue, quiz application, generic chatbot, social network, CRM, freelancer marketplace or collection of autonomous agents. It may contain capabilities from several of those categories, but those capabilities must serve the same advancement journey.

### 0.2.1 Accepted initial market wedge — opportunity and income creation

**Decision ID: DEC-001 · Status: Jointly accepted · Date: 1 December 2026**

The first market wedge for UPSHIFT is **helping professionals turn existing knowledge, skills and experience into marketable value, then create and test opportunities to earn income from that value.**

This is the first use case through which we will prove the wider UPSHIFT proposition. It does not narrow the long-term product to freelancing, content creation, social media, digital products or any single business model.

The intended user journey is:

1. Understand what the user knows, can do, has done and is credibly positioned to offer.
2. Identify a specific audience and a problem the user may be able to solve.
3. Research whether the problem, audience and proposed value have credible demand signals.
4. Shape a clear, realistic and testable offer.
5. Learn any important capability gaps that block delivery or positioning.
6. Produce the assets and sample work needed to communicate and deliver the offer.
7. Review the offer and its claims before the user takes it to market.
8. Let the user conduct a deliberate market test and record actual feedback.
9. Use Coach to interpret the evidence and decide what to improve next.

The roles of the UPSHIFT capabilities in this journey are:

- **Today and Advancement:** keep one prioritised opportunity goal, its milestones and next action visible.
- **Coach:** help the user reason, choose a problem, plan, learn, review and adapt.
- **AI Workforce:** provide bounded Research, Creation and Review work under user direction.
- **Learn:** close relevant knowledge or execution gaps with concise, actionable learning.
- **Build:** retain the offer, sample deliverables, working drafts, versions and evidence.
- **Challenges:** remain available for relevant formal assessment or competition; it is not a mandatory step in every income-creation journey.

The first measurable result is not a promise of income. It is a **market-testable offer supported by credible research, a useful deliverable or sample, a reviewed go-to-market asset and a user-led test that produces evidence or feedback.** Actual revenue, where it occurs, must be recorded with honest provenance and must not be inferred from activity.

Explicit constraints:
- Do not promise income, clients, customers, followers, employment or commercial success.
- Do not equate AI-generated content with market demand or a validated business.
- Do not autonomously publish content, contact prospects, spend money, accept terms or execute financial transactions.
- Do not build a marketplace, full CRM, payment system or automated outbound engine as part of this first wedge.
- The first professional vertical and initial service hypothesis are now selected through DEC-003. The precise buyer profile, highest-priority subproblem, pilot geography/cohort, market-test channel and willingness to pay still require empirical validation before vertical-specific implementation or commercial launch.

### 0.2.2 Accepted initial user and offer model

**Decision ID: DEC-002 · Status: Jointly accepted · Date: 1 December 2026**

The initial UPSHIFT user is an **experienced professional or knowledge worker who has demonstrable expertise, practical experience or a record of solving real problems, but has not yet packaged that capability into a clear independent offer.**

The person may be employed, self-employed or between roles. They do not need to have run a business, built an audience or sold consulting before. They must, however, be able to point to credible experience, work, knowledge or results from which a useful offer could be developed.

The first offer model is a **productised service or scoped consulting offer**.

A productised service/consulting offer must be made concrete through:
- A defined customer or audience.
- A specific problem or job to be done.
- A clear outcome the provider can reasonably help deliver.
- A defined scope and explicit exclusions.
- Tangible deliverables.
- A repeatable process or engagement structure.
- A realistic delivery timeframe and capacity requirement.
- A pricing hypothesis with assumptions, not an invented market rate.
- Credible proof, examples or a sample deliverable.
- A practical way to test buyer interest and collect feedback.

This choice is intended to shorten the distance between existing expertise and a real market test. It lets the user sell a defined result or body of professional work without first building a large audience, producing a full course or developing a standalone digital product. It also gives Coach and the Research, Creation and Review workers tangible work to support.

The initial user is not defined as:
- A complete beginner who has no relevant skill or experience and expects UPSHIFT to create a business for them.
- Someone seeking guaranteed or passive income without doing work or testing demand.
- Someone whose first objective is to become an influencer or grow followers.
- Someone who only wants generic AI-generated content without a defined customer problem.

This does not exclude beginners from the long-term product. It defines where the first product journey will focus.

Still open for validation and operational selection:
- The exact first buyer subsegment and most urgent inventory problem within Nigerian independent community pharmacy operations.
- The first pilot geography and recruitment cohort.
- The best market-test channel and delivery format.
- Buyer willingness to pay and provider delivery economics.
- The first service category and its delivery constraints.

### 0.2.3 Accepted first vertical and market-test offer

**Decision ID: DEC-003 · Status: Jointly accepted · Date: 1 December 2026**

**Recommendation:** Use **independent community pharmacy operations in Nigeria** as the first vertical in which UPSHIFT proves its opportunity-creation journey.

The initial professional user would be an experienced community pharmacist or pharmacy-operations professional who can credibly help an independent pharmacy improve its operating processes. The prospective buyer would be an independent community pharmacy owner, superintendent pharmacist or authorised operations lead.

The accepted first productised-service hypothesis is the **Pharmacy Stock Reliability & Expiry-Control Sprint**. Acceptance establishes the first vertical and service hypothesis; buyer demand, data sufficiency, delivery feasibility, willingness to pay and regulatory clearance remain to be validated.

Its proposed customer outcome is to help a community pharmacy understand and improve stock visibility, replenishment discipline and expiry-risk control using its own operational records. It must not promise a predetermined reduction in expiry losses or stockouts before a baseline and pilot demonstrate that result.

Initial scope hypothesis (subject to manual validation):
- A baseline diagnostic using consented, anonymised SKU-level inventory and sales/purchase data. No patient-identifiable records are required.
- A stock profile identifying fast-, slow- and non-moving lines, concentration of stock value and available demand patterns.
- An expiry-exposure and excess-stock review based on reliable batch/expiry records.
- A stockout and availability review where historical records are sufficiently complete.
- Optional replenishment scenarios or review parameters only where demand, unit, lead-time and supply data are sufficiently reliable; state assumptions and uncertainty, and do not produce purchase orders or live inventory rules.
- Advisory observations on FEFO, cycle-count and exception-escalation routines for the pharmacy's authorised personnel to assess under their existing procedures.
- An analysis-only workbook/report snapshot and prioritised 30-day action plan. It is not a live stock-control dashboard, inventory-management system or operational source of record.
- A review session explaining findings, assumptions, data gaps and next steps.

The initial offer is an advisory diagnostic and process-improvement engagement. The output is an analysis snapshot, not a live inventory-management or stock-control system, not a validated computerised distribution system, and not a replacement for the pharmacy's official inventory records or authorised procedures. It is not a medicine procurement service, wholesale/distribution service, product-handling or disposal service, regulatory inspection, PCN certification, clinical service or guarantee of commercial results.

Explicit boundaries:
- Do not make clinical, prescribing, dispensing, substitution or patient-specific treatment decisions.
- Do not source, buy, sell, distribute or promote medicines on behalf of the client.
- Do not claim PCN approval, inspection status, accreditation or regulatory certification.
- Do not collect patient names, identifiers, diagnoses, prescriptions, medication profiles, patient-level sales/transaction rows or other identifiable health data for this workflow. Patient-level data is not needed for the initial diagnostic.
- Do not request or process unnecessary staff/supplier personal identifiers; use role labels and pseudonymous codes where practical. Treat pharmacy commercial records as confidential under written terms.
- Do not handle, hold, segregate, return, transport, destroy or take custody of medicines; do not decide whether a product is fit for sale/use or determine its regulatory disposition.
- The initial diagnostic deliberately excludes controlled substances, poisons, antineoplastic/cytotoxic medicines, antibiotics and other hazardous/specially controlled categories from expiry-disposition analysis. This is a conservative pilot-scope boundary, not a substitute for the specific regulatory controls applicable to those categories.
- Do not change the pharmacy's official inventory, purchasing, dispensing, accounting or patient-management records. All operational decisions remain with the pharmacy's authorised personnel under its approved procedures.
- Do not represent stock observations or suggested parameters as authoritative where source data, units, batch/expiry records, supplier lead times or demand history are incomplete.
- Any pharmacy-specific service must be reviewed against current PCN, NAFDAC, data-protection and other applicable requirements before it is sold or delivered.

#### Why this is the strongest first hypothesis

1. **Founder-market fit:** the founder has pharmacy-domain experience and has already worked on pharmacy-facing product and business problems. This reduces the initial learning burden and provides a credible route to subject-matter review and discovery access.
2. **A concrete operational problem:** Nigerian community-pharmacy research has described short-dated purchases, insufficient availability of essential medicines, expiry-related losses and stock-management pressure. These are specific problems a narrowly scoped advisory offer can investigate.
3. **A measurable before/after workflow:** inventory records, expiry exposure, stockout history, reorder discipline and process adoption can be examined without claiming clinical outcomes.
4. **A natural productised service:** the diagnostic, analysis, recommendations, templates and review can be delivered as a repeatable package, while the exact scope and price are validated with buyers.
5. **A strong UPSHIFT demonstration:** Coach can help the professional select the problem and shape the offer; Research can investigate the buyer and evidence; Creation can produce the diagnostic template and report; Review can check the work; Learn can close data-analysis or consulting gaps; Build can retain the offer and proof-of-work.

#### Evidence reviewed and its limits

- A 2025 mixed-method study of Nigerian community pharmacists reported poor inventory management as a theme, including purchasing near-expiry medicines, inadequate stocking of essential medicines and expiry-related management pressure. The study used convenience sampling and does not establish that pharmacy owners will pay an external consultant for this service. [Frontiers in Public Health (2025)](https://www.frontiersin.org/journals/public-health/articles/10.3389/fpubh.2025.1495328/full).
- A July 2026 cross-sectional study of 345 licensed community pharmacists in Southeastern Nigeria identified inventory management systems among the components examined in relation to pharmacy profitability. It is useful contextual evidence, not proof of causal impact or willingness to hire a consultant. [African Journal of Health Economics (2026)](https://doi.org/10.35202/ajhe.2026.16101).
- The October 2026 SMEDAN/GIZ MSME Digital Transformation Blueprint reports that only 13% of surveyed MSMEs use operational tools such as accounting, inventory or e-commerce. This is broad MSME evidence, not pharmacy-specific evidence; it suggests that any supporting workflow must be simple, affordable and usable in low-connectivity environments. [SMEDAN/GIZ Digital Transformation Blueprint](https://conference.smedan.gov.ng/blueprint).
- NAFDAC's current Good Storage and Distribution Practices Guidelines for Pharmaceutical Products (Doc. Ref. PMS-GDL-019-01) are the 2024 edition, effective 26 November 2024 and due for review on 25 November 2029. They address validation/verification of computerised inventory systems, authorised data entry, backups, FEFO, segregation of near-expiry stock, periodic stock reconciliation and investigation/documentation of discrepancies. The pilot workbook must therefore remain an analysis-only snapshot and must not be presented as an operational inventory system or a replacement for the pharmacy's validated records. [NAFDAC GSDP Guidelines 2024](https://www.nafdac.gov.ng/wp-content/uploads/Files/Resources/Guidelines/PMS_Guidelines_2024/NAFDAC-Good-Storage-and-Distribution-Practice-Guidelines-For-Pharmaceutical-Products-1.pdf); NAFDAC's official Drug Guidelines listing currently shows the 2024 edition as published with review date 25 November 2029. [NAFDAC Drug Guidelines](https://nafdac.gov.ng/drugs/drug-guidelines/).
- NAFDAC's Guidelines for Handling and Disposal of Unwholesome Medicines and Other NAFDAC-Regulated Products (Doc. Ref. I&E-GDL-001-02) are effective 26 November 2024 and due for review on 25 November 2029. The service must not take custody of, handle or decide the disposal of expired/unwholesome products. [NAFDAC Handling and Disposal Guidelines 2024](https://www.nafdac.gov.ng/wp-content/uploads/Files/Resources/Guidelines/INVESTIGATION_ENFORCEMENT_GUIDELINES/Guidelines-for-Handling-and-Disposal-of-Unwholesome-Medicines-and-Other-NAFDAC-Regulated-Products.pdf).
- PCN's Guidelines for Location, Structure and Inspection of Pharmaceutical Premises (Doc. Ref. PCN/GDL/QMS/317-01) have an effective date of 3 January 2025 and review due date of 2 January 2030. The proposed Sprint is not a PCN inspection, premises approval or licensing service. [PCN Pharmaceutical Premises Guidelines 2025](https://pcn.gov.ng/wp-content/uploads/2025/05/Guidelines-for-Inspection-of-Pharmaceutical-Premises-January-2025.pdf).
- The Nigeria Data Protection Act 2023 requires fair, lawful and transparent processing, purpose limitation, data minimisation, storage limitation and security; it defines health status as sensitive personal data. The initial service should not need patient personal or health data. Use only the minimum SKU/batch/stock/purchase/supplier operational data required, with an agreed lawful basis, written permissions, safe transfer, access limits and deletion schedule. [Nigeria Data Protection Act 2023](https://ndpc.gov.ng/wp-content/uploads/2024/03/Nigeria_Data_Protection_Act_2023.pdf). UPSHIFT must not present a private advisory package as a substitute for PCN/NAFDAC or as a compliance certificate.

#### Validation gate before pharmacy-specific implementation and commercial launch

DEC-003 is accepted as the first vertical hypothesis and offer direction, not as proof of demand, willingness to pay, delivery feasibility or regulatory clearance. Do not build pharmacy-specific application features or sell the service at scale until buyer discovery and a manual delivery test validate the problem and commercial relevance.

Proposed discovery:
- Interview 8–12 independent community pharmacy owners, superintendent pharmacists or authorised operations leads.
- Interview 5–8 experienced pharmacists who could credibly deliver this service.
- Ask about actual expiry losses, stockouts, working-capital pressure, record quality, current review routines, tools already used, decision authority and whether external support has been purchased.
- Examine a small number of consented, anonymised sample datasets to test whether the proposed diagnostic can produce reliable and useful findings.
- Seek at least two paid pilot engagements or another genuine, non-symbolic commitment to pay before treating willingness to pay as validated.

Acceptance evidence:
- The buyer problem occurs frequently enough to matter and has a credible financial or operational consequence.
- A pharmacy can provide the minimum data required without exposing patient information.
- The service can produce useful, defensible deliverables within a repeatable scope.
- Buyers understand the offer and at least two are willing to pay for a pilot.
- The service can be delivered within professional and regulatory boundaries.

#### Horizontal-product safeguard

Pharmacy is the accepted first pilot vertical hypothesis, not the permanent product definition. UPSHIFT's advancement, offer-building, research, creation, review, learning, project and evidence models must remain industry-neutral. The pharmacy workflow should be a vertical-specific starter journey, content pack and example offer—not pharmacy-specific core tables, hard-coded navigation or architecture that prevents other professionals from using UPSHIFT.

### 0.2.4 Accepted first UPSHIFT product slice — the opportunity-to-evidence journey

**Decision ID: DEC-004 · Status: Jointly accepted · Date: 1 December 2026**

**Recommendation:** Make the first usable UPSHIFT experience a complete, guided **opportunity-to-evidence journey**. It should help one experienced professional turn existing expertise into a well-researched, clearly scoped offer, create credible proof of capability, test the offer with real prospective buyers and learn from the evidence.

This is the product slice that demonstrates the UPSHIFT thesis. It is not a generic AI chat interface, a course catalogue, a pharmacy ERP or a standalone offer-generator.

#### Resolve the three-party model

The first pilot contains three distinct roles. Do not collapse them into one customer:

1. **UPSHIFT user / service provider:** the experienced professional (initially, potentially a community pharmacist or pharmacy-operations specialist) who uses UPSHIFT to package and develop an offer.
2. **Service buyer:** the independent pharmacy owner, superintendent pharmacist or authorised operations lead who may purchase the professional's service.
3. **UPSHIFT customer / payer:** the person or organisation that pays UPSHIFT for access to the platform. This may be the professional, an employer, an institution or another customer segment. The initial payer and pricing model are not yet validated or decided.

The service buyer does not automatically need an UPSHIFT account. The first product should help the professional conduct a buyer-led market test outside the platform, then capture the outcome and evidence inside UPSHIFT. Do not assume that the pharmacy buyer and the UPSHIFT subscriber are the same person.

The professional's service revenue is also not UPSHIFT revenue. Keep those transactions, claims and metrics separate.

#### The accepted end-to-end journey

| Stage | User's job | UPSHIFT contribution | Evidence retained |
|---|---|---|---|
| 1. Capability | Identify what they can credibly do based on experience, work and results | Guided capability inventory and proof prompts; Coach challenges unsupported claims | Capability profile with evidence links and confidence labels |
| 2. Opportunity | Select a specific buyer and problem worth investigating | Coach-guided problem framing, buyer-role definition and opportunity hypotheses | Opportunity brief and assumptions |
| 3. Research | Find out whether the problem is real, important and addressable | Research worker gathers relevant sources, alternatives and market signals; separates evidence from assumptions | Dated research dossier, citations, source quality and open questions |
| 4. Offer | Explain what they will do, for whom, to achieve what result | Structured offer builder with scope, exclusions, deliverables, process, timeframe, capacity and pricing hypothesis | Versioned offer specification |
| 5. Proof | Show the buyer what competent delivery could look like | Creation worker helps produce a sample, diagnostic, report, workbook, process guide or other relevant artifact | Versioned proof-of-work artifact and provenance |
| 6. Review | Check that the offer and its claims are credible and safe | Review worker checks clarity, evidence, feasibility, scope, risks and relevant professional boundaries | Review findings, revisions and approval status |
| 7. Market test | Put the offer in front of real prospective buyers | Coach helps prepare a user-controlled interview or offer-test plan; no autonomous outreach | Test plan, target-buyer rationale and manually recorded interactions |
| 8. Evidence | Interpret what buyers actually did or said | Structured feedback capture distinguishes interest, objections, requests, commitments, rejection and paid work | Buyer-feedback records and evidence provenance |
| 9. Improve | Decide whether to refine, continue, reposition or stop | Coach synthesises evidence and recommends a reasoned next decision | Decision log, next action and updated offer version |

This is a connected workflow, not necessarily nine separate screens. Today should make the next useful action obvious. Coach should guide decisions in context. Build should retain the work. Learn should appear when a real capability gap blocks progress. Challenges can assess relevant knowledge or skill where useful, but should not be forced into every journey.

#### The first pharmacy example

Under accepted DEC-003, the pharmacy example journey is:

1. A pharmacist records relevant community-pharmacy and inventory-management experience, with examples that can substantiate their capability.
2. They investigate whether independent pharmacy operators experience a sufficiently costly and recurring stock-reliability or expiry-control problem.
3. They interview operators and review only consented, anonymised operational data where appropriate.
4. They produce a tightly scoped Pharmacy Stock Reliability & Expiry-Control Sprint offer, with explicit exclusions and a pricing hypothesis to validate.
5. They create a sample diagnostic/report or workbook that demonstrates the quality of the proposed work without pretending it is a real client result.
6. They review the offer and sample for analytical quality, unsupported claims, confidentiality, data minimisation and applicable professional/regulatory boundaries.
7. They manually present the offer to a small, relevant group of prospective buyers and conduct discovery conversations.
8. They record actual objections, requests, willingness to pay, paid pilot commitments and the results of any completed pilot.
9. Coach helps them decide whether to refine the offer, change the buyer/problem, improve the delivery method or stop pursuing the hypothesis.

This example does not authorise pharmacy-specific product implementation until the buyer-demand, data-sufficiency, provider-delivery and professional/regulatory validation gates are complete.

#### Accepted initial MVP capability boundary

The first product slice should include only the capabilities required to complete and learn from the journey:

- **Capability profile:** structured experience, skills, prior work and evidence. Avoid a generic résumé builder as the main concept.
- **Opportunity brief:** buyer, problem, consequence, current alternatives, hypothesis and unresolved assumptions.
- **Research workspace:** source-backed findings, dates, source quality, contradictions and explicit unknowns. AI output without traceable support must not be presented as verified market evidence.
- **Offer specification:** structured fields that make a productised service concrete and reviewable.
- **Build workspace:** editable, versioned artifacts and proof-of-work with clear draft/final status and provenance.
- **Review workflow:** visible findings, required changes and user acknowledgement; a model's review is assistance, not professional certification.
- **Market-test log:** a lightweight record of targeted conversations, buyer feedback, decisions and evidence. This is not a full CRM.
- **Coach:** contextual guidance and reflection across the journey, with the user retaining decision authority.
- **Bounded AI Workforce:** Research, Creation and Review tasks with visible inputs, outputs, status, cost/usage controls and approvals appropriate to the task.
- **Triggered Learn:** short lessons or practice activities connected to a demonstrated gap and an immediate next action.
- **Today:** one prioritised next action, why it matters, and a route back to the relevant work.

The first product should be useful even if a user completes research, outreach, delivery or analysis partly outside UPSHIFT. Do not make success dependent on integrations that have not been validated.

#### Explicit MVP non-goals

Do not include in the first slice:

- A public service marketplace, bidding system or provider directory.
- Full CRM, sales pipeline automation or marketing automation.
- Autonomous prospect discovery followed by automatic messaging, calling or outreach.
- Automatic publication, paid advertising, payments, invoicing or contract execution.
- A general-purpose course marketplace or large preloaded course catalogue.
- A pharmacy inventory, dispensing, procurement or point-of-sale system.
- Pharmacy-specific core database tables, hard-coded navigation or business rules.
- Guaranteed income, customers, leads, profitability or business outcomes.
- Unreviewed AI claims, fabricated testimonials, fabricated case studies or synthetic customer evidence.

#### Trust, provenance and user control

- Keep user-provided facts, AI-generated suggestions, externally sourced claims and independently verified evidence visibly distinguishable.
- Every research claim that materially influences an offer should retain its source, date and confidence/quality assessment.
- Clearly label generated artifacts as drafts until the user reviews and adopts them.
- Do not create fake client results or represent a demonstration artifact as completed paid work.
- Record the origin and status of buyer feedback; a user's report of a conversation is not independent verification.
- Require explicit user action before external communication, publication, financial commitment or sharing private work.
- Apply account-level access control, data minimisation, retention, export and deletion rules to private work and evidence.
- Use privacy-safe, consented and anonymised data for any pharmacy pilot. Patient-identifiable health information is outside the proposed workflow.

#### Accepted product acceptance criteria

The first vertical slice is not complete merely because its screens exist. A test user should be able to:

1. Create a capability profile and attach or describe credible evidence.
2. Define an opportunity with a named buyer role and a specific problem.
3. produce a research brief that distinguishes cited findings, assumptions and unknowns.
4. Create and revise an offer containing buyer, problem, outcome, scope, exclusions, deliverables, process, timeframe, capacity, pricing hypothesis and proof.
5. Create a sample deliverable, preserve versions and identify it as sample work.
6. Run a review, resolve or explicitly acknowledge findings, and retain the review history.
7. Prepare and conduct a user-led market test without UPSHIFT sending messages on the user's behalf.
8. Record buyer feedback and distinguish conversations, interest, commitments, paid pilots and verified revenue.
9. Review the evidence with Coach and choose a next action.
10. Export or delete their work in accordance with the platform's data policy.

All new records must be isolated by canonical Quizare user identity. AI workers must not bypass domain permissions or mutate protected user decisions. Existing Quizare assessment, competition, moderation and role-governance flows must remain intact.

#### Accepted validation and sequencing

Do not spend months building this journey before proving that the proposed professional/buyer problem is commercially meaningful.

**Gate A — validate the vertical and buyer problem.** Complete the DEC-003 discovery with pharmacy owners/operators and potential service providers. Establish problem frequency, consequence, data availability, decision authority, existing alternatives and credible willingness to pay.

**Gate B — manually deliver the proposed service.** Use a small number of consented, anonymised sample datasets and manual working documents to test whether the diagnostic can be delivered reliably, within scope and at an acceptable effort. Seek paid pilot commitments; do not count compliments or hypothetical interest as willingness to pay.

**Gate C — validate the professional's offer-building journey.** Observe whether the provider can move from capability to offer, sample, review and buyer conversation. Record where human guidance is essential, where the workflow repeats and where AI assistance actually saves time or improves quality.

**Gate D — implement the smallest reusable platform slice in Quizare.** Build the industry-neutral domain primitives and journey orchestration. Package pharmacy-specific prompts, examples, lessons and review checklists as configurable content rather than permanent core architecture.

**Gate E — test the complete user outcome.** Verify that a real professional can use the product to create a defensible offer, perform a buyer-led test, record evidence and make a better next decision. Measure outcomes, not just feature use.

The numerical thresholds in DEC-003 are proposed discovery targets, not universal product laws. Any change to them should be based on what is learned and recorded.

#### Important commercial question left open

The first service transaction is between the professional and the pharmacy buyer. UPSHIFT's own commercial model remains open: subscription, cohort/programme fee, institutional sponsorship or another model must be validated separately. Do not assume a take rate on provider revenue, a marketplace commission or a pharmacy SaaS fee. Those models would materially change product scope, trust obligations and go-to-market strategy and therefore require their own decision.

#### Why this is the recommended first slice

It tests the complete UPSHIFT promise rather than one isolated feature. It provides a natural reason for Coach, Research, Creation, Review, Learn, Build and Today to work together. It also creates a repeatable cross-industry structure: a pharmacist may use a pharmacy operations offer pack, while another experienced professional can use the same underlying capability, opportunity, offer, artifact, review and evidence primitives for a different market.

**The core product should help people turn credible capability into useful work and demonstrable progress. The pharmacy pilot is one proving ground, not the product's permanent identity.**

### 0.3 What each reference contributes

| Input | What we learn from it | What we are building in Quizare |
|---|---|---|
| Quizare | Existing product infrastructure, identity, trusted backend, assessments, challenges, governance and operational safeguards | The application and technical foundation of UPSHIFT |
| Original Google Primer | Bite-sized lessons, visual storytelling, card-based teaching, interactive activities, quick discovery, recaps and immediate application | An original UPSHIFT learning experience using selected principles |
| `maxxmitchy/Primer` | Our own exploration of microlearning, lesson experiences, progress, learning activities and practical work | Product and design reference material; no repository integration |
| UPSHIFT product thesis | Personal advancement through coaching, capability development and execution | Today, advancement, Coach, AI Workforce, Build, evidence and outcome capabilities |

A principle may be learned from a reference without copying its implementation. Every capability that enters UPSHIFT must be justified by the UPSHIFT user journey.

### 0.4 Product architecture decision

| Responsibility | Implementation home | UPSHIFT responsibility |
|---|---|---|
| Application shell and navigation | Existing Quizare application | One UPSHIFT experience |
| Authentication and canonical user identity | Quizare | One account foundation and user identity |
| Trusted API and backend runtime | Quizare backend | One modular application backend |
| Assessments, question governance and competitions | Quizare | Challenges and authoritative assessment evidence |
| Personal advancement, goals and priorities | New capabilities in Quizare | Advancement domain |
| Microlearning and curriculum | New UPSHIFT capabilities in Quizare | Learn domain, informed by Google Primer principles |
| Practical work and portfolio | New UPSHIFT capabilities in Quizare | Build domain |
| Personal Coach | New UPSHIFT capability in Quizare | Context-aware guidance across the platform |
| AI task execution | New UPSHIFT capability in Quizare | Bounded AI Workforce |
| Unified evidence and outcomes | New capabilities in Quizare | A coherent account of progress and results |

### 0.5 Non-negotiable principles

1. **UPSHIFT is the destination.** Do not let a reference product or a single feature redefine the overall product ambition.
2. **Quizare is the sole implementation repository.** Do not create a second production shell, backend, identity system or application dependency.
3. **Learn from Primer; do not integrate the Primer repository.** No code migration, bulk content migration, data migration, Firebase linking, dependency on its runtime, or work to repair or maintain that repository as part of UPSHIFT.
4. **Use Google Primer as a design precedent, not a product boundary.** Adopt useful learning principles while connecting learning to goals, execution, evidence and outcomes.
5. **Preserve Quizare.** Existing assessment, question bank, competition, moderation, results, security and operational behaviour must remain intact.
6. **One source of truth per domain.** Challenges own official assessment results; Learn owns learning progress; Build owns project artifacts; Advancement owns goals and plans.
7. **Build a modular monolith first.** Keep the existing Quizare frontend and trusted Node/TypeScript API. Do not introduce microservices or a second production frontend as a prerequisite.
8. **Keep the server authoritative.** Ownership, roles, protected answers, scoring, evidence provenance, AI approvals and consequential operations are validated server-side.
9. **Measure outcomes, not screen activity.** Time spent, lesson completion, quiz participation and AI usage are not equivalent to mastery, professional success or income.
10. **Ship a complete advancement journey.** Prefer one coherent journey from goal to learning to execution to evidence over many disconnected features.

### 0.6 What this blueprint does not authorise

This blueprint does not authorise:

- Changes to `maxxmitchy/Primer`.
- Deployments to or modifications of the Primer/Smash JAMB Firebase project.
- Copying complete applications, shells, contexts or backends.
- Automatic import of users, content, learning records, roles or competition history from Primer.
- Enabling real payment, subscription, reward or prize-disbursement flows.
- Autonomous publishing, outreach, financial actions or account/role changes by AI.
- Irreversible changes to Quizare production data or infrastructure.

Any later request to reuse a specific content asset or data set must be scoped and jointly accepted as a separate decision.

## 1. Existing foundation and product references

This section distinguishes the implementation foundation from the references used to shape the product. It is not a plan to merge repositories.

### 1.1 Quizare: the implementation foundation

The inspected Quizare repository already contains:

- React, TypeScript, Vite and Tailwind CSS application code.
- The application shell in **src/App.tsx**, navigation in **src/components/Navbar.tsx**, route mapping in **src/domain/app-routing.ts**, and shared state in **src/services/QuizareContext.tsx**.
- Firebase Authentication in the browser and a trusted Express/TypeScript API in **backend/**.
- Authenticated, verified-user and role checks in backend middleware.
- User profile provisioning and update routes in **backend/src/routes/me.ts**, with profile validation in **backend/src/domain/profile.ts**.
- Challenge discovery and details, creation, review, moderation, registration, live attempts, trusted scoring, results and leaderboards.
- A reviewed master-question library, question taxonomy and protected answer-key handling.
- Existing quiz progression records, rulesets, milestones and a server-side ledger.
- Role-restricted creator, reviewer, moderator and administrator workspaces.
- Firestore security rules, emulator tests, API tests, Playwright coverage, build checks and operational documentation.
- A configurable brand layer in **src/config/brand.ts**.

The existing route model includes home, discovery, quiz details, live arena, results, creator, review, dashboard, profile and admin views. Existing quiz URLs, protected workspaces and role behaviour are compatibility requirements.

Preserve the existing Quizare assessment domain. UPSHIFT must add the wider advancement experience around it, not replace or weaken it.

### 1.2 Quizare baseline captured on 1 December 2026

The local Quizare baseline was run against commit:

`cfbfc64cddc6c1be816f98f2dec866f233cff508`

Environment reported by the developer:

- Node.js v24.12.0
- npm 11.6.2

Recorded results:

| Check | Result |
|---|---:|
| Frontend TypeScript | Passed |
| Frontend unit tests | 45/45 |
| Firestore emulator security tests | 23/23 |
| Firestore rules integrity tests | 18/18 |
| Backend authorization/lifecycle emulator tests | 16/16 |
| Emulator recovery drill | Passed; 8 synthetic documents restored with relationships intact |
| Backend typecheck | Passed |
| Backend unit/integration tests | 219/219 |
| Frontend and backend production build | Passed |

The recovery drill verified a synthetic emulator export/import path. It did not verify a production Cloud Firestore backup or restore.

This is the baseline to preserve as UPSHIFT work begins. Re-run the relevant gates after each material integration milestone and record any changes in section 22.

### 1.3 Original Google Primer: product-design precedent

The original Google Primer product is a reference for the design of the UPSHIFT Learn experience—not an application to reproduce wholesale.

Useful ideas include:

- Short lessons that fit into small available periods.
- Visual lesson covers that communicate topic, author, duration and activity count.
- Card-based teaching rather than long, dense reading pages.
- Clear lesson objectives and small sequences of learning cards.
- Quick-start interactions that create curiosity.
- Activities during a lesson that make the learner process an idea.
- A final “Do This Now” action that connects learning with real work.
- Featured lessons, topic discovery, search and a personal learning queue.
- Cheat sheets/recaps, key takeaways and reusable checklists.
- A consistent, calm visual language that makes learning feel approachable.

These are product principles. The specific interface, content model, interaction details and priorities must be designed for UPSHIFT's larger advancement journey and jointly accepted before implementation.

### 1.4 `maxxmitchy/Primer`: read-only reference prototype

The `maxxmitchy/Primer` repository represents our own exploration of a Primer-inspired product. It can help us reason about lesson cards, curriculum, learning activities, progress, revision, practical projects and other ideas already explored.

Its role is strictly referential:

- We may discuss screenshots, product behaviour and previously observed design ideas.
- We may use it to identify concepts worth reconsidering for UPSHIFT.
- We must independently decide whether each concept serves the UPSHIFT thesis.
- Any accepted capability will be designed, implemented and tested natively in Quizare.
- We do not treat its source code, content records, Firebase project, user identities, tests, deployment or release process as UPSHIFT dependencies.
- We do not run a workstream to fix, port, migrate, maintain or merge that repository.

A future decision to reuse a particular content asset or data set would require its own explicit scope, provenance/rights review and mutual acceptance. It is not part of the current plan.

### 1.5 Existing functionality that must have one owner

Quizare remains the sole owner of official competitive assessment:

- Challenge discovery and details.
- Question authoring, review and publication.
- Registration and eligibility.
- Live attempts and answer submission.
- Scoring, moderation and official results.
- Leaderboards and approved recognition.UPSHIFT may add lesson-level knowledge checks and practice activities, but these must have clearly defined ownership and must not become another official competition engine.

### 1.6 What is not being assumed

We are not assuming that:

- The Primer repository will be merged into Quizare.
- Any Primer Firebase data or user record will be imported.
- A Google Primer interface can be copied unchanged and still serve UPSHIFT.
- Completing a lesson proves mastery or professional competence.
- A successful Quizare build proves the broader UPSHIFT product thesis.
- A feature should be implemented merely because it exists in either reference.

Every proposed capability must be justified by the user problem, its role in UPSHIFT and its acceptance criteria.

## 2. Product experience and information architecture

### 2.1 Primary learner navigation

The ordinary UPSHIFT user should have four main destinations:

| Destination | Responsibility | Main source |
|---|---|---|
| **Today** | Personal advancement command centre, current objective, recommended next action and Coach entry point | New UPSHIFT domain |
| **Learn** | Curriculum, lessons, learning paths, revision and knowledge development | Primer |
| **Build** | Practical assignments, projects, workbench, deliverables and portfolio | Primer |
| **Challenges** | Practice assessments, professional challenges, competitions and verified results | Quizare |

The Coach should be accessible throughout the application. It does not need to become another large navigation destination.

Account settings, membership, privacy and data controls remain accessible from the account/profile area. Creator, reviewer, moderator and administrator workspaces remain protected operational destinations; they do not occupy the ordinary learner navigation.

### 2.2 Navigation rules

- The root route should become the UPSHIFT Today experience after the shell evolves.
- Add stable routes for Learn and Build.
- Introduce a Challenges destination that reuses the existing Quizare discovery, quiz detail, live arena and result routes.
- Preserve existing quiz-specific URLs and deep links.
- Preserve direct access to creator, reviewer, moderator and administrator workflows for authorised users.
- Keep a compatibility path or redirect for the existing discovery route.
- Do not expose administrative tools merely because the public product navigation has changed.
- Lazy-load substantial screens so that adding Primer's learning experience does not require loading every domain on initial application entry.
- Keep the mobile primary navigation to four destinations, with Account and privileged workspaces outside it.

### 2.3 Today: the daily command centre

Today should answer one question first:

**What is the most valuable thing I should do next?**

The initial screen should contain only:

1. The user's current primary advancement objective.
2. One recommended next action, with a clear reason and estimated effort where known.
3. A concise progress indicator based on actual evidence.
4. A Coach entry point.
5. Pending work or approvals only when they require attention.
6. A small continuation link to the current lesson, project or challenge where relevant.

Do not recreate a wall of widgets. Learning streaks, leaderboard snippets, trending content, notifications and opportunity feeds should not displace the user's main priority.

### 2.4 Learn: Primer-inspired learning within UPSHIFT

Learn is one capability inside the larger UPSHIFT advancement journey. It should use the useful principles of original Google Primer and ideas explored in our own reference prototype, while being designed and implemented natively in Quizare.

The experience should support three learning intents:

- **Browse:** a user has spare time and wants a useful recommendation.
- **Explore:** a user is curious about a skill, topic or capability but has not selected a lesson.
- **Find:** a user knows what they need and wants search, saved items or a specific learning path.

The lesson experience should be concise, visual and interactive:

- Short, focused lessons with a clear promise and estimated duration.
- Card-based teaching with examples, illustrations, scenarios and takeaways.
- A quick-start interaction that gives the learner a reason to think.
- A mid-lesson activity that requires active processing.
- A short knowledge check or reflection where it adds value.
- A final “Do This Now” action that connects the lesson to a real task.
- Recaps, pinned ideas, references and practical checklists.
- Search, categories, featured recommendations and a personal learning queue.
- Resume, bookmarks, notes and meaningful progress indicators.
- Accessible interactions, responsive layouts and a deliberate offline strategy.

Not every lesson should be a quiz. Activities can include sorting, comparison, scenario choice, reflection, short creation tasks, checklists and practical exercises.

The difference from a standalone microlearning app is the connection: a lesson should be discoverable from a user's goal, and its final action should be capable of becoming a real UPSHIFT action or Build artifact.

### 2.5 Build: turn capability into useful work

Build is where the platform helps users move from understanding to execution. It should not be merely a collection of assignments.

Initial capabilities should include:

- Guided projects tied to meaningful goals or capabilities.
- Practical workspaces for creating useful outputs.
- Multi-step deliverables with clear acceptance criteria.
- Draft, submitted, reviewed and completed states.
- Artifact version history and dependencies where later work relies on earlier outputs.
- Rubric-based self-review and, where appropriate, human review.
- A private-by-default portfolio of selected work.
- Coach support and bounded AI Workforce tasks attached to real work.

The `maxxmitchy/Primer` prototype may help us reason about practical-work patterns, but UPSHIFT owns its own project model and implementation. We do not port its project code or records as a default path.

A completed project is not automatically proof of commercial success, professional qualification or independent mastery. Distinguish a draft, a self-reviewed artifact, a mentor-reviewed artifact and an independently verified outcome.

### 2.6 Challenges: preserve Quizare

Challenges should use the current Quizare engine for:

- Challenge discovery and details.
- Free or otherwise approved participation flows.
- Timed or untimed assessments supported by the existing engine.
- Question creation and review.
- Competition governance.
- Registration and eligibility.
- Trusted live attempts and answer submission.
- Server-side scoring and verified results.
- Leaderboards and approved recognition.

Lesson-level checks may remain in the learning domain because they are part of lesson progression. Formal assessments and competitions must use Quizare's authoritative assessment lifecycle where appropriate. Do not create a third assessment engine.

---

## 3. Domain ownership and integration boundaries

### 3.1 Ownership table

| Domain | Owns | Must not own |
|---|---|---|
| Identity and account | Canonical user, sign-in, profile identity and account status | Learning mastery or competition scores |
| Advancement | Goals, plans, milestones, daily actions and outcome evidence | Quiz scoring or lesson content |
| Learning | Curriculum, lessons, activities, learning progress, notes, bookmarks and recaps | Competitive registrations or official challenge rankings |
| Projects and Build | Project templates, user projects, artifact versions, reviews and portfolio visibility | General user goals or AI conversations |
| Assessment and Challenges | Question bank, assessment attempts, competition workflow, review, moderation, scoring and results | Lesson catalogue or general portfolio artifacts |
| Coach | Conversation context, strategy proposals, learning guidance and recommendations | Directly changing protected records without domain APIs |
| AI Workforce | Bounded task execution, work-item state, outputs, approvals and logs | Autonomous ownership of the user's account or authority to bypass domain rules |
| Evidence | Normalised references to validated source events and approved outcomes | Replacing original learning, project or assessment records |

### 3.2 Keep one modular backend

Quizare's existing backend remains the application API and security boundary.

Add domains inside the existing backend as each capability becomes necessary. A proposed logical structure is:

~~~text
backend/src/
  app.ts
  middleware/
  routes/
    me.ts
    quizzes.ts
    attempts.ts
    results.ts
    progression.ts
    advancement.ts
    learning.ts
    projects.ts
    coach.ts
    ai-work-items.ts
    ...
  domain/
    profile.ts
    quiz-lifecycle.ts
    progression.ts
    advancement/
    learning/
    projects/
    evidence/
    coach/
    ai-workforce/
  repositories/
    ...
    advancement/
    learning/
    projects/
~~~

This is a logical target, not a demand to reorganise existing files immediately. Keep current paths stable unless a specific refactor has clear value and regression coverage.

The frontend can acquire domain boundaries incrementally:

~~~text
src/
  App.tsx
  components/                 # existing shared components and protected workspaces
  features/    today/
    advancement/
    learning/
    projects/
    challenges/
    coach/
    workforce/                 # add when the first AI work-item is accepted
  services/
    QuizareContext.tsx          # existing shared application context
    quizareApi.ts               # existing API client
    advancementApi.ts
    learningApi.ts
    projectsApi.ts
    coachApi.ts
    workforceApi.ts
~~~

Do not turn the existing global Quizare context into a container for every learning, project, AI and portfolio record. Keep domain state close to the relevant feature and use explicit API/service contracts.

### 3.3 No second application shell

There is one UPSHIFT application shell: the existing Quizare shell, evolved deliberately.

- Do not copy a complete application shell or root context from a reference project.
- Design the Today, Learn, Build and Challenges destinations as features within Quizare.
- Make Coach reachable throughout the product without creating a separate Coach application.
- Adapt new routes to Quizare's existing route and access model.
- Preserve one global error boundary, notification system and authenticated API client.
- Preserve keyboard, screen-reader, responsive and accessibility behaviour.
- Keep existing quiz deep links and specialist workspaces compatible.

### 3.4 No second identity or role system

Quizare's existing Firebase Auth project and trusted API are the canonical identity foundation.

- Use the authenticated Quizare UID for new UPSHIFT-owned records.
- Extend profile capabilities deliberately rather than introducing another account system.
- New UPSHIFT permissions must be feature-scoped and least-privilege.
- Existing Quizare role checks and competition-specific role requirements must remain valid.
- Do not create links to the Primer/Smash JAMB Firebase project as part of UPSHIFT.
- Do not use roles from a reference application to promote anyone into Quizare's global ADMIN role.

### 3.5 Dependency and design-system integration

Keep Quizare's package manifest, lockfile, runtime and design system as the implementation baseline.

- Do not copy another repository's package manifest or lockfile.
- Do not make UPSHIFT depend on another repository's deployed frontend or backend.
- Add and reconcile dependencies deliberately inside Quizare.
- Build original UPSHIFT components and tokens; use reference screenshots and principles to inform design decisions.
- Avoid introducing duplicate React, router, animation, icon or state-management packages.
- Keep feature code lazy-loaded where appropriate so the learning and AI surfaces do not make Today unnecessarily heavy.
- Avoid unrelated dependency upgrades during product integration.

A reference implementation may inform a design or domain decision, but the accepted implementation must stand independently in Quizare.

## 4. Identity, Firebase and data architecture

### 4.1 One identity foundation

Use the existing Quizare Firebase Authentication identity as the canonical UPSHIFT user identity.

- Canonical user ID: authenticated Quizare UID.
- Canonical profile: existing Quizare profile, extended through controlled domain-specific records.
- Canonical auth token: Quizare Firebase ID token verified by the Quizare trusted API.
- Canonical user-owned data: stored under or explicitly associated with the canonical Quizare UID.

Do not introduce a second identity provider, a second Firebase Auth namespace or cross-project identity linking as part of the UPSHIFT build.

### 4.2 One production Firebase boundary

The existing Quizare production Firebase project, `quizare-prod`, remains the production boundary for new UPSHIFT capabilities unless a separately accepted architecture decision changes it.

The `maxxmitchy/Primer` reference prototype has been associated with a different Firebase project, `smash-jamb-prod`, which is shared with Smash JAMB. That project is not an UPSHIFT target.

**Do not connect UPSHIFT services to, deploy into, alter, or migrate data from `smash-jamb-prod` as part of this project.** Do not use its Firebase rules, indexes, authentication users or server credentials as part of Quizare deployment.

### 4.3 No repository merge or automatic data migration

There is no source-to-target repository migration in this plan.

- Do not import Primer users or roles.
- Do not link Primer UIDs to Quizare UIDs.
- Do not bulk-import Primer Firestore collections or local IndexedDB records.
- Do not create migration jobs, browser-origin bridges or cross-project service credentials for Primer.
- Do not introduce dual-write or dual-read operation between Quizare and the reference prototype.
- Do not treat the reference prototype's backup format as an UPSHIFT production import contract.

UPSHIFT will establish its own user-owned records in Quizare. New learning, project, Coach and workforce state will be created under the canonical Quizare UID.

If a specific historical content asset or user-owned data set is later proposed for reuse, it must be scoped as a separate decision. That decision must identify the exact asset/data, ownership and rights, consent requirements, target schema, privacy treatment, validation, rollback and acceptance tests. No such import is currently authorised.

### 4.4 Proposed identity and ownership rules

Every new user-owned domain record must include or be safely scoped to the authenticated Quizare UID.

- The API derives the owner UID from the verified token; it does not trust a client-supplied UID.
- Clients cannot write ownership or verification fields directly where those fields have security significance.
- Private notes, profile context, Coach history and project drafts are owner-private by default.
- Public or shared portfolio artifacts require an explicit user action and a validated visibility policy.
- Role permissions are checked server-side for every protected operation.
- Deletion, export and retention behaviour must be designed for each new data category.

### 4.5 Additive data evolution inside Quizare

New UPSHIFT collections and records must be introduced additively.

- Define schema versions and validation before persistence.
- Use deterministic event identities where replay protection is required.
- Make retried writes idempotent.
- Preserve immutable history for approved plans, artifact versions and official challenge results.
- Keep derived summaries rebuildable from authoritative source records where practical.
- Do not overload the existing Quizare progression ledger with holistic career or life advancement.
- Do not change production rules, indexes or collections until their security and query requirements have been reviewed and accepted.

### 4.6 Local-first and offline behaviour

Offline behaviour is an UPSHIFT product decision, not an inherited obligation to reproduce another application's storage implementation.

Before implementing offline support, define:

- Which learning content is available offline.
- Which user actions can be safely queued locally.
- How queued events are authenticated and replayed.
- How concurrent edits are reconciled.
- How users are informed when data is not yet synchronised.
- How private data is protected on shared devices.
- How export, recovery and deletion work.

Do not claim cloud synchronisation or offline durability until the complete behaviour has been implemented and tested in Quizare.

## 5. Proposed UPSHIFT data model

The following are proposed new domains and collections. They do not exist merely because they are documented here. Final schemas, indexes, security rules and API contracts must be reviewed before implementation.

Use the canonical Quizare UID as the owner key.

### 5.1 Advancement profile

**advancement_profiles/{uid}**

Purpose: private, evolving understanding of the user's ambitions, capabilities, context and constraints.

Suggested fields:

- uid
- schemaVersion
- professionalIdentity: profession, role, industry, experience level
- selfReportedSkills
- verifiedCapabilities (references to evidence, not free-form claims)
- interests
- ambitions
- availableTime
- resourceConstraints
- preferredWorkingStyle
- communicationPreferences
- currentPrimaryGoalId
- profileCompleteness
- lastReviewedAt
- createdAt
- updatedAt

Do not store unnecessary sensitive details. Treat income, health, family and other personal circumstances as optional and sensitive. Collect them only where there is a clear purpose and user consent.

Every AI-generated profile inference must be labelled as an inference with a confidence/confirmation state. Users must be able to inspect, correct and remove information.

### 5.2 Goals and plans

**advancement_goals/{goalId}**

Suggested fields:

- uid
- title
- description
- category
- desiredOutcome
- baseline
- target
- measurementMethod
- targetDate
- constraints
- priority
- status: draft, active, paused, achieved, abandoned
- source: user_created or coach_proposed
- createdAt
- updatedAt

Enforce one primary active advancement goal per user initially. Secondary goals may exist, but the Coach should help the user prioritise rather than create unlimited simultaneous plans.

**advancement_plans/{planId}**

Suggested fields:

- uid
- goalId
- version
- strategySummary
- assumptions
- milestones
- weeklyFocus
- recommendedLearningRefs
- recommendedProjectRefs
- recommendedChallengeRefs
- approvalStatus
- approvedAt
- supersedesPlanId
- createdAt

Plan changes must create a new version or an auditable revision. Do not silently rewrite a plan that the user has already approved.

### 5.3 Actions and milestones

**advancement_actions/{actionId}**

Suggested fields:

- uid
- goalId
- planId
- planVersion
- title
- description
- actionType: learn, practise, build, challenge, publish, research, outreach, review
- linkedResource: sourceSystem, resourceType and resourceId
- status: suggested, accepted, in_progress, completed, skipped, blocked
- scheduledDate
- completedAt
- completionEvidenceRefs
- createdAt
- updatedAt

**advancement_milestones/{milestoneId}**

Suggested fields:

- uid
- goalId
- title
- successCriteria
- dueDate
- status
- evidenceRefs
- achievedAt

Do not copy a lesson, project or quiz record into an action. Link to its authoritative record.

### 5.4 Evidence and outcome records

**advancement_evidence/{evidenceId}**

Suggested fields:

- uid
- evidenceType
- sourceSystem: quizare, learning, project, coach, user_reported, external
- sourceRecordId
- sourceVersion
- evidenceSummary
- artifactRef
- verificationLevel: self_reported, system_recorded, rubric_reviewed, independently_verified
- verifiedBy
- verifiedAt
- createdAt

The evidence record is a pointer and an evaluation of provenance. The source record remains authoritative.

A lesson completion is evidence of lesson completion, not automatic proof of mastery. A self-reviewed project is not an independently verified project. A user-reported sale is not a payment-provider-verified transaction.

### 5.5 Unified event contract

**advancement_events/{eventId}**

Use an append-only, versioned event contract for meaningful activity.

Suggested envelope:

~~~json
{
  "eventId": "stable-source-event-id",
  "schemaVersion": 1,
  "uid": "canonical-quizare-uid",
  "sourceSystem": "learning",
  "sourceRecordId": "source-record-id",
  "eventType": "learning.lesson.completed",
  "occurredAt": "2026-12-01T10:00:00.000Z",
  "receivedAt": "server timestamp",
  "provenance": "system_recorded",
  "payload": {}
}
~~~

Initial event types may include:

- learning.lesson.completed
- learning.knowledge_check.passed
- learning.revision.recorded
- learning.skill.assessed
- project.artifact.submitted
- project.artifact.reviewed
- challenge.attempt.completed
- challenge.result.finalized
- advancement.action.completed
- advancement.milestone.achieved
- opportunity.recorded
- revenue.recorded

Use stable IDs, ownership validation, schema validation and idempotent writes. Replaying the same valid event must not create another achievement or inflate progress. A reused event ID with different content must be surfaced as a conflict.

Never accept a browser-supplied claim that a challenge result is final or that revenue has been earned. Validate such claims against the authoritative source or label them as self-reported.

### 5.6 Learning and project data
Create a dedicated learning domain in Quizare. Initial target collection names may include:
- learning_collections
- learning_curriculum_nodes
- learning_lessons
- learning_lesson_revisions
- learning_published_lessons
- learning_content_reviews
- learning_progress
- learning_notes
- learning_bookmarks
- learning_events

The final collection structure should follow actual query and ownership requirements rather than blindly reproducing every Primer collection.

For projects, consider:

- professional_project_templates
- user_projects
- project_artifacts
- project_reviews

Project artifacts need version identifiers and explicit dependency snapshots. Where a later artifact depends on an earlier version, changing the upstream artifact must mark or otherwise reconcile downstream work as stale. Do not flatten version history into one text field. This is an UPSHIFT domain requirement, not a commitment to reuse another repository's implementation.

### 5.7 Coach and AI work items

When the Coach is introduced, use separate records:

- coach_conversations/{conversationId}
- coach_conversations/{conversationId}/messages/{messageId}
- ai_work_items/{workItemId}
- ai_approvals/{approvalId}
- ai_artifacts/{artifactId}, where a metadata record is useful and the actual file is stored in controlled object storage

Conversation history and AI-generated deliverables must have explicit ownership, access controls, retention and deletion behaviour.

Do not put every conversation message or generated document into the public user profile.

### 5.8 Do not overload Quizare progression

Quizare already has a progression domain with accounts, a ledger, rulesets and milestones driven by quiz/competition activity.

That system should remain responsible for its existing configured progression behaviour.

UPSHIFT advancement is different. It must track learning, projects, capabilities, influence, opportunities and real-world outcomes. Do not use quiz points, levels or leaderboards as a substitute for professional advancement.

---

### 5.9 Opportunity, offer and market-test records

The initial journey needs explicit records for the work between a goal and an outcome. These records are user-owned and industry-neutral; pharmacy-specific terminology, prompts and templates belong in versioned vertical content.

**opportunity_briefs/{opportunityId}**

Suggested fields:
- uid
- schemaVersion
- goalId
- title
- buyerRole / buyerProfileSummary (a role and non-identifying profile, not a buyer contact record)
- problemHypothesis
- consequenceHypothesis
- currentAlternatives
- desiredBuyerOutcome
- assumptions[]
- openQuestions[]
- verticalPackKey (optional content/configuration reference)
- status: draft, researching, ready_for_offer, needs_revision, paused, rejected
- createdAt
- updatedAt

**opportunity_research/{researchId}**

Suggested fields:
- uid
- opportunityId
- researchVersion
- researchQuestion
- findings[]
- counterEvidence[]
- unknowns[]
- sources[] (title, publisher, canonical URL, publication date where available, retrieval date, source type and relevant finding reference)
- confidence/quality labels with reasons
- generatedByWorkItemId (optional)
- reviewedAt
- createdAt

Research content must distinguish externally sourced facts, user assumptions and AI synthesis. Preserve source provenance; do not treat a search result snippet as independently verified evidence.

**service_offers/{offerId}** and **service_offers/{offerId}/versions/{versionId}**

The offer identity record should contain uid, goalId, opportunityId, currentVersionId, status and timestamps. Each immutable version should capture:
- version number and supersedesVersionId
- targetBuyer and buyerProblem
- proposedOutcome and measurable acceptance criteria
- scope and explicit exclusions
- deliverables and delivery process
- timeframe and capacity assumptions
- proof/evidence references
- pricingHypothesis (amount/range if known, currency, rationale and assumptions; may be unset)
- differentiators and limitations
- reviewStatus: draft, needs_review, changes_requested, approved_for_test, retired
- createdAt and createdBy

A material offer edit creates a new version. A market test must reference the exact offer version tested. Do not silently overwrite an offer after a buyer has reacted to it.

**market_tests/{marketTestId}**

Suggested fields:
- uid
- goalId
- opportunityId
- offerId and offerVersionId
- hypothesis
- targetBuyerCriteria
- channel
- plannedActivities
- successSignals
- status: draft, ready, in_progress, completed, cancelled
- startedAt and completedAt
- createdAt and updatedAt

Market tests are user-led plans. UPSHIFT does not send messages or publish assets as part of this record.

**market_test_feedback/{feedbackId}**

Suggested fields:
- uid
- marketTestId
- offerId and offerVersionId
- interactionDate
- interactionType: discovery, interview, offer_presentation, follow_up, proposal, paid_pilot
- signal: problem_confirmed, interested, requested_more_information, requested_proposal, committed_to_pilot, paid, not_interested, problem_not_prioritised, no_response, other
- feedbackSummary
- objections[]
- requestedChanges[]
- buyerReferenceLabel (optional user-created pseudonym; no buyer contact details required)
- provenance: user_reported by default, with independently_verified only after a supported verification process
- evidenceRefs
- createdAt

Do not create a buyer CRM or store buyer contact details in this first model. Feedback entered by the professional is self-reported even when it describes a real conversation. A paid commitment or revenue figure remains self-reported unless corroborated through an approved, privacy-safe verification method.

**Initial lifecycle constraints**
- One opportunity brief should be attached to the primary active opportunity goal in the first vertical slice; later versions may support multiple parallel opportunities.
- A service offer cannot be marked approved_for_test until required fields and its review gate are satisfied.
- A market test cannot begin without a specific offer version and a stated hypothesis.
- Feedback is append-only for auditability; corrections should create a superseding record or explicit correction event.
- A test's conclusion must distinguish weak evidence, no response, negative evidence and positive buyer commitment.
- Never infer demand from AI research alone, or revenue from an enquiry, like, view or generated artifact.

## 6. Learn: Primer-inspired microlearning as an UPSHIFT capability

### 6.1 The learning job

Learn should help a user acquire knowledge or capability that matters to a goal, a real task or a desired outcome.

It must support both intentional learning and opportunistic discovery. A user may arrive with a precise question, browse because they have five minutes available, or follow a Coach recommendation.

The learning experience must feel light and inviting without becoming shallow. Short lessons are the format; useful capability development is the purpose.

### 6.2 Lesson format and interaction pattern

Use original Google Primer as a design precedent for a reusable lesson format:

1. **Lesson cover:** clear promise, topic, estimated time, author/source and activity count.
2. **Quick Start:** a short prompt, example or interaction that makes the learner curious and activates existing knowledge.
3. **Teaching cards:** small, focused pieces of explanation, visual examples, stories, diagrams or scenarios.
4. **Mid-Lesson Activity:** a meaningful interaction that makes the learner use the concept.
5. **Knowledge check or reflection:** included when it genuinely tests the intended understanding; not every lesson must be a quiz.
6. **Do This Now:** an action that applies the idea to the user's real context.
7. **Recap:** key takeaways, references, pinned cards and a useful next step.

Activities may include selection, sorting, sequencing, comparison, short writing, reflection, checklist completion, scenario decisions or a small creation task.

The lesson player must be mobile-first, accessible, resumable and fast. Interaction should reduce effort, not force gestures or animations that make learning harder.

### 6.3 Discovery and learning organisation

The initial Learn experience should consider:

- Featured lessons and timely recommendations.
- Topic and skill discovery.
- Search by problem, topic, skill and lesson title.
- Curated learning paths.
- A personal saved queue.
- Continue learning and resume.
- Recaps and pinned takeaways.
- Clear estimated durations and activity counts.

Recommendations must explain why a lesson is relevant. The user must remain free to explore outside the current goal.

### 6.4 Progress and evidence semantics

Track separately:

- Lesson opened.
- Lesson in progress.
- Lesson completed.
- Activity attempted.
- Knowledge check passed.
- Reflection or practical action recorded.
- Revision due and completed.
- Artifact created from a learning action.
- Skill evidence reviewed.

Do not infer mastery from time spent, lesson opening, a single correct answer or completion of a learning path.

Lesson-level checks belong to Learn. Formal assessments and competitions remain in Quizare Challenges. The distinction must be clear in the data model and user experience.

### 6.5 Content quality and governance

- Every lesson has an explicit learning objective and intended audience.
- Claims that need evidence have credible references.
- Examples and scenarios are relevant to the intended user and geography.
- Content has authorship, versioning, review status and publication status.
- Image and text rights are checked before publication.
- Protected answer logic is not exposed through client payloads or browser caches where server-side checking is required.
- Content changes are reviewed and versioned; published learning is not silently rewritten.
- The content system supports editorial review as UPSHIFT grows.

The first release should contain a small, high-quality, coherent set of lessons tied to the first advancement journey. Do not launch with hundreds of shallow lessons simply to make the catalogue look large.

### 6.6 Delivery sequence

First implement the reusable lesson-card/player contract and one complete learning path. Add broader catalogue discovery, recap management, revision, offline support and editorial tooling only as separately accepted increments.

## 7. Build: projects, execution and portfolio

### 7.1 The role of Build

Build is the bridge between learning and real-world execution. It should help users create useful work, not simply complete artificial assignments.

A project may be recommended by Coach, connected to a learning path, created from a user's own goal or initiated by an AI Workforce task.

### 7.2 Initial project capabilities

Design and implement natively in Quizare:

- Curated project templates linked to goals and capabilities.
- Clear project outcomes, deliverables and acceptance criteria.
- Multi-step workspaces.
- Draft and completed artifact states.
- Artifact versions and upstream dependency references.
- Rubric-based self-review.
- Optional mentor or reviewer feedback where the programme supports it.
- Project status and next-action tracking.
- Private-by-default portfolio with explicit sharing controls.

The reference prototype can be consulted for ideas about project sequences, artifacts and dependency handling. It is not a code source or production dependency.

### 7.3 Project lifecycle

1. A user opens a project recommended by Coach or selects one from Build.
2. The project explains its purpose, expected deliverables, steps and evaluation criteria.
3. The user works through the steps and saves drafts.
4. The user submits an artifact for review or marks the step complete under the relevant criteria.
5. The system records the artifact version and any upstream dependencies.
6. The user performs a self-review.
7. A mentor or independent reviewer may add feedback where the programme supports it.
8. The user decides whether an eligible artifact should appear in their portfolio.
9. The project outcome becomes an evidence reference for the relevant advancement goal.

### 7.4 Portfolio and verification controls

- Portfolio visibility is private by default.
- Users choose which artifacts to share.
- Private notes and sensitive project context are never exposed through a public artifact.
- Public artifacts carry a clear provenance and verification label.
- Material AI assistance is disclosed where appropriate.
- Self-reviewed work is not presented as independently verified.
- Users can remove or replace a public artifact without destroying the private historical record.
- A portfolio is a record of work, not an automatic professional credential.

### 7.5 First project directions

Start with a small curated set connected to the first UPSHIFT user journey. Potential directions include:

- Build an AI-assisted research workflow.
- Produce a defensible professional decision brief.
- Create a practical operational improvement proposal.
- Develop a professional service or product offer.
- Produce a portfolio case study demonstrating a real piece of work.

These are candidates for joint product selection, not an instruction to build all of them immediately.

## 8. Assessment and challenge integration

### 8.1 Keep Quizare as the only competition engine

Preserve the current Quizare domains and workflows for:

- Question authoring and review.
- Question-bank provenance and versioning.
- Creator/reviewer/moderator separation.
- Registration and eligibility.
- Timed attempts and answer submission.
- FairPlay signals and moderation.
- Server-authoritative scoring.
- Results finalisation and publication.
- Existing progression rules and governance.

### 8.2 Connect assessment to advancement through evidence

When Quizare finalises a valid result, it may emit a server-validated event referencing:

- Canonical user ID.
- Quiz/challenge ID.
- Attempt ID.
- Final result ID.
- Result status.
- Scoring/ruleset version.
- Finalised timestamp.

The advancement domain can use that reference to update an appropriate goal or capability record.

Do not copy answer payloads or protected keys into advancement records.

### 8.3 Separate practice from official results

The user interface and evidence model must distinguish:

- Lesson knowledge checks.
- Self-paced practice quizzes.
- Formal assessments.
- Official competitions.
- Provisional results.
- Finalised and published results.

Only the relevant authoritative source should label a result official or final.

Quizare participation and results do not automatically confer a professional licence, qualification, regulatory status or accredited CPD credit. Keep existing product safeguards and public wording.

### 8.4 Payment and prize-disbursement safeguards

Quizare's current README states that real payment and prize-disbursement functionality is not active for real transactions in the current application. Rebranding and adding UPSHIFT capabilities must not accidentally change those release gates or imply that users can make real charges or receive payouts.

- Keep the existing production money-execution guard closed.
- Do not activate a payment provider, subscriptions, rewards or prize disbursements as a side effect of the integration.
- Any future commercial transaction flow must be a separately researched, specified, security-reviewed and jointly accepted release.- Preserve the existing distinction between sandbox behaviour and real financial execution.

## 9. Personal Coach

### 9.1 Build the UPSHIFT Coach as a first-class product capability

Coach is one of the defining relationships between the user and UPSHIFT. It should be available across Today, Learn, Build and Challenges, with context appropriate to the current task and the user's permissions.

The original Google Primer product and our own reference prototype can inform contextual teaching and lesson-linked assistance. They do not define the Coach architecture and are not code sources.

UPSHIFT Coach must be designed around the wider product thesis:

- Understand the user's stated ambitions, circumstances and constraints.
- Help the user think clearly and make decisions.
- Turn an ambition into a realistic, prioritised plan.
- Explain and teach relevant concepts.
- Help users work through projects and review outputs.
- Connect relevant learning, actions, challenges and evidence.
- Reflect on progress and help adjust the next step.

The Coach is not merely a chat window. It is the intelligence layer that helps the user navigate the advancement journey. Model invocation and access to user data remain server-side and permission-controlled.

### 9.2 Four Coach modes

| Mode | Responsibility |
|---|---|
| Ask | Explain concepts, answer questions and clarify decisions |
| Plan | Help define outcomes, evaluate options and propose a strategy |
| Learn | Teach, guide practice and explain relevant learning material |
| Review | Examine work, evidence and outcomes; recommend adjustments |

The Coach must have access only to the user's authorised data and the domain services it needs.

### 9.3 Coach behaviour

The Coach should:

- Understand the user's stated ambitions and constraints.
- Ask for missing information when it materially affects a recommendation.
- Separate known facts, user statements, assumptions and AI inferences.
- Recommend a small number of priorities.
- Explain why an action matters.
- Link directly to relevant lessons, projects and challenges.
- Challenge unrealistic or conflicting plans respectfully.
- Review outcomes and adapt the plan.
- Avoid promising income, followers, clients, employment or success.

It should not create an endless list of goals and tasks just to appear useful.

### 9.4 Coach execution boundary

The Coach proposes; domain services validate; the user approves when required; workers execute; the system records the result.

The Coach must not write directly to protected Firestore collections or bypass Quizare's existing APIs and role checks.

---

## 10. Initial AI Workforce

### 10.1 Begin with three bounded workers

Do not launch six independent chatbots or a general-purpose autonomous agent framework.

Start with three worker responsibilities:

| Worker | Initial tasks |
|---|---|
| Research Worker | Research a market, profession, customer segment, opportunity or topic; return a structured report with sources and caveats |
| Creation Worker | Draft a research brief, proposal, content outline, professional offer, presentation or project deliverable |
| Review Worker | Review a user artifact against a defined rubric, identify gaps and recommend changes |

These are task types within one coordinated execution system, not separate products or independent personalities.

### 10.2 Work-item lifecycle

~~~text
proposed
  -> validated
  -> queued
  -> running
  -> needs_user_approval (when applicable)
  -> completed

Alternative terminal states:
  failed
  cancelled
  expired
~~~

Each work item should have:

- Owner UID.
- Work type.
- User objective or project reference.
- Validated input references.
- Model/provider and model version where available.
- Allowed tools.
- Budget and usage limits.
- Status and timestamps.
- Output/artifact references.
- Error classification.
- Approval record where required.

### 10.3 Permission boundaries

The first workers may research, draft and analyse. They must not autonomously:

- Publish social content.
- Send emails or outreach.
- Contact potential customers.
- Purchase products or services.
- Move money or make payments.
- Change account permissions.
- Alter official assessment results.
- Submit or approve professional credentials.
- Publish portfolio artifacts on the user's behalf.

Any later external action requires an explicit tool permission, a clear approval surface, an audit trail and a revocation mechanism.

### 10.4 Cost and reliability controls

- Use the existing model-provider integration as a starting point, but introduce a small provider abstraction before the Coach becomes central.
- Keep provider keys server-side.
- Route simpler tasks to less expensive models when quality permits.
- Bound prompt size, history, output size, retries, timeouts and per-user usage.
- Record usage and task outcomes.
- Use queues/background jobs only when task duration or retry requirements justify them.
- Make task retries idempotent.
- Never claim an AI task succeeded until its persisted result is available.

---

## 11. API and integration contracts

The following endpoints are proposed. They are not assertions that the routes already exist.

Keep the existing Quizare endpoint contracts stable. Add new route groups incrementally.

### 11.1 Advancement API

| Method | Proposed path | Purpose |
|---|---|---|
| GET | /v1/advancement/profile | Retrieve current user's advancement profile |
| PUT | /v1/advancement/profile | Update validated user-owned profile fields |
| GET | /v1/advancement/goals | List the current user's goals |
| POST | /v1/advancement/goals | Create a goal |
| GET | /v1/advancement/goals/:goalId | Retrieve one owned goal |
| PATCH | /v1/advancement/goals/:goalId | Update allowed goal fields |
| POST | /v1/advancement/goals/:goalId/activate | Activate a goal subject to one-primary-goal rule |
| GET | /v1/advancement/today | Return the prioritised Today view |
| GET | /v1/advancement/actions | List actions for the current user |
| POST | /v1/advancement/actions/:actionId/complete | Complete an action with validated evidence |

### 11.2 Opportunities, offers and market-test API

| Method | Proposed path | Purpose |
|---|---|---|
| GET | /v1/opportunities | List the current user's opportunity briefs |
| POST | /v1/opportunities | Create an opportunity brief linked to an owned goal |
| GET | /v1/opportunities/:opportunityId | Retrieve an owned opportunity and its current state |
| PATCH | /v1/opportunities/:opportunityId | Update allowed draft fields or transition its lifecycle |
| GET | /v1/opportunities/:opportunityId/research | Retrieve source-linked research versions |
| POST | /v1/opportunities/:opportunityId/research | Request a bounded Research work item for this opportunity |
| GET | /v1/offers | List the current user's service offers |
| POST | /v1/offers | Create an offer linked to an owned opportunity |
| GET | /v1/offers/:offerId | Retrieve an owned offer and version summary |
| POST | /v1/offers/:offerId/versions | Create a new immutable offer version |
| POST | /v1/offers/:offerId/reviews | Request a rubric-based Review task for a specific version |
| GET | /v1/market-tests | List the current user's market tests |
| POST | /v1/market-tests | Create a user-led test for a specific offer version |
| GET | /v1/market-tests/:marketTestId | Retrieve an owned market test |
| POST | /v1/market-tests/:marketTestId/feedback | Record user-reported buyer feedback |
| POST | /v1/market-tests/:marketTestId/complete | Complete a test and record its conclusion |

All paths are proposals for the first implementation contract, not existing routes. Every request must be scoped to the authenticated Quizare UID. The API must verify that referenced goals, opportunities, offers, versions and tests belong to the same user. Do not accept a client-supplied owner UID as authority.

Offer version creation is append-only. Review and Research requests create bounded AI work items with explicit inputs and cost/usage limits. The user must approve the output before it changes an offer's status to approved_for_test. Market-test feedback is self-reported by default; there is no public buyer account or buyer-contact management in this release.

### 11.3 Learning API

| Method | Proposed path | Purpose |
|---|---|---|
| GET | /v1/learning/catalog | Discover published learning content |
| GET | /v1/learning/lessons/:lessonId | Retrieve a published lesson snapshot |
| GET | /v1/learning/paths | Discover learning paths |
| GET | /v1/learning/progress | Retrieve current user's learning progress |
| PUT | /v1/learning/progress/:lessonId | Save progress/resume position |
| POST | /v1/learning/lessons/:lessonId/answer | Validate a protected lesson knowledge-check answer |
| GET | /v1/learning/bookmarks | Retrieve bookmarks |
| PUT | /v1/learning/bookmarks/:lessonId | Add/remove bookmark |
| GET | /v1/learning/notes | Retrieve private notes |
| POST | /v1/learning/notes | Create a private note |
| PATCH | /v1/learning/notes/:noteId | Update an owned note |

The exact contract should accommodate offline/local-first operations without turning the server into an unvalidated mirror of browser state.

### 11.4 Projects API

| Method | Proposed path | Purpose |
|---|---|---|
| GET | /v1/projects | List the current user's projects |
| GET | /v1/projects/templates | Discover published project templates |
| POST | /v1/projects | Start a project |
| GET | /v1/projects/:projectId | Retrieve an owned project |
| POST | /v1/projects/:projectId/artifacts | Save a new artifact version |
| POST | /v1/projects/:projectId/submit | Submit project/artifact for review or completion |
| POST | /v1/projects/:projectId/portfolio | Set approved portfolio visibility |

### 11.5 Coach and workforce API

| Method | Proposed path | Purpose |
|---|---|---|
| POST | /v1/coach/conversations | Start a Coach conversation |
| GET | /v1/coach/conversations | List the current user's conversations |
| GET | /v1/coach/conversations/:id | Retrieve an owned conversation |
| POST | /v1/coach/conversations/:id/messages | Submit a user message and receive a validated Coach response |
| POST | /v1/ai-work-items | Create an approved bounded task |
| GET | /v1/ai-work-items | List the current user's work items |
| GET | /v1/ai-work-items/:id | Retrieve status and output for an owned work item |
| POST | /v1/ai-work-items/:id/approve | Approve a specific proposed action or output |
| POST | /v1/ai-work-items/:id/cancel | Cancel a cancellable task |

### 11.6 Event contract

Internal domain events should be written through trusted server operations. Do not create a general endpoint that lets a client claim arbitrary events such as challenge results, revenue earned or externally verified skill acquisition.

Events should be derived from the authoritative domain operation or validated against its record.

---

## 12. Security, privacy and permissions

### 12.1 Preserve Quizare security invariants

Every integration must preserve:

- Firebase ID-token verification in the trusted API.
- Verified-email requirements where the existing workflow requires them.
- Server-side ownership checks.
- Role-specific permissions.
- Default-deny Firestore rules.
- Server-only writes for protected records.
- Separation of public challenge data and answer keys.
- Independent review and moderation.
- Audit records for privileged actions.
- Generic client-facing errors where appropriate.
- Rate limiting, bounded payloads and exact allowed origins.

### 12.2 Firestore rules

New UPSHIFT collections must be added through a reviewed change to the existing Quizare rules and schema documentation.

- Keep the default-deny baseline.
- Prefer trusted API access for advancement, Coach, AI work items, private learning records, project artifacts and sensitive profile data.
- Do not add broad client reads/writes to make new UPSHIFT features function.
- Do not deploy a replacement ruleset that omits existing Quizare matches.
- Do not deploy changes to **smash-jamb-prod** as part of the UPSHIFT integration.
- Add emulator tests for every new collection and access pattern before deployment.

### 12.3 Privacy and memory

Users must be able to:

- Inspect and correct their advancement profile.
- See what information the Coach is using.
- Distinguish saved facts from AI inferences.
- Control what is retained as personal context.
- Export their relevant account data.
- Request account/data deletion through a documented process.
- Revoke connected-tool permissions.

Do not treat every conversation as permanent memory. Only persist selected, useful context under explicit product rules. Sensitive data must not be stored merely because it appeared in a chat.

### 12.4 Portfolio privacy

Private project artifacts and learning notes remain private by default. A separate, explicit action is required to publish or share a portfolio item.

### 12.5 AI trust

AI content is not automatically accurate, reviewed or independently verified. Research output must retain source references and caveats. Review output must identify the rubric applied. The user must be able to inspect and edit generated artifacts.

---

## 13. Product scope: what is included and excluded

### 13.1 Initial UPSHIFT release

The first usable release must support a coherent first opportunity-creation journey, not merely expose a collection of disconnected UPSHIFT screens.
It should include:
- UPSHIFT product identity and the jointly accepted application navigation.
- Existing Quizare account and challenge experience, preserved.
- A private advancement profile covering relevant skills, experience, interests, constraints and ambitions.
- One primary active opportunity goal and an approved plan.
- A Today command centre with a prioritised next action.
- A Coach foundation for discovery, reasoning, planning and review.
- One guided, industry-neutral path for an experienced professional to turn existing expertise into a scoped, productised service or consulting offer that can be tested with a real buyer.
- The pharmacy-operations starter journey from accepted DEC-003, gated by buyer discovery, manual service validation and professional/regulatory review.
- Bounded AI Workforce tasks for Research, Creation and Review, integrated into that path and subject to user approval.
- A targeted, Primer-inspired learning experience for capability gaps encountered during the journey.
- A Build workspace for the productised service/consulting brief, defined deliverables, sample proof-of-work and related artifacts, including drafts and versions.
- A user-led market test and a way to record feedback and opportunity signals.
- Verified Quizare challenge results linked to advancement evidence where relevant.
- Basic evidence/progress review and honest outcome provenance.

The first release does not need a large lesson catalogue, a large project catalogue or every possible opportunity workflow. It needs one valuable, end-to-end journey that works reliably.

### 13.2 Deliberately deferred

Do not build these as part of the first integration:

- Public social network or unrestricted direct messaging.
- Job board or freelancer marketplace.
- Full CRM or sales pipeline.
- Autonomous social media publishing.
- Autonomous outreach to customers.
- Six or more separately presented AI agents.
- Complex autonomous multi-app workflows.
- A video course platform.
- A large habit/streak/gamification system.
- A second quiz/competition engine.
- A new payment/prize platform.
- A complex organisation/LMS product.
- A full institutional marketplace.
- Microservices and event streaming infrastructure.

### 13.3 Opportunity and income creation — core initial use case

The first commercial workflow is designed for an experienced professional packaging existing expertise as a **productised service or scoped consulting offer**.

The workflow should guide the user through:
- Identifying credible capabilities from experience, work samples and outcomes.
- Selecting a customer segment with a problem the user can plausibly solve.
- Researching the problem, alternatives, existing providers and available demand signals.
- Defining a specific, deliverable outcome.
- Setting scope, exclusions, tangible outputs, process and delivery time.
- Forming a pricing hypothesis with transparent assumptions.
- Creating a sample deliverable or proof-of-work artifact.
- Preparing a clear offer brief and a relevant market-facing draft asset.
- Getting the offer reviewed against evidence, feasibility and clarity.
- Designing and conducting a user-led test, then recording buyer feedback and opportunity signals.

The first offer is not a vague promise to "help businesses grow" or a generic list of skills. It must state who it helps, which problem it addresses, what the customer receives, what is outside scope and how delivery works.

The first offer should be small enough to deliver responsibly and specific enough for a potential buyer to understand and evaluate.

Explicitly defer:
- Digital products, courses or memberships as the default first monetisation model.
- Influencer-first or follower-growth strategies as the default first journey.
- Public marketplace or job board.
- Full CRM and sales pipeline.
- Automated social publishing or prospect outreach.
- Autonomous customer conversations.
- Checkout, escrow, invoicing, tax, payment collection or payout execution.

These models may be considered later if actual user evidence supports them. They are not required to prove the initial wedge.

A user-reported enquiry, sale or revenue amount must be labelled as self-reported unless independently verified by an appropriate source.

## 14. Implementation roadmap and acceptance gates

Each phase must be a separately testable delivery. A phase is not complete because a screen renders or an idea has been discussed. The phases are an execution sequence, not permission to implement unapproved product decisions.

### Phase 0 — Joint product direction and Quizare baseline

**Objective:** Keep the UPSHIFT thesis, initial market wedge and technical starting point explicit.

Work:
- Maintain UPSHIFT as the overarching product and Quizare as the only implementation repository.
- Record the accepted opportunity/income-creation wedge.
- Apply DEC-002's accepted experienced-professional persona and productised service/consulting offer model.
- Execute the DEC-003 validation gate through buyer discovery, consented anonymised sample-data review and manual delivery testing before building pharmacy-specific application features or selling the service at scale.
- Use DEC-004's accepted opportunity-to-evidence journey as the first complete product slice.
- Keep the core offer-building and advancement architecture industry-neutral.
- Capture the current Quizare source commit and quality baseline.
- Identify protected Quizare routes, roles, data and operational behaviour.
- Define the complete user journey and observable acceptance criteria under DEC-004.
- Separate accepted product direction from unvalidated market assumptions and unresolved implementation details.

Acceptance:
- UPSHIFT remains the overarching product destination.
- Quizare is the only implementation repository.
- No Primer repository, database, account or runtime integration is in scope.
- The initial wedge is opportunity and income creation through marketable value.
- The initial user persona and productised service/consulting offer model match DEC-002.
- DEC-003 and DEC-004 are jointly accepted product directions; the DEC-003 buyer-demand, delivery-feasibility and regulatory validation gates remain open.
- Quizare's existing quality baseline is recorded.
- No production data or configuration has changed.
- The first implementation increment is jointly accepted before coding.

### Phase 1 — UPSHIFT shell and Today experience

**Objective:** Make the existing Quizare application the coherent home for UPSHIFT without disrupting Challenges.

Work:
- Update configurable brand metadata and user-facing product identity after brand decisions are accepted.
- Introduce the agreed primary navigation, proposed as Today, Learn, Build and Challenges.
- Make Today the personal advancement command centre.
- Preserve existing quiz deep links and protected specialist workspaces.
- Keep existing authentication, phone completion, verification and role checks.
- Establish the design-token and responsive layout system.
- Establish a globally reachable Coach entry point when its first useful scope is accepted.

Acceptance:
- Public discovery still works.
- Sign-in, verification, account recovery and profile completion still work.
- Creator, reviewer, moderator and administrator access still works.
- Existing quiz detail, live arena and result URLs remain valid.
- Mobile navigation is usable and accessible.
- No destination is a dead-end or placeholder control.
- Existing Quizare quality gates pass.

### Phase 2 — Advancement foundation for opportunity goals

**Objective:** Give UPSHIFT a reliable understanding of the user's capability, opportunity ambition and next action.

Work:
- Add the advancement profile domain and API.
- Capture relevant skills, experience, interests, evidence, constraints and available effort.
- Add goals, plans, actions and milestones.
- Implement the one-primary-active-goal rule initially.
- Support an opportunity goal with an observable outcome, such as testing one marketable offer.
- Allow the user to inspect and edit Coach-proposed information.
- Build Today with one prioritised next action and relevant context.
- Add evidence references without copying authoritative source records.

Acceptance:
- A user can create and edit their advancement profile.
- A user can create, pause and complete goals through validated transitions.
- Multiple active primary goals cannot be created accidentally.
- Plans are versioned and require user approval before activation.
- A market-test objective is distinguishable from a revenue outcome.
- Today never invents progress or fabricates recommendations.
- Private profile data is inaccessible to other users.

### Phase 3 — UPSHIFT Coach foundation

**Objective:** Give the user a useful thinking and planning partner before asking them to execute a market opportunity.

Work:
- Implement initial Ask and Plan modes, followed by Review where the required evidence exists.
- Help the user articulate skills, experience and credible proof.
- Guide the user through audience, problem and opportunity hypotheses without presenting guesses as facts.
- Propose one prioritised plan and next action.
- Add authorised access to the user's advancement profile and approved records.
- Add source/context references and uncertainty handling.
- Keep model invocation server-side and enforce basic rate/usage limits.

Acceptance:
- Coach distinguishes user-provided facts, evidence, assumptions and AI-generated hypotheses.
- Coach explains why it recommends an audience/problem or next action.
- Coach does not claim that an opportunity has demand without supporting evidence.
- Consequential changes require user confirmation.
- It cannot access another user's data.
- AI unavailability does not break normal Quizare functionality.

### Phase 4 — Learn: targeted, Primer-inspired capability development

**Objective:** Teach the user what they need to know at the point it helps them create or deliver value.

Work:
- Define the UPSHIFT lesson content contract and supported activity types.
- Build the lesson cover, card player, Quick Start, Mid-Lesson Activity and Do This Now patterns.
- Create a small, curated learning path relevant to the accepted first audience and offer journey.
- Add resume, progress, bookmarks, notes and recap behaviour as accepted.
- Add protected knowledge-check answer handling where required.
- Connect lessons and practical actions to the advancement event model.

Acceptance:
- A user can discover and open a published lesson.
- Supported lesson/activity types render and behave correctly.
- Protected answers cannot be extracted from client payloads or caches.
- Progress resumes correctly.
- Bookmarks, notes and recaps belong to the correct user.
- Lesson completion and practical actions emit validated, idempotent events.
- At least one lesson ends in a practical action that advances the offer journey.

### Phase 5 — Build: marketable offer and proof-of-work workspace

**Objective:** Help the user turn a capability into a concrete offer and useful deliverables.

Work:
- Define offer, project and artifact contracts using the accepted DEC-002 persona and productised service/consulting model, then refine them for the jointly selected vertical and buyer problem.
- Build an offer workspace for productised services/consulting with buyer segment, problem, promised outcome, scope, exclusions, deliverables, method, timeframe, capacity, proof, differentiation and assumptions.
- Support a pricing hypothesis with explicit assumptions and currency/context.
- Add sample deliverables and proof-of-work artifacts.
- Preserve drafts, versions and review history.
- Add self-review criteria and private-by-default portfolio controls.
- Connect offer artifacts to advancement actions and evidence.

Acceptance:
- A user can create and edit a productised service/consulting offer brief.
- The offer identifies its buyer, problem, outcome, scope, deliverables, exclusions and delivery approach.
- Offer claims and evidence are distinguishable.
- Artifact revisions are retained.
- A sample deliverable can be saved and revisited.
- Portfolio visibility is private by default.
- Verification level and provenance are visible and accurate.

### Phase 6 — AI Workforce: Research, Creation and Review

**Objective:** Turn Coach's approved plan into bounded, useful work.

Start with three task types:
- **Research:** gather relevant, source-linked information about the audience, problem, alternatives and demand signals.
- **Creation:** draft offer documents, sample deliverables and market-facing assets using user-approved context.
- **Review:** assess the offer and artifacts against a clear rubric, flag unsupported claims and identify gaps.

Work:
- Add work-item contracts, status, validation and approval records.
- Save outputs as user-owned artifacts.
- Add source provenance, cost, usage and retry controls.
- Require user approval before generated artifacts become accepted work.
- Require explicit user action for external publication, outreach or transactions.
- Connect outputs to Build and advancement actions.

Acceptance:
- Work items are auditable and idempotent.
- Users can inspect, edit, approve, reject or cancel work.
- Research outputs preserve sources, dates where available and caveats.
- Creation outputs are editable drafts, not automatically published content.
- Review outputs identify the rubric, evidence and limitations.
- No autonomous publishing, outreach, payments or account/role changes.
- Usage and cost limits are enforced.

### Phase 7 — Quizare Challenges and evidence integration

**Objective:** Use Quizare's trusted assessment capability where it adds meaningful evidence to an advancement journey.

Work:
- Emit trusted assessment events from Quizare's finalised result lifecycle.
- Link result references to relevant goals and capabilities.
- Create a unified progress/evidence view.
- Keep lesson practice distinct from official challenge results.
- Do not force a quiz or competition into an opportunity journey where it adds no value.

Acceptance:
- Only server-finalised results create official challenge evidence.
- A client cannot fabricate an official result event.
- Replayed result events do not duplicate evidence or progression.
- Existing creator/reviewer/moderator separation remains intact.
- Existing scoring, result finalisation and leaderboard tests pass.

### Phase 8 — User-led market validation and outcome loop

**Objective:** Help the user test an offer in the real world, interpret feedback and decide what to do next.

Work:
- Define a guided market-test plan appropriate to the jointly selected audience and channel.
- Help the user prepare assets and actions, but keep external execution under user control.
- Let the user record responses, objections, qualified conversations, proposals and commercial outcomes.
- Distinguish self-reported, system-recorded and independently verified evidence.
- Use Coach to review evidence and recommend refine, reposition, continue or stop.
- Keep an audit trail of the goal and plan revisions.

Acceptance:
- The user can complete and record a market test without UPSHIFT autonomously contacting people or publishing content.
- Feedback is linked to the relevant offer version and test.
- A lack of demand is recorded honestly and can lead to a revised plan.
- Revenue is never inferred from views, likes, enquiries or generated assets.
- User-reported commercial outcomes are clearly labelled.
- The user can see the next evidence-based action.

### Phase 9 — Controlled pilot and commercial validation

**Objective:** Establish whether UPSHIFT helps users turn existing capability into credible market opportunities and meaningful progress.

Work:
- Recruit a small cohort from the jointly selected initial audience.
- Observe onboarding, goal approval and time to a market-testable offer.
- Review research usefulness, offer quality and user trust in AI-generated work.
- Review market-test completion, qualified responses and feedback quality.
- Observe Coach usefulness and AI task success.
- Measure outcomes, costs and retention.
- Test pricing only after the core experience delivers value.
Acceptance:
- Users can complete the first opportunity journey without operator intervention.
- Metrics distinguish activity, market signals and verified outcomes.
- AI cost per active user is understood.
- The product has evidence of user value before wider expansion.

## 15. First end-to-end vertical slice

The first complete UPSHIFT journey should prove the accepted opportunity/income-creation wedge:

**An experienced professional or knowledge worker has demonstrable expertise but no clearly packaged independent offer. They want to turn that expertise into a scoped productised service or consulting offer, test it with potential buyers and learn what to do next.**

The persona and initial offer model are fixed by DEC-002. DEC-003 jointly selects Nigerian independent community pharmacy operations and the Pharmacy Stock Reliability & Expiry-Control Sprint as the first service hypothesis. The buyer subsegment, exact inventory problem, pilot geography, market-test channel, willingness to pay and delivery economics remain unvalidated; the workflow must not pretend those hypotheses are proven.

1. The person signs in through Quizare.
2. UPSHIFT gathers a concise profile of their skills, experience, proof, interests and constraints.
3. The user chooses an opportunity goal; Coach helps turn it into a specific, measurable market-test objective.
4. Coach helps the user form an audience/problem hypothesis and clearly labels assumptions.
5. The Research worker produces a source-linked brief on the audience, problem, alternatives and available demand signals, including uncertainties.
6. Learn recommends a short lesson only where a relevant capability gap has been identified.
7. The user and Coach shape a productised service/consulting offer with a defined buyer, problem, outcome, scope, exclusions, deliverables, method, timeframe, differentiators and pricing hypothesis.
8. The Creation worker drafts the agreed offer assets or sample deliverable. The user remains the decision-maker and editor.
9. The Review worker checks clarity, evidence, feasibility and unsupported claims against an explicit rubric.
10. Build retains the offer, drafts, sample work and versions.
11. The user chooses and performs a market test through the agreed channel. UPSHIFT does not autonomously publish or contact prospects.
12. The user records feedback and any opportunity signals with their provenance.
13. Coach reviews what happened and helps the user decide whether to refine, reposition, continue or stop.

The first success criterion is a **reviewed, scoped productised service/consulting offer plus a completed user-led test and a record of what was learned**. A sale is a valuable possible outcome, not a promised or fabricated acceptance condition.

The first journey does not require a public marketplace, full CRM, automated outreach, autonomous publishing, payment processing or a large agent network.

It must prove that UPSHIFT can take someone from existing capability to a credible market experiment, with learning, AI work, human judgement and evidence connected in one product.

## 16. Metrics and product validation

### 16.1 North-star metric

**Meaningful Advancement Rate**

The percentage of active users who achieve at least one meaningful, supportable advancement outcome in a rolling 30-day period.

Possible qualifying outcomes include:

- Demonstrating a new practical capability.
- Completing a reviewed project artifact.
- Passing a relevant validated assessment.
- Producing a reviewed, market-testable professional offer and completing a documented user-led test.
- Generating a qualified opportunity with its source and status recorded.
- Securing a customer or commercial engagement, where the evidence is appropriately verified.

A lesson opening, message sent to the Coach, number of AI prompts or time spent in the application is not sufficient on its own.

### 16.2 Supporting metrics

| Metric | Question answered |
|---|---|
| Activation | Does a new user reach a useful first result? |
| Goal approval | Do users understand and accept their advancement plan? |
| Next-action completion | Do users act on the recommended priority? |
| Learning application | Does learning lead to a practical project or action? |
| Assessment performance | Is relevant knowledge being demonstrated? |
| Project completion | Are users producing useful deliverables? |
| AI task success | Do AI workers complete useful, acceptable work? |
| Market-test completion | Are users testing offers with real audiences and recording feedback? |
| Opportunity generation | Are users pursuing relevant opportunities? |
| 30-day retention | Does the product continue to deliver value? |
| Paid conversion | Is the value strong enough to support a subscription? |

### 16.3 Avoid vanity metrics

Do not treat total lesson views, quiz attempts, streaks, messages, AI tokens or time in the application as proof that UPSHIFT is succeeding.

Use engagement measures diagnostically. Use evidence of advancement to evaluate outcomes.

---

## 17. Testing and regression strategy

### 17.1 Preserve Quizare's existing gates

Run the current Quizare quality gates at the relevant integration checkpoints. At minimum, preserve:

~~~bash
npm run lint
npm test
npm run lint:rules
npm run test:rules
npm run test:authz
npm run build
~~~

Run the relevant Playwright suites, including authentication, role acceptance, creator workflow, navigation and responsive coverage. Use the full project acceptance sweep where appropriate.

Do not remove a failing existing test merely to make the new integration pass.

### 17.2 Create UPSHIFT tests inside Quizare

Write tests in Quizare's existing test harness for the behaviours UPSHIFT introduces. The reference prototype may suggest edge cases worth considering, but no test suite or configuration is imported from it.

Test the new Quizare implementations of:
- Advancement profile, goals, plans and lifecycle transitions.
- Lesson content validation and lesson-player activity contracts.
- Learning progress, resume, bookmarks, notes and recaps.
- Learning events, replay and conflict detection.
- Protected knowledge-check answers.
- Project records, artifact versions and dependency integrity.
- Portfolio privacy and visibility controls.
- Evidence provenance and verification levels.
- Coach context access, response validation and memory controls.
- AI work-item approval, cancellation, retries and usage limits.

Tests must assert the intended UPSHIFT behaviour rather than preserve implementation details merely because they exist in a reference prototype.

### 17.3 New integration-specific tests

Add tests for:

1. Canonical Quizare UID ownership on every new domain route.
2. Cross-user access rejection for goals, notes, projects, Coach context and AI outputs.
3. Goal and plan lifecycle validation, including one primary active goal.
4. Lesson-card and activity validation.
5. Protected knowledge-check answer handling.
6. Learning event idempotency and conflicting event IDs.
7. Recap, bookmark, note and progress persistence.
8. Project artifact version and dependency integrity.
9. Portfolio privacy and sharing consent.
10. Evidence provenance and verification level.
11. Quiz result event emitted only after official finalisation.
12. Replay-safe advancement event processing.
13. Coach cannot access another user's context.
14. Coach cannot directly mutate protected domain records.
15. AI worker approval, cancellation, retry and cost limits.
16. Existing Quizare assessment and governance workflows remain unchanged.

### 17.4 End-to-end regression journeys

At every major milestone, verify:

- Existing Quizare user signs in and opens a challenge.
- Creator creates/submits a challenge and reviewer/moderator workflows remain intact.
- Participant completes an eligible challenge and sees only permitted results.
- Existing Quizare profile and challenge history remain available.
- A user creates or approves one primary advancement goal.
- Today recommends a relevant, explainable next action.
- The user opens and completes a short interactive lesson.
- The lesson's Do This Now action connects to a real user task.
- The user creates, saves and revisits a Build artifact.
- The user sees correctly labelled learning, project and challenge evidence.
- Coach recommends a relevant next action using authorised context.
- An AI Workforce task requires and respects the appropriate user approval.
- The user can inspect, export or delete optional personal context according to policy.

### 17.5 Performance and bundle safeguards

- Keep large feature screens lazy-loaded.
- Avoid loading the learning catalogue and AI code on the initial Today view unless needed.
- Paginate content, project records, events and audit history.
- Cache published, non-sensitive catalogue data deliberately.
- Do not cache private learning or Coach data across accounts.
- Measure initial route bundle and lesson-player load after integration.
- Avoid adding libraries when a small existing utility or native API is sufficient.

---

## 18. Operational and release safeguards

- Quizare remains the only production runtime being extended for UPSHIFT.
- Keep its current explicit production Firebase project validation.
- Keep server secrets outside Vite/client environment variables.
- Use least-privilege runtime credentials.
- Do not activate a new paid cloud service or billing dependency without separate approval.
- Keep AI provider credentials in server-side secret storage.
- Add health/readiness checks for newly required dependencies.
- Add structured logs and correlation IDs for advancement events, Coach and AI work items.
- Never log access tokens, private notes, full personal profile content or sensitive AI conversation text unnecessarily.
- Establish backup and restore coverage for new UPSHIFT collections before storing pilot user data.
- Keep auditable schema/version and release records for new UPSHIFT domains.
- Use feature flags only for genuinely staged capabilities, with an explicit removal plan.
- Maintain a documented rollback path for each phase.
- Never make the reference prototype's Smash JAMB Firebase project a target of Quizare/UPSHIFT deployment scripts.

---

## 19. Explicit decisions and open questions

### 19.1 Current accepted direction

| Decision | Direction |
|---|---|
| Product being built | UPSHIFT |
| Implementation repository | Quizare only |
| Product relationship | Evolve Quizare into the foundation of UPSHIFT |
| Initial market wedge (DEC-001) | Opportunity and income creation from users' existing knowledge, skills and experience |
| Initial target persona (DEC-002) | Experienced professionals and knowledge workers with demonstrable expertise but no clearly packaged independent offer |
| First offer model (DEC-002) | Productised service or scoped consulting offer |
| First vertical (DEC-003) | Nigerian independent community pharmacy operations |
| First service hypothesis (DEC-003) | Pharmacy Stock Reliability & Expiry-Control Sprint; accepted as a hypothesis, not yet validated for demand or delivery economics |
| First product slice (DEC-004) | Industry-neutral opportunity-to-evidence journey |
| First measurable market result | A reviewed, scoped offer, a user-led test and recorded evidence/feedback—not a promised sale |
| Google Primer | Product-design precedent for microlearning and actionable learning |
| `maxxmitchy/Primer` | Read-only conceptual/reference prototype; not an integration target |
| Repository merge | Not in scope |
| Primer code/content/user/data migration | Not in scope by default |
| Primary Firebase/Auth foundation | Existing Quizare project, quizare-prod |
| Backend architecture | Existing Quizare trusted API, modular monolith |
| Primary navigation proposal | Today, Learn, Build, Challenges |
| Coach | First-class, globally reachable UPSHIFT capability |
| AI Workforce | Bounded Research, Creation and Review tasks initially |
| Assessment source | Quizare only |
| Advancement model | New UPSHIFT domain; do not overload quiz progression |
| Initial commercial scope | Guided value creation and user-led market validation; no marketplace or automated sales execution commitment |

### 19.2 Remaining decisions, validation gates and approval points

The product direction and first journey are accepted. The following items remain open because they require market evidence, operational validation or an explicit high-impact commitment.

**Validation work before pharmacy-specific automation or launch**
1. Confirm the most urgent buyer subsegment and inventory problem within independent community pharmacy operations.
2. Confirm the minimum reliable data required for analysis and whether buyers can provide it with appropriate consent and anonymisation.
3. Confirm provider capability, service effort, delivery quality and a repeatable engagement scope.
4. Secure genuine paid pilot commitments before treating willingness to pay as validated.
5. Review the service scope and all public claims against current professional, privacy and regulatory requirements.
6. Select the first pilot geography, provider cohort and buyer recruitment channel from actual access and discovery evidence.

**Explicit user approval required before commitment**
1. Final public brand positioning, trademark/domain claims or domain purchases.
2. A pricing/monetisation launch, real-money/payment behaviour, commissions or financial commitments.
3. Activation of a paid AI/cloud service, external data processor or material recurring spend.
4. Collection, sharing or processing of patient-identifiable health information or other sensitive data.
5. Professional, clinical, legal or regulatory claims; any claim of PCN/NAFDAC approval, accreditation or certification.
6. External communications, publication, purchases, contracts or commitments made on a user's behalf.
7. Production data changes, canonical identity changes, major authentication/authorization changes or irreversible migrations.
8. Public portfolio sharing or any change that exposes private user work.
9. A material change to the UPSHIFT thesis, initial market wedge, target persona, first offer model or expansion into another vertical.

**Planning decisions that do not need repeated user approval**
The assistant owns routine screen hierarchy, interaction details, copy, domain/API design, validation schemas, engineering sequencing, test design and reversible architecture choices when they remain within accepted scope and established Quizare security constraints. See sections 22.8 and 29.

DEC-003 and DEC-004 are jointly accepted. The pharmacy buyer problem and offer are hypotheses to validate, not proven demand. The opportunity-to-evidence journey is the accepted first product slice. Keep the platform's core models industry-neutral.

## 20. Definition of done for UPSHIFT on Quizare

The transformation is not complete merely because Quizare has been rebranded, a microlearning section has been added or a Coach chat window appears.

UPSHIFT is successful when:

- A user can sign in through the existing Quizare account foundation.
- The application communicates one coherent UPSHIFT product experience.
- The user can establish and manage a meaningful advancement objective.
- Today provides a useful, prioritised and explainable next action.
- Learn makes valuable knowledge accessible through concise, interactive and actionable learning.
- Learning connects to practical actions rather than ending at content completion.
- Build lets the user create, retain, review and selectively share useful work.
- Challenges continues to provide trusted assessments and competition results.
- Learning, project and challenge evidence contribute to a coherent advancement record without duplicating authoritative source records.
- Coach guides the user across the platform with authorised context.
- The initial AI Workforce completes bounded tasks under explicit user control.
- Progress claims distinguish activity, self-report, system-recorded events and independent verification.
- Users can inspect, correct, export and control their personal context.
- Existing Quizare competition, security, role, result and operational tests continue to pass.
- No production dependency on the Primer repository or its Firebase project exists.
- The product remains focused on personal advancement rather than becoming a collection of unrelated tools.

The defining acceptance question is:

**Does the complete product help a real user move from ambition to better decisions, greater capability, useful execution and measurable advancement?**

## 21. Recommended immediate engineering sequence

Proceed in this order, with the accepted product decisions and the validation gates in sections 23–29 governing implementation:

1. **Preserve the accepted direction:** UPSHIFT is the product; Quizare is the only implementation repository; Primer remains reference material only.
2. **Validate DEC-003 manually:** complete buyer/provider discovery, confirm data sufficiency, test the stock diagnostic and assess service-delivery effort before building pharmacy-specific application features.
3. **Select pilot operating parameters from evidence:** buyer subsegment, first geographic cluster, provider cohort and market-test channel.
4. **Use DEC-004 as the first product slice:** validate the opportunity-to-evidence workflow with real professional users and a real buyer-led test.
5. **Use the completed first-release screen specification to finalise the shell/route contract.**
6. **Implement the industry-neutral UPSHIFT shell and route foundation in Quizare while manual pharmacy validation proceeds in parallel.**
7. **Run existing and new quality gates at each substantial milestone.**
8. **Update this blueprint with actual changed files/domains, tests, commit and outstanding work.**
9. **Review the working product journey before expanding scope.**
10. **Add deeper AI automation, commercial features and more verticals only when user evidence justifies them.**

### Final product principle

**Quizare is the foundation. UPSHIFT is the ambition. Primer is an inspiration—not the destination.**

The engineering objective is not to merge two applications or reproduce an old learning app. It is to build one coherent platform that helps people make progress by combining coaching, learning, practical execution, trusted assessment and bounded AI work.


## 22. Joint product decision and progress protocol

This section governs how the product and this blueprint evolve. It is an operating agreement for the collaboration, not a substitute for engineering acceptance tests.

### 22.1 Think together; do not execute blindly

Both parties contribute to product thinking.

- The user may introduce an idea, observation, problem, screenshot, product reference or proposed direction.
- The assistant must reason independently, research where useful, test assumptions, identify trade-offs and challenge ideas respectfully when there is a stronger alternative.
- The assistant must not turn a suggestion, reference or its own recommendation into an accepted product decision without explicit agreement.
- The user must not be expected to accept an idea merely because the assistant has presented it confidently.
- Where either party disagrees, the disagreement and alternatives remain visible. Do not describe the proposal as jointly accepted.

The objective is the best product decision, not automatic agreement or automatic execution.

### 22.2 Joint acceptance gate

A material product or architecture notion follows this sequence:

1. **Notion:** State the user problem, proposed idea or product principle.
2. **Reasoning:** Examine the user value, fit with UPSHIFT, alternatives, costs, risks and dependencies.
3. **Recommendation:** The assistant gives an independent recommendation and explains any disagreement.
4. **Acceptance:** Both parties explicitly accept the decision. Silence, a test passing or a code change is not acceptance.
5. **Record:** Update this blueprint with the accepted decision before implementation.
6. **Implement:** Make the agreed changes in Quizare only, within the accepted scope.
7. **Verify:** Run the relevant checks and record the actual results.
8. **Progress update:** Update this blueprint with the implemented progress, commit reference, test evidence, limitations and next decision.

### 22.3 Decision status vocabulary

Use these labels consistently:

- **Idea:** A thought or opportunity raised for discussion.
- **Proposed:** A reasoned option with supporting rationale, not yet jointly accepted.
- **Jointly accepted:** Explicitly agreed by both parties and recorded in this blueprint.
- **In progress:** Implementation has started within the accepted scope.
- **Verified:** Acceptance criteria and relevant tests have passed.
- **Deferred:** Deliberately postponed, with the reason recorded.
- **Rejected:** Considered and not selected, with the reason recorded where useful.

Do not label a proposed feature as committed work or an implemented screen as a verified product outcome.

### 22.4 Required contents of each accepted decision

For every material accepted notion, record:

- Decision ID and date.
- The problem or opportunity.
- The accepted product/technical decision.
- Why it fits the UPSHIFT thesis.
- Important alternatives and trade-offs considered.
- Scope and explicit non-goals.
- Data, security, UX and operational implications.
- Acceptance criteria.
- Implementation status and verification evidence once delivered.

### 22.5 Blueprint update cadence

This Markdown file is the shared source of truth.

Update it:
- Immediately after a material notion has been jointly accepted and before implementing that decision.
- After each meaningful implementation milestone.
- After verification, including failed checks or known limitations.
- When scope, architecture, sequencing or an accepted decision changes.

A progress update must describe what actually changed; it must not claim work that has not been performed. Include relevant Quizare commit SHAs, test results and open issues. Keep exploratory ideas clearly marked as proposals so the accepted direction remains unambiguous.

Small terminal commands do not each require a separate document revision, but each meaningful product/engineering milestone does.

### 22.6 Current joint agreement

As of 1 December 2026, the following direction is accepted:

- UPSHIFT remains the overarching product goal.
- Quizare is the sole repository in which UPSHIFT will be implemented.
- The purpose is to combine Quizare's existing platform capabilities with the wider UPSHIFT advancement vision.
- Google Primer informs the design of accessible, bite-sized, interactive and actionable learning.
- `maxxmitchy/Primer` is a read-only conceptual/reference prototype, not a repository to merge, repair, migrate or maintain for this project.
- Learning is one capability within UPSHIFT; it does not replace the Coach, AI Workforce, advancement, Build, Challenges or outcomes vision.
- DEC-001: the initial market wedge is opportunity and income creation from existing professional knowledge, skills and experience, with the first measurable result being a reviewed, market-testable offer and a user-led test that records evidence/feedback—not guaranteed revenue.
- DEC-002: the initial user is an experienced professional/knowledge worker with demonstrable expertise but no clearly packaged independent offer; the first offer model is a productised service or scoped consulting offer.
- DEC-003 is jointly accepted: Nigerian independent community pharmacy operations is the first vertical hypothesis, with the Pharmacy Stock Reliability & Expiry-Control Sprint as the first productised-service hypothesis. Buyer demand, willingness to pay, service-delivery feasibility and regulatory boundaries still require validation.
- DEC-004 is jointly accepted: the first complete product slice is the industry-neutral opportunity-to-evidence journey, with pharmacy as the first proposed vertical starter pack.
- The exact buyer subsegment, highest-priority inventory problem, pilot geography/cohort and market-test channel will be selected from discovery evidence; they are not assumed to be validated merely by accepting DEC-003.
- The product and technical planning for remaining UPSHIFT sections is delegated to the assistant as described in sections 22.8 and 29; material high-impact decisions remain visible for the user's approval.
- Material product decisions and progress updates follow the joint decision and delegated-planning protocol in this section.

### 22.7 Progress log

| Date | Progress / decision | Status |
|---|---|---|
| 1 Dec 2026 | Confirmed UPSHIFT as the overarching product and Quizare as the sole implementation repository; clarified Primer references are inspiration only | Jointly accepted |
| 1 Dec 2026 | Captured Quizare baseline at `cfbfc64cddc6c1be816f98f2dec866f233cff508`; frontend, rules, backend, recovery drill and production build checks passed | Verified baseline |
| 1 Dec 2026 | DEC-001: selected opportunity and income creation from existing professional knowledge, skills and experience as the initial UPSHIFT market wedge; first result is a reviewed market-testable offer plus user-led test evidence, not a guaranteed sale | Jointly accepted |
| 1 Dec 2026 | DEC-002: selected experienced professionals/knowledge workers with demonstrable expertise but no packaged independent offer as the initial user; selected productised service/scoped consulting as the first offer model | Jointly accepted |
| 1 Dec 2026 | Researched Nigerian pharmacy practice, profitability, inventory and MSME digital-adoption evidence; DEC-003 accepted Nigerian independent community pharmacy operations as the first vertical hypothesis and the Pharmacy Stock Reliability & Expiry-Control Sprint as the first service hypothesis. Buyer willingness to pay remains unvalidated | Jointly accepted — validation outstanding |
| 1 Dec 2026 | DEC-004 accepted the reusable opportunity-to-evidence journey as the first complete UPSHIFT product slice; clarified the professional user, service buyer and UPSHIFT payer as separate roles; manual validation must precede vertical-specific automation | Jointly accepted |
| 1 Dec 2026 | User delegated detailed planning of remaining UPSHIFT product and integration sections to the assistant, while retaining explicit approval for material high-impact decisions | Planning authority delegated |
| 1 Dec 2026 | Added explicit opportunity, research, offer-version, market-test and feedback records plus corresponding API contracts so the accepted journey has coherent persisted state and ownership boundaries | Planning specification expanded |
| 1 Dec 2026 | Created `docs/UPSHIFT_PHARMACY_PILOT_PLAYBOOK.md` with buyer/provider discovery, minimum-data specification, manual diagnostic method, exclusions, evidence scorecards and proceed/revise/stop gates | Execution document created |
| 1 Dec 2026 | Created `docs/UPSHIFT_FIRST_RELEASE_SCREEN_SPEC.md` with navigation, legacy-route compatibility, first session, Today/Learn/Build/Coach/Challenges flows and code-level acceptance criteria | UX specification created |
| 1 Dec 2026 | Verified current Quizare route, shell, API request, auth middleware, route registration, Firestore and test patterns; recorded exact integration map and first increment sequence in sections 31–32 | Architecture inspection recorded |
| 1 Dec 2026 | Reviewed current NAFDAC GSDP 2024, unwholesome-medicines handling guideline 2024, PCN premises guideline 2025 and Nigeria Data Protection Act 2023; restricted the pharmacy service to an analysis-only advisory snapshot and documented data/operational boundaries | Regulatory scope updated |
| 1 Dec 2026 | Finalised execution-document links and corrected the pilot copy to consistently describe an advisory analysis snapshot, never an operational stock-control tool | Documentation aligned; playbook commit `973ba08c6d2fc9e293bf48b583bbeeafe3a9d7fc` |
| 2 Dec 2026 | PR #6 merged the UPSHIFT application shell/navigation foundation into Quizare main (merge commit `71eb777fae76a9df27ffef00874e2e66c156b184`) | Merged |
| 2 Dec 2026 | PR #7 merged the Advancement backend foundation: private versioned profile, goal lifecycle, approved plans, milestones/actions, evidence provenance, authenticated API and persisted Today projection (main merge commit `4685b7b08016ddf3059917985ba6d8c1664e704e`) | Merged; CI and quality gates passed |
| 2 Dec 2026 | PR #8 opened as draft to connect Today and Build to persisted Advancement records; adds typed API client, profile/goal setup, user-authored plan draft/approval, first action creation and evidence-backed action transitions. Initial implementation commit: `d6385c3936a76879c17347272f22304668c8fe9d` | In progress; not merged |
| 2 Dec 2026 | PR #8 Quality Gate passed (run `46782669259`): frontend tests, rules, authorization, recovery drill, backend tests/typecheck and builds all green. Existing role-acceptance browser journey passed desktop/tablet/mobile. The new UPSHIFT browser journey did not start because the second Playwright invocation could not start its configured emulator/webServer process; no UPSHIFT browser assertions ran. | Partially verified; browser harness issue under correction |
| 2 Dec 2026 | Consolidated the two draft browser journeys into one Playwright invocation. The rerun confirmed the emulator lifecycle issue is resolved: the existing role-acceptance journey passed, and the UPSHIFT journey passed on desktop. Tablet/mobile failed at a sign-in assertion because the test expected the mobile menu to remain open after the sign-in CTA closed it. | Harness issue resolved; responsive test assertion defect identified |
| 2 Dec 2026 | Corrected the mobile sign-in journey to reopen the mobile menu before asserting the authenticated Sign out control. Added a defensive signed-out fallback inside Today and avoided private API calls without an authenticated user. The application intentionally routes signed-out visitors to the public HomeView, whose Join QUIZARE action opens sign-in. | Fixes committed; awaiting targeted browser verification |
| 2 Dec 2026 | Verified PR #8 current head: non-browser CI passed, Quality Gate passed, and all six targeted role/UPSHIFT authenticated browser journeys passed across desktop, tablet and mobile (CI run 46787718022). The signed-out test initially targeted TodayView directly, but the actual application route intentionally renders public HomeView for signed-out visitors. This was a test expectation mismatch, not a broken sign-in flow; the regression test now exercises HomeView's Join QUIZARE action. | Authenticated responsive journeys verified; signed-out test pending |
| 2 Dec 2026 | Added user-facing editing for saved professional context and primary-goal details, using existing authenticated profile PUT and goal PATCH endpoints. Expanded the browser journey to update both records before plan creation; added the signed-out public HomeView sign-in journey to the draft CI selection. | Implementation committed |
| 2 Dec 2026 | Latest head passed CI run `46790256645` and Quality Gate run `46790256555`. All nine targeted Playwright tests passed across desktop, tablet and mobile. The authenticated journey also verifies the edited profile and goal values directly in Firestore. | Targeted release checks green; PR ready for full-suite checkpoint |
| 2 Dec 2026 | Full CI run `46793309307` and Quality Gate run `46793309319` passed on PR #8 head `8e11bbd3c8ff0e234d55f98728a386e5fb4dd0d5`. The full Playwright suite exposed one stale signed-out Build heading assertion; the test was corrected to assert the private-workspace sign-in gate. | Full PR-head checks green |
| 2 Dec 2026 | PR #8 merged to `main` as `b8aacba1be4e2945c88be508158da6df901aa04f`. Fresh main CI run `46794264851` and Quality Gate run `46794264932` both passed, including responsive Playwright, frontend/rules/authz, backend tests/typecheck and builds. | Merged and main-branch verified |
| 2 Dec 2026 | Started `feat/upshift-data-lifecycle` from the verified main commit. Added `docs/UPSHIFT_DATA_LIFECYCLE_SPEC.md` with a first-pass Firestore/Auth inventory, export contract, deletion saga, retention framework, privacy/security controls and test/release gates. Exact retention durations and legal exceptions remain subject to privacy/legal approval. | Specification drafted; implementation not yet started |

### 22.8 Delegated planning authority

On 1 December 2026, the user delegated detailed planning of the remaining UPSHIFT product and integration sections to the assistant. The assistant should lead the planning, make independent recommendations, research material assumptions, keep the blueprint current and avoid asking for repeated approval on routine decisions.

The delegation covers planning and recommendations, not unilateral execution of high-impact commitments. Routine and reversible UX, architecture, API, testing, content and sequencing decisions may be developed using the safest coherent defaults inside the accepted scope. Material product, commercial, regulatory, privacy, financial, production and external-action decisions remain subject to explicit user approval.

The detailed division of responsibility and escalation list is recorded in section 29.


## 23. Product positioning, value proposition and differentiation

This section establishes the recommended market-facing strategy. The product ambition and initial market wedge are accepted; final public copy, brand assets and trademark clearance remain separate release tasks.

### 23.1 Recommended category and positioning

**Recommended category:** a personal advancement and opportunity-building platform for experienced professionals.

**Recommended positioning statement:**

UPSHIFT helps experienced professionals turn what they know and can do into valuable work. It combines personal coaching, targeted learning and bounded AI work to help users research opportunities, shape credible offers, create proof, test with real buyers and improve from evidence.

**Recommended core promise:** move from existing capability to useful work and demonstrable progress.

This is deliberately more outcome-oriented than describing UPSHIFT as an AI platform, course app, productivity tool or professional social network. AI is an enabling capability, not the value proposition by itself.

Possible short positioning line for future testing: **Turn expertise into opportunity.** Treat this as a copy hypothesis, not a final tagline or trademark decision.

### 23.2 The problem UPSHIFT owns

Many experienced professionals have accumulated knowledge, work experience and practical problem-solving ability but do not know how to convert those capabilities into a clearly scoped offer that a buyer can understand, assess and purchase.

The friction is not only a lack of information. It includes:
- Difficulty identifying which experience represents commercially useful capability.
- Difficulty selecting a specific buyer and problem rather than offering general expertise.
- Weak or absent market research and evidence.
- Difficulty defining a realistic scope, deliverables, process and price hypothesis.
- Lack of credible sample work or proof that makes the offer tangible.
- Uncertainty about how to approach the market and interpret rejection, interest or commitment.
- Fragmented tools and advice that do not connect learning to execution and results.

UPSHIFT should own the connected process. It should not claim to create expertise, guarantee demand or make the user's commercial decisions.

### 23.3 Differentiation

| Alternative | What it does well | UPSHIFT's intended distinction |
|---|---|---|
| Course and learning platforms | Deliver structured knowledge | Start from a user's real ambition and deliver learning when it unblocks a real task |
| Generic AI chatbots | Answer questions and draft content | Maintain an authorised advancement context, structured work, approvals, provenance and evidence |
| Freelance marketplaces | Connect buyers and providers | Help a professional become offer-ready and test demand before needing a public marketplace |
| Project/task tools | Organise execution | Connect execution to capability, research, learning, review and meaningful outcomes |
| Professional profiles/resume tools | Present experience | Help users turn experience into a specific offer, sample work and market test |
| Quizare Challenges | Assess knowledge and run trusted competitions | Remain the authoritative assessment capability inside a wider advancement journey |

The defensible product experience is the continuity between intention, decision, learning, work, review and evidence—not a claim that any one AI model or feature is unique.

### 23.4 Trustworthy product promise

UPSHIFT may promise structured guidance, useful tools, explainable recommendations and bounded AI assistance. It must not promise:
- Income, customers, employment, followers, business success or profitability.
- That a generated offer has validated demand.
- That a sample artifact is proof of a completed client engagement.
- That a completed lesson or challenge establishes professional competence, qualification or regulatory status.
- That AI review is professional certification, legal advice, regulatory approval or independent audit.

### 23.5 Initial persona and role distinctions

The first professional user is an experienced community pharmacist or pharmacy-operations professional who can credibly help an independent pharmacy improve inventory reliability and expiry-control processes. This person uses UPSHIFT to develop and test the service offer.

The service buyer is the independent pharmacy owner, superintendent pharmacist or authorised operations lead. This person evaluates and may purchase the professional's service; a buyer does not need an UPSHIFT account for the first test.

The UPSHIFT payer is the person or organisation that pays for access to UPSHIFT. This commercial relationship is separate from the professional's service sale and remains unvalidated.

Do not merge these three roles in onboarding, analytics, pricing assumptions or product permissions.

---

## 24. Experience strategy and journey design

The current navigation recommendation remains Today, Learn, Build and Challenges, with Coach reachable throughout the product. Final route-level design should be tested against the opportunity-to-evidence journey before the shell is fully reworked.

### 24.1 Experience principles

1. **Outcome before feature:** begin with what the user is trying to achieve, not a list of AI tools.
2. **One next step:** Today should prioritise a single meaningful action, with secondary work visible but not competing for attention.
3. **Progressive disclosure:** reveal complexity when the task requires it; do not ask a new user to complete a long business-plan questionnaire before seeing value.
4. **Real work over simulated activity:** every lesson, project and AI task should connect to a decision, artifact, capability or buyer test.
5. **Human authority:** AI proposes and assists; the user approves decisions and external actions.
6. **Visible evidence:** show why a recommendation exists and whether a claim is self-reported, source-backed, system-recorded or independently verified.
7. **Continuity:** moving between Coach, Learn and Build must not lose the user's goal, work or context.
8. **Calm, legible interface:** prefer restrained typography, clear hierarchy, generous but efficient spacing and mobile-first task layouts over oversized marketing-style headings inside working screens.
9. **Useful empty states:** when no goal or project exists, explain the next meaningful action and offer a clear starting point; never populate fictitious achievements.
10. **Accessible and resilient:** keyboard support, readable contrast, loading/error states, responsive layouts and recovery from interrupted work are first-class acceptance criteria.

### 24.2 Recommended first-session flow

The first session should be a short, guided setup that captures enough context to recommend one useful next step. It should not attempt to collect a complete professional biography.

1. **Welcome and intention:** ask what the person wants to make progress on, using the accepted opportunity-creation direction as the default route.
2. **Capability snapshot:** capture current profession/role, experience areas, problems solved and examples of prior work.
3. **Constraints:** capture available time, preferred work mode and material constraints relevant to execution.
4. **Evidence prompt:** invite the user to attach or describe proof; allow a truthful "not yet documented" state.
5. **Initial opportunity hypothesis:** Coach proposes one or two areas to investigate and labels them as hypotheses.
6. **User choice:** the user chooses or edits the first goal.
7. **Today hand-off:** show the goal, why it matters and one concrete first action.

The user must be able to skip optional details, edit answers and return later. Do not infer skill level or credibility from job title alone.

### 24.3 Destination responsibilities

| Destination | Primary question it answers | Core experience |
|---|---|---|
| Today | What should I do next, and why? | Primary goal, progress summary, next action, active work and Coach entry |
| Learn | What do I need to understand or practise? | Discovery, guided path, short lesson player, practice and Do This Now |
| Build | What am I creating or improving? | Opportunity brief, offer, research artifacts, samples, projects, review and versions |
| Challenges | How can I test or demonstrate knowledge? | Existing Quizare discovery, registration, participation, results and challenge history |
| Coach (global) | Help me think this through | Contextual Ask, Plan, Learn and Review assistance with approval controls |

The destinations should not create duplicate copies of the same work. The offer and its artifact versions live in Build; Today and Coach reference them. Lesson progress lives in Learn; Today and the advancement record reference it. Official challenge results remain in Quizare and are referenced by evidence.

### 24.4 Recommended first product screens

Build the minimum set that supports the complete journey:
- Today home and goal setup.
- Capability snapshot and evidence prompts.
- Opportunity workspace and research brief.
- Offer editor and offer review.
- Artifact editor/viewer with version history.
- Market-test plan and feedback log.
- Learn discovery and lesson player for the first curated path.
- Global Coach panel or workspace.
- Evidence and outcome history.
- Existing Challenges and protected operational screens, retained.

Do not create separate screens merely because there is a separate backend domain. Combine related tasks when that produces a clearer user flow.

### 24.5 Design and content governance

Use one shared design system and component library within Quizare. Establish typography, spacing, surface, feedback, form, empty-state and accessibility tokens before broad rebranding. Learning cards may use a more editorial treatment, but they must still feel like part of UPSHIFT.

The first lesson set should be deliberately small and connected to actual user gaps. Every lesson needs a clear learning outcome, source/author review, activity, practical action and revision date. Do not fill Learn with generic content to make the catalogue appear large.

---

## 25. Market discovery, pilot operating model and validation

DEC-003 and DEC-004 are accepted. The market hypothesis remains unproven. The next work is validation through real conversations and manual service delivery, not immediate automation.

### 25.1 Discovery cohort

Use the proposed research targets as the initial discovery plan:
- 8–12 independent community pharmacy owners, superintendent pharmacists or authorised operations leads.
- 5–8 experienced pharmacists or pharmacy-operations professionals who could credibly deliver the proposed service.
- A small number of consented, anonymised sample datasets sufficient to test whether the analysis is possible and useful.
- At least two genuine paid pilot engagements or non-symbolic commitments to pay before treating buyer willingness to pay as validated.

These are discovery targets, not statistically representative national market estimates. Record the city/area, pharmacy type and respondent role so that conclusions are not generalised beyond the sample.

### 25.2 Buyer discovery topics

Ask about recent behaviour and concrete examples rather than whether someone likes the idea:
- The last time expiry exposure, dead stock or a stockout caused a material operational or financial problem.
- How the pharmacy currently sees fast-, slow- and non-moving lines.
- How batch, expiry, purchase, sales and stock-on-hand records are maintained.
- Who reviews stock, how often, and what happens when an exception is found.
- How supplier lead times and minimum order constraints are handled.
- What systems, spreadsheets or manual routines are already in use.
- What the buyer has tried, paid for or abandoned.
- Who can approve external support and what evidence they would require.
- What data they would be comfortable sharing, in what form and under what consent.
- What outcome would make a paid engagement worthwhile and what would make it unacceptable.

Record exact language, recent examples, existing alternatives, current spending and decision authority. Do not record a positive opinion as a buying signal.

### 25.3 Service-provider discovery topics

Establish whether the proposed provider can responsibly deliver the work:
- Experience with community-pharmacy inventory operations and stock records.
- Ability to interpret SKU, purchase, sales, expiry and supplier data.
- Ability to explain assumptions, incomplete records and uncertainty.
- Ability to produce a useful report, workbook and practical operating routines.
- Delivery time and direct costs for each engagement.
- Professional, confidentiality and data-handling obligations.
- The limits of their competence and when specialist or regulatory advice is required.
- Willingness to deliver a paid pilot and accept buyer review.

Do not recruit a provider based only on professional title. Require evidence of relevant experience and review the actual sample work.

### 25.4 Manual delivery experiment

Before product automation:
1. Create a standard, versioned diagnostic template and a clearly labelled synthetic example.
2. Obtain explicit permission for any real pharmacy data. Use anonymised SKU-level operational data and exclude patient names, prescriptions, diagnoses and patient-identifiable health information.
3. Document the minimum required fields and identify which conclusions cannot be drawn when fields are missing.
4. Perform the analysis manually, record time spent and have a competent reviewer challenge assumptions.
5. Deliver the workbook/report and prioritised action plan to the buyer.
6. Ask the buyer which findings are useful, unclear or actionable and what they would pay for a repeat engagement.
7. Record whether the pharmacy actually adopts any suggested routine; do not claim an outcome merely because recommendations were delivered.

A service should not be standardised until its analytical method and minimum data requirements are reliable.

### 25.5 Pilot recruitment and first channel

**Recommended initial channel:** founder-led, warm introductions and professional referrals to a small number of independent pharmacy operators and experienced pharmacists.

Do not begin with a public marketplace, broad paid advertising, mass cold outreach or an automated lead engine. The aim is to learn directly from a narrowly defined buyer and provider group, not to maximise reach before the offer is clear.

Select the first geographic cluster from where the strongest buyer access and delivery capability exist. Do not assume a city solely from the founder's location or treat an interview sample as a national market.

### 25.6 Validation gates

| Gate | Evidence required | Decision |
|---|---|---|
| A. Problem | Recent, recurring examples with meaningful operational or financial consequence | Continue or revise the problem |
| B. Data and method | Consented anonymised data can support reliable analysis; limitations are understood | Continue or narrow scope |
| C. Provider delivery | A qualified provider can deliver useful outputs at a repeatable effort and quality level | Standardise or redesign the service |
| D. Buyer commitment | At least two paid pilot engagements or genuine non-symbolic payment commitments | Treat willingness to pay as supported, not universally proven |
| E. Product workflow | Professionals can complete the opportunity-to-evidence journey with the proposed assistance | Decide what to automate in UPSHIFT |
| F. User value | Users produce reviewed offers, conduct tests and make evidence-informed decisions | Expand, refine or stop |

A failed gate is useful information. Do not hide weak demand by expanding the feature set.

---

## 26. Commercial strategy and business-model discipline

### 26.1 Keep three economics separate

The first service engagement has its own economics:
- The pharmacy buyer pays the professional/service provider.
- The provider incurs delivery time, data-analysis effort and other costs.
- The provider's service revenue, margin and repeat business belong to that service relationship.

UPSHIFT has separate platform economics:
- The person or organisation paying for UPSHIFT access.
- Acquisition, onboarding, support, AI and infrastructure costs.
- Retention, willingness to pay and platform value.

Do not record the professional's gross service fee as UPSHIFT revenue. Do not infer a platform commission or take rate.

### 26.2 Recommended initial commercial posture

Do not introduce marketplace commissions, payment splitting, escrow, invoicing or in-product provider transactions in the first pilot.

Run the initial UPSHIFT product as an invite-only, founder-supported pilot. The first objective is to prove that the workflow consistently helps professionals create a credible offer and complete a meaningful market test. The pharmacy buyer and provider can transact through their existing preferred arrangements outside UPSHIFT.

After repeated use and demonstrated value, test a simple professional subscription as the first software revenue hypothesis. Separately test whether an employer, professional association or training institution would pay for a cohort/programme. Do not launch both pricing structures simultaneously before the value proposition is clear.

### 26.3 Pricing experiment sequence

1. **Concierge pilot:** measure engagement effort, outcomes, AI cost and user value; do not pretend a free pilot establishes willingness to pay.
2. **Professional subscription hypothesis:** test whether users will pay for recurring access to Coach, workspaces, research/creation/review allowances and evidence history.
3. **Cohort or institutional hypothesis:** test whether an organisation will pay to support a group of professionals through a measurable programme.
4. **Scale decision:** compare retention, gross margin, support burden and outcome quality before selecting the main model.

Do not set a final price from competitor screenshots or a hypothetical value calculation. Use explicit interviews and paid experiments.

### 26.4 Commercial non-goals for the first release

- No platform take rate from professional service revenue.
- No public service marketplace.
- No buyer procurement or provider bidding workflow.
- No payments, escrow, payouts, invoices or financial custody.
- No guarantee of income or customer acquisition.
- No assumption that an AI-generated artifact is valuable enough to justify a subscription.

---

## 27. Detailed Quizare integration and engineering direction

The current repository already has one React/TypeScript client, a trusted Express/TypeScript API, Firebase Authentication, Firestore and a protected challenge lifecycle. Extend those assets rather than create parallel infrastructure.

### 27.1 Application integration

- Keep the existing React application, routing foundation, authenticated user context and component system.
- Introduce UPSHIFT destinations within the current shell; preserve challenge routes and specialist workspaces.
- Add route-level lazy loading for Learn, Build and AI-heavy experiences.
- Keep Coach context-aware but do not make the client responsible for deciding which private records the model may access.
- Use one shared design-token system. Do not import the reference Primer app's styles, dependencies or runtime.
- Retain current responsive behaviour and existing account, verification, recovery and role flows.

### 27.2 Backend domain modules

Keep the existing backend as a modular monolith. Add domain modules only when their first accepted vertical slice is implemented:

| Domain module | Owns | Integration rule |
|---|---|---|
| Advancement | Capability profiles, goals, plans, actions and milestones | Own lifecycle and user-approved plans |
| Opportunities | Buyer/problem hypotheses, opportunity briefs and validation status | Industry-neutral; vertical examples supplied by content/configuration |
| Learning | Published content, lesson progress, activities, bookmarks and notes | Must not own official Challenge results |
| Build / Projects | Offers, projects, artifact metadata, versions and reviews | Must not duplicate user profile or learning records |
| Coach | Conversations, authorised context references and recommendations | Cannot mutate protected domain records directly |
| AI Workforce | Work items, approvals, execution status, outputs, provenance and usage | Workers call domain services; they never bypass them |
| Evidence | References to authoritative events and verified outcomes | Read model/index; original domain remains source of truth |

Use the repository's established validation, domain-test, repository and route conventions. Pure business rules belong in domain modules; Firestore access belongs behind repository boundaries; orchestration belongs in services/use cases; authenticated routes derive the user UID from verified middleware.

Do not split these domains into microservices for the MVP.

### 27.3 Data and persistence boundaries

- Keep one Firebase project and canonical Quizare UID.
- Add new Firestore collections additively and document their owner, schema version, indexes, retention and deletion requirements.
- Use trusted backend writes for new private UPSHIFT domains. Keep Firestore's default-deny posture and add only the minimum read permissions demonstrably needed.
- Treat all client-provided ownership, role, verification, score and approval fields as untrusted.
- Validate payloads and lifecycle transitions in the backend; use transactions and idempotency for operations that may be retried.
- Store domain records and artifact metadata in Firestore. Store binary files in an approved object-storage path with explicit owner checks and safe download handling; do not put large binary content into Firestore documents.
- Use separate owner-scoped access paths for private notes, drafts and Coach context.
- Define deletion/export behaviour before user-generated work becomes persistent production data.

### 27.4 Evidence and event contracts

Every material event should be attributable and replay-safe. The recommended common contract includes:
- Event ID and schema version.
- Authenticated owner UID.
- Event type and source domain.
- Source record ID and version where applicable.
- Occurred-at and recorded-at timestamps.
- Provenance/trust classification.
- Relevant goal/action reference.
- Idempotency identity for events that may be retried.

Keep these trust classes distinct:
1. User-provided or self-reported.
2. AI-generated suggestion or draft.
3. Externally sourced, with citation and retrieval date.
4. System-recorded event from a trusted UPSHIFT/Quizare domain.
5. Independently verified evidence, with verifier and method.

An event projection may help Today and Evidence show progress, but it must not become a competing source of truth. Official Challenge evidence must originate from Quizare's server-finalised result lifecycle.

### 27.5 AI execution integration

- Keep model credentials and calls server-side.
- Define a provider adapter so application/domain contracts are not coupled to one model vendor.
- Persist work-item input references, requested task, status, timestamps, attempt count, usage/cost estimate, outputs and approval decisions.
- Give each worker the minimum context required for its task.
- Research outputs must retain sources and limitations; Creation outputs are drafts; Review outputs are advisory findings tied to a rubric.
- Use bounded output schemas, timeouts, retry ceilings and per-user usage limits.
- Do not grant model tools generic Firestore access or unrestricted HTTP, email, browser, payment or publishing capabilities.
- Start with a small number of supported tasks. Introduce a dedicated queue or additional runtime only after load, execution-duration and reliability requirements justify it and operational costs are approved.

### 27.6 File, search and content handling

- Use versioned metadata for offers, research briefs, reports and generated artifacts.
- Preserve the relation between an artifact, its offer/project, source material, review and market test.
- Support export in a user-readable format before public portfolio features are introduced.
- Index only approved searchable fields; do not expose private work through global search.
- Keep lesson publication separate from user drafts and AI-generated content.
- Add content moderation and source review to published learning materials; AI-generated material must not bypass publication governance.

### 27.7 Integration acceptance rules

No new UPSHIFT module may be considered integrated until:
- It uses canonical Quizare identity and server-derived ownership.
- Its API validates payloads and state transitions.
- Cross-user access and role-boundary tests pass.
- It records the correct provenance and version history.
- It has idempotency/replay tests where events or work items may be retried.
- It has export/deletion and privacy behaviour defined for its data.
- It has responsive, accessible UI coverage.
- Existing Quizare challenge, result, role and moderation tests continue to pass.

---

## 28. Delivery sequence and release gates

The existing Phase 0–9 roadmap remains the implementation framework, with the following sequencing refinements. The accepted decisions do not authorise skipping manual validation.

### Gate 0 — Product and repository control

- Record DEC-003 and DEC-004 as jointly accepted.
- Preserve the current Quizare quality baseline and inspect the latest source state before coding.
- Identify existing routes, collections, roles, design tokens and services that will be retained.
- Confirm no Primer repository, Firebase project, runtime or user data is part of the target.
- Keep all local/uncommitted user work intact during implementation.

### Gate 1 — Manual market validation

- Conduct buyer and provider interviews.
- Create the synthetic demonstration and minimum-data specification.
- Test the diagnostic manually using consented anonymised records.
- Secure genuine paid pilot commitments before claiming willingness to pay.
- Confirm applicable professional, privacy and regulatory boundaries.

### Gate 2 — Product and interaction specification

- Define the first-session flow, Today priorities and opportunity stage states.
- Create screen-level wireframes for the complete opportunity-to-evidence journey.
- Define field contracts, lifecycle transitions and acceptance rubrics for capability, opportunity, offer, artifact, review, market test and evidence.
- Define empty, loading, failure, retry and offline/low-connectivity states.
- Review the design as one journey rather than independent feature screens.

### Gate 3 — Industry-neutral platform foundation

- Establish the UPSHIFT shell and shared visual system.
- Add the minimum advancement and opportunity domains.
- Connect Today to real persisted records and explainable next actions.
- Preserve existing Quizare challenges and protected workspaces.
- Verify privacy, ownership, routing and regression behaviour.

### Gate 4 — Complete work journey

- Add Build offer specifications, artifact versions and review history.
- Add a lightweight market-test plan and feedback log.
- Add evidence provenance and outcome interpretation.
- Package pharmacy starter content/configuration only after Gate 1 has passed.

### Gate 5 — Learning and AI assistance

- Add the first targeted lesson sequence based on observed user gaps.
- Add Research, Creation and Review workers using durable, user-owned work items.
- Add usage controls, citations, approvals and failure handling.
- Keep manual completion possible if a model/provider is unavailable.

### Gate 6 — Challenge integration and pilot readiness

- Connect official Quizare outcomes as references, never duplicate the score authority.
- Complete end-to-end, security, accessibility, responsive, performance and recovery tests.
- Review logging, monitoring, backup/restore and data deletion.
- Run a controlled pilot with explicit support and incident handling.

### Gate 7 — Expansion decision

Only after observing real outcomes should we decide whether to:
- Expand to more pharmacy operators/providers.
- Add another professional vertical.
- Introduce subscription or cohort pricing.
- Add external integrations or more autonomous task execution.
- Introduce a public portfolio or sharing features.

Each expansion must preserve the industry-neutral core and pass its own scope, cost, safety and acceptance review.

---

## 29. Delegated planning, approval boundaries and decisions to escalate

### 29.1 Planning delegation recorded

On 1 December 2026, the user delegated detailed planning of the remaining UPSHIFT product and integration sections to the assistant for the current planning stage. The assistant is expected to lead the work, make independent recommendations, research material assumptions, maintain the blueprint and avoid repeatedly stopping for approval on routine planning details.

This delegation applies to planning and recommendation. It does not authorise unreviewed production changes, external commitments, new recurring costs or irreversible data operations.

### 29.2 Decisions the assistant should own by default

## 30. Current pharmacy regulatory interpretation and service boundary

This section consolidates the regulatory review completed on 1 December 2026. It guides product scope and service-risk controls; it is not legal advice, regulator approval or a substitute for a qualified professional review before commercial delivery.

### 30.1 NAFDAC Good Storage and Distribution Practices — 2024 edition

NAFDAC's official Drug Guidelines listing currently identifies the **NAFDAC Good Storage and Distribution Practices Guidelines for Pharmaceutical Products 2024** as published, with a review date of 25 November 2029. The document itself records an effective date of 26 November 2024 and Doc. Ref. PMS-GDL-019-01.

Relevant provisions:
- Sections 5.28–5.32: computerised systems used in pharmaceutical distribution operations, including inventory management, should be appropriately validated or verified for accurate, consistent and reproducible results; system scope/security, authorised data entry/amendment, backups and recovery are addressed.
- Section 6.47: FEFO should be used; exceptions require controls and documentation.
- Section 6.49: products nearing expiry/shelf life should be withdrawn from saleable/useable stock physically or through equivalent electronic segregation.
- Sections 6.50–6.51: periodic stock reconciliation compares actual and recorded stock; discrepancies should be investigated and documented.

**Product consequence:** the proposed service must not create the impression that a spreadsheet, report or UPSHIFT artifact is the pharmacy's operational inventory system. The Sprint's workbook is an analysis snapshot that reads a controlled export and produces findings for human review. It does not write back to, replace or control the pharmacy's official records. Any future operational inventory software or validated computerized workflow is a separate product and regulatory workstream, not part of this first pilot.

### 30.2 NAFDAC unwholesome medicines handling and disposal — 2024 edition

NAFDAC's **Guidelines for Handling and Disposal of Unwholesome Medicines and Other NAFDAC-Regulated Products**, Doc. Ref. I&E-GDL-001-02, are effective 26 November 2024 and due for review on 25 November 2029.

**Product consequence:** UPSHIFT and the service provider may record a data-derived exception for review by the pharmacy's authorised personnel. They must not handle, hold, segregate, return, transport, destroy or take custody of medicines; decide whether a product is fit for sale/use; or determine its regulatory disposal route. Any product disposition remains with the pharmacy's authorised personnel and the applicable regulatory process.

### 30.3 PCN premises and professional boundaries

PCN's **Guidelines for Location, Structure and Inspection of Pharmaceutical Premises**, Doc. Ref. PCN/GDL/QMS/317-01, have an effective date of 3 January 2025 and review due date of 2 January 2030.

**Product consequence:** the Sprint is not a PCN inspection, premises licensing service, inspection preparation certificate, accreditation, compliance audit or regulatory endorsement. It does not replace the superintendent pharmacist, the premises' approved procedures or a regulator's authority.

### 30.4 Nigeria Data Protection Act 2023 and data minimisation

The Nigeria Data Protection Act 2023 includes principles of fair/lawful/transparent processing, purpose limitation, data minimisation, storage limitation, accuracy, security and accountability. Health status is defined as sensitive personal data.

**Product consequence:**
- Patient-identifiable or patient-health data must not be requested for the initial diagnostic.
- Do not accept patient names, identifiers, prescriptions, diagnoses, medication profiles or patient-level transactions.
- Request only fields necessary for the stated analysis, such as pseudonymous SKU/item code, unit, stock snapshot, movement, batch/expiry where needed, purchase/receipt history and supplier lead-time information.
- Pseudonymise unnecessary supplier/staff identifiers; restrict access to named delivery personnel.
- Use written purpose, lawful-basis/permission, transfer, retention and deletion terms before receiving any operational data.
- If sensitive or patient-level data are discovered in an export, stop analysis and request a clean, minimised re-export; do not send the source file to an AI provider.

### 30.5 Pilot category boundary

The first diagnostic deliberately excludes controlled substances, poisons, antineoplastic/cytotoxic medicines, antibiotics and other hazardous/specially controlled categories from expiry-disposition analysis. This is a conservative service-scope boundary for the pilot, not a claim that every excluded category has identical regulatory handling rules.

### 30.6 Required wording in service documents and UPSHIFT UI

Use wording such as:
- "Analysis snapshot based on records supplied by the pharmacy."
- "Data quality and limitations are shown for each finding."
- "For review by the pharmacy's authorised personnel."
- "The pharmacy's official inventory records and approved procedures remain authoritative."

Avoid wording such as:
- "NAFDAC-compliant inventory system."
- "PCN-approved audit."
- "Regulatory clearance."
- "Automatically detects all expired stock."
- "Guaranteed expiry-loss reduction."
- "Safe to sell/use" or "must be destroyed."

### 30.7 Primary official references

1. NAFDAC, *Good Storage and Distribution Practices Guidelines for Pharmaceutical Products* (2024), Doc. Ref. PMS-GDL-019-01, effective 26 Nov 2024, review due 25 Nov 2029.  
   https://www.nafdac.gov.ng/wp-content/uploads/Files/Resources/Guidelines/PMS_Guidelines_2024/NAFDAC-Good-Storage-and-Distribution-Practice-Guidelines-For-Pharmaceutical-Products-1.pdf  
   NAFDAC current listing: https://nafdac.gov.ng/drugs/drug-guidelines/
2. NAFDAC, *Guidelines for Handling and Disposal of Unwholesome Medicines and Other NAFDAC-Regulated Products* (2024), Doc. Ref. I&E-GDL-001-02, effective 26 Nov 2024.  
   https://www.nafdac.gov.ng/wp-content/uploads/Files/Resources/Guidelines/INVESTIGATION_ENFORCEMENT_GUIDELINES/Guidelines-for-Handling-and-Disposal-of-Unwholesome-Medicines-and-Other-NAFDAC-Regulated-Products.pdf
3. PCN, *Guidelines for Location, Structure and Inspection of Pharmaceutical Premises* (2025), Doc. Ref. PCN/GDL/QMS/317-01, effective 3 Jan 2025.  
   https://pcn.gov.ng/wp-content/uploads/2025/05/Guidelines-for-Inspection-of-Pharmaceutical-Premises-January-2025.pdf
4. Nigeria Data Protection Act 2023, official copy hosted by NDPC.  
   https://ndpc.gov.ng/wp-content/uploads/2024/03/Nigeria_Data_Protection_Act_2023.pdf

---

## 31. Verified Quizare code integration map

The following is based on direct inspection of the Quizare **main** branch on 1 December 2026. It records existing code and the recommended integration responsibilities; it does not claim that UPSHIFT implementation code has been written.

### 31.1 Existing frontend integration points

| Current file | Verified current responsibility | UPSHIFT integration direction |
|---|---|---|
| **src/App.tsx** | Lazy-loaded page components, shell, protected-view access decisions and view rendering | Add lazy-loaded Today/Learn/Build/Coach components; preserve live arena focus mode and all existing protected workspaces |
| **src/services/QuizareContext.tsx** | AppView union, auth state, current user, challenge state and navigation | Extend only navigation/view state and global shell needs. Do not store full goal, opportunity, offer, learning, Coach or artifact records in this large shared context |
| **src/domain/app-routing.ts** | Static route map, quiz deep-link resolution and URL building | Add the canonical UPSHIFT route contract and keep the old quiz, discovery and specialist routes backward-compatible |
| **src/domain/app-routing.spec.ts** | Unit coverage for static routes, quiz deep links, encoded IDs and fallback handling | Extend tests for Today/Learn/Build/Coach routes, route parameters, legacy aliases and unknown paths |
| **src/components/Navbar.tsx** | Existing Home/Discover/Results/Contribute/Review/Activity/Governance navigation and account actions | Replace ordinary learner navigation with Today/Learn/Build/Challenges; move specialist workspaces under account/workspace access without changing backend authorization |
| **src/config/brand.ts** | Central brand and currency/platform/payment configuration | Update only accepted product identity/description in its own milestone; preserve quiz currency, challenge timer, registration and payment constants |
| **src/services/quizareApi.ts** | Existing authenticated API request helper and Quizare API operations | Keep existing Quizare contracts stable. Add a separate **src/services/upshiftApi.ts**; consider shared transport extraction only if it can be done without broad regression |
| **src/domain/view-access.ts** | Protected-view access decisions | Extend only with explicit role/access tests if new specialist routes require them; ordinary private user work must rely on authenticated owner-scoped API checks |

### 31.2 Existing backend integration points

| Current file | Verified current responsibility | UPSHIFT integration direction |
|---|---|---|
| **backend/src/app.ts** | Registers security middleware, rate limits /v1 and mounts domain routers | Mount new route groups one domain at a time; do not alter existing challenge/payment/administration paths unnecessarily |
| **backend/src/middleware/require-auth.ts** | Verifies Firebase ID token, revocation and suspended-account status; attaches req.firebaseUser | Reuse this canonical identity middleware; derive owner UID from req.firebaseUser.uid |
| **backend/src/middleware/require-verified-email.ts** | Separate verified-email guard | Apply only where the operation requires it; do not weaken existing protected challenge requirements |
| **backend/src/routes/me.ts** | Authenticated identity/profile/activity routes and trusted Firestore profile provisioning | Follow route validation and authenticated request conventions; do not overload /me with all UPSHIFT domains |
| **backend/src/domain/** | Pure validation and domain logic | Add pure UPSHIFT validators and lifecycle transitions here |
| **backend/src/repositories/** | Firestore-backed repositories for existing domains | Add owner-scoped repositories; keep persistence out of route handlers and model calls |
| **firestore.rules** | Global default-deny rules; privileged writes are server-mediated | Preserve default deny and add browser read rules only where necessary; new private UPSHIFT writes should use the trusted API |

### 31.3 Existing architecture decisions that must be preserved

- One React application, one Firebase Auth account and one canonical Quizare UID.
- One trusted Express/TypeScript backend modular monolith; no MVP microservices.
- Server-derived ownership; never trust a client-supplied uid.
- No generic model access to Firestore or unrestricted external tools.
- Existing Quizare challenge scoring, answer-key protection, result finalisation, moderation and role separation remain authoritative.
- Existing Quizare progression ledger remains competition progression. UPSHIFT advancement is a separate domain and must not reuse quiz points, leaderboards or quiz milestone semantics as its source of truth.
- Existing Firestore default-deny posture remains intact.
- Existing routes, deep links, account recovery, verified-user requirements and specialist workspace permissions remain compatible.

### 31.4 Recommended first code increments

**Increment A — navigation and shell compatibility**
1. Create a feature branch from the latest inspected main after reconciling the user's local state.
2. Extend AppView and app-routing.ts with explicit UPSHIFT destinations.
3. Add route tests before page changes.
4. Implement the four-destination navigation and account/workspace access.
5. Add lazy-loaded route shells with meaningful empty states; no dead buttons or fake progress.
6. Re-run route, auth, specialist-workspace and responsive tests.

**Increment B — first persisted advancement slice**
1. Add a private advancement profile with schema version.
2. Add goal lifecycle and one-primary-active-goal constraint.
3. Add user-approved plan/action records.
4. Add owner-scoped authenticated API and repositories.
5. Build Today from persisted records, with one explainable next action.
6. Add cross-user and state-transition tests.

**Increment C — opportunity and offer core**
1. Add opportunity brief and research provenance.
2. Add immutable offer versions.
3. Add sample artifact metadata and review records.
4. Add user-led market-test records and feedback.
5. Add the evidence projection only as a read model referencing authoritative sources.
6. Keep pharmacy starter content/configuration separate and gated by manual validation.

**Increment D — assistance and learning**
1. Add contextual Coach with read-only approved context.
2. Add durable bounded AI work items for Research, Creation and Review.
3. Add usage/cost, approval, retry, cancellation and provenance controls.
4. Add a small targeted Learn path with a real Do This Now action.
5. Preserve manual work paths when AI services fail.

### 31.5 Test ownership by layer

- Pure lifecycle and schema rules: **backend/src/domain/*.test.ts** using the existing Node test conventions.
- API route/validation behaviour: **backend/src/app.test.ts** and targeted route tests using Supertest.
- Authenticated ownership and cross-user access: emulator authorization tests consistent with **backend/src/authz.emulator.test.ts**.
- Browser Firestore access: **firestore.rules.test.ts** and **tests/firestore.rules.emulator.test.ts**; preserve global default deny.
- Frontend route/state behaviour: Vitest and **src/domain/app-routing.spec.ts**.
- User journey and role compatibility: existing Playwright E2E suites, extended for UPSHIFT.
- Release: existing lint, unit, rules, authz, typecheck, build, recovery and acceptance-sweep gates.

---

## 32. Execution documents and immediate operating sequence

These documents are the working execution instruments under this blueprint:

| Document | Purpose |
|---|---|
| [Pharmacy Pilot Playbook](./UPSHIFT_PHARMACY_PILOT_PLAYBOOK.md) | Buyer/provider interviews, minimum data, manual diagnostic, scope, quality gates and pilot scorecard |
| [First Release Screen Specification](./UPSHIFT_FIRST_RELEASE_SCREEN_SPEC.md) | Navigation, routes, onboarding, Today, Learn, Build, Coach, Challenges and exact screen/file acceptance criteria |
| [UPSHIFT Integration Blueprint](./UPSHIFT_INTEGRATION_BLUEPRINT.md) | Accepted decisions, architecture, data/API contracts, delivery roadmap and source of truth |
| [UPSHIFT Account Data Lifecycle](./UPSHIFT_DATA_LIFECYCLE_SPEC.md) | Account-data inventory, export, deletion, retention, privacy controls and release gates |

### 32.1 What proceeds in parallel

The industry-neutral application shell, route compatibility, advancement foundation and generic opportunity/offer data contracts can be designed and implemented without asserting pharmacy demand. The manual pharmacy discovery and service-method validation should proceed in parallel.

Pharmacy-specific inventory analytics, templates, automated expiry/reorder logic, data imports and any operational integration remain gated on the pilot validation and professional/regulatory review.

### 32.2 Persisted Today/Build journey — completed

**Completed:** the UPSHIFT shell/navigation foundation, Advancement backend foundation and persisted Today/Build journey are merged into `main` (PRs #6, #7 and #8).

PR #8: [Connect Today to persisted advancement work](https://github.com/maxxmitchy/quizare/pull/8), merged as `b8aacba1be4e2945c88be508158da6df901aa04f`. It adds:
- A separate authenticated, typed UPSHIFT API client.
- Today rendered from the authenticated user's persisted profile, primary goal, approved plan, milestones and next action.
- User-controlled accept/start/complete action transitions; completion requires an evidence reference labelled as user-reported.
- Build flow for professional context, primary-goal creation/activation, user-authored plan draft/review/approval and first action creation.
- Resume of a saved plan draft.
- A browser journey covering the full profile-to-evidenced-completion flow.

**Verification (2 December 2026):**
- PR-head CI run [46793309307](https://github.com/maxxmitchy/quizare/actions/runs/46793309307) passed.
- PR-head Quality Gate run [46793309319](https://github.com/maxxmitchy/quizare/actions/runs/46793309319) passed.
- Fresh main CI run [46794264851](https://github.com/maxxmitchy/quizare/actions/runs/46794264851) passed on merge commit `b8aacba1be4e2945c88be508158da6df901aa04f`.
- Fresh main Quality Gate run [46794264932](https://github.com/maxxmitchy/quizare/actions/runs/46794264932) passed on the same merge commit.
- Main verification includes responsive Playwright, frontend unit/rules/authz/recovery checks, backend tests/typecheck and production builds.

### 32.3 Immediate next engineering milestone — account data lifecycle

**Active branch:** `feat/upshift-data-lifecycle`, created from verified main commit `b8aacba1be4e2945c88be508158da6df901aa04f`.

The initial specification is [UPSHIFT Account Data Lifecycle — Inventory and Implementation Specification](./UPSHIFT_DATA_LIFECYCLE_SPEC.md). It records:
- A first-pass inventory of identity, profile, Advancement, quiz participation, progression, creator/governance, dispute, audit and financial records.
- A versioned, owner-scoped export contract using allowlisted serializers rather than raw Firestore dumps.
- A durable account-deletion saga that blocks access first, resolves shared/financial dependencies, deletes private records in bounded pages and verifies completion.
- A retention framework that distinguishes private work, competition integrity, financial obligations, disputes, security logs, exports and backups.
- Emulator, domain, security, retry and backup-restore tests and release gates.

**Important implementation boundary:** do not indiscriminately cascade-delete shared quizzes, official results, financial ledgers, disputes, audit evidence or another participant's records. Resolve ownership and legal/financial dependencies first; preserve the minimum authoritative record and pseudonymise where permitted. No exact retention durations are to be hardcoded before privacy/legal review. The current repository does not show a configured Firebase Storage bucket/rules or a first-party evidence-file store; confirm external processors and production infrastructure before making an erasure claim.

**Next steps, in order:**
1. Complete the collection/field ownership inventory, including all user-linked query fields, nested subcollections and financial dependency states.
2. Define and test explicit export serializers for the user's own data, with strict exclusions for third-party data, answer keys, private moderation/security fields and raw bank credentials.
3. Implement the export job lifecycle, secure download, expiry and cleanup.
4. Implement deletion preflight and blockers (administrator roles, authored/published quizzes, active attempts, open disputes/appeals and unsettled financial obligations).
5. Implement the durable deletion saga, owner-scoped recursive deletion, shared-record anonymisation/transfer and post-delete verification.
6. Add configurable retention jobs and backup-restore tombstone replay only after the retention schedule and legal holds are approved.
7. Run full CI, rules, authz, recovery and browser suites on the release head; do not enable broad account deletion until all gates pass.

The next product increment after this data-lifecycle milestone is **Increment C — opportunity and offer core**: opportunity brief, research provenance, immutable offer versions, sample artifact metadata/reviews, user-led market-test records and feedback. Coach/AI Workforce and pharmacy-specific automation remain later; pharmacy-specific automation stays gated by manual validation.

The product must never look complete before its underlying state and journey actually work.


### 32.4 Account data lifecycle — export loader and read-only deletion preflight verified

**Branch:** `feat/upshift-data-lifecycle`  
**PR:** [#9 — Account data lifecycle foundation](https://github.com/maxxmitchy/quizare/pull/9) (merged)  
**Verified implementation head:** `06b4d42758d6141ecf4255f6219e21cde2e1bfe2`

The account-lifecycle foundation now includes these implemented layers:

- `backend/src/domain/account-data-lifecycle.ts` defines typed export and deletion operation contracts, explicit allowed transitions, monotonic timestamp validation, classified failure states and phase-specific retry paths.
- `backend/src/domain/account-data-export.ts` provides a version-1 allowlisted projection for identity/profile, Advancement, quiz participation, progression, account activity and dispute submissions. It independently checks authoritative ownership fields and normalises supported timestamps.
- `backend/src/repositories/account-data-export-store.ts` loads the current export projection from Firestore through an injected reader. It reads the user, Advancement-profile and progression-account documents by canonical UID, and runs owner-scoped paginated queries for 12 collections: `advancement_goals` (`uid`), `advancement_plans` (`uid`), `advancement_actions` (`uid`), `advancement_milestones` (`uid`), `quiz_registrations` (`userId`), `quiz_attempts` (`userId`), `quiz_answers` (`userId`), `quiz_results` (`userId`), `progression_ledger` (`uid`), `progression_milestones` (`uid`), `audit_logs` (`actorId`) and `reward_disputes` (`submittedBy`).
- The export store bounds page size (default 250, maximum 500) and pages per collection (default 100, maximum 1,000). It orders by document ID, follows continuation cursors including a final empty probe for an exactly full last page, and rejects malformed pages, invalid cursors, duplicate IDs, owner mismatches and page-limit exhaustion. Any collection read failure rejects the load; no partial source is returned.
- `backend/src/domain/account-deletion-preflight.ts` is a pure evaluator that distinguishes hard blockers from manual-review requirements. Unknown counts require review; known positive obligations remain blockers even when another financial count is unknown.
- `backend/src/repositories/account-deletion-preflight-store.ts` adds a read-only, injected Firestore/Auth evidence adapter. It pages owner-scoped creator quizzes (`creatorId`), participant attempts (`userId`) and dispute submissions (`submittedBy`); reads `role_assignments/{uid}`; and enumerates Firebase Auth users to assess last-administrator risk. It verifies that managed roles in Firestore agree with the current user's Auth claims. Bounded pagination, owner validation, duplicate detection, Auth page limits and read failures fail closed.
- The preflight adapter excludes `isAdminPreview === true` attempts from active participant counts. Unknown attempt/dispute statuses and role mismatches remain unknown rather than being treated as clear.
- The adapter deliberately leaves private-data completeness, external processor review and legal-hold status unresolved. All financial counts remain unknown until user-scoped transaction, chargeback, refund, reward and payout schemas—including nested provider attempts—are reconciled. Therefore this adapter cannot produce a deletion-ready assessment in the current implementation.
- Focused tests cover lifecycle transitions, projection allowlists, export pagination/ownership/failure handling, preflight outcomes, Auth administrator enumeration, role-claim reconciliation, preview-attempt exclusion and bounded inventory failures.

**Export boundary:** the loader and projection are not a complete user-facing export. There is no endpoint, durable job, archive persistence, download URL, retention worker or delivery/expiry mechanism. Independently paginated Firestore reads do not provide a point-in-time snapshot across collections. Notifications, private profile data and additional user-linked collections still require field-level and legal reconciliation.

**Deletion boundary:** the new adapter is read-only and is not exposed as an API. It does not block access, persist a deletion operation, mutate Firestore, transfer shared content, settle financial obligations, recursively delete data or delete Firebase Auth identities. No tombstone, legal-hold registry or retention worker is enabled. No account data is mutated or deleted by this slice. The inventory is intentionally incomplete and finance/legal evidence is unknown; a deletion workflow must remain disabled.

**Verification on exact implementation head `06b4d42758d6141ecf4255f6219e21cde2e1bfe2` (2 December 2026):**

- PR Quality Gate run [46970509726](https://github.com/maxxmitchy/quizare/actions/runs/46970509726) passed. Trusted API typecheck, backend tests and build passed; frontend, rules and browser-domain checks passed.
- PR CI run [46970509766](https://github.com/maxxmitchy/quizare/actions/runs/46970509766) passed. Both the TypeScript/unit/security/build job and responsive browser job completed successfully. Targeted role and UPSHIFT Playwright journeys passed. The full Playwright suite was skipped by the workflow's draft-PR policy.
- These checks ran against the same exact PR head. PR #9 was merged into main on 2 December 2026. Passing CI does not satisfy the remaining account-lifecycle scope or authorise merge.

**Next implementation sequence:**

1. Extend the preflight inventory to the now-mapped Reward Challenge records: `reward_funding/{quizId}` and nested `attempts`, `reward_refunds/{quizId}`, `reward_payouts/reward_payout_{quizId}`, `reward_payout_private/{quizId}`, `reward_challenge_claims/{quizId}` and the quiz reward state. Reconcile owner fields and lifecycle statuses across the records; do not infer settlement from provider acknowledgement or count the same obligation twice. The field/status map is in spec section 11.5.
2. Add emulator-backed tests for the preflight adapter using real document shapes, cross-user isolation, query failures, page exhaustion and status classification.
3. Resolve notification/private-profile export treatment and remaining personal-data ownership fields; document exclusions for security, third-party privacy, legal or contractual reasons.
4. Design durable operation persistence, access blocking, leases/heartbeats, idempotent retry and recovery across Firestore and Firebase Auth before enabling destructive workflows.
5. Implement shared-content transfer/pseudonymisation and financial settlement/transfer policy before recursive deletion.
6. Design archive storage, access control, expiry, cleanup and retention schedule before exposing export download.
7. Add configurable retention jobs, legal-hold controls and backup-restore tombstone replay only after policy approval.

The next product increment after this data-lifecycle milestone remains **Increment C — opportunity and offer core**. Coach/AI Workforce and pharmacy-specific automation remain later; pharmacy-specific automation stays gated by manual validation.

The product must never look complete before its underlying state and journey actually work.

### 32.5 Reward financial inventory extension — verified

**Branch:** `feat/upshift-data-lifecycle`  
**PR:** [#9 — Account data lifecycle foundation](https://github.com/maxxmitchy/quizare/pull/9) (merged)  
**Verified implementation head:** `0cc01dc43f27bdc9067a22f212a5231b40a11a56`

The next financial-inventory slice extends the read-only deletion preflight to cover records that are directly owned by the account but were not represented by creator funding/refund/payout counts alone:

- `reward_funding_idempotency` queried by `userId`, with each record checked against its owner-scoped funding parent and nested checkout attempt.
- `reward_payout_private` queried by `userId`, with each record checked against the canonical quiz ID and the matching confirmed winner claim. Raw bank fields are never returned in preflight evidence.
- `reward_challenge_claims` queried by both `confirmedWinnerUserId` and `provisionalWinnerUserId`, deduplicated by canonical quiz document ID and checked for consistent identity and known status.
- Every winner claim is reconciled against its canonical quiz, verified funding parent and owner-scoped participant attempt. Creator identity, reward amount/currency, denormalised challenge status, winner UID and quiz ID must agree. A provisional candidate must still have a submitted attempt; a confirmed winner must have a verified attempt.
- Provisional claims in `RESERVED` or `AWAITING_REVIEW` are surfaced as `finance.unresolvedWinnerClaimCount` and block deletion until moderator review resolves the claim. Unknown/future claim statuses remain unknown and require review.
- Inventory counts for idempotency and private beneficiary records are surfaced without treating either as a second financial obligation. Global private-data completeness remains false.

Tests added or extended:
- Domain tests for provisional-winner blockers and unknown claim status.
- Repository tests for owner-scoped idempotency and private beneficiary records, exact claim references, cross-ledger mismatches and unresolved provisional claims.
- `backend/src/account-deletion-preflight.emulator.test.ts` seeds real Firebase Auth/Firestore emulator records for funding parents, nested attempts, idempotency, refunds, confirmed payouts, private beneficiaries, provisional winner claims, attempts and disputes. It includes a second account to verify owner isolation and a future unknown status to verify fail-closed behaviour.
- The emulator test is included in `npm run test:authz`.

**Exact-head verification (2 December 2026):** PR Quality Gate run [46981998627](https://github.com/maxxmitchy/quizare/actions/runs/46981998627) and PR CI run [46981998711](https://github.com/maxxmitchy/quizare/actions/runs/46981998711) both passed on `0cc01dc43f27bdc9067a22f212a5231b40a11a56`. The emulator-backed deletion-preflight test, Auth/Firestore authorization suite, backend unit/type/build checks, frontend/rules checks and targeted responsive Playwright journeys passed. The workflow skipped the full Playwright suite under its draft-PR policy; the targeted role and UPSHIFT journeys completed successfully.

**Next steps after this slice verifies:**
1. Reconcile the remaining notification, private-profile, legacy-payment, chargeback and external-processor inventory. Do not set `privateDataEnumerationComplete` or `externalProcessorsReviewed` true based only on the Reward Challenge review.
2. Add explicit emulator failure-path coverage for missing/mismatched parent documents, malformed owner references, page exhaustion and inaccessible collections where the existing adapter contract can represent those cases.
3. Complete privacy/legal decisions for beneficiary data, audit evidence, shared competition records, retention triggers and legal holds.
4. Design durable operation persistence, access blocking, leases/heartbeats, idempotent retries and recovery before any destructive operation is exposed.
5. Keep export archive delivery and account deletion disabled until their storage, expiry, settlement, transfer, tombstone and restore-replay controls are implemented and verified.

No destructive endpoint or mutation has been added. Account deletion remains disabled until all required inventory, policy and operational controls are complete.

### 32.6 Account export — owner-scoped notification history

A source review of the quiz revision routes confirmed that notification documents are written with `userId`, `title`, `body`, `read` and `createdAt`. The account export source now includes a paginated `notifications` query scoped to `userId === authenticatedUid`; the allowlisted export projection returns only `id`, `title`, `body`, `read` and `createdAt`. Unknown notification fields and foreign-recipient documents are excluded.

Tests now verify:
- Notification ownership filtering in the export store.
- Projection of the supported notification fields only.
- Exclusion of an unrecognised notification field.
- The export store now covers 13 owner-scoped collections.

**Verification:** the notification increment is included in exact-head CI and Quality Gate runs [46981998711](https://github.com/maxxmitchy/quizare/actions/runs/46981998711) and [46981998627](https://github.com/maxxmitchy/quizare/actions/runs/46981998627), both successful on `0cc01dc43f27bdc9067a22f212a5231b40a11a56`. It does not add an export endpoint, archive storage, download delivery or expiry worker. FairPlay cases, quiz-preview records, role/security collections, private payout data, provider payloads and shared/platform-wide records remain excluded pending separate decisions. The export is still not complete or user-accessible.

**Next steps:** finish the notification/private-profile and remaining ownership inventory, then add the remaining emulator failure-path cases. Only after those inventories and privacy/retention decisions are resolved should durable export/deletion operation persistence and access blocking be designed.


### 32.7 Account export — legacy transaction history and remaining privacy boundaries

The next source review confirmed the Firestore rules require a direct participant owner field (`userId`) and define a narrow legacy `transactions` schema. The expanded version-2 export source now reads this collection with bounded owner-scoped pagination and projects only the transaction ID, quiz ID, provider, amount in minor currency units, currency, lifecycle status and timestamps. Because the payments section changes the export contract, the schema version is incremented rather than silently extending version 1. It excludes the idempotency key and all unknown fields. The frontend `PaymentTransaction` model and payment adapters use a different, richer shape (fee components, a reference and millisecond timestamps), and no active backend writer for this legacy collection was found in the inspected route set. The rule-level schema therefore establishes a safe query/projection contract, not proof of the production documents' actual shape. Verify real records and the active payment write path before exposing the export. This is not a complete payment-provider/chargeback inventory and does not replace the separately reconciled Reward Challenge ledgers.

The export loader now covers **14 confirmed owner-scoped top-level collections**. Domain and repository tests cover the allowlisted projection, foreign-owner exclusion and loader ownership query.

The same review confirmed the following exclusions and follow-up decisions:

- `users/{uid}/private/{docId}` is owner-readable under Firestore rules and allows `email`, `phone` and `payoutBankSummary`. The payout summary is potentially sensitive financial data; its production shape and masking requirements have not been verified. It remains outside the export until a field-level projection and restricted-data policy are approved.
- `fairplay_cases` is written with `userId`, but contains risk scores, integrity signals and review status. These are restricted competition-integrity records, not ordinary learning history. The export must not reveal raw risk signals, reviewer notes or internal evidence. A separate policy must define whether the account holder receives a minimal case status or their own submitted statement.
- `quiz_invitations` is creator-owned through `creatorId`, but represents shared workflow state and may contain invitation secrets. It is not treated as a participant-owned export record.
- The inspected rules and route paths do not establish a complete chargeback collection or complete external-processor inventory. Chargeback and processor-review evidence must remain unknown until the actual schemas, provider APIs/dashboards and production records are reconciled.

**Historical stacked branch:** `feat/upshift-legacy-transaction-export` (superseded after PR #9 merged). The maintained follow-up is now `feat/upshift-transaction-export-mainline`, based directly on `main`. This work is not an activation of export or deletion endpoints. The remaining private-profile, FairPlay, invitation and external financial inventories, plus emulator failure-path coverage and privacy/legal decisions, remain on the implementation sequence.

### 32.8 Mainline status after account-lifecycle foundation merge

**PR #9:** merged into `main` on 2 December 2026 by squash merge.  
**Merge commit:** `d895a3aaf00164f6e2467116588ce0cdd1078659`.  
**Verified main ref:** `main` points to the same merge commit.

The account-data lifecycle foundation is now part of the main codebase. It provides a version-1 allowlisted export source/projection and a read-only deletion preflight with Reward Challenge financial reconciliation. It does not provide a user-facing export or executable account deletion. Deletion remains disabled until the complete inventory, privacy/legal controls, durable operation saga, retention and restore controls are implemented and verified.

The follow-up legacy transaction export has been carried onto a clean branch from the merged mainline as `feat/upshift-transaction-export-mainline`. It increments the export contract to schema version 2, adds a bounded `userId`-scoped legacy transaction query and a strict payment projection, and records the schema-evidence mismatch with the frontend payment model. The Firestore-rule schema is not treated as proof of production transaction shape; real records and the active payment write path still require verification.

**Immediate sequence (2 December 2026):**
1. PR #11 is ready for review. Its exact-head Quality Gate and CI targeted browser journeys passed; the ready-for-review CI run [46989290902](https://github.com/maxxmitchy/quizare/actions/runs/46989290902) is running the full browser suite. PR #11 is not merged.
2. The current delivery branch feat/upshift-opportunity-offer-core is stacked on PR #11 and carries the first persisted Opportunity/Offer API plus private-data inventory and emulator failure-path extensions. Its CI must pass before the branch is marked ready.
3. Complete the Build UI journey and explicit Advancement evidence linking, then verify the end-to-end opportunity → research → offer version → sample → review → market test → feedback → evidence journey in Playwright.
4. Add the first targeted Learn path and contextual Coach around that persisted journey; do not start broad AI automation until this journey is stable.
5. Add bounded Research, Creation and Review work items with approval, cancellation, retry, provenance and usage controls; keep manual workflows available.
6. Finish production-only account-data validation with authorised production-record sampling, processor reconciliation and privacy/legal retention decisions. Keep export/deletion activation disabled until these gates and operational controls are complete.
7. Validate the pharmacy pilot manually against the agreed buyer, provider, data-quality, privacy and paid-commitment gates before implementing pharmacy-specific automation.

No completion percentage is asserted by this blueprint. A green CI run, a persisted API foundation or a ready-for-review PR is not equivalent to a complete UPSHIFT experience.

### 32.9 Account-data inventory extension and emulator failure paths — implementation in progress

The current delivery branch adds bounded, owner-scoped count-only inventory for three previously excluded repository-known sources:
- users/{uid}/private/{docId} queried by uid under the authenticated user's private profile path. The preflight records only the count; it does not return email, phone or payoutBankSummary values.
- fairplay_cases queried by userId. Only the count is retained; risk scores, signal descriptions, reviewer notes and integrity evidence remain restricted.
- quiz_invitations queried by creatorId. Only the count is retained; invitation secrets and shared workflow payloads are not exposed.

The read-only preflight still reports privateDataEnumerationComplete: false and externalProcessorsReviewed: false. Chargeback inventory remains unknown. These source-level counts do not prove the shape or completeness of production records, provider-side copies or retention obligations. Production data sampling, external processor review, legal holds, retention policy and shared-record disposition remain outstanding. Account deletion remains disabled.

The emulator suite is extended to seed real Auth/Firestore records for those three sources and assert count-only treatment. Additional emulator failure-path coverage exercises actual Firestore pagination exhaustion and a Firestore query failure; existing repository unit tests continue to cover owner mismatches, duplicate IDs, malformed cursors, read failures and Auth page exhaustion.

### 32.10 Increment C — Opportunity and Offer Core — first persisted API slice

**Branch:** feat/upshift-opportunity-offer-mainline (based directly on main; PR #11 remains independently under review)

The branch introduces strict domain contracts and authenticated API/store foundations for:
- User-owned opportunity briefs, optionally linked to an owned Advancement goal.
- Research records with source type, capture time, source URL/publisher where applicable, findings and limitations.
- Append-only offer versions with explicit buyer, problem, outcome, scope, exclusions, deliverables, method, timeframe, capacity, pricing assumptions and proof references.
- Private-storage sample artifact metadata and append-only self-review records with explicit unsupported-claim findings.
- User-led market tests with hypotheses, audience, channel, schedule and success signal.
- User-entered feedback records and an evidence projection that references authoritative source records while explicitly marking evidence as not independently verified.

The current slice is a backend foundation, not the complete user journey. The Build UI, secure artifact upload/download integration, peer-review identity, evidence-to-Advancement action wiring and browser acceptance journey remain to be implemented and tested. No external outreach, publication, payment or income claim is automated. Pharmacy-specific templates remain subject to manual pilot validation.


### 32.11 Increment C — Opportunity and Offer Core — responsive journey verified

**Implementation branch:** `feat/upshift-opportunity-offer-mainline`  
**Pull request:** [#13 — Opportunity and Offer Core](https://github.com/maxxmitchy/quizare/pull/13)  
**Verified implementation head:** `9af88046147176caa07b6b92e7957c1a6fde685b`

The Build-screen opportunity workspace is now rendered at the shared page level, outside the goal-setup form. It is available to a user creating their first goal and to a user who already has an active goal. The browser journey now covers the persisted opportunity → research → immutable offer version → private sample → self-review → market test → user-reported feedback → Advancement evidence link.

The browser test uses exact accessible-role/name targeting for the sample selector. The earlier run failed on all three viewport projects because the label-based selector did not resolve the sample control; the correction targets the exact `combobox` role and accessible name. The test was not weakened and the failed run remains recorded as failed.

**Exact-head verification (3 December 2026):**
- Main CI run [46999061426](https://github.com/maxxmitchy/quizare/actions/runs/46999061426) passed. Frontend lint/tests, Firestore rules, emulator authorisation, recovery drill, backend typecheck/tests, frontend/backend builds and the targeted responsive browser journeys all passed.
- Quality Gate run [46999061406](https://github.com/maxxmitchy/quizare/actions/runs/46999061406) passed. Trusted API typecheck/tests/build and frontend, rules and browser-domain checks passed.
- The targeted role and UPSHIFT journeys completed successfully. The workflow's separate full Playwright suite step was skipped; this is not recorded as a full-suite pass.
- PR #13 was moved from draft to ready for review after the exact-head checks passed. It remains open and unmerged. PR #11 remains independent and unmerged.

**Known implementation boundaries remain:**
- Sample artifact references are private storage keys; secure upload, download and object-level authorization are not implemented by this increment.
- Reviews are self-reviews; peer-review identity and authorization are not implemented.
- Market feedback is user-entered and is not independently verified demand, revenue or commercial validation.
- No external outreach, publication, payment or purchase order is automated.
- Account inventory remains read-only and incomplete. `privateDataEnumerationComplete` and `externalProcessorsReviewed` remain false; chargeback count and legal-hold status remain unknown. Account export delivery and deletion remain disabled.

**Next engineering sequence:**
1. Continue the account-data inventory against repository collection writers, rules, ownership fields and nested records. Keep repository-known sources distinct from production-record and processor evidence.
2. Add explicit inventory coverage for any remaining owner-scoped collections and nested records, with emulator tests for owner isolation, malformed/mismatched references, unknown statuses, query failures and pagination exhaustion.
3. Document production-only gaps that cannot be closed from repository evidence: authorised production-record sampling, active payment-provider/chargeback reconciliation, processor/subprocessor inventory, data-region/retention terms, legal holds and approved retention periods.
4. Keep export and deletion disabled until the inventory, policy, durable-operation, backup-restore and processor controls are complete.
5. Build the persisted Learn path around the opportunity workflow, then contextual Coach using actual goals, plans, learning progress and opportunity evidence.
6. Introduce AI Workforce only after those workflows are stable, with bounded tasks, explicit approval, provenance, cancellation, retries and usage controls.

No merge is authorised by this verification entry. PR #13 and PR #11 remain separate review units.

### 32.12 Account export — legacy transaction history and remaining privacy boundaries

The export now includes the legacy `transactions` collection using its rule-defined participant owner field, `userId`. The version-2 payments projection includes only transaction ID, quiz ID, provider, amount in minor units, currency, status and timestamps; it excludes idempotency keys and unknown fields. Owner-isolation and allowlist tests cover the projection and bounded collection read.

The rule-level schema does not prove the shape of production records or the active payment writer. The frontend payment model is richer, and production sampling/provider reconciliation remain outstanding. This is not a complete payment, refund or chargeback inventory. Private profile subcollections, FairPlay integrity records and creator-owned invitations remain excluded pending separate privacy decisions. Keep export delivery and deletion disabled until all lifecycle controls are complete.

### 32.13 Build workspace mobile hierarchy and setup wizard

The Build screen now places the Opportunity workspace immediately after the page introduction, so the “Turn a real problem into work you can stand behind” workflow is discoverable without first scrolling past the profile and goal setup. The first-time setup is a two-step wizard: professional context, then one meaningful goal. Each step has its own native form validation, progress indicator and back/continue controls; moving between steps preserves entered values. The existing save path still persists the profile and activates the goal only after the goal step is submitted. Existing users with an active goal continue to see the goal, plan and action workflow, with the Opportunity workspace remaining available above it.

The responsive layout keeps the opportunity brief and its evidence workflow as the primary Build entry point. This is a presentation and navigation change only; it does not alter API contracts, ownership, approval boundaries, or the rule that user-reported feedback is not independently verified demand.

Acceptance checks: the opportunity heading is visible immediately on entering Build; first-time users can progress from experience to goal, return to experience without losing inputs, and save/activate the goal; the full Advancement journey and opportunity evidence journey continue to pass on mobile and desktop.


### 32.14 Responsive browser-suite failure analysis and selector corrections — 3 December 2026

The full responsive Playwright run on main commit `3415707ca176597f8c2a3b569ff13911dbca8e9b` completed with 49 passing tests, six failed executions and two skipped tests. The six failures represent two distinct selector defects, each repeated across Chromium desktop, tablet and mobile; they are not six independent product regressions.

1. **First-time goal setup — incorrect duplicate-label targeting.** Build renders the Opportunity workspace before the Advancement setup form. Both contain a field labelled `Desired outcome`. The test used `getByLabel("Desired outcome").first()`, which filled the Opportunity brief rather than the goal form. The required goal outcome remained empty, native form validation correctly prevented submission, and the expected `Edit professional context` button never appeared. Correct the test by scoping the field lookup to the form containing `Choose one meaningful goal`. Preserve native validation and the full create/activate/persist journey.
2. **Opportunity workspace — incorrect landmark accessible name.** The region has both `aria-label="Your opportunities"` and `aria-labelledby="opportunity-workspace-title"`. Per accessible-name computation, `aria-labelledby` takes precedence, so the region's actual accessible name is `Turn an idea into evidence.`. The test queried the overridden `aria-label`. Correct the test to target the actual accessible name; do not change the product landmark merely to accommodate a stale selector.

The test corrections are applied to `e2e/upshift-advancement.spec.ts` on `main`. Re-run the full responsive suite and verify the two end-to-end journeys across all three viewport projects. Do not remove assertions, bypass native validation, weaken persistence checks, or reduce device coverage. The pending PRs remain separate and unmerged until exact-head full CI and Quality Gate checks pass.

No production data, payment, export-delivery or deletion behavior is changed by this test-maintenance increment.

### 32.15 Registration profile hydration race — 3 December 2026

The PR #3 responsive browser artifact exposed an account-state defect in the registration journey. Registration successfully created the Firebase account and the trusted API accepted the phone-number profile update, but the signed-in UI could still render the mandatory phone-completion state. The authentication-state listener and registration flow both read the member profile during first sign-in; a slower initial profile read could overwrite the newer registration result in client context.

The correction on `main` commits the trusted API's returned profile into the signed-in user context immediately after registration succeeds. The auth hydration callback now preserves a phone number already present in the current user state when its own earlier profile read returns without one. The test remains strict: registration must complete, the modal must close, the authenticated session must be established and the required phone number must be present in the resulting profile state.

This is a client-side state reconciliation fix; server-side profile validation and persistence remain authoritative. Verify it with the complete authentication acceptance journey, including registration, verification gate, sign-in and password recovery, then the full responsive Playwright suite. Do not weaken the phone requirement or change the test to accept the incomplete-profile screen.

No payment, reward, export-delivery or account-deletion behavior is changed by this increment.

### 32.16 Active-goal landmark assertion correction — 3 December 2026

The latest full responsive Playwright run completed with 51 passed, three failed and one flaky. The three failures were the same goal-setup journey across desktop, tablet and mobile. The saved Build workspace and plan draft were present after reload in the captured page snapshots; the failure was the assertion's semantic role, not missing persisted data. The interface intentionally renders "Active primary goal" as an uppercase eyebrow paragraph above the actual goal heading, not as a heading itself.

The test now asserts the exact visible text rather than incorrectly requiring a heading role. The actual goal title, persisted plan draft, approval, action creation and evidence completion assertions remain intact. The separate auth-refresh test also remains under observation: it passed on retry but was initially flaky, so it is not considered resolved solely by the retry.

Next verification must run the full responsive Playwright suite on the updated main head and inspect any remaining authentication state failures. No test is skipped or weakened by this change.


### 32.17 Persisted Learn foundation — mainline reconciliation

The Learn foundation is being integrated as a focused increment on the current mainline rather than merging the historical PR branch wholesale. The five authored lessons have stable identifiers, objectives, teaching sections and practical exercises. Progress is stored per authenticated UID and lesson in `upshift_learning_progress`; the API supports path retrieval, lesson start and lesson completion. Transitions are transactional and idempotent: a lesson must be started before completion, and a completed lesson cannot be downgraded. The UI supports signed-out, loading, retry, in-progress and completed states and reloads progress from the trusted API.

Account export adds an allowlisted Learn progress projection. The read-only account-deletion preflight enumerates owner-scoped Learn progress and requires a known count; this does not activate export delivery or account deletion. Emulator and unit tests cover authentication, owner isolation, malformed records, invalid transitions and the privacy inventory.

The path is authored and fixed, not personalised by AI. Completion is self-reported and is not proof of mastery or independently verified capability. No Coach, external outreach, publishing, payment or other consequential action is introduced. The responsive browser journey verifies start, reload, completion, reload and persisted owner-scoped progress.

**Verification boundary:** run exact-head full CI and Quality Gate after the focused PR is opened. Do not treat the previous green mainline run as validation of this increment. Keep historical PR #3 and PR #14 unmerged until their unique changes are either superseded or separately reconciled.


### 32.18 PR #15 browser-test correction — 3 December 2026

The first full CI run for persisted Learn passed the TypeScript, unit, security and build job (and the separate Quality Gate), but the Playwright job reported three failures in the new authenticated Learn journey. All three failures had the same cause: `e2e/upshift-learning.spec.ts` called `randomUUID()` without importing it from `node:crypto`. The remaining 55 browser tests passed (2 skipped). The test file now imports `randomUUID` explicitly. This was a test-fixture runtime error; it did not demonstrate a failure in the persisted Learn application flow. Full CI and Quality Gate must be rerun against the corrected head before merge.


### 32.19 Canonical-question browser fixture cleanup

The role-acceptance browser test creates a canonical master question and supporting taxonomy records to exercise governance review. Its teardown now captures the created question ID and content fingerprint, deletes the question's version, answer-key and review subcollections, removes associated review audit records and fingerprint index, and deletes the test-created taxonomy records. This is a narrowly scoped port of the unique cleanup improvement from historical PR #3. It intentionally does not import that PR's stale Advancement selectors, workflow changes or unrelated application edits. Verification is required on the resulting branch before integration.


### 32.20 Coach model-provider seam — 3 December 2026

The first functional Coach slice now exposes Ask, Plan, Learn and Review through an authenticated /v1/coach/respond route. It uses a server-only OpenAI-compatible provider adapter; endpoint, model and credentials are backend configuration only. The UI offers per-message opt-in to Advancement, Learning and Build context, all disabled by default. The route resolves selected context through authenticated owner-scoped domain stores, minimises the projection, applies a per-user rate limit and returns only bounded answer and usage metadata. Coach has no domain write tools. Missing provider configuration returns an explicit unavailable response and never fabricates an answer. Conversation history is currently session-only and is not persisted; browsing, source citation/retrieval, evaluation pipelines and durable conversation export/retention remain future work.


### 32.21 Coach provider configuration test correction — 3 December 2026

The first exact-head Full CI run for the model-provider seam reported 301 passing backend tests and one failing new provider test. The failure was in the test expectation: the provider intentionally defaults to the trusted HTTPS OpenAI-compatible endpoint when `COACH_MODEL_BASE_URL` is omitted, but the test incorrectly treated an omitted base URL as missing credentials. The implementation's documented default is retained. The test now separately verifies that the default endpoint configuration constructs a provider when key and model are present, and that a missing key or model disables provider construction. No production behavior or test gate is weakened. Re-run Full CI and Quality Gate on the corrected main head; the responsive browser suite from the preceding head remains a separate verification result.


### 32.22 Primer-style self-paced learning library — product requirement and implementation sequence — 3 December 2026

**Status:** Accepted product requirement; full catalogue and progression implementation pending.

The persisted Learn increment in section 32.17 is a foundation, not the complete learning product. UPSHIFT must provide a substantial, pre-authored library of self-paced learning experiences that users can discover, start, pause, resume, complete and continue through related material. This is a core product capability inspired by the concise, practical, guided learning experience of Google Primer. Google Primer and the `maxxmitchy/Primer` reference prototype remain design references only; Quizare remains the sole implementation home.

#### Product experience

- **Discoverable library:** users can browse and search curated courses/studies by subject, topic, skill, level, estimated time, format and learning outcome.
- **Structured content:** a course or study contains an ordered learning path, sections/modules and individual lessons. Lessons may include concise explanations, examples, visual material, practical exercises, reflection prompts, knowledge checks and downloadable/reference resources where appropriate.
- **Self-paced progression:** users can begin any eligible course, move lesson by lesson, leave and resume later, revisit completed lessons and see progress at lesson, module and course level. Completion state must be persisted to the authenticated account and survive reload and device changes.
- **Related learning:** every course and lesson can point to related or next-best studies, prerequisite material, deeper dives and practical follow-ons. A learner can move sideways into a related topic or continue vertically into a more advanced course without losing their original progress.
- **Guided recommendations:** recommend the next lesson or course using explicit prerequisites, topic/skill relationships, the learner's stated goals, prior progress and relevant Build/Advancement context. Explain why an item is recommended. Do not make a learner's path rigid: allow exploration and user choice except where a genuine prerequisite is required.
- **Practical transfer:** connect relevant lessons to exercises and optional Build actions so users can apply what they learn. A lesson completion is a record of learner progress, not proof of mastery, competence or an independently verified outcome.
- **Coach integration:** Coach may recommend relevant pre-authored lessons or learning paths in response to a user's goal or knowledge gap. It should link to the actual published content and explain the relevance; it must not invent course titles or pretend unpublished content exists.
- **Editorial quality:** content is authored, reviewed, versioned and published through a controlled content workflow. AI may assist drafting or adaptation later, but generated content must not silently become canonical published curriculum.

#### Content model and administration

Implement a versioned content model with stable identifiers and explicit relationships for at least:
- Course/study: title, summary, audience, outcomes, level, estimated duration, tags and publication status.
- Module/section: parent course, sequence, title and learning purpose.
- Lesson: parent module/course, stable ID, sequence, content blocks, examples, exercise, knowledge check and estimated time.
- Learning relationships: prerequisites, related lessons/courses, recommended follow-ons, topic/skill taxonomy and rationale.
- Content version: immutable published version, author/editor, review status, publication timestamps and change history.
- Learner progress: per-user course enrolment, lesson state, last position/visit, completion timestamps, optional assessment results and the content version against which progress was recorded.

Content is public/catalogue data only when published. Drafts and editorial operations require appropriate staff permissions. Learner progress and any personal recommendations remain private and owner-scoped. Do not place course authoring privileges or private learner state in browser-trusted writes.

#### Implementation phases

1. **Learn foundation — completed baseline, limited scope:** the first five authored lessons and owner-scoped persisted start/completion progress exist. They validate the basic path and progress mechanics only.
2. **Curriculum and catalogue model:** define stable course/module/lesson schemas, content versioning, topic/skill taxonomy, prerequisite and related-content relationships, validation and seed/import workflow. Add a maintainable editorial publishing process; do not hardcode the long-term catalogue into one source file.
3. **Self-paced learner experience:** build catalogue discovery, course/study overview, lesson reader, navigation, resume state, lesson/module/course progress, revisit and responsive acceptance journeys.
4. **Related-content progression:** add curated related/next lessons, prerequisite handling, course-to-course navigation, completion recommendations and transparent recommendation reasons. Test that recommendations do not strand learners or hide optional exploration.
5. **Personalised learning guidance:** use declared goals, skill gaps, learning history and Build context to rank relevant published content. Begin with explainable deterministic rules and curated relationships; introduce AI-assisted recommendations only behind evidence, privacy, evaluation and user-control gates.
6. **Coach and Learn integration:** Coach can deep-link to actual lessons/courses, suggest a study sequence, and help the learner apply exercises to an Advancement goal or Build opportunity. The user remains in control of enrolment and consequential changes.
7. **Content operations and measurement:** establish editorial review, version lifecycle, content quality checks, accessibility, localisation readiness, usage and completion analytics, learner feedback and curriculum maintenance.

#### Acceptance criteria for the full Learn capability

- A content editor can create, validate, review, publish and update versioned courses and lessons without a code deployment for every content change.
- A learner can discover a published course, start it, complete individual lessons at their own pace, pause, resume, revisit and see accurate persisted progress.
- A learner can navigate to related and more advanced material, with prerequisites enforced only when explicitly configured.
- Progress is retained across sign-in sessions and devices and is correctly tied to the content version completed.
- Recommendations reference existing published content, respect ownership/privacy, explain their rationale and never fabricate availability.
- Course and lesson content is accessible, mobile-friendly, concise and practical, with exercises that connect learning to real work.
- Account export and deletion preflight inventory cover all learner-progress and recommendation data introduced. Deletion remains disabled until the existing global privacy and operational gates are satisfied.
- Tests cover content publication boundaries, invalid relationships, progression, version changes, progress persistence, owner isolation, malformed records, pagination and responsive user journeys.

**Roadmap correction:** the earlier phrase “first targeted Learn path” must not be interpreted as the intended final learning experience. The full pre-created, self-paced, related-course library described here is a first-class UPSHIFT workstream. It should proceed after the curriculum/catalogue schema is defined, while the contextual Coach work continues in parallel only where its API and context contracts do not depend on unfinished learning features. Coach-to-Learn recommendations must use the published catalogue once it exists.



### 32.23 Canonical cross-chat engineering handoff — 3 December 2026

**Purpose:** this section is the mandatory resume point whenever the user references `maxxmitchy/quizare`, asks to continue the repository, or starts a new chat about the UPSHIFT implementation. Treat this blueprint—not an old chat transcript, stale PR, or inferred memory—as the source of truth. Read this section first, then inspect the live GitHub main ref and current workflow state before taking action.

#### Repository identity and operating contract

- Repository: `maxxmitchy/quizare`.
- Product being built: UPSHIFT, implemented in Quizare. `maxxmitchy/Primer` and Google Primer are design/reference material only; do not merge or depend on that codebase.
- Active integration branch: `main`.
- **Work directly on `main`. Do not create feature branches or pull requests** unless the user explicitly changes this instruction.
- Keep this blueprint current in the same meaningful increment as code changes.
- Use atomic commits for coherent increments. Before moving `main`, fetch the latest ref and use an expected-SHA lease; never overwrite a newer head.
- Run focused tests first, then the applicable Full CI and Quality Gate against the exact resulting commit. Never claim a gate passed based on a parent commit, a local-only run, a cancelled run or a different SHA.
- Do not weaken tests, skip gates, hide failures or claim completion from implementation alone.
- No production data mutation, payment activation, irreversible external action, account export delivery or account deletion is authorised by this roadmap.
- Keep provider secrets server-side and out of source control, frontend bundles, logs and test output.

#### Last recorded handoff snapshot

| Item | Recorded state |
|---|---|
| Main commit at this handoff | `46db7681a4da53d092ae5cb114873d97f9553d1b` |
| Previous code/test correction commit | `2bba2d260743516d15321b9cc3e67044e868717e` |
| Latest documentation increment | `46db7681a4da53d092ae5cb114873d97f9553d1b` |
| Blueprint version | 1.8.17 |
| Open PRs | None expected; verify live state before relying on this |
| Full CI for handoff SHA | Run `47028130659`, last observed `in_progress` |
| Quality Gate for handoff SHA | Run `47028130627`, last observed `in_progress` |
| Coach provider credentials | Not configured/assumed; live generation remains unavailable until explicitly configured server-side |
| Coach API and persisted conversations | Not implemented yet |
| Full Primer-style Learn catalogue | Specified in section 32.22; not implemented yet |

This snapshot is historical and must be refreshed from GitHub at the beginning of the next session. If live `main` differs from the recorded SHA, the live branch wins. Inspect the intervening commits and update this handoff before continuing.

#### Product outcome we are building

UPSHIFT is a personal advancement platform that helps users understand ambitions, identify priorities, learn useful capabilities, execute valuable work and make measurable progress. The connected cycle is:

> Understand the goal → decide what matters → learn what is needed → practise → do useful work → review evidence → improve the next decision.

Core experience:
- Today: priorities, next actions and progress.
- Learn: a substantial, pre-authored, self-paced learning library with related and progressive courses/studies (section 32.22).
- Build: goals, plans, opportunities, offers, samples and evidence.
- Challenges: Quizare's governed assessment and competition capability.
- Coach: a contextual thinking partner available throughout the experience.
- AI Workforce: bounded Research, Creation and Review capabilities, under user direction and explicit approval.

The initial market wedge remains helping professionals turn existing knowledge, skills and experience into marketable value, then create and test opportunities to earn from that value. Do not promise income or represent user-entered feedback as verified demand.

#### Implemented foundation to preserve

- Advancement foundation and Today/Build journey exist, including owner-scoped goals, plans, actions, milestones and evidence references.
- Opportunity and Offer Core exists: opportunity briefs, research, append-only offer versions, sample artifacts, self-reviews, market tests, user-entered feedback and evidence projections. Secure artifact upload/download and independent peer verification are separate gaps; do not imply they are solved.
- Persisted Learn foundation exists with five authored lessons and authenticated owner-scoped start/completion progress. This is only a starter path, not the complete Primer-style library.
- Account export and read-only deletion preflight exist but remain incomplete. Export delivery and deletion are disabled.
- Global Firestore rules default-deny; privileged API access must continue enforcing authenticated ownership in repositories/routes.
- The Coach screen remains an honest placeholder; do not replace it with simulated chat.

#### Current workstream and exact next actions

**First: close the current verification loop.**
1. Fetch live `main` and inspect workflow runs `47028130659` (Full CI) and `47028130627` (Quality Gate), confirming both head SHAs match the latest relevant commit.
2. Wait for both exact-head gates. If either fails, inspect job logs, correct the underlying issue on `main`, update this blueprint, and rerun both gates. The earlier failed run on `69d5675a1604f969544c733b1cbfd5a54dbd4598` was superseded by the provider configuration test correction; do not count it as a current pass.
3. Preserve the existing green baseline at `32416075e15deb16ecacb0ed0678601ed13248d1` as historical context, not as validation of later Coach work.

**Second: deliver the contextual Coach in small, verifiable slices.**
1. Inspect current Advancement, Opportunity and Learn domain/store contracts and all export/deletion inventory sources before writing context retrieval.
2. Implement authenticated Coach Ask API using Firebase identity only. Never accept client-supplied UID or arbitrary document references as authority.
3. Assemble minimal context from only the authenticated user's own goals, plans, actions, learning progress and opportunity records. Preserve provenance and distinguish system-recorded facts, user-reported claims and independently verified evidence.
4. Treat retrieved user content as untrusted data in the model prompt. Bound context, message length, output tokens, request time and per-user usage. Never allow prompt content to override system policy or cause arbitrary data access.
5. Keep provider endpoint/model/credentials server-controlled. Missing credentials must return an explicit unavailable response; never fabricate a model answer.
6. Add conversation persistence only with strict owner isolation, retention controls, account-export projection and deletion-preflight inventory. Do not expose a delete operation or activate account deletion as part of this work.
7. Keep the first Coach advisory: it can reason, recommend and draft proposals, but it cannot mutate goals/plans, send communications, publish, spend money or commit the user to consequential actions.
8. Add Plan generation with structured, validated proposals. Require explicit user approval before any proposed change is written to Advancement.
9. Wire the UI only when the real API, unavailable/error/loading states and privacy controls are tested. No fake chat.

**Third: build the full Primer-style Learn product as a first-class workstream.**
1. Start with the curriculum/catalogue schema, stable IDs, course/module/lesson structure, versioned content, topic/skill taxonomy and prerequisite/related-content relationships.
2. Establish editorial draft → review → publish workflow and a content import/seed mechanism. Avoid hardcoding the long-term library into a single source file.
3. Build catalogue discovery, course overview, responsive lesson reader, self-paced start/resume/revisit and lesson/module/course progress.
4. Add related and advanced content navigation, explicit prerequisites and transparent next-study recommendations. Learners can explore freely unless a real prerequisite is configured.
5. Persist progress across sessions/devices and tie it to the content version completed. Completion is progress data, not proof of mastery.
6. Integrate Coach with actual published course/lesson IDs; recommendations must never invent unavailable content.
7. Include all learner progress and personal recommendation records in account export/deletion inventory before any such data is treated as covered.

Coach API foundations and the Learn catalogue schema can be planned in parallel, but avoid coupling Coach to an unfinished catalogue. The Coach can initially use the existing five-lesson path as limited context; catalogue recommendations should wait until published catalogue APIs exist.

**Fourth: introduce the AI Workforce only after the Coach and core user journeys are stable.**
- Research: bounded tasks, source provenance, limitations and source quality.
- Creation: private drafts, versions, safe artifact storage and explicit approval before publication/sending.
- Review: criteria-based review, unsupported-claim detection and traceable findings; never mislabel AI review as independent human verification.
- Orchestration: queues, task status, approvals, cancellation, retries, idempotency, audit history and usage/cost limits.
- No autonomous external outreach, publication, purchases, payments or irreversible actions without explicit user approval and a separately reviewed permission model.

**Fifth: outcomes and production readiness.**
- Connect learning, execution, market feedback, assessment and outcomes without collapsing different evidence provenance.
- Measure meaningful user progress rather than activity volume alone.
- Complete privacy inventory, production data sampling, processor/retention/legal review, operational recovery, security, accessibility, performance and observability gates before broad rollout.

#### Required resume behaviour in a new chat

When the user says `maxxmitchy/quizare` or asks to continue:
1. Recognise this as a request to resume the ongoing UPSHIFT engineering programme, not a generic repository explanation.
2. Read this handoff section and the latest blueprint sections, then fetch live `main`, open PRs and relevant workflow runs. Do not ask the user to repeat known project decisions.
3. State the actual current commit and verification state briefly.
4. Continue with the next unfinished action above. If a required tool permission or repository access is unavailable, explain that precisely rather than inventing repo state.
5. Keep the user informed with concrete increments, commits, test results and blockers. Avoid long planning-only responses when implementation can proceed.
6. Never assume a previous chat's transient tool state or stale workflow result remains current; verify it from GitHub.



### 32.24 Learn catalogue vertical slice — published course hierarchy and learner-aware discovery API — 3 December 2026

**Status:** Implemented foundation; editorial authoring and a broad course library remain pending.

The first catalogue slice moves Learn beyond a flat five-lesson path. It introduces a typed course/module/lesson hierarchy, a published-course catalogue contract, stable course and module IDs, topic and skill metadata, version/duration/outcome metadata, prerequisite and related-course references, validation, and learner-aware progress projection. The initial published study groups the existing five authored lessons into two modules: “Discover and validate” and “Shape and test your offer”. No lesson content was duplicated; the existing lesson IDs and owner-scoped progress records remain canonical.

Authenticated API additions under `/v1/learn`:
- `GET /catalog`: returns published courses with per-account lesson counts, completion percentage and next lesson ID.
- `GET /courses/:courseId`: returns one published course, ordered modules and its lesson content with the authenticated learner's progress.
- Unknown or unpublished course IDs return a stable 404. Both routes derive identity from verified Firebase authentication and reuse the existing owner-scoped LearningStore; no client UID or progress write is accepted.

Domain validation checks course/module identifiers, duplicate modules, editorial metadata, duration/version values, duplicate lesson placement, self-relations and unknown course relationships. The current catalogue is source-controlled seed content, not yet a dynamic editorial CMS. Publication workflow, content version history, search/filtering, multi-course breadth, related-content recommendation logic and frontend catalogue/reader remain future slices. The route tests and emulator authorization suite must verify authentication, course visibility, owner-specific progress, stable ordering and 404 behavior.

**Next large Learn increment:** add emulator coverage for catalogue and course detail, then build a responsive discovery/course/lesson experience using these API contracts. In parallel, continue Coach API work only against existing authenticated data contracts and do not fabricate learning recommendations before the published catalogue supports them.


### 32.25 Curriculum reference validation and test organisation — 3 December 2026

The catalogue slice received a follow-up integrity pass before broadening the feature. Curriculum validation now rejects lesson IDs that do not resolve to an authored lesson, in addition to duplicate placements and invalid course relationships. Catalogue and course-detail responses report the exported curriculum schema version rather than repeating a literal. Curriculum-specific tests are kept in their dedicated test module instead of being duplicated in the legacy learning-path test. This is a maintainability and data-integrity correction; it does not change the existing five lesson IDs or progress records.


### 32.26 Mobile UX refinement — Today starting actions, Build spacing, and discovery loading state — 3 December 2026

The mobile review identified four issues and the following changes were made directly on `main`:

1. **Today before setup:** The oversized two-card empty-goal layout has been replaced with one compact starting panel. It offers three immediately actionable destinations: set a direction (Build), learn at your own pace (Learn), and test knowledge (Discover). The panel does not invent or persist goals/actions; it makes real existing product journeys discoverable before a user configures a profile. Privacy assurance is retained as a quiet inline note rather than a second large card. Once a goal exists, the evidence-backed next-action and plan-progress experience remains unchanged.
2. **Build header spacing:** The Opportunity Workspace divider and top spacing have been reduced from `mt-7/pt-6` to `mt-3/pt-4` on mobile, with a modest `sm:mt-4/sm:pt-5` at larger breakpoints. The section boundary remains visible; only the dead space is reduced.
3. **Featured challenge metadata:** The category/difficulty line has been separated from the global eyebrow style. It now uses a deliberately restrained 9.5px mobile size, 1.4 line-height and 0.12em tracking, rising to 10px on larger screens. This is metadata, so it should be legible but clearly subordinate to the challenge title and participation state. The adjustment is local to this featured-card line; other eyebrow typography is untouched.
4. **Discovery loading flash:** Discovery now reads the provider's explicit `quizDiscoveryStatus`. While the public Firestore snapshot is loading, it shows a neutral skeleton in the featured-card footprint instead of rendering the empty-lobby message. On an actual listing error it shows an honest unavailable state, not an empty state. Only a successfully loaded empty result may show the empty-lobby content. This removes the misleading first-render flash without hiding genuine empty/error states.

Acceptance checks: mobile widths 320–430px, desktop hierarchy unchanged, keyboard/touch access to all three Today actions, no goal/action writes triggered by browsing, no false empty-lobby state while listings are loading or unavailable, and no change to featured quiz title/status prominence.


The authenticated Advancement browser journey now explicitly checks that a brand-new account sees all three useful Today destinations before profile or goal setup. This guards the intended pre-setup experience and verifies that the starting actions are present in the real application journey rather than only in a static design review.


### 32.27 Build header divider removal — 3 December 2026

Follow-up visual review clarified that the horizontal divider above “Turn an idea into evidence.” has no semantic or visual purpose. The prior spacing-only adjustment retained it; that was not the requested outcome. The divider is now removed entirely, along with its associated top padding and margin. The Build section begins directly within its parent layout spacing. No content or workspace behavior changes.


### 32.28 Mobile breadcrumbs and contextual back-navigation — 3 December 2026

Added a compact, mobile-only breadcrumb trail immediately below the global navigation. It is rendered centrally by the application shell, so the same navigation aid is available across the major application views and specialist workspaces without each screen implementing its own variant. The trail starts at Today and identifies the current destination; challenge detail and results views preserve the Challenges → selected challenge → Results hierarchy. Ancestors are real buttons routed through the existing access-controlled navigation function, not browser-history guesses. The current page is a non-interactive `aria-current="page"` item. Long challenge names truncate within the available width, and the trail can scroll horizontally rather than widening the page. It is hidden at desktop breakpoints to avoid duplicating the primary navigation, and omitted during the immersive Live Arena. Automated mobile coverage verifies the Today return path and current-page semantics. 


The navigation acceptance test was kept scoped to behavior it actually exercises: mobile navigation to Learn and Challenges, current-page breadcrumb semantics, and returning to Today. Live Arena remains explicitly excluded by the component implementation; its authenticated route-specific immersive behavior is covered by the existing live-arena suites rather than a misleading breadcrumb test that never enters the arena.


### 32.29 Learn mobile course overview and persisted slide reader — 3 December 2026

**Status:** Implemented on `main`; verification running against the full application.

The Learn UI now uses the published catalogue and course-detail API rather than rendering a selected lesson underneath a persistent lesson list. The mobile journey is explicitly separated into three screens:

1. **Learning library:** discover published courses and see concise metadata, duration, module/lesson counts and account-specific progress.
2. **Course overview:** inspect the audience, course outcomes, estimated duration, progress and ordered modules. Each lesson is a compact selectable row; lesson body content is not expanded inline.
3. **Lesson reader:** open one lesson in a focused workspace with a short title/summary/objective header, one slide at a time, a clear slide counter/progress track and persistent Previous/Next controls.

Each existing authored lesson is presented as a sequence of slides without changing stable lesson IDs or duplicating the source content: each authored section becomes one content slide, followed by a final practice slide containing the existing exercise prompt and deliverable. The slide panel has a minimum height of half the viewport on mobile so the learner sees a substantial learning surface, while the lesson introduction remains deliberately compact. The reader's bottom action bar stays available on mobile and does not force the learner to scroll to find navigation controls.

Slide position is account-persisted in the existing `upshift_learning_progress` record as `currentSlideIndex`. The authenticated endpoint `POST /v1/learn/lessons/:lessonId/slide` accepts only a valid slide index, derives the owner from verified Firebase authentication, and rejects missing lesson starts, unknown lessons and out-of-range slide positions. Existing progress documents without the new field remain valid and project to slide zero; no lesson IDs, path version or existing completion records are reset. The new field is stored alongside the existing status/timestamps, so lesson completion and slide resumption remain one coherent record.

Verification added:
- Domain coverage for default slide zero and resuming a persisted slide index.
- Authenticated emulator coverage for catalogue/course ordering, invalid slide rejection, owner isolation, slide save/reload and completion preserving the final slide.
- Mobile Playwright coverage for library → course → lesson → slides, reload/resume at slide two, final practice slide and completion persistence.

The implementation deliberately does not claim lesson completion proves mastery. Existing course/module/lesson identifiers and the five authored lessons remain unchanged. The next Learn increment should focus on visual QA at 320–430px and desktop, followed by content authoring/versioning and additional published courses; do not introduce an editorial CMS or speculative recommendations as part of this reader slice.


### 32.30 Learn auth-restoration flash on refresh — 3 December 2026

**Status:** Fix committed to `main`; CI verification pending.

A mobile refresh exposed a brief signed-out state on the Learn page before Firebase had restored the persisted session. `LearnView` previously treated the initial `currentUser === null` value as a definitive signed-out state and rendered the sign-in card immediately. When Firebase subsequently restored the authenticated user, the library replaced that card, producing a visible flash and layout shift.

The view now consumes the shared `authReady` signal from `QuizareContext`:
- While authentication is unresolved, render a neutral, layout-shaped skeleton with an accessible busy/status announcement.
- Only render the sign-in card after Firebase has completed restoration and the visitor is confirmed signed out.
- Once a user is restored, keep the existing catalogue loading state until the authenticated course catalogue arrives.

This is a presentation-state correction only. It does not change authentication, session persistence, authorization, catalogue APIs or learner progress. It prevents a transient null user from being mistaken for a signed-out session.

**Acceptance:** On a refresh with a valid persisted Firebase session, the sign-in card must never render; the loading placeholder may appear briefly before the authenticated course library. On a genuinely signed-out visit, the sign-in card should appear after auth restoration completes.


### 32.31 Remove oversized course outcomes panel — 3 December 2026

**Status:** Implemented on `main`; CI verification pending.

Removed the entire `What you will be able to do` outcomes panel from the Learn course overview. The section consumed substantial vertical space on mobile and pushed the actual study plan and lesson list farther down the page. It is removed rather than collapsed, shortened or moved elsewhere. Course title, summary, audience, duration, progress and module/lesson navigation remain intact. The now-unused Sparkles icon import was removed; CheckCircle2 remains because it is still used for lesson completion states.

**Acceptance:** Course overview proceeds from the compact course header directly into the study plan and lesson list, with no outcomes panel rendered at any viewport size.


### 32.32 Lesson reader introduction modal and scoped progress display — 3 December 2026

**Status:** Implemented on `main`; CI verification pending.

The lesson reader now has a cleaner entry sequence and less duplicated course-level chrome.

1. **Course progress is scoped to the course surfaces.** Removed the course progress percentage/range bar from the lesson reader only. The course overview and learning library retain their existing progress indicators and calculations. This is a presentation-only change; persisted completion and slide progress are untouched.
2. **Lesson details are an introductory modal.** Opening a lesson presents a dark, gold-accented, mobile-first modal containing the lesson duration, current status, title, concise summary and learning objective. The learner explicitly chooses **Start lesson** before entering the slides. The modal is an accessible dialog with a labelled title/description and focused primary action.
3. **The reader is focused on learning content.** After Start lesson, the modal closes and the reader shows the slide counter, slide progress track, slide content and existing navigation controls. The former inline lesson details header is removed from the reader, so it no longer consumes reading space.
4. **Resume behavior is preserved.** Reopening an in-progress lesson shows the introduction modal again, then resumes at the saved slide after Start lesson. The intro is not shown when moving between slides. Existing lesson start, slide save, completion and owner-scoped persistence flows remain unchanged.

Browser coverage now checks the intro dialog and objective, Start lesson transition, absence of the course progress bar within the reader, and intro → resume at the persisted slide. Course/library progress display must remain present in their own views.


### 32.33 Browser-suite failures triage and mobile navigation fixture correction — 3 December 2026

**Status:** Test corrections committed to `main`; fresh CI verification pending.

The Full CI run associated with the Learn reader changes completed core checks successfully: infrastructure validation, frontend lint/unit tests, Firestore rules lint/tests, authorization tests, recovery drill, frontend/backend typecheck and both production builds passed. The full Playwright suite reported 55 passed and 6 failed across Chromium desktop/tablet/mobile projects.

Log inspection showed the six failures were two mobile-navigation journeys repeated across the three browser projects:
- The Learn reader journey's shared sign-in helper assumed the mobile menu button always retained the accessible name “Open navigation menu”. The navigation can already be open after the sign-in transition, so that exact-name lookup timed out before the lesson journey ran.
- The mobile breadcrumb journey attempted to click Learn directly while the mobile navigation drawer was closed. The destination exists inside the drawer and must be selected after opening it.

The browser fixtures now locate the menu toggle using its stable navigation-menu accessible name, inspect whether the mobile navigation is already visible before toggling it, and select Learn from the visible mobile navigation. The lesson duration assertion is data-driven (`N min lesson`) rather than hardcoding the current seed duration. No production navigation behavior or user-facing application code was changed in this test correction.

Next verification must rerun Quality Gate and Full CI against the latest `main` head, confirm the lesson intro modal/resume assertions actually execute, and inspect any remaining Playwright failures rather than treating the prior 55-pass run as a pass.


### 32.34 Mobile action density, sequential lesson locks and automatic progression — 3 December 2026

**Status:** Implemented on feature branch `feat/upshift-sequential-learning-mobile-polish`; verification pending.

This increment addresses four coordinated UX requirements while retaining the existing course, lesson and account-progress model.

1. **Today starting actions:** The three pre-goal action cards now use a 72px minimum height and tighter vertical padding (previously 88px), retaining their icon size, copy, spacing and full-width mobile touch target. Desktop remains a three-column layout at the existing breakpoint.
2. **Learning library course card:** Removed the coloured gradient strip at the top of each course card. Reduced the level badge typography to 9px and duration metadata to 11px. The course title, description, progress and primary action remain unchanged.
3. **Sequential lesson access:** The published curriculum order is the source of truth for each lesson's immediate prerequisite. The course overview disables later lessons until the immediately preceding lesson is completed and identifies them with a lock icon and explicit helper text. Completed lessons remain available for review; an in-progress lesson remains available only after its prerequisite is complete.
4. **Server-side enforcement:** `LearningStore` checks the previous lesson's account-owned progress record inside the same Firestore transaction for lesson start, slide updates and completion. A missing or incomplete prerequisite returns `409 LESSON_LOCKED`. This prevents bypassing the UI with direct API calls and uses the authenticated UID already supplied by the route middleware. Transactional reads make concurrent prerequisite completion/start attempts retry safely.
5. **Automatic progression — Option A:** Completing a lesson saves its completion first, then starts the next ordered lesson and opens its existing introduction dialog automatically. The learner explicitly taps **Start lesson** to enter the next lesson's first or previously saved slide. The reader does not return to the course overview between lessons. Completing the final course lesson returns to the course overview. If next-lesson startup fails after completion, the completed state is retained and the learner receives a clear fallback to the course overview.
6. **Progress integrity:** Existing lesson IDs, course order, slide positions, completion timestamps and owner-scoped progress documents are preserved. No progress migration or reset is required.

Verification added/updated:
- Curriculum unit coverage for immediate predecessor resolution.
- Authenticated Firestore emulator checks that a later lesson cannot be started, advanced or completed before its prerequisite; locked lesson slide content is withheld from both course-detail and path responses; the next lesson's content becomes available and startable immediately after prior completion.
- Mobile Playwright coverage for locked lesson presentation, completing lesson one, automatic appearance of lesson two's introduction, explicit start, persisted course progress and resume. Course overview, introduction modal and reader layouts are also checked for horizontal overflow at 320px, 390px, 430px, 768px and 1440px.
- Existing Today, library and course progress displays remain in their original scopes.

Responsive review targets remain 320px, 390px, 430px, tablet and desktop. CI must pass before the PR is considered ready for merge.


### 32.35 Sequential lesson browser assertion aligned with authored lesson content — 3 December 2026

**Status:** Corrected directly on `main`; full CI verification pending.

The first-lesson reader test opened **Find a problem worth solving** but asserted the objective belonging to the *second* lesson, **Research the buyer before building**. The curriculum correctly supplies different objectives for these two lessons; the mismatch was in the browser test, not the lesson API or introduction modal. The first lesson assertion now checks its authored buyer/problem objective. The second-lesson introduction assertion, immediately after automatic progression, now explicitly checks the evidence-log objective. This keeps both assertions tied to the correct lesson and strengthens coverage of the automatic progression experience without weakening any checks.


### 32.36 Lesson introduction keyboard modality and focus containment — 3 December 2026

**Status:** Implemented directly on `main`; CI verification pending.

The lesson introduction is a required start gate, not a dismissible notice. It now behaves as a modal for keyboard users as well as visually:
- Locks background document scrolling while the introduction is open and restores the previous body overflow value on close/unmount.
- Traps Tab and Shift+Tab within the dialog so focus cannot move into the hidden course page.
- Keeps Escape from dismissing the required start confirmation; the learner must explicitly choose **Start lesson**.
- Preserves the existing autofocus on the primary action and does not alter lesson start, slide persistence, progression or completion APIs.

Browser coverage verifies initial focus, Escape non-dismissal, and forward/reverse Tab containment at the lesson introduction. This is an interaction/accessibility correction with no curriculum or progress-data migration.


### 32.37 Resilient lesson progress under transient API failures — 3 December 2026

**Status:** Implemented directly on `main`; CI verification pending.

The Learn client now handles uncertain network outcomes more carefully without replaying arbitrary writes:
- Safe GET requests receive one bounded retry after a network failure or transient gateway/service response (502, 503 or 504).
- Lesson start, slide-save and lesson-completion transitions explicitly opt into the same single retry. These operations are safe to repeat because the backend implements them as idempotent state transitions: start preserves an existing progress record, slide save writes the requested index, and completion returns an already-completed record unchanged.
- Other UPSHIFT POST/PATCH/PUT operations are not automatically retried, avoiding accidental duplicate creation or state changes.
- If a slide-save response remains uncertain, the reader reloads the authoritative course state and reconciles the visible slide position before reporting failure. If the server committed the requested slide but the response was lost, the learner is not incorrectly told that progress was lost.

No retry loop is unbounded; there is at most one automatic retry. The server remains authoritative, and the existing per-user Firestore transaction and lesson-lock enforcement remain unchanged.

### 32.38 Trusted learning completion linked to Advancement actions — 3 December 2026

**Status:** Implemented directly on `main`; full CI verification pending.

UPSHIFT now has a server-authoritative path for connecting completed learning to an active professional action.

- An Advancement action of type `learn` must already be accepted and in progress, and it must still belong to the user's active goal and current approved plan.
- The learner can select a completed lesson from their own persisted learning path in Today. The client sends only the action ID and stable lesson ID; it does not submit a completion claim, timestamp or provenance.
- The backend reads the authenticated user's `upshift_learning_progress` record inside the same Firestore transaction used to update the Advancement action. It checks the owner, document identity, lesson ID, current learning-path version, completed status and completion timestamp.
- A valid link completes the learning action and appends a reference with source `upshift`, type `completed_lesson`, and provenance `system_recorded`. This means the platform confirmed that its own lesson record is complete; it does not claim independent verification of practical mastery or capability.
- Incomplete lessons, unknown lesson IDs, other users' actions/progress, non-learning actions, and superseded goal/plan actions are rejected. Repeating the same successful link is idempotent and does not duplicate the evidence reference.
- Existing free-form action completion remains available for other action types and continues to mark client-submitted evidence as `user_reported`.

The Today workspace now presents an account-owned completed-lesson selector for in-progress learning actions. It explains the evidence boundary and provides an explicit link action. No lesson progress is created or changed by linking, and no client-supplied evidence can upgrade its own provenance.

Emulator coverage exercises incomplete lesson rejection, cross-user action isolation, successful trusted linking, provenance, and duplicate-link idempotency. Full Quality Gate and Playwright/Full CI verification must pass on the latest `main` SHA before this increment is considered complete.


## 32.39 — UPSHIFT Professional Journey coordinated release (3 December 2026)

**Delivery mode:** direct commits to `main`; no feature branches or pull requests.  
**Baseline:** `954b41a863749668e5c9778781fb4049f308e429`.

The accepted six-workstream sequence is retained:

1. Competition → Advancement evidence.
2. Complete Build and portfolio.
3. Unified professional profile.
4. Expand Learning Library.
5. Contextual Coach.
6. Community and collaboration.

### 32.39.1 Competition → Advancement evidence

A trusted linking endpoint connects a user's in-progress `challenge` action to a standard QUIZARE competition result only when the action belongs to the authenticated account, its goal is active and its plan remains approved, the competition is `RESULTS_FINALIZED`, a matching `FINALIZED` leaderboard exists, the competition is not a Reward Challenge, and that leaderboard contains the account's own `VERIFIED` entry.

Evidence is recorded as `sourceSystem: quizare`, `resourceType: finalized_competition_result`, `provenance: system_recorded`. Repeated linking is idempotent. Attempts, provisional scores, unreviewed results, another participant's rank and Reward Challenge claims are not accepted.

API: `POST /v1/advancement/actions/:actionId/complete-competition/:quizId`.

### 32.39.2 Workstream delivery ledger

| Workstream | Existing foundation | Status and remaining acceptance gate |
|---|---|---|
| Competition → Advancement | Governed results, moderator verification, finalized standard leaderboards, separate Reward Challenge winner confirmation | Trusted finalized-result link, emulator coverage and CI verified on `85cc250dbf8411ae968d43560e910378600fc4f5`. |
| Build and portfolio | Owner-scoped opportunities, research, append-only offer versions, private sample metadata, self-review, market tests and user-reported feedback | Private file API/UI, provider-neutral Firebase/R2 adapters, reconciliation, peer-review consent/identity controls and fail-closed ClamAV upload gate implemented. Remaining release gates: deploy/health-monitor ClamAV, live EICAR verification, live provider/IAM parity and dedicated attachment upload/download/delete browser journeys. |
| Unified professional profile | Advancement profile, goals, plans, actions, milestones and provenance-aware evidence references | Private-by-default field-level sharing, public profile projection/page, provenance filtering and export schema v5 implemented and verified by CI, emulator and desktop/tablet/mobile browser journeys on `85cc250dbf8411ae968d43560e910378600fc4f5`. Broader verified-capability review and profile editing/curation remain. |
| Learning Library | Typed course/module/lesson catalogue, persisted progress, reader and prerequisites | Private structured lesson feedback and explainable progress/profile-aware recommendations implemented and verified in tests; account export schema v6 includes feedback. Editorial authoring/versioning, reviewed content workflow, more courses and aggregate editor feedback reporting remain. |
| Contextual Coach | Coach shell and model-provider boundary | No simulated chat. Context assembly, owner isolation, provenance, evaluation, consent, retention and approval-before-mutation are required before enabling a live coach. |
| Community and collaboration | Existing QUIZARE challenge participation and governance | Initial member-only discussions, private drafts, moderated replies, reporting, hide/restore, owner withdrawal and moderator audit events are implemented. Account export/deletion inventory and a full browser journey are included. Direct messages, notifications, artifact attachments, richer collaboration and independent peer-review integration remain. |

### 32.39.3 Product and evidence safeguards

- `system_recorded`, `user_reported` and `independently_verified` remain distinct. Self-review and user feedback are not independent verification.
- A competition result is evidence of a verified QUIZARE outcome, not a licence, qualification, regulatory standing or accredited CPD credit.
- User-reported market response is not independently verified demand, revenue or income.
- Reward Challenges must not be inferred from standard leaderboard finalization.
- Shareable portfolios must not expose private opportunity notes, customer information, uploaded files, moderation records or third-party data by default.
- Coach recommendations must explain their source context and ask before changing goals, plans, actions or published material.
- Account export/deletion, retention schedules, processor inventory, file lifecycle and production privacy/legal gates remain release requirements.

### 32.39.4 Verification record

The baseline `954b41a863749668e5c9778781fb4049f308e429` had both Quality Gate and Full CI green. The new endpoint and emulator coverage require a fresh run; no green status is claimed until the new commit's workflows complete successfully.


### 32.39.5 Competition evidence in Today

The Today action card now exposes the trusted result-linking journey for an in-progress `challenge` action. It loads only the authenticated participant's existing `/v1/results/mine/verified` records, lets the participant select one, and calls the Advancement endpoint. The API independently rechecks ownership and finalization; the frontend list is not treated as an authorization boundary. Learning actions retain their existing separate lesson-completion link.


## 32.40 — Private unified professional portfolio projection

Added authenticated `GET /v1/advancement/portfolio`, a read-only owner-scoped projection across Advancement goals/actions, completed Learn lessons, Build opportunities/evidence and verified/finalized QUIZARE competition results. The endpoint exposes summary counts and a provenance-aware evidence timeline; it does not expose sample artifact bodies, private research notes, third-party information or uploaded files.

The Build workspace renders this private portfolio summary and recent evidence. Public/share links remain disabled until granular visibility controls, export/deletion lifecycle and independent peer review are complete. The endpoint re-queries every source using the authenticated uid; the client cannot submit another uid or arbitrary source IDs.

### 32.40.1 Portfolio verification correction — 3 December 2026

The first full-CI run for the portfolio implementation exposed a mismatch in the emulator fixture: the trusted competition-linking path was seeded with a finalized leaderboard, but the portfolio projection correctly reads the canonical per-participant `quiz_results` records. The fixture now seeds the owner-scoped, verified and finalized result document that the projection is designed to consume, and removes those result records during test cleanup. This preserves the separation between the leaderboard aggregate used to validate the link and the participant result record used for portfolio display.

The same run exposed a Playwright selector collision: the partial label match for `Profession` also matched the accessible name `Professional portfolio` on the new portfolio region. The browser journey now targets the exact Profession textbox role/name. This is a selector correction, not a reduction in journey coverage.

The correction is committed directly to `main`. Quality Gate had passed on the preceding SHA; Full CI did not. Both workflows must pass again on the corrected latest SHA before the portfolio increment is considered verified.

## 32.41 — Learning Library expansion and sequenced course access — 3 December 2026

**Status:** Implemented directly on `main`; Quality Gate and Full CI verification pending on the latest commit.

The published Learning Library now contains three coherent courses and fifteen practical lessons. The original five lesson identifiers and their content remain stable so existing progress records remain valid.

### Published pathway

1. **Turn your expertise into a marketable offer** — introductory; five lessons covering problem discovery, buyer research, offer design, safe proof and responsible market testing.
2. **Deliver a reliable professional advisory sprint** — intermediate; five lessons covering engagement scoping, minimum-data requests, data quality, operational analysis and prioritised recommendations. This course requires completion of course 1.
3. **Communicate and grow professional value** — intermediate; five lessons covering decision-focused reporting, feedback and scope control, delivery measurement, repeatable workflows and professional boundaries. This course requires completion of course 2.

### Access and progress controls

- Catalogue responses expose prerequisite and related-course metadata so the client can render the learning pathway and progress-aware entry states.
- Course detail responses withhold lesson content while any prerequisite course lesson remains incomplete.
- The trusted LearningStore checks both the immediately preceding lesson and every lesson in prerequisite courses inside the Firestore transaction before starting, updating or completing a lesson. Client-side disabled controls are only a usability layer; the backend remains authoritative.
- Existing per-user progress records and lesson IDs are retained. The learning path version remains unchanged because no existing lesson identity or progress-record schema was invalidated.
- Unit and emulator tests cover catalogue size, stable references, prerequisite relationships, hidden locked content and server-side rejection of premature course access.

### Remaining Learning Library gates

This increment expands published content and navigation; it does not yet provide an editorial authoring/publishing console, content approval workflow, immutable lesson-version migration, localization, learner feedback/evaluation or adaptive recommendations. Those remain explicit follow-on requirements before treating the Learning Library as a fully governed content platform.

### Coordinated programme status

The six accepted workstreams remain in their original sequence. Competition-to-Advancement evidence and private portfolio projections are implemented with ownership boundaries. Build has persisted independent review with consent-scoped snapshots; private attachment storage/lifecycle and complete review-to-profile integration remain. Coach now has four modes, one-message consent-scoped Advancement/Learning/Build context and no-write boundaries; durable conversations, citations, evaluation and provider production configuration remain. The bounded AI Workforce has Research, Creation and Review work items, owner-scoped persistence, idempotency, per-user rate limits, usage provenance and explicit accept/dismiss decisions; it is synchronous and has no autonomous external actions, queue, retry or in-flight cancellation yet. Community has member/private discussions, moderated replies, reports, moderation actions and account lifecycle coverage; notifications, DMs, artifact sharing and richer collaboration remain. No workstream is complete until its consolidated browser acceptance and remaining release gates pass.


### 32.41 — Independent artifact review domain foundation

A dedicated pure domain module now defines the independent-review contract separately from owner-authored self-review.

The model distinguishes invitation, acceptance, decline, submission, revocation and expiry. Assignment validation requires a different reviewer identity, explicit consent to limited artifact access, and an expiry no more than 30 days after creation. Reviewer submissions cannot set owner, reviewer, artifact or provenance system fields. The transition function restricts invitation responses and submissions to the assigned reviewer, while allowing the artifact owner to revoke an outstanding invitation.

This is a domain foundation only; it does **not** yet enable peer review in the application. The trusted API must still persist assignments, derive actor identity from authentication, enforce owner/reviewer authorization on every read and write, expose only the consented artifact version, prevent self-review from being upgraded to independent verification, and integrate assignment/review records into export and deletion. No public artifact access is introduced.

Focused domain tests cover consent, reviewer separation, bounded expiry, system-field rejection, actor authorization, revocation and late actions. The domain foundation is committed directly to main.


### 32.42 — Persisted, consent-scoped independent artifact review

The independent-review foundation is now connected to authenticated API routes and Firestore persistence.

- An artifact owner can create an invitation only for a different, existing, non-suspended QUIZARE account, and only after explicitly consenting to limited artifact access.
- The assignment stores a snapshot of the exact artifact version at invitation time. The reviewer cannot browse the owner's opportunity, research, offer history, evidence references or other artifacts through this workflow.
- Review invitations are visible only to the assigned reviewer. The reviewer must accept before the API returns the artifact snapshot. Other accounts receive a not-found response.
- The assigned reviewer alone can accept, decline or submit. The owner can revoke an outstanding or accepted assignment. Assignment transitions are committed transactionally.
- Reviewer submissions are immutable records with server-derived owner/reviewer/artifact identities and `independent_reviewer` provenance. They do not overwrite the owner's separate self-review status or promote self-review to independent verification.
- The owner can list assignments and submitted reviews for their own opportunity. The reviewer can list their own active invitations.
- The new records are included in account export for both participants, with allowlisted field projections. Deletion preflight now inventories assignments and submissions where the account is either owner or reviewer. Firestore's default-deny policy continues to keep these collections inaccessible to browser clients; all access is through authenticated API routes.

The API/emulator test covers missing consent, self-review rejection, unauthenticated requests, invitation visibility, premature and cross-account artifact access, reviewer-only acceptance/submission, bounded artifact projection, forged system-field rejection, owner retrieval and independent-review provenance.

This is a functioning persisted workflow with owner-side invitation controls, a reviewer inbox and review submission UI in the Build workspace. Submitted independent reviews now appear in the private professional portfolio as independently reviewed evidence; they are not represented as verified skills or qualifications. Account export includes assignments and submissions for both participants, while deletion preflight inventories both sides. Build is not complete: remaining acceptance gates include private object storage and upload/download lifecycle, artifact version replacement/retention semantics, notification delivery, full account-deletion execution for these records, and final end-to-end UI/browser coverage.

## 32.43 Private artifact attachment foundation

**Status: policy and default-deny Storage boundary committed; authenticated upload/download lifecycle remains in progress.**

The Build workstream now has a dedicated server-side artifact-file policy module (backend/src/domain/artifact-file.ts) with a 20 MiB per-file ceiling, a conservative MIME allowlist (PDF, JPEG, PNG, WebP, plain text, CSV, DOCX and XLSX), filename sanitisation, strict input-field allowlisting, owner-scoped object-path construction and explicit file lifecycle states. Its unit tests are included in the backend test script.

Firebase Storage rules are registered through firebase.json. Both the UPSHIFT private object prefix and all other object paths are default-deny for browser SDK reads and writes. The trusted Firebase Admin API is expected to mediate all object access.

This commit is a security foundation, not a completed attachment feature. It does not yet issue upload authorisations, verify uploaded object size/type/checksum, persist attachment metadata, issue owner-only download access, delete objects, or provide a Build UI. Do not expose file controls or claim production upload/download readiness until those server-side lifecycle operations, emulator coverage, browser tests, IAM requirements and deployment checks are complete.

Independent peer-review invitations continue to share only their existing text artifact snapshot. Attachment objects are not implicitly included in reviewer access. A future attachment-sharing workflow requires a separate explicit owner-consent and reviewer-access decision.


## 32.44 Provider-neutral private object storage and Cloudflare R2 readiness

**Status: provider contract and configuration validation committed; concrete provider adapters and the authenticated attachment lifecycle remain in progress.**

UPSHIFT attachment storage is being designed around a provider-neutral server-side contract in backend/src/storage/object-storage.ts. The application-facing interface is limited to private object put, get, head and delete operations. It does not expose provider credentials, public object URLs or direct browser bucket access.

The selected provider is controlled by server-only UPSHIFT_STORAGE_PROVIDER configuration:
- firebase (default): uses the documented QUIZARE Firebase Storage bucket; production default resolves to quizare-prod.firebasestorage.app.
- cloudflare_r2: uses the account-scoped S3-compatible endpoint https://{account-id}.r2.cloudflarestorage.com, region auto, a private bucket and server-only R2 access key credentials.

R2 configuration is validated at startup. The account identifier, bucket name, endpoint and credentials are checked; incomplete or unknown provider configurations fail closed. The example environment contains placeholders only. R2 credentials must be created with the narrowest practical bucket-scoped permissions and stored in the hosting secret manager, never in client VITE variables or committed environment files.

Both providers must preserve the same security contract: private bucket, owner-scoped immutable object key, API-mediated streaming, post-upload metadata and checksum verification, owner-only download, idempotent deletion, orphan reconciliation and no implicit peer-review attachment sharing. Provider switching is an infrastructure decision and must not alter attachment ownership or lifecycle records. Migration between providers requires a verified copy/checksum/reconciliation operation; changing the provider setting alone does not move existing objects.

This increment adds the interface and validated provider selection only. It does not claim that either provider adapter, upload/download endpoints, R2 credentials, bucket policy, lifecycle, emulator tests or production deployment are operational yet.


### 32.45 Firebase private object storage adapter

**Status: Firebase adapter implemented; provider-independent lifecycle and Cloudflare R2 adapter remain in progress.**

The trusted backend now has a Firebase Admin-backed implementation of the provider-neutral private object storage contract.

Implemented:
- Writes use Firebase Admin's server-side bucket API; browser Storage access remains denied by `storage.rules`.
- Every operation validates the exact owner-scoped `upshift/private/{uid}/{opportunityId}/{artifactId}/{fileId}` key shape.
- Uploads are streamed into a non-resumable object write with server-provided content type and custom metadata.
- The adapter reads persisted metadata after upload and rejects/removes an object when stored byte length, content type or recorded SHA-256 metadata does not match the verified upload input.
- Reads expose a Node stream and metadata to the trusted API; no public URL or client-side storage credential is returned.
- Missing-object reads return `null`; deletion is idempotent.
- Adapter tests cover private key enforcement, metadata verification, mismatch cleanup and missing-object deletion behavior.

This is an adapter-level foundation, not yet the complete attachment feature. Authenticated upload intent, streaming request limits and hashing, metadata persistence, finalize/scan policy, owner-authorised download, deletion tombstones/reconciliation, UI and end-to-end journeys remain outstanding. The adapter expects the API layer to compute and verify the SHA-256 digest before passing the stream and checksum. Peer reviewers do not receive attachment access through this work.

Cloudflare R2 remains configured as a first-class provider in the provider-neutral configuration model, but its signed S3-compatible adapter is not yet implemented. Do not switch production to R2 until the adapter, provider contract tests, private-bucket controls and operational reconciliation are complete.


### 32.46 Cloudflare R2 private object storage adapter and provider selection

**Status: Firebase and Cloudflare R2 adapters implemented at the storage-contract layer; authenticated artifact lifecycle remains in progress.**

The provider factory now selects Firebase or Cloudflare R2 from the validated server-side configuration. Firebase fails closed when no bucket is configured. The R2 adapter uses the account-scoped S3-compatible endpoint and AWS Signature Version 4 with the configured `auto` region; it uses server-only credentials and does not generate public URLs.

Implemented for both providers:
- Private owner-scoped key validation on every object operation.
- Streaming upload and download interfaces.
- Metadata lookup and idempotent deletion.
- Persisted content length, content type and checksum metadata checks after upload.
- No public object URLs or browser credentials.

The R2 adapter includes deterministic signing, signed content metadata, checksum validation and contract tests using an injected HTTP transport. Tests do not require live Cloudflare credentials or network access.

Important boundary: these are storage-provider adapters, not yet the complete user-facing attachment lifecycle. The authenticated API must compute SHA-256 from the actual incoming bytes, enforce size and MIME policy, persist server-authoritative file records, verify object metadata on finalization, authorise owner-only downloads, and reconcile deletion/tombstones. Do not trust a client-declared checksum. The production R2 bucket must remain private and use narrowly scoped bucket credentials. No production provider switch or object migration is authorised by this work.


### 32.47 Authenticated private artifact attachment lifecycle

**Status: backend upload, download, deletion and metadata lifecycle implemented; emulator and full browser verification in progress.**

The Build workstream now exposes authenticated API-mediated file operations at `/v1/upshift/files`:
- List attachment metadata for an owner-owned opportunity and sample artifact.
- Upload a bounded request body (maximum 20 MiB) with a strict MIME allowlist, sanitized filename, binary signature/text encoding checks, and a SHA-256 digest computed from the actual received bytes.
- Persist an `upload_pending` server-authoritative Firestore record before writing the object; mark it `available` only after the provider confirms byte length, content type and checksum metadata.
- Reject failed uploads and attempt object cleanup; preserve rejected metadata if cleanup cannot be confirmed so it can be reconciled.
- Download only available files after owner/opportunity/artifact checks and a fresh provider metadata comparison. Responses are forced to attachment disposition, private/no-store and nosniff.
- Delete through a durable `deleting` tombstone followed by idempotent object deletion and a `deleted` state. If provider deletion fails, the tombstone remains retryable by repeating the authenticated delete request.

The new `upshift_artifact_files` collection is browser Firestore-denied and included in account export (schema version 5) and deletion-preflight inventory. Exports include only allowlisted metadata and exclude provider object paths. The deletion preflight counts both owner records and does not imply that deletion execution is enabled.

Peer-review assignments continue to expose only the explicit text snapshot. No attachment object is made available to a reviewer. The upload API uses a bounded in-memory request buffer capped at 20 MiB; a future resumable/multipart strategy must preserve the same integrity and ownership checks.

Outstanding before production release: provider-specific live integration checks, malware-scanning/handling policy, storage IAM and bucket privacy verification, orphan-object reconciliation worker, attachment UI integration, full browser upload/download/delete journeys and deployment configuration. Do not enable R2 in production or claim full Build completion until those gates pass.


### 32.48 Private artifact reconciliation command — 3 December 2026

**Status: bounded reconciliation policy and dry-run-first operator command implemented; CI verification pending.**

The attachment lifecycle now includes a conservative recovery path for interrupted writes and deletes. The backend package exposes `npm run reconcile:artifact-files`, which defaults to dry-run. Operators must pass `--apply` to mutate records or objects; optional `--limit=100` and `--age-minutes=60` bounds are validated (maximum 500 records and 30 days).

The command uses an indexed, bounded oldest-first query per lifecycle state and considers only stale `upload_pending`, `rejected` and `deleting` states. It never selects `available` or `deleted` records. A pending upload is recovered to `available` only when provider HEAD metadata matches the persisted byte count and MIME type, contains a canonical 32-byte SHA-256 digest, and its provider custom metadata matches the exact owner, opportunity, artifact and file IDs. Missing or mismatched objects are moved through a durable deletion tombstone and removed idempotently. Rejected and already-deleting records are retried through the same tombstone path.

The indexed queries cover each selected lifecycle state without scanning unrelated available/deleted records; each invocation remains bounded by the configured candidate limit. Operational scheduling and alerting remain deployment responsibilities. The command emits a dry-run/apply summary and exits non-zero when any candidate fails. It does not delete objects associated with available records, does not grant access to reviewers, and does not make account deletion executable.

This increment does not provide malware scanning. Signature/MIME validation is not antivirus inspection. Malware scanning, quarantine/approval before availability, production bucket/IAM verification, real Firebase/R2 integration checks and browser upload/download/delete coverage remain release gates.


### 32.49 Fail-closed malware scanning for private artifact uploads — 3 December 2026

**Status: ClamAV INSTREAM integration and unit tests implemented; deployment and live scanner verification pending.**

Private artifact uploads now require a configured, reachable ClamAV `clamd` service. The API sends the validated file bytes using the bounded INSTREAM protocol before creating an upload-pending record or writing to object storage. A clean response permits the existing storage lifecycle to continue. A detected threat is rejected with a generic client-safe response; scanner errors, timeouts, unknown responses and missing configuration fail closed with HTTP 503. Scanner signatures and internal endpoint details are not exposed to clients.

Configuration is server-side only: `UPSHIFT_MALWARE_SCANNER_HOST`, optional `UPSHIFT_MALWARE_SCANNER_PORT` (default 3310) and `UPSHIFT_MALWARE_SCANNER_TIMEOUT_MS` (default 10000; bounded 500–30000 ms). The scanner must be deployed on a private network with network policy allowing only the trusted API to connect. Do not expose the ClamAV TCP service publicly. The scan runs before persistence, so infected or unscannable files never become available and do not create object-store records.

Unit tests cover INSTREAM framing, clean/infected/unavailable responses, timeout bounds and configuration validation. This is not production verification: the deployment still needs a pinned and maintained ClamAV image, signature database update/health monitoring, private network policy, resource limits, a live EICAR test in a non-production environment and operational alerting. Until the scanner is configured and reachable, file uploads remain unavailable by design. Existing stored files are not retroactively scanned by this upload gate.


### 32.50 Unified professional profile — granular sharing foundation — 3 December 2026

**Status: owner-controlled sharing settings, public API projection, public profile route and export support implemented and verified; broader verified-capability review remains.**

The Advancement profile now carries a private-by-default sharing policy. Owners can select public or private visibility and independently choose whether to expose professional identity, self-reported skills, interests, ambitions, completed work, verified capabilities and independent reviews. Unselected sections are omitted from the public response. Private planning fields (availability, constraints, communication preferences, goals, plans), email, phone number, account UID, reviewer identity and raw evidence resource IDs are not exposed by the public projection.

Public profiles are served at `/p/:handle` in the frontend and `/v1/public/profiles/:handle` in the API. The API resolves the handle through the server-managed handle registry, checks account suspension and current visibility on every request, and returns a non-enumerating 404 for private, suspended or unavailable profiles. Responses use `Cache-Control: private, no-store`; revoking visibility therefore takes effect on the next request. Completed work is restricted to completed actions. Public evidence labels retain `system_recorded` or `independently_verified` provenance; self-reported claims are not promoted to verified capabilities. Independent review summaries omit reviewer account identifiers.

Sharing controls are integrated into Build's professional portfolio. The owner can revoke public visibility at any time. Account export is now schema version 5 and includes the explicit visibility and section-selection settings through an allowlisted nested projection. These settings are part of the existing advancement profile document, so no additional account-deletion collection inventory is required.

The current increment is a profile-sharing foundation, not a complete career dossier. It does not yet provide custom profile URLs, unlisted links, profile analytics, endorsement workflows, credential verification by external institutions or a formal review/appeal process for capability claims. Do not imply a licence, qualification, regulated standing or accredited CPD credit from displayed evidence. Emulator tests cover anonymous public reads, field-level omission, evidence provenance, reviewer privacy and immediate revocation. Quality Gate #2062 and Full CI #1590 both passed on `85cc250dbf8411ae968d43560e910378600fc4f5`; the public-profile browser journey passed on desktop, tablet and mobile.


### 32.51 Learner feedback and explainable learning recommendations — 3 December 2026

**Status: authenticated feedback lifecycle, privacy-preserving export and deterministic recommendations implemented; CI verification pending.**

Learners can submit or revise structured feedback only after completing a lesson. The record captures a 1–5 rating, usefulness, confidence change, preferred next support and an optional comment capped at 1,200 characters. Strict validation rejects unknown fields and client-supplied ownership/timestamps. Feedback is stored inside the learner's existing owner-scoped progress record, remains absent from the public learning path and does not create a new deletion-inventory collection. The API exposes owner-authenticated GET/POST feedback endpoints.

Account export is schema version 6 and includes an allowlisted nested feedback projection, excluding UID and arbitrary fields. Existing progress deletion inventory already covers the embedded feedback. The UI exposes feedback only on completed lessons and permits revision.

The recommendation endpoint returns up to three published courses with a reason and machine-readable signals. Ranking considers in-progress learning, completed prerequisites, profile interests/ambitions and the learner's most recent follow-up preference. The library treats recommendations as suggestions; it continues to display all courses and does not lock access based on recommendation score. This is deterministic and explainable, not an AI decision or guarantee of learning outcomes.

Still outstanding for Workstream 4: editorial authoring and immutable content versions, editor/reviewer separation, source/citation requirements, content approval/publishing lifecycle, more reviewed course content, and aggregate feedback reporting with appropriate access and anonymisation. Feedback is currently private to the learner; no editor analytics/reporting view is enabled.


### 32.52 Learning editorial governance — domain foundation — 4 December 2026

**Status: domain validation and workflow state-machine foundation added; no editorial API or learner-facing publication enabled.**

A typed editorial content model now validates course metadata, measurable outcomes, module/lesson relationships, practical exercises and dated HTTPS sources for every lesson. Canonical SHA-256 content hashes identify exact snapshots. The workflow models draft, in-review, changes-requested, approved and published states. The author cannot review their own content; the exact submitted version must be approved; publication must be performed by a third identity separate from both author and reviewer. A changes-requested revision must be submitted as a new version.

This is intentionally a foundation only. Do not describe the editor workspace, persistence, immutable Firestore enforcement, reviewer interface, publication integration, expanded course catalogue or aggregated feedback reporting as complete until their routes, screens, owner/role authorization, account export/deletion handling, emulator tests and desktop/tablet/mobile journeys are implemented and verified.


### 32.53 Editorial studio, independent review and feedback reporting — 4 December 2026

**Status: backend authoring/review/publish workflow and learner-facing editorial studio implemented; published-course reader integration and full verification remain outstanding.**

The editorial studio is linked from the Learning Library. Verified users can author structured course drafts with measurable outcomes, lesson sections, exercises and dated HTTPS sources. Drafts are owner-scoped. Submissions create versioned SHA-256 snapshots; the review queue is available only to REVIEWER/ADMIN claims and does not expose editor identity. Review decisions require substantive notes. ADMIN publishing is a separate queue and a separate identity from both author and reviewer. Version content is not overwritten through the API.

Editorial feedback reports are available to reviewers and administrators. They expose lesson-level response count, average rating, usefulness and confidence-improvement rates only when at least ten responses exist. Smaller cohorts are suppressed. Comments and learner identifiers are not returned. Live reporting is bounded at 5,000 feedback records and fails closed above that limit.

Account export schema 7 includes authored workflows, authored/reviewed immutable versions and editorial audit events through explicit allowlists. Account-deletion preflight inventories these records and flags content transfer/retention review.

Remaining release blockers: version-aware published-course delivery in the learner catalog and reader, progress pinning to the content version a learner started, revision workflows for already-published courses, reviewed additional courses and lessons, complete emulator coverage for every editor/reviewer/publisher boundary, and desktop/tablet/mobile browser verification. Do not call Workstream 4 complete until these pass.


### 32.54 Version-aware learner delivery and progress pinning — 4 December 2026

Editorially published courses are now included in the authenticated learning catalog, course detail, learner path and recommendation inputs. The learner store resolves the current published snapshot for new starts and records the exact course version and content hash on editorial lesson progress. Existing in-progress or completed editorial lessons continue to resolve their original immutable version after a later publication. Lesson removal from a published revision is blocked, and lesson IDs must be unique across the built-in and editorial catalogues. Account export schema 8 includes the pinned course/version/hash fields.

This integration still requires emulator tests proving the publish/revision learner journeys and a full desktop/tablet/mobile browser pass before Workstream 4 can be considered verified.


### 32.55 Editorial revision rejection and three-party publication boundary — 4 December 2026

**Status: emulator integration coverage verified on `main`; full CI and Quality Gate passed.**

Added a dedicated emulator journey for the changes-requested path. It verifies that a rejected submission remains an immutable version snapshot, the assigned editor creates and submits version 2, the original version retains its rejected status and original content hash, and the approved revision is the version ultimately published. It also verifies that the author and reviewer cannot publish, and that a distinct ADMIN publisher can.

The test is committed on `main` as `8ba6c3cfe3a978870ad1d13816e1c5277f3957f5`. Its follow-on verification is recorded in section 32.56.



### 32.56 Editorial revision lifecycle verification — 4 December 2026

**Status: verified on the current `main` head.**

The changes-requested revision journey and three-party publication boundary are covered by the emulator integration test committed as `8ba6c3cfe3a978870ad1d13816e1c5277f3957f5`. The test proves that a rejected version remains immutable, the author creates version 2, the reviewer independently approves that exact snapshot, and neither author nor reviewer can publish it; a separate ADMIN publisher can.

The follow-on documentation commit `e769cf98097434433289acd44b04b9a401affdcd` triggered both required workflows. Full CI run [47237411567](https://github.com/maxxmitchy/quizare/actions/runs/47237411567) passed both the TypeScript/unit/security/build job and the Playwright responsive browser job. Quality Gate run [47237411769](https://github.com/maxxmitchy/quizare/actions/runs/47237411769) passed both frontend/rules/browser-domain checks and trusted API typecheck/tests/build.

This closes the verification gap for the revision rejection, immutable snapshot and three-party publication boundary. It does not close Workstream 4. Remaining editorial release work includes adding further reviewed course content through the real author/reviewer/publisher workflow, checking any remaining role and ownership edge cases, and retaining full responsive browser coverage as the catalogue and authoring experience expand.



### 32.57 Editorial access isolation and current-head verification — 4 December 2026

**Status: access-boundary emulator coverage and both required CI workflows passed on `fdacd9ea015ed2254e4cb83b20bf2d20c463bc61`.**

The editorial learner-delivery emulator journey now also proves workflow confidentiality and role separation across the full lifecycle:

- An unrelated editor cannot see another author's workflow in their own workflow list and receives a non-enumerating 404 when requesting that draft.
- A reviewer cannot inspect a draft before submission; after submission, the reviewer can inspect the exact submitted version snapshot.
- Reviewer-facing data omits editor/author identity fields and does not expose the author's UID.
- After approval, the reviewer loses access to the workflow detail; the publisher can access the approved snapshot.
- A reviewer cannot publish (403). After publication, the reviewer and unrelated editor cannot access the workflow detail.
- The learner delivery assertions continue to verify published-version delivery and preservation of the original version for learners already in progress.

Verification on the same `main` head:
- Full CI run [47423562348](https://github.com/maxxmitchy/quizare/actions/runs/47423562348) passed both the TypeScript/unit/security/build job and the Playwright responsive browser job.
- Quality Gate run [47423562423](https://github.com/maxxmitchy/quizare/actions/runs/47423562423) passed both frontend/rules/browser-domain checks and trusted API typecheck/tests/build.

This verifies the access-isolation increment and the combined learner-delivery/editorial regression suite on `fdacd9e`. It does not close Workstream 4: the additional course catalogue still needs real independent review and publication, and responsive browser coverage must be extended to the author/reviewer/publisher workflows before final sign-off.


---

## 32.58 Functional Coach and bounded AI Workforce — implementation checkpoint

**Coach**
- The authenticated route supports Ask, Plan, Learn and Review.
- Context permissions for Advancement, Learning and Build are opt-in per message and reset after submission.
- Context is resolved server-side from the authenticated user's domain stores. The browser cannot submit arbitrary UIDs or document references.
- The provider is backend-only, HTTPS-only, bounded by message/output limits, timeout and per-user rate limits.
- No write tools are exposed. Coach proposes and explains; it does not mutate Advancement, Learning, Build or official Quizare records.
- Missing provider credentials/model configuration produces an explicit unavailable state.
- Conversations are persisted in `upshift_coach_conversations`, scoped by `ownerUid`, with a bounded 40-message history and optimistic concurrency protection.
- Members can list, reopen and explicitly delete their own conversations. Cross-account reads and deletes return not-found.
- Only the latest ten prior messages are sent as conversational history. Live Advancement, Learning and Build context is independently re-authorised and shared only when selected for the current message; previous consent does not carry forward.
- Conversation messages and metadata are included in account export schema 11 through an owner-scoped allowlist. Deletion preflight requires a known conversation count; account deletion execution remains disabled.
- No web browsing, retrieval citations or formal answer evaluation is claimed.

**AI Workforce**
- Research, Creation and Review are task types in one persisted work-item system.
- Work items are owner-scoped and record input, selected context, provider/model, usage, status, output, errors and owner approval.
- Requests use an idempotency key; repeated requests cannot silently create duplicate work items.
- Per-user request limits are enforced. The provider is unavailable unless backend credentials are configured.
- Generated outputs remain private drafts pending explicit owner acceptance or dismissal. Acceptance does not publish or trigger an external action.
- Research analyses supplied source material only; it does not browse or invent citations.
- The current execution is synchronous. Durable queues, in-flight cancellation, automatic retries, cost estimates and background workers remain future work.
- Account export schema 9 first introduced allowlisted work-item content and provenance; the current schema 11 retains it. Deletion preflight inventories `upshift_ai_work_items` and `upshift_coach_conversations`.

## 32.59 Community and collaboration — first moderated release slice

- Authenticated members can create private drafts or member-visible discussions.
- Member-visible posts enter pending_review; replies also require moderation before they appear to other members.
- The feed and comment projections exclude account UIDs and moderator-private data.
- Members can report posts or replies. Moderators can approve, hide, restore, dismiss reports or take an action that atomically hides the reported target.
- Authors can withdraw their own discussions and replies.
- Moderator actions are recorded in an append-only moderation event collection. Local role bootstrap supports a separate MODERATOR identity.
- Community comments are informal peer exchange, not independent professional verification. Build's reviewer workflow remains the source of attributable independent artifact assessment.
- Direct messages, push/email notifications, public anonymous posting, artifact attachments and richer collaboration integrations are not included in this first slice.

Account export schema 10 includes owner-authored discussions/replies, reports filed and moderation events authored using field allowlists. Moderator UIDs are excluded from other members' export projections. Deletion preflight inventories all four Community collections and treats published member content as shared content requiring review. Account export delivery and account deletion execution remain disabled pending the global lifecycle gates.

## 32.60 Current verification checkpoint

Main includes the Coach, AI Workforce, Community backend/UI, account export/deletion inventory and responsive acceptance tests. Quality Gate is required on the latest head; the full Playwright run is the final verification for this increment. Do not mark the six workstreams complete until the latest full CI result and the consolidated manual browser acceptance have both passed.

---

## 32.61 Learner and Build experience refinement — 5 December 2026

**Status: implementation committed directly to `main`; CI and Quality Gate are running on the current head.**

The latest user-observed mobile journeys identified seven experience changes. The first UI increment is implemented:

- Challenge listing cards use smaller, less dominant title typography; the featured challenge title is also reduced.
- Challenge status labels use a more compact visual treatment.
- Challenge detail navigation is reduced to a back icon with an accessible label. The status badge is smaller and the Share action remains available.
- The Learn library no longer repeats the same catalogue beneath the suggested-course area. Completed courses remain eligible for recommendations and are labelled Completed with a Review course action.
- Lesson slide navigation now updates the reader immediately and reconciles persisted progress in the background. If persistence cannot be confirmed, the reader restores the last confirmed position rather than silently claiming success.
- Build is organised into four focused panels: My work, Portfolio, Profile sharing and Opportunities. This keeps the default work journey focused and avoids rendering every workspace section as one long page.
- The Advancement browser journeys now select the Opportunities panel explicitly before interacting with its workspace.

Implementation commits on `main`:
- `280b48c` — challenge card typography and status hierarchy.
- `7f7b3dd` — challenge detail header and Share treatment.
- `70af861` / `d8891ea` — completed-course recommendations and regression test.
- `700322d` — simplified Learn library and retained completed courses.
- `09c4013` — optimistic lesson slide transition.
- `475b74a` — focused Build workspace panels.
- `1d01189` — updated Advancement browser journeys for Build navigation.

**Still open and not to be represented as complete:**

1. Challenge creation and Editorial Workspace paid-plan restrictions. The current repository does not yet expose a verified subscription/entitlement contract, and the application footer still states that payments are disabled. Do not infer paid status from a client flag or role. Implement a server-authoritative entitlement backed by verified subscription state before enforcing or advertising paid-only access.
2. Lesson reinforcement quizzes. The current lesson model has content slides and a practice deliverable, but no authored quiz/question contract, scoring, answer feedback or persisted attempt. Add these as a governed lesson-content capability rather than generating unsupported questions at runtime.
3. Next-lesson handoff still starts the next lesson through a server request after completion. The current optimistic change addresses slide-to-slide navigation; immediate lesson-to-lesson preloading is a separate follow-up and must preserve backend prerequisite enforcement.
4. Build panels require responsive browser acceptance, including all four navigation states, saved state after switching panels and the complete Opportunity workflow.
5. The latest full CI and Quality Gate runs must pass before this increment is verified.

The next implementation sequence is: establish verified paid entitlements and plan UX; complete the lesson quiz model and reinforcement journey; preload the next lesson without weakening server prerequisite checks; finish Build panel browser acceptance; then perform consolidated mobile, tablet and desktop review. Keep all implementation directly on `main` and update this blueprint after each verified increment.


### 32.62 Responsive acceptance alignment after Learn and Build simplification — 5 December 2026

The first responsive run after the UI refinement exposed stale browser assertions rather than a failure in the new navigation itself:

- The Learn acceptance journey expected the former catalogue heading level and the removed "Explore course" action. The current recommendation cards expose the course title as a compact third-level heading and use "Open course" for a course with no progress. The test now asserts the current accessible structure and opens the recommendation directly.
- The independent peer-review journey entered Build and immediately queried the Opportunities workspace. Build now defaults to My work and exposes Opportunities as a separate panel. The test now selects Opportunities explicitly before asserting and exercising the workspace.

The correction commits were made directly to `main`:
- `c7e5cac` — update peer-review journey for focused Build navigation.
- `13deb3f` — align learning journey with recommended course cards.

The first run on `aaaf8ce` had 73 passing tests and 6 failures across the desktop/tablet/mobile projects. TypeScript, unit, security, backend and production build checks passed; Quality Gate passed. The failures were the two stale UI assumptions above. Full CI and Quality Gate were triggered again on the latest head `13deb3f`; their results remain pending at the time of this entry.

This is not final browser sign-off. Keep the latest full Playwright run green before marking the refinement verified.


### 32.63 Paid workspace access boundary and merged public landing page — 6 December 2026

**Status: implementation committed directly to `main`; current CI verification pending.**

The paid-only access requirement now has both client presentation and trusted API enforcement.

**Entitlement contract**
- A member is paid only when `billing_entitlements/{uid}` contains an active record with `verificationStatus: VERIFIED`, a supported provider (`PAYSTACK` or `FLUTTERWAVE`), a non-empty plan ID and provider reference, and a future integer `expiresAtMs`.
- Missing, pending, malformed, expired, sandbox and unverifiable records fail closed.
- The Firestore browser rules explicitly deny all reads and writes to `billing_entitlements`. Entitlement state is server-only.
- `GET /v1/me/entitlement` exposes a minimal access projection to the authenticated client; it never exposes provider references.
- Challenge creation, question-set edits and challenge submission require the verified paid entitlement. Editorial Workspace routes require it as well. Unpaid accounts do not receive creator-owned drafts or private question sets from the creator queue/detail projections. Editorial review and publishing queues are also part of the paid-only Editorial Workspace; separate QUIZARE challenge governance remains role-governed outside that workspace.
- Only ADMIN claims bypass paid entitlement. REVIEWER and MODERATOR roles do not substitute for paid membership for Creator Studio or Editorial Workspace access.
- Creator Studio and Editorial Workspace show a paid-membership gate to ordinary unpaid accounts. The API remains authoritative if a client attempts to bypass the UI.

**Important billing limitation:** payments are still disabled in the current product footer. This increment does not activate Paystack or Flutterwave checkout, create subscriptions or fabricate paid memberships. An entitlement must be written by a future verified server-side billing integration; until then, ordinary accounts remain locked out of the paid-only workspaces. Do not manually trust a client-provided plan, profile field or Firebase custom claim as proof of payment.

**Landing page and featured challenge**
- The public homepage now explains the merged product: QUIZARE challenges connected to UPSHIFT Learn, Build and Coach.
- A four-part product section gives each capability a direct route from the landing page.
- The featured challenge eyebrow and registration/status pill typography have been reduced to 9px while preserving the labels, spacing and pill treatment requested in the supplied screenshot.

**Browser acceptance corrections**
- The peer-review journey now opens the Opportunities panel before checking the invitation inbox, matching the new Build panel navigation.
- The Learn journey now scopes the Open course action to the intended recommended course card, avoiding strict-mode ambiguity when multiple cards share the same action label.

Backend middleware tests cover valid, missing, expired, unverified and malformed entitlements, fail-closed store errors, and internal governance access. Emulator/browser fixtures now provision explicitly verified test-only entitlement records and clean them up. These are test fixtures only, not production subscriptions.

The current increment must still pass the latest backend suite, rules checks, Quality Gate and full desktop/tablet/mobile Playwright suite before being marked verified.


### 32.63 Paid-workspace authorization and browser acceptance repair — 6 December 2026

The CI failure on commit `38810f2` exposed an authorization-boundary issue and stale homepage assertions. The repair is implemented directly on `main`:

- Paid membership is required for challenge creation, Creator Studio question-set edits and submission, and editorial author workflows (my workspace, create course, revise, save draft, submit).
- Ownership checks now run before paid-entitlement checks on question-set edits and challenge submission. This preserves the correct `QUESTION_SET_EDIT_FORBIDDEN` and `SUBMISSION_FORBIDDEN` responses for non-owners instead of leaking a paid-plan error.
- Editorial governance remains role-based: independent reviewer queues, review decisions, publisher queues and publication actions are not globally blocked by the author subscription gate. Reviewer and publisher claims remain independently enforced.
- The Editorial Workspace UI in Learn already checks the authenticated `paidAccess` projection and shows a membership gate before mounting the author/review workspace. Creator Studio has the equivalent gate. The server remains authoritative.
- Added an emulator integration test proving that an authenticated but unpaid member receives `PAID_PLAN_REQUIRED` from challenge creation, editorial workspace listing and editorial draft creation.
- Test fixtures now seed explicit provider-verified entitlement records for paid creators and editorial authors, and remove those records during cleanup. Test fixtures do not create real subscriptions.
- Updated homepage browser assertions to the merged-platform headline (“Where professional knowledge becomes real-world progress.”). The verified-email registration journey now expects the paid-plan gate rather than treating every HTTP 403 as an email-verification failure.
- Responsive checks still exercise the 320px–1440px viewport range; they were not weakened or removed.

Relevant direct-to-main repair commits include:
- `cb64e31` — scope paid access to editorial author workspace routes.
- `19906ce` — check quiz ownership before paid edit entitlement.
- `ad4a2c0` — enforce paid plan after challenge submission ownership check.
- `22d242e` — cover unpaid direct API access to paid workspaces.
- `d1fbe11` — seed paid entitlement for editorial revision author fixtures.

The latest CI and Quality Gate runs are queued against the current `main` head. Do not declare release readiness until both pass, including all Playwright projects and backend authorization emulators.


**Clarification to the paid-only boundary:** the complete Editorial Workspace, including its author, reviewer, publisher and feedback-report surfaces, requires a verified paid entitlement. REVIEWER and ADMIN permissions still determine what a paid member may do inside that workspace; they do not independently grant workspace access. The separate QUIZARE challenge review/moderation workspaces remain governed by their existing role model.
