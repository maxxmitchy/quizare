- Course detail responses withhold lesson content while any prerequisite course lesson remains incomplete.
- The trusted LearningStore checks both the immediately preceding lesson and every lesson in prerequisite courses inside the Firestore transaction before starting, updating or completing a lesson. Client-side disabled controls are only a usability layer; the backend remains authoritative.
- Existing per-user progress records and lesson IDs are retained. The learning path version remains unchanged because no existing lesson identity or progress-record schema was invalidated.
- Unit and emulator tests cover catalogue size, stable references, prerequisite relationships, hidden locked content and server-side rejection of premature course access.

### Remaining Learning Library gates

This increment expands published content and navigation; it does not yet provide an editorial authoring/publishing console, content approval workflow, immutable lesson-version migration, localization, learner feedback/evaluation or adaptive recommendations. Those remain explicit follow-on requirements before treating the Learning Library as a fully governed content platform.

### Coordinated programme status

The six accepted workstreams remain in their original sequence. Competition-to-Advancement evidence and the private portfolio projection are implemented with CI-verified ownership boundaries. Build still requires secure object upload/download, lifecycle controls and independent review identity. Unified profile still requires granular sharing controls and export/deletion. Contextual Coach still requires real owner-authorized context, provenance, evaluation, consent/retention and approval-before-mutation. Community still requires discussions, moderation, reporting, peer feedback and collaboration workflows. No workstream is marked complete solely because its initial foundation exists.


### 32.41 — Independent artifact review domain foundation

A dedicated pure domain module now defines the independent-review contract separately from owner-authored self-review.

The model distinguishes invitation, acceptance, decline, submission, revocation and expiry. Assignment validation requires a different reviewer identity, explicit consent to limited artifact access, and an expiry no more than 30 days after creation. Reviewer submissions cannot set owner, reviewer, artifact or provenance system fields. The transition function restricts invitation responses and submissions to the assigned reviewer, while allowing the artifact owner to revoke an outstanding invitation.

This is a domain foundation only; it does **not** yet enable peer review in the application. The trusted API must still persist assignments, derive actor identity from authentication, enforce owner/reviewer authorization on every read and write, expose only the consented artifact version, prevent self-review from being upgraded to independent verification, and integrate assignment/review records into export and deletion. No public artifact access is introduced.

Focused domain tests cover consent, reviewer separation, bounded expiry, system-field rejection, actor authorization, revocation and late actions. The focused test file is now registered in the backend npm test script. The domain foundation and its documentation are committed directly to main; this remains an incomplete Build capability, not a completed peer-review feature.