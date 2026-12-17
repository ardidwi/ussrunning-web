# USS Running | UX audit - 17 December 2026 (WIB)

Status: source-level audit and prioritized polish backlog; rendered acceptance pending. Base inspected: 11b5465375b710f63acec061472ccb81a90d4810 (Add to Calendar; main CI passed run 50017681661). Branch base: 11b5465375b710f63acec061472ccb81a90d4810.

## Evidence and limits
Public URLs could not be opened by the available web access. No authenticated browser or approved synthetic fixture renderer is available in this session. No old preview URLs, production sign-in, real member data, database calls or live mutations. All 1440/390 observations below are static CSS/JSX findings or explicit viewport risks to verify, NOT measured screenshots. Check actual deployed SHA and fresh synthetic screenshots before reviewer merges. H/M/L = high/medium/low priority; H includes usability risk, not a confirmed production incident. No blanket WCAG conformance claim.

## Shared acceptance for every row
At 1440x900 and 390x844: body measure 45-75ch where space allows, body 16px mobile/17px desktop, 13px caption floor, heading hierarchy and font weights consistent with DESIGN.md, readable line-height, no clipped long labels; 4.5:1 normal text contrast (measure actual composited backgrounds), visible keyboard focus, 44px project touch target, input labels and textual states, tabular numeric columns, no horizontal document overflow. Check primary action, empty/loading/error/success where applicable (static editorial pages have no mutation success state). Distinguish true zero from unavailable. EN terminology: USS ID, Member Card, RSVP, Confirmed, My Races, Control Room; preserve existing locale and legal text. ID copy proposals require language review, not an unplanned localization project. Respect reduced motion and existing approved brand. No changes to race/HER/scanner or security logic.

## Findings and viewport review matrix
| ID / route | Severity | Source evidence (file / selector or literal) | 1440 review / proposed fix | 390 review / proposed fix |
|---|---|---|---|---|
| F01 foundation | M | components/ui/ui.css :root already defines 13/14/16-17px, 52px controls, 4px spacing; app/globals.css body lacks explicit line-height | Preserve approved scale; add reusable measure/leading tokens with scoped consumers only | Keep form input 16px; no global inherited changes that leak into Race/HER |
| P01 / | M | app/page.tsx next_runs, partners empty copy; features/public-site/public-site.css .event-date-block | Large date tile plus optional cover may compete; keep hero animation, review card hierarchy and shorten CMS-language empty text | Verify hero/ticker motion, no clipped titles, navigation and CTA visibility; no motion rewrite |
| P02 /about | M | components/layout/public-shell.css .page-black .about-story-copy p and .about-hero-copy p | Cap editorial prose by measure, preserve historical figures | Wrap timeline and long headlines; confirm no orphaned words |
| P03 /runs | M | app/runs/page.tsx "No public USS events are available right now", "First event page"; .event-card-topline in globals.css | Shorten empty copy, use Latest runs, allow metadata to wrap | Date, status and time/place must not collide; make card metadata wrap |
| P04 /runs/[slug] | H | features/event-registration/components/PublicEventDetail.tsx "Public event", "Capacity is enforced by USS Running"; .uss-event-detail-grid in registration.css | Prioritize confirmed registration action and clear capacity meaning; copy outside public app files is deferred | Two columns already stack; verify RSVP visible without excessive scrolling and map tap target; no behavioral change |
| P05 /stories | M | app/stories/page.tsx "No stories are published yet ... USS team publishes them"; .uss-story-card-meta | Plain runner-facing empty copy, reduce metadata tracking | Verify category filters wrap and have 44px targets; no invented categories |
| P06 /stories/[slug] | M | features/public-site/public-site.css .uss-article-body p uses literal 1.05rem; .uss-article-breadcrumb | Use body token and 65ch reading measure, visible breadcrumb focus | 44px breadcrumb target, no long-word clipping |
| P07 /gallery | M | app/gallery/page.tsx "No galleries are published yet ... publishes them"; .uss-gallery-card-media | Natural empty copy; image grid keeps aspect ratio | Verify long gallery titles and photo loading; preserve reduced-motion rules |
| P08 /gallery/[slug] | M | features/public-site/public-site.css .uss-gallery-photos / figcaption | Consistent caption measure and wrapping | One-column grid already present; verify image/caption widths |
| P09 /partners | M | app/partners/page.tsx "Active partners published through the USS Running partnership system." | Replace internal system language; preserve actual partner claims | Long partner names wrap, one obvious contact action |
| P10 /membership | M | app/membership/page.tsx benefits BELONG uses "Authorized USS staff ... account status" | Shorten to member benefit without changing check-in meaning | Verify steps and CTA wrap; preserve free membership vs event place distinction |
| P11 /privacy | M | app/privacy/page.tsx .privacy-hero-copy / .privacy-summary-grid | Layout only, reading measure, readable summary | Verify long legal lines and anchor targets; no legal text changes |
| P12 /terms | M | app/terms/page.tsx .legal-index / .legal-section | Layout only, readable legal paragraphs | Verify anchor offset/long words, 44px links; no legal meaning changes |
| P13 public shell | H | components/layout/public-shell.css .uss-footer .uss-footer-column a min-height 24px; .uss-public-nav a padding-block only | Add actual 44px hit areas, active indicator beyond color | Footer link hit areas and wrap; keep mobile menu intact |
| M01 /dashboard | M | features/member-dashboard/components/DashboardOverview.tsx and dashboard.css .uss-dashboard-stats dd lacks tabular-nums; .uss-dashboard-section > .uss-button margin-top:auto | Tabular metrics, readable card text, keep next confirmed run and actual attendance distinct | Stack action rows with usable hit areas; do not imply registration = attendance |
| M02 /dashboard/profile | M | components/dashboard/MemberProfileForm.tsx PERSONAL INFORMATION/RUNNING PROFILE/EMERGENCY CONTACT; components/dashboard/member-dashboard.css .uss-member-fields; shared error height 4.5em | Prevent cramped labels/scrolling error blocks via profile-scoped CSS | Long field errors should expand; check save action, no changes to fields/validation |
| M03 /dashboard/settings | M | app/dashboard/settings/page.tsx; dashboard.css .uss-data-rights-actions and .uss-data-rights-facts | Separate danger/export actions visually; wrap long facts | Full-width actions already present; test labels, deletion consequences and focus, no legal changes |
| M04 /dashboard/member-card | H | features/member-card/member-card.css .uss-member-card padding 24px until <=375; .uss-card-code-frame | Preserve QR geometry and actual identity; increase readability only outside QR | 390 screen is above existing compact threshold; reduce padding to 16px below 430 to improve usable width, do not change QR modules |
| M05 /dashboard/events | M | features/event-registration/registration.css .uss-registration-list a has no target sizing; .uss-registration-actions | Improve title link focus/target; preserve statuses | Make title link 44px, wrap long text; test empty and unavailable history |
| M06 /dashboard/registrations/[id] | M | features/event-pass/event-pass.css .uss-pass-paper dl two columns at all widths | Preserve existing two-column facts; tabular values | Stack facts at <=430; never edit QR/pass behavior |
| M07 /dashboard/onboarding | H | features/member-onboarding/onboarding.css .uss-onboarding-error-summary a min-height 24px | 44px error jump link, clear visible errors | 44px link; keep file selector/crop and all identity gates unchanged |
| M08 /dashboard/check-in and /dashboard/check-in/[eventId] | H | features/check-in/components/ScannerScreen.tsx "Check status", "Add as walk-in", "Scan USS Member Card" | Verify distinct confirmed/already/pending/unavailable states, action hierarchy | Verify sunlight readability, touch targets, camera permissions and actual scanner; protected, no edits |
| A01 /join | M | components/auth/auth-flows.css .uss-auth-brand gap --space-10, .uss-auth-main padding --space-10; .uss-auth-brand-copy | Preserve approved split auth design; check visual alignment | Compact only mobile gaps, do not hide information; verify terms links, errors, keyboard |
| A02 /login | M | components/auth/auth-flows.css .uss-auth-forgot margin-block:-12px; .uss-field-label-row gap 0 | Check label/forgot-password hit areas | Avoid overlapping 44px link on wrap; preserve auth logic and reset copy |
| A03 /join + /login notices | M | app/auth-notice.css .uss-notice-index flex no wrap; .uss-notice-detail | Wrap metadata and error references without changing meaning | Avoid overflow with long reference, keyboard focus unchanged |
| C01 /admin Overview | M | features/cms/OverviewView.tsx KeyNumber and Needs attention; features/cms/cms-foundation.css | Confirm actionable metrics, explicit unknown states; preserve permission gates | Verify KPI wrapping and card action order; scope away from race module |
| C02 /admin Website | M | features/site-content-cms/SiteContentWorkspace.tsx; features/cms/cms-foundation.css .uss-admin-filters | Review filter alignment, preview/save hierarchy, publication status | Validate long slot labels, draft/dirty/error states, mobile editing; no publishing logic |
| C03 /admin Stories | M | features/stories-cms/StoriesWorkspace.tsx; .uss-admin-table | Table numbers, readable status, distinct edit/publish | Test table-to-card layout, title wrapping and actions |
| C04 /admin Gallery | M | features/gallery-cms/GalleryWorkspace.tsx; .uss-admin-table and .uss-admin-button-row | Check album/cover alignment and meaningful empty state | Ensure image actions have space, verify uploading/error/success |
| C05 /admin Partners | M | features/partners-cms/PartnersWorkspace.tsx; .uss-admin-table | Numeric alignment, clear publication state | Long names and row actions wrap, no clipped controls |
| C06 /admin Media | M | features/media/components/media-library.css .uss-media-queue-item.is-done opacity:.75; .uss-media-queue-name | Remove whole-row dimming; keep explicit success text and align thumbnail/fields | Verify queue wrapping and filters, preserve upload behavior |
| C07 /admin Events | H | features/events-cms/EventWorkspace.tsx; .uss-admin-filters / .uss-admin-table | Keep capacity and registration status legible, clear save/publish hierarchy | Verify date inputs, validation and long event names; no event logic |
| C08 /admin Participants | H | features/events-cms/ParticipantsWorkspace.tsx; .uss-admin-table th/td and .uss-admin-row-action | Tabular numeric alignment, explicit status, no hidden PII | Check stacked rows and 44px actions; no permission or attendance edits |

C02-C05/C07-C08 are workspace-level review targets using shared selectors; specific rendered defects are unverified. Review additional CMS modules (Members, Photo review, Scan member, Notifications, Roles & access, Data requests, Audit history, Revision previews, Settings & health) with synthetic role-specific screenshots; no changes to role visibility, staff access or security. Race Hub, My Races, calendar and USS HER are separate lead-owned work, not included in polish changes.

## Copy examples (proposals, not release claims)
- Upcoming runs empty: "No upcoming runs just yet. Check back for the next USS session."
- Partner list: "Meet the brands building with USS Running."
- Registration details: distinguish Confirmed, Waitlisted, Cancelled, check-in. Never promise a place.
- Profile: "Update your details" rather than internal record terminology.
- Do not promise partner support, race entry confirmation, or calendar sync. Keep current race copy untouched.
- No change to privacy/terms wording.

## Execution order
1. Typography foundation: additive tokens, only scoped public/member consumers, no global retuning.
2. Public site: targeted copy and CSS, legal layout only, preserve homepage hero.
3. Member dashboard: non-race component-specific CSS only; no QR/scan logic, no HER overrides.
4. Auth: small CSS corrections to approved auth shell only.
5. Admin CMS: module-local media CSS or scoped non-race rules only. Do not modify admin registry or race selectors.

Each PR needs current main base, diff inspection, fresh CI, actual 1440/390 screenshots where possible and reviewer approval. If screenshots are unavailable, explicitly mark not tested. Reviewer alone merges. No direct main pushes. No forced updates. New branch per area. Do not modify tests unless exact visible-copy assertion needs a matching update; never weaken tests. No member names, contact data or secrets. No old preview URLs. 
