# Business function audit

11 December 2026 (WIB). Source baseline `b330b8a`. Production behavior and production data were outside this audit. This is the local engineering evidence log.

| Package | Domain and initial finding | Acceptance | State |
| --- | --- | --- | --- |
| CX-01 | Scanner invokes the write path when staff select **Check status**. | A selected-event read checks current permission and rate limit, changes no registration/pass/attendance, and gates explicit retry. | Validated locally in `5047122` |
| CX-02 | Walk-in registration and attendance use separate transactions. | Enforce window, authority, capacity and uniqueness, and account for a partial or unconfirmed result without automatic replay or cancellation. | Validated locally in `5047122` |
| CX-03 | Existing CI covers quality and synthetic browser workflows. Compare its lifecycle coverage with the requested membership, events, scanner, CMS and notification cases. | Close confirmed gaps with scoped tests and run the required local gates. | Validated locally in `5047122` |
| CX-04 | The scanner currently uses `events.manage`. An Event Crew design is in the repository. | Scope the role to selected-run check-in; show only operational fields and deny unrelated administration on the server. | Implemented locally; see the [Event Crew handover](../handover/2026-12-11-event-crew.md) |
| CX-05 | The account lifecycle and member administration already exist. Provider-only evidence depends on a supported source; see issue #35. | Bounded masked triage and instructions for recovery, with evidence availability shown. | Pending Wave 1 |
| CX-06 | Security design and security audit sources exist. At this baseline provisioning is also a disposable-domain enforcement point. | Super-admin-only, bounded, masked and read-only security review with clear evidence provenance. | Pending Wave 1 |
| CX-07 | The outbox and notification administration are existing work. | Confirm delivery states, retry safety and operator visibility. Document future webhook handling if needed. | Pending Wave 2 |
| CX-08 | Registration and attendance are distinct persisted records. | Define bounded, scoped, masked reporting using explicit status and count semantics. | Pending Wave 2 |
| CX-09 | Admin CMS already has draft and publication workflows. | Improve demonstrated workflow gaps while retaining permission, data and revision checks. | Pending Wave 2 |
| CX-10 | Public/member layouts, resilience, accessibility and SEO work are already on main. | Verify high-value public and member journeys before changing them and capture visual evidence for UI changes. | Pending Wave 2 |

## Wave 1 lifecycle evidence

| Domain | Evidence |
| --- | --- |
| Membership | `auth-account-lifecycle`, `disposable-signup`, `email-verification`, `member-card`, `member-profile` and `data-rights` cover signup, activation, recovery boundaries, stable identity, profile, suspension, deactivation, personal export and deletion requests. The signed-in P0b and lifecycle specs cover verification and onboarding with a fake provider. |
| Events | `event-domain` and `event-registration` cover lifecycle transitions, registration close, event cancellation, capacity, waitlists, cancellation, concurrent booking and time comparisons. The signed-in lifecycle exercises CMS creation and publication and the attendee journey. |
| Check-in | `event-check-in`, `check-in-identity` and `frontend-scanner` cover exact matching, status without business writes, authorization, quota, lost replies and recovery, capacity and attendance uniqueness. The signed-in lifecycle verifies a separate read and operator retry after an uncertain check-in. |
| CMS | `stories-editorial`, `event-domain`, `cms-media-isolation` and `media-upload` cover draft and publication changes, stale conflicts, upload failure, protected modules, private media and immutable revisions. |
| Notifications | `email-verification`, `notification-service` and `notification-job` cover verification, expired links, welcome, confirmation, waitlist and cancellation, failures, retryable and deferred work, and duplicate prevention. Provider acceptance is simulated. |

The full run passed 1,371 unit, 33 public browser and 60 signed-in browser tests. The [handover](../handover/2026-12-11-wave-1-business-integrity.md) records the exact commit, gates and validation limits.

Owner policy remains open on waitlist promotion, walk-in priority, staff roles, after-event corrections, capacity exceptions, eligibility, retention, automatic suspension, analytics and expenditures. An open policy question affects only work that depends on it.
