# UPSHIFT Pharmacy Pilot — Discovery and Manual Delivery Playbook

**Document ID:** UPSHIFT-PILOT-001  
**Status:** Working execution playbook under accepted DEC-003 and DEC-004  
**Version:** 1.1.0  
**Prepared:** 1 December 2026  
**Implementation home:** \`maxxmitchy/quizare\`  
**Related source of truth:** [UPSHIFT Integration Blueprint](./UPSHIFT_INTEGRATION_BLUEPRINT.md)

> **Purpose:** Validate the first pharmacy service hypothesis and the opportunity-to-evidence product journey before building pharmacy-specific application features. This is a discovery and manual-delivery guide, not a regulatory compliance checklist, an inventory-management system, a legal contract or a professional certification instrument.

---

## 1. Pilot hypothesis and learning objectives

### 1.1 Service hypothesis

**Pharmacy Stock Reliability & Expiry-Control Sprint**

An experienced community pharmacist or pharmacy-operations professional helps an independent community pharmacy understand its stock-record reliability, selected inventory movement, expiry exposure and replenishment/exception routines. The provider produces an evidence-qualified diagnostic, practical improvement recommendations and a prioritised action plan.

The service is a hypothesis to test. It does not promise reduced expiry losses, fewer stockouts, improved profit or regulatory compliance.

### 1.2 Three distinct parties

| Role | What they do | What they are not |
|---|---|---|
| UPSHIFT user / provider | Uses UPSHIFT to develop, test and potentially deliver a professional service | Not automatically the pharmacy buyer |
| Service buyer | Independent pharmacy owner, superintendent pharmacist or authorised operations lead | Does not need an UPSHIFT account for the first test |
| UPSHIFT payer | Professional, employer, institution or other organisation that pays for platform access | Not necessarily the pharmacy buyer; platform revenue is not the provider's service revenue |

Keep provider service fees, client pharmacy spend and UPSHIFT revenue in separate records and metrics.

### 1.3 What must be learned

1. Is stock reliability / expiry exposure a recurring problem that pharmacy decision-makers consider important enough to act on?
2. Which subproblem is most urgent: expiry exposure, poor stock records, replenishment discipline, availability/stockouts or a combination?
3. Can a pharmacy provide sufficiently reliable, consented operational data without patient-identifiable information?
4. Can a qualified provider deliver useful, defensible outputs within a repeatable scope and reasonable effort?
5. Will at least two buyers make a real payment commitment for a pilot?
6. Can the professional complete the UPSHIFT opportunity-to-evidence journey with meaningfully less friction or better work quality than their current approach?

A positive reaction, compliment, survey score or hypothetical "I would pay" is not proof of willingness to pay.

---

## 2. Regulatory and professional boundaries

The following are product/service design constraints derived from regulator-published material. They are not a substitute for a current professional/legal review before a commercial launch.

### 2.1 NAFDAC Good Storage and Distribution Practices

The current NAFDAC Good Storage and Distribution Practices Guidelines for Pharmaceutical Products (Doc. Ref. PMS-GDL-019-01) state an effective date of 26 November 2024 and a review date of 25 November 2029. The guidance applies to distribution activities across the supply chain, including pharmacy retailers.

Relevant operational points include:
- Computerised systems used in pharmaceutical distribution operations, including inventory management, should be appropriately validated or verified for accuracy, consistency and reproducibility before use.
- System descriptions, security controls, authorised data entry/amendment, backups and recovery procedures are addressed in the guidance.
- FEFO should be used, with exceptions controlled and documented.
- Near-expiry products should be withdrawn from saleable/useable stock physically or through equivalent electronic segregation.
- Periodic reconciliation should compare actual and recorded stock; irregularities should be investigated and documented.
- Disposal of expired, damaged or counterfeit pharmaceutical products is subject to Agency notification and the applicable requirements.

**Design implication:** the Sprint's workbook/report is an analytical snapshot, not a live inventory system and not a validated computerized inventory system. It must not become the pharmacy's operational source of record or direct staff to release, quarantine, withdraw, return or dispose of any medicine. The pharmacy's authorised personnel remain responsible for operational decisions.

### 2.2 Expired and unwholesome products

NAFDAC's Guidelines for Handling and Disposal of Unwholesome Medicines and Other NAFDAC-Regulated Products (Doc. Ref. I&E-GDL-001-02; effective 26 November 2024) address inventorying, categorising, identifying, segregating and safely holding unwholesome products pending the applicable disposal process. They also describe Agency involvement and verification in the disposal process.

**Design implication:** the provider must not take custody of expired/unwholesome products, arrange their destruction, remove them from premises, decide the disposal route, or claim to have completed a regulatory disposal process. The service may identify a data-recorded exception for the superintendent pharmacist to examine through the pharmacy's own approved process. It does not change stock status or determine the product's disposition.

### 2.3 PCN premises inspection and records

The PCN's posted January 2025 Guidelines for Location, Structure and Inspection of Pharmaceutical Premises include proper records of purchases and sales among premises requirements and address records for controlled substances/poisons. The PCN identifies itself as the regulator for pharmacy practice and premises licensing.

**Design implication:** this Sprint is not a PCN inspection, inspection preparation certificate, licensing service, premises approval, audit opinion or substitute for the superintendent pharmacist's duties. It must not imply PCN or NAFDAC endorsement.

### 2.4 Data protection

The Nigeria Data Protection Act 2023 requires personal data to be processed fairly, lawfully and transparently; for specified legitimate purposes; limited to what is necessary; retained no longer than necessary; and appropriately secured. It identifies health status as sensitive personal data.

**Design implication:** patient-level data is not needed for the initial diagnostic. Do not request it. Use SKU-level and batch-level operational data only where justified, and remove or pseudonymise personal identifiers before transfer. Commercially sensitive pharmacy information must also be treated as confidential even when it is not personal data.

### 2.5 Out-of-scope product categories for the first diagnostic

For the initial manual pilot, do not make expiry-disposition or handling recommendations for controlled medicines, poisons, antineoplastic/cytotoxic medicines, antibiotics or other hazardous categories. Keep those outside the initial analysis dataset. If the pharmacy wants any such categories considered later, first obtain a separately scoped review by an appropriately competent and authorised professional against the applicable requirements.

### 2.6 Explicit exclusions

The service provider must not:
- Make clinical, prescribing, dispensing, substitution or patient-specific treatment decisions.
- Source, buy, sell, distribute, promote or transfer medicines.
- Determine whether a particular product is fit for sale/use or whether it must be destroyed.
- Handle, store, remove, transport or take custody of pharmaceutical products.
- Make a disposal application, notify NAFDAC or represent that a regulatory process has been completed on the client's behalf.
- Conduct a PCN/NAFDAC inspection or issue a compliance certificate.
- Change the pharmacy's official inventory, purchasing, dispensing, accounting or patient-management records.
- Guarantee reductions in expiry losses, stockouts, working capital or operating costs.
- Upload patient names, identifiers, prescriptions, diagnoses, patient medication profiles or patient-level transaction histories into UPSHIFT or an AI service.

---

## 3. Buyer discovery instrument

**Target:** 8–12 independent community pharmacy owners, superintendent pharmacists or authorised operations leads.

**Interview length:** approximately 30–45 minutes as a planning assumption. Adapt based on respondent availability.

**Method:** one-to-one conversations, initially through warm introductions and professional referrals. Do not mass-message prospects or lead with an elaborate sales pitch.

### 3.1 Opening script

"Thank you for speaking with me. I'm trying to understand how independent pharmacies currently manage stock records, product availability and expiry exposure. I'm not here to inspect the pharmacy or sell an inventory system. I want to learn how the work is actually done, what problems have occurred recently and what you have already tried. I will not need patient information. You can skip any question or stop at any point. May I take notes on your answers?"

Record permission to take notes separately from permission to receive or examine any operational data. A discovery interview is not consent to collect pharmacy records.

### 3.2 Interview questions

#### A. Establish the context
1. What is your role in the pharmacy, and which operating decisions do you personally control?
2. Is this a single outlet or part of a group? What type of operation is it?
3. Approximately how many distinct product/SKU lines do you actively manage? A range is sufficient.
4. What systems or tools do you currently use for sales, purchases and stock records?

#### B. Ask about recent events, not general opinions
5. Tell me about the most recent time a product expired or became unusable before it sold.
6. When did that happen, what product category was involved, and how did you discover it?
7. How did the pharmacy record and handle the event? What did it cost in money, staff time or disruption, if you know?
8. Tell me about the most recent stockout or product-availability problem that mattered to the business.
9. Was the product unavailable because it was not ordered, the order was delayed, the recorded stock was wrong, the supplier could not supply it, or something else?
10. How often have similar events happened in the last 6–12 months? What records support that estimate?
11. Which problem is currently more important to you: expiry exposure, stock accuracy, stockouts, excess/slow-moving stock, replenishment or something else? Why?

#### C. Understand the actual workflow
12. How do you decide what to reorder and how much to order?
13. Who reviews stock movement, and how often?
14. How are batch numbers and expiry dates captured and checked?
15. How do staff identify the earliest-expiring stock and apply FEFO in practice?
16. What happens when a product is approaching expiry, damaged, returned, recalled or otherwise questionable?
17. How are physical stock counts compared with system/book balances?
18. What happens when the physical count and recorded quantity disagree?
19. How are supplier lead times, minimum order quantities and delayed deliveries considered?
20. Which tasks depend on one particular staff member remembering to do them?

#### D. Test data availability without requesting patient information
21. Can your current system export stock-on-hand by SKU?
22. Can it export purchase/receipt history and sales/issues by SKU over a defined period?
23. Are batch and expiry records available at batch level, or only for some products?
24. Are supplier lead times and stockout events recorded?
25. How often do staff find that the system record is different from the physical stock?
26. Who would authorise a limited, anonymised export for a diagnostic?
27. What information would you not be comfortable sharing?

Do not ask the respondent to send data during the interview. First document the minimum required fields, consent, transfer method, purpose, access and deletion arrangements.

#### E. Understand current alternatives and buying behaviour
28. What have you already tried to solve these problems?
29. Have you paid for software, stock-count assistance, inventory reviews or external professional support? What did you pay for and what happened?
30. What was the last operational improvement you paid someone outside the pharmacy to help with?
31. Who would approve a short external advisory engagement?
32. What would you need to see before trusting an external provider with operational records?
33. What would make a stock diagnostic useful enough to act on?
34. What would make it a waste of money or time?

#### F. Explore a real purchase path
Only after the problem and current process are understood, describe the proposed diagnostic in neutral terms.

35. Which of the proposed outputs would be useful, and which would not?
36. What would a useful diagnostic need to contain for you to act on it?
37. What concerns would prevent you from sharing the minimum data required?
38. Who would need to be involved in approving and implementing recommendations?
39. Would you consider a paid, narrowly scoped pilot after reviewing its exact deliverables, data requirements, exclusions and price? What would you need to decide?
40. What is the next concrete step you would take if you wanted to assess this properly?

Do not negotiate or invent a price during exploratory discovery. Record current spending, buyer approval process and what evidence is required. Any actual offer of a paid pilot must have an approved scope, price and agreement.

### 3.3 Interview record

Complete one record per respondent:

| Field | Record |
|---|---|
| Respondent code | Non-identifying code |
| Date / interview channel | |
| Respondent role | Owner / Superintendent Pharmacist / Operations Lead / Other |
| Pharmacy type and outlet count | |
| Approximate SKU count | Range only if preferred |
| Current tools | |
| Most recent expiry event | Event, date range and evidence source |
| Most recent stockout event | Event, date range and evidence source |
| Estimated consequence | Respondent estimate; mark as unverified |
| Current stock-review routine | |
| Batch/expiry record quality | Complete / Partial / Absent / Unknown |
| Physical reconciliation routine | |
| Current alternatives / spend | |
| Decision authority | |
| Data availability | |
| Main objections | |
| Stated next action | |
| Actual paid commitment | No / Yes, with evidence |
| Researcher confidence | High / Medium / Low, with rationale |

Do not convert estimates into measured business losses. Preserve the respondent's wording and distinguish fact, estimate and interpretation.

---

## 4. Service-provider discovery instrument

**Target:** 5–8 experienced pharmacists or pharmacy-operations professionals who may credibly deliver the service.

### 4.1 Opening

"I'm evaluating a narrowly scoped stock-reliability and expiry-risk diagnostic for independent community pharmacies. I want to understand whether the analysis is practical, what data it requires, how long delivery would take and which professional boundaries matter. This is not a request to certify pharmacies or take responsibility for their inventory decisions."

### 4.2 Questions
1. Describe your practical experience with community-pharmacy stock management and operations.
2. Which inventory and purchasing records have you personally worked with?
3. Have you performed SKU movement, ABC/FSN, stockout, batch/expiry or stock-reconciliation analysis? Describe an actual example without disclosing confidential client details.
4. What fields do you need to produce a defensible movement and expiry-exposure report?
5. What data-quality issues most often make the analysis unreliable?
6. How would you distinguish a stockout caused by demand from one caused by poor data, delayed supply or purchasing policy?
7. How would you calculate or explain an expiry-exposure estimate without pretending the data is more accurate than it is?
8. How would you account for supplier lead time, minimum order quantities and demand variability?
9. Which product categories would you exclude or refer to a separately authorised expert?
10. What would be included in a useful diagnostic report and 30-day action plan?
11. How much provider time would the data cleaning, analysis, review and client explanation require?
12. What tools would you use, and how would you protect client data?
13. What quality-review process would you accept before sending a report?
14. What parts of the work would you refuse to perform?
15. Would you deliver a paid pilot under a fixed written scope? What conditions would you require?

### 4.3 Provider assessment

Assess evidence, not professional title alone:

| Capability | Evidence sought | Assessment |
|---|---|---|
| Community pharmacy operations | Specific relevant work examples | Strong / Adequate / Weak |
| Inventory data interpretation | Can explain source fields, limitations and reconciliation | Strong / Adequate / Weak |
| Expiry/batch understanding | Can distinguish batch-level evidence from SKU-level approximations | Strong / Adequate / Weak |
| Replenishment analysis | Can state assumptions around demand and supplier lead time | Strong / Adequate / Weak |
| Report quality | Can produce clear, actionable, caveated recommendations | Strong / Adequate / Weak |
| Confidentiality and data handling | Can follow written access, transfer and deletion procedures | Strong / Adequate / Weak |
| Scope discipline | Does not overclaim regulatory/clinical authority | Strong / Adequate / Weak |
| Delivery economics | Estimates time and cost transparently | Strong / Adequate / Weak |

A provider with weak evidence on professional boundaries or data confidentiality should not be selected for the pilot even if their analytical skills are strong.

---

## 5. Minimum data specification

Request only the fields needed for the agreed diagnostic. The pharmacy should retain its official source records. The consultant receives a limited export for a defined purpose and period.

### 5.1 Required data domains

| Dataset | Minimum useful fields | Why it is needed |
|---|---|---|
| SKU/product master | Pseudonymous item code, product description, strength, dosage form, pack size/unit | Match records and interpret units |
| Stock snapshot | Item code, stock quantity, unit, snapshot date | Establish recorded stock position |
| Movement history | Item code, period/date, receipts quantity, issues/sales quantity, adjustments where available | Analyse demand and recorded movement |
| Batch/expiry | Pseudonymous batch reference, item code, expiry date, quantity, snapshot date | Analyse expiry exposure where records are reliable |
| Purchasing | Item code, order date, receipt date, quantity, purchase unit/cost if authorised | Examine ordering patterns and lead time |
| Supplier lead time | Pseudonymous supplier code, order/receipt dates or observed lead-time summary | Test replenishment assumptions |
| Stockout/availability log | Item code, dates or periods unavailable, recorded reason if available | Analyse stockout patterns where documented |
| Physical count sample | Item code, recorded quantity, observed count, count date | Check record reliability on an agreed sample |

The exact data period is selected after discovery. Prefer a period that can reveal relevant movement and seasonality, if records are available. Do not reject a pharmacy merely because it lacks an ideal export; instead, document the limitation and narrow the conclusions.

### 5.2 Never request for this first pilot

- Patient name, phone number, address, identifier or date of birth.
- Prescription records, diagnosis, medication profile or individual treatment history.
- Patient-level basket or transaction records.
- Staff personal identifiers where a role code is sufficient.
- Supplier personal contact details where a supplier code is sufficient.
- Bank details, payment credentials or unrelated financial records.
- Controlled medicine, poison, antineoplastic/cytotoxic, antibiotic or other hazardous-category batch/expiry detail for the initial analysis.

If a file contains patient or staff identifiers unexpectedly, stop processing, restrict access, notify the data owner and arrange secure removal/re-export before analysis. Do not upload it to an AI provider.

### 5.3 Data-quality gate

Do not begin numerical analysis until the provider has recorded:
- Source system and export date.
- The period covered by each dataset.
- Whether the same item code maps consistently across files.
- Whether quantities use consistent units and pack sizes.
- Missing, duplicated or impossible dates.
- Whether negative quantities and adjustments have defined meanings.
- Whether batch and expiry information is present at the correct granularity.
- Whether stock snapshots reconcile to the movement history.
- Whether physical counts are available to test recorded stock reliability.
- Any excluded categories or records.

Assign each output a confidence classification:
- **High:** source coverage and matching are adequate for the stated calculation.
- **Moderate:** useful pattern is visible, but material gaps or assumptions remain.
- **Low / Not assessable:** the data cannot support a reliable conclusion.

The classification must be accompanied by the reason. It is not a regulatory grade or certification score.

---

## 6. Manual diagnostic delivery method

### Step 0 — Scope and permissions
- Agree the buyer, problem, objective, deliverables, exclusions, provider and fee in writing.
- Identify the pharmacy owner and superintendent pharmacist contacts responsible for approving the work.
- Agree the exact data fields, purpose, transfer method, access list, retention/deletion date and permitted use.
- Confirm that data contain no patient-identifiable health information.
- Agree that the analysis does not modify the pharmacy's records or determine medicine disposition.

### Step 1 — Data intake and mapping
- Receive only the approved exports.
- Preserve original files in restricted storage.
- Create working copies with unnecessary identifiers removed or pseudonymised.
- Map product codes and units across files.
- Record a data dictionary and unresolved mapping issues.

### Step 2 — Data reliability review
- Assess completeness, date coverage, duplicates, unit consistency and stock reconciliation.
- Identify whether batch/expiry data are reliable enough for batch-level exposure.
- Identify whether movement history supports demand and stockout analysis.
- Mark unavailable measures as "not assessable"; do not substitute estimates without labelling them.

### Step 3 — Analysis, where data supports it
Potential analyses, only where the supplied records support them, include:
- Stock movement profile by SKU over the agreed observation period.
- Concentration of recorded stock value, if authorised cost data are reliable.
- Fast/slow/non-moving classifications with the observation window and method stated.
- Batch-level expiry exposure, with client-approved reporting windows and record-quality caveats.
- Reconciliation exceptions from a sample of physical counts.
- Stockout/availability patterns when events are recorded with sufficient coverage.
- Replenishment review using observed movement and recorded lead-time assumptions.

ABC, FSN, average demand, safety stock or reorder calculations are analytical methods, not automatic recommendations. Select a method only when data and the provider's competence support it. Show formulas, assumptions and sensitivity to missing information.

### Step 4 — Findings and management review
The report should contain:
1. Purpose, scope and observation period.
2. Data received and data excluded.
3. Data-quality summary and limitations.
4. Findings ranked by operational significance.
5. Supporting calculations and assumptions.
6. Questions requiring the superintendent pharmacist or owner to decide.
7. Improvement options with trade-offs.
8. A prioritised 30-day action plan.
9. Measures to review at follow-up.
10. Clear statement that this is advisory analysis, not an inspection or certification.


### 6.2 Non-operational output rule

The diagnostic workbook/report is an analysis snapshot generated from a controlled, agreed export. It must never:
- Become the pharmacy's operational inventory or stock-control system.
- Replace or write into the pharmacy's official inventory/POS/purchasing/dispensing records.
- Automatically segregate, quarantine, withdraw, return, write off or dispose of a product.
- Generate live reorder settings, purchase orders or stock status changes.
- Be described as a validated computerised inventory/distribution system.

All operational changes and product-disposition decisions remain with the pharmacy's authorised personnel under its own procedures and the applicable regulatory process. If the pharmacy requests an operational inventory system or a validated computerised workflow, that is outside this engagement and requires a separate product, validation and regulatory review.

### Step 5 — Client explanation and follow-up
- Walk the owner and superintendent pharmacist through the findings.
- Correct data or interpretation errors transparently.
- Record which recommendations the client accepts, rejects or defers.
- Do not claim an outcome when only a recommendation has been delivered.
- At a later agreed date, record actual adoption and observed changes separately from provider estimates.

### 6.1 Recommended analysis-report sections

| Section | Example measures | Confidence rule |
|---|---|---|
| Data reliability | Coverage by SKU, batch/expiry completeness, reconciliation sample | Show denominator and source |
| Stock movement | Units issued/sold per SKU and period, movement classification | State time window and source |
| Stock value | Recorded inventory value by SKU/category | Only when costs and units reconcile |
| Expiry exposure | Quantity/value by client-agreed time-to-expiry windows | Batch/expiry records must be reliable |
| Availability | Recorded stockout events and duration | Only where events are documented |
| Replenishment | Order/receipt intervals and suggested review questions | Lead-time and demand assumptions disclosed |
| Operating routine | FEFO review, cycle count, exception escalation documentation | Record observed practice; do not certify compliance |

Do not choose expiry warning windows, stock thresholds or reorder quantities merely because they are common defaults. Agree them with the client and provider based on product, source data, shelf life, lead time, actual operating constraints and professional judgement.

---

## 7. Proposed client-facing offer structure

This is the working service structure for validation. It is not final public copy, a price list or an offer to accept clients without appropriate review.

### Pharmacy Stock Reliability & Expiry-Control Sprint

**For:** independent community pharmacies that want a clearer view of selected stock records, expiry exposure and replenishment routines.

**Purpose:** produce a reliable baseline and practical improvement plan using the pharmacy's own consented operational data.

**Proposed deliverables:**
1. Data-readiness and record-quality review.
2. Selected SKU movement and stock-profile report.
3. Batch-level expiry-exposure review only where records are reliable.
4. Availability/stockout review only where documented data support it.
5. Replenishment-process review with explicit demand and lead-time assumptions.
6. Advisory observations on documented FEFO, cycle-count and exception-escalation routines for the pharmacy's authorised team to assess under its own procedures.
7. An analysis-only workbook/report snapshot and prioritised 30-day action plan; not a live stock-control tool or official inventory record.
8. Findings and recommendations review session.

**Client responsibilities:** identify an authorised contact; approve data access; supply records that are accurate to the best of their knowledge; explain existing procedures; review findings; make and implement operational decisions through their own authorised staff.

**Exclusions:** software implementation; replacement of the pharmacy's inventory/POS/accounting records; medicine procurement or distribution; medicine handling or disposal; regulatory inspection/certification; clinical decisions; patient-level data processing; guaranteed business results.

**Pricing:** not set. Obtain actual buyer discovery and delivery-effort evidence first.

**Duration:** not set. Measure the manual pilot end-to-end before fixing a delivery promise.

---

## 8. Pilot scorecard and evidence thresholds

### 8.1 Buyer-problem scorecard

Score each dimension from 0 to 3. A score is a structured research aid, not a statistical validation.

| Dimension | 0 | 1 | 2 | 3 |
|---|---|---|---|---|
| Recent occurrence | No example | Old or vague example | Recent example | Multiple recent, specific examples |
| Consequence | No consequence | Minor/inferred | Material but estimated | Material and supported by records |
| Frequency | Rare/unknown | Occasional | Repeated | Frequent and recurring |
| Existing workaround | None/unknown | Informal | Consistent but costly | Current solution visibly inadequate |
| Decision authority | No access | Influencer only | Can recommend | Can approve or directly control purchase |
| Data readiness | No records | Fragments only | Partial usable export | Reliable exports and sample reconciliation |
| Buying behaviour | No action | Verbal interest | Requests scope/price | Paid pilot or documented purchase commitment |

Keep the individual dimension scores and narrative evidence. Do not hide a weak purchase signal inside a high aggregate score.

### 8.2 Provider readiness gate

A provider is eligible for pilot delivery only when:
- Relevant experience is supported by actual examples.
- They can explain the data and methods used.
- They can identify limitations and refuse unsupported conclusions.
- They understand the pharmacy/regulatory boundaries.
- They accept confidentiality and data-minimisation controls.
- They can deliver and explain the agreed outputs.
- Their expected effort and cost are documented.

### 8.3 Proceed / revise / stop rules

**Proceed to a controlled paid pilot** only when:
- There are recurring buyer problems with credible operational or financial consequence.
- At least one reliable enough data path exists for the intended analysis.
- A competent provider can deliver the work safely and repeatably.
- At least two buyers make genuine paid pilot commitments or equivalent non-symbolic commitments to pay.
- No unresolved professional, privacy or regulatory issue blocks the service.

**Revise the service** when the problem is real but data, scope, buyer segment or delivery method must change.

**Stop the pharmacy service hypothesis** when the problem is not important enough, records cannot support defensible findings, the service would overlap impermissibly with regulated/authorised duties, or buyers consistently will not pay after a credible test.

A stop decision for the pharmacy service does not invalidate the wider UPSHIFT opportunity-to-evidence product. Reassess another vertical only through a new joint decision.

---

## 9. Market-test evidence and outcome classification

Record evidence against the exact version of the offer tested.

| Signal | What it means | What it does not mean |
|---|---|---|
| Problem acknowledged | Buyer recognises the problem | Willingness to pay |
| Interest | Buyer wants to learn more | Purchase intent |
| Request for proposal | Buyer asks for a scoped offer | Accepted proposal |
| Proposal accepted | Buyer agrees to the stated scope/terms | Payment received unless paid |
| Paid pilot | Payment/commitment is evidenced | Guaranteed repeat business |
| Implemented recommendation | Client confirms an operational change | Measured impact unless evaluated |
| Measured improvement | Before/after measure with documented method and limits | Causal proof unless design supports causality |

For every entry record date, offer version, interaction type, signal, summary, objections, requested changes, provenance and next action. Buyer feedback recorded by the provider in UPSHIFT is self-reported by default.

A revenue result should not be counted as verified solely because a user types an amount into a form.

---

## 10. First pilot execution checklist

### Discovery preparation
- [ ] Finalise interview invitation and note-taking consent.
- [ ] Recruit buyer and provider respondents.
- [ ] Use respondent codes; avoid unnecessary personal data.
- [ ] Prepare a consistent interview note template.
- [ ] Avoid pitching before understanding actual recent events.

### Service-method preparation
- [ ] Prepare a synthetic example dataset, clearly labelled as synthetic.
- [ ] Prepare data dictionary and data-quality checklist.
- [ ] Prepare calculation workbook and report outline.
- [ ] Prepare a review rubric for analytical quality and unsupported claims.
- [ ] Prepare written service scope, confidentiality and data-handling terms for appropriate review.

### Manual pilot
- [ ] Obtain a real buyer's written approval and service agreement.
- [ ] Obtain specific data-use permission and complete the minimum-data review.
- [ ] Confirm no patient-identifiable or excluded-category data are included.
- [ ] Record original source, export date and scope of data.
- [ ] Complete the diagnostic and independent quality review.
- [ ] Present the report to the owner and superintendent pharmacist.
- [ ] Record which actions the client actually adopts.
- [ ] Record provider hours, rework, tool cost and delivery burden.
- [ ] Ask for a paid repeat/second pilot decision; record actual behaviour.

### UPSHIFT product observations
- [ ] Where did the professional struggle to identify credible capability?
- [ ] Which buyer/problem research was genuinely useful?
- [ ] Which offer fields were difficult to define?
- [ ] Which sample deliverable helped the buyer understand the value?
- [ ] Which review findings changed the offer materially?
- [ ] What market feedback did the user need to record?
- [ ] Which tasks benefited from AI and which needed competent human judgement?
- [ ] What should become reusable product capability, and what should remain professional service delivery?

---

## 11. Official reference set

1. **NAFDAC — Good Storage and Distribution Practices Guidelines for Pharmaceutical Products**, Doc. Ref. PMS-GDL-019-01, effective 26 November 2024, review date 25 November 2029.  
   https://www.nafdac.gov.ng/wp-content/uploads/Files/Resources/Guidelines/PMS_Guidelines_2024/NAFDAC-Good-Storage-and-Distribution-Practice-Guidelines-For-Pharmaceutical-Products-1.pdf

2. **NAFDAC — Guidelines for Handling and Disposal of Unwholesome Medicines and Other NAFDAC-Regulated Products**, Doc. Ref. I&E-GDL-001-02, effective 26 November 2024.  
   https://www.nafdac.gov.ng/wp-content/uploads/Files/Resources/Guidelines/INVESTIGATION_ENFORCEMENT_GUIDELINES/Guidelines-for-Handling-and-Disposal-of-Unwholesome-Medicines-and-Other-NAFDAC-Regulated-Products.pdf

3. **Pharmacy Council of Nigeria — Guidelines for Location, Structure and Inspection of Pharmaceutical Premises**, Document Ref. PCN/GDL/QMS/317-01, effective 3 January 2025.  
   https://pcn.gov.ng/wp-content/uploads/2025/05/Guidelines-for-Inspection-of-Pharmaceutical-Premises-January-2025.pdf

4. **Pharmacy Council of Nigeria — Pharmacy Practice Department** (standards, guidance, practice publications and inspection/supervision functions).  
   https://pcn.gov.ng/about-pharmacy-council-nigeria/department-units/pharmacy-practice-department/

5. **Nigeria Data Protection Act 2023**, official gazette copy hosted by the Nigeria Data Protection Commission.  
   https://ndpc.gov.ng/wp-content/uploads/2024/03/Nigeria_Data_Protection_Act_2023.pdf

6. **Pharmacy Council of Nigeria — PCN Laws and Regulations**.  
   https://pcn.gov.ng/about-pharmacy-council-nigeria/pcn-laws/

Regulatory materials must be rechecked before a commercial launch or any material change in scope. This playbook does not provide legal advice, regulatory certification or a substitute for consultation with the relevant regulator or appropriately qualified adviser.
