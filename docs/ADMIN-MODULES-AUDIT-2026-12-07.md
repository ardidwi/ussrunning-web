# Admin modules rendered audit — 7 December 2026

Reviewed the actual `/admin` routes on the local Phase A baseline `e3dc271` with the Website Content form fix applied. A synthetic Super Admin opened the pages in Chromium at **1440 × 900** and **390 × 844**. This covered eight module landing views and the create views for Stories, Gallery, Partners, and Events, for 24 route and viewport combinations. The harness used loopback authentication and fixture data. The eight audited modules were reviewed without making any changes through their interfaces.

Text inputs, selects, and textareas used shared styling in the reviewed states. All 24 views fit their viewport without horizontal page or main-content overflow. The captured routes had zero uncaught browser exceptions. Event Create logged a React attribute mismatch involving the screenshot-time caret styling. The clean-caret recheck was blocked by the browser overlap guard, so the audit leaves the source of that warning unconfirmed. The findings below are P2 layout and copy issues.

## Module findings

| Module | What appeared | Suggested change | Local evidence |
| --- | --- | --- | --- |
| Stories | New Story opens with an empty notice banner. On phones, the banner and the Publication panel come before the title field. The excerpt hint ends with “body-derived summary.” | Show the notice when there is a message. Put publication guidance after the initial draft fields on phones. Say “Leave this blank to use the start of the story.” | `stories-create-1440x900.png`, `stories-create-390x844.png` |
| Gallery | New Gallery has the same empty notice banner and publication-first phone layout. The Publication panel refers to “BE-13,” and the related-event hint says “public publication still follows backend event rules.” | Put draft fields first on phones. Describe what to check about the cover, images, and linked event in plain language. | `gallery-create-1440x900.png`, `gallery-create-390x844.png` |
| Partners | Filters say “Filter the backend-managed lifecycle” and “Filter the canonical relationship type.” The create view includes “Server-owned slug” and “Canonical content shared across global and event placements.” Status and type options display lowercase values. | Use “Status,” “Partner type,” and “Page address.” Explain where each field appears. Capitalize visible option labels and preserve their submitted values. | `partners-1440x900.png`, `partners-create-390x844.png` |
| Media | The chooser describes uploads as going “directly to storage” and being “checked by the server.” The mobile controls and chooser fit. | Lead with the accepted formats and alt text requirement. For example, “Choose JPEG, PNG, or WebP images, then add alt text.” | `media-1440x900.png`, `media-390x844.png` |
| Events | The list uses “Lifecycle,” “Event type code,” lowercase status options, and “No configured cap.” The create form explains how “the server normalizes and checks uniqueness.” | Say “Status,” “Event type,” and “No capacity limit.” Show an example page address such as `city-morning-run` and explain that it stays the same if the title changes. | `events-1440x900.png`, `events-create-390x844.png` |
| Members | The directory’s filters and labels are legible. The table switches to stacked cards on the phone. The reviewed directory had no similar field-layout or technical-copy issue. | Use this filter layout as a reference for the other modules. | `members-1440x900.png`, `members-390x844.png` |
| Notifications | The delivery status options and queue badges use lowercase labels. The intro promises an automatic five-minute send cadence even when the scheduler is disabled in the test environment. | Use sentence-case status labels and an intro such as “Review queued emails and follow up on failed sends.” Where cadence matters, show the scheduler’s actual state. | `notifications-1440x900.png`, `notifications-390x844.png` |
| Settings | The intro lists tokens and provider credentials before the email and contact controls. The email template dropdown puts codes such as “T2” before the template names. | Lead with the things an administrator can edit. Use template names in the dropdown and put the code-owned restrictions beside the applicable controls. | `settings-1440x900.png`, `settings-390x844.png` |

## Shared form spacing

An empty error element reserves **63 px** at both widths in the observed controls. This leaves visible gaps between fields and pushes actions farther down the page on phones. The rendered cases counted 19 empty error elements on New Event, 10 on New Partner, eight each on New Story and Settings, four on New Gallery, and two each on the Partners, Events, and Notifications filters. Media and Members had none in the reviewed states. A shared follow-up can reserve space where feedback is present or the layout needs it.

## Evidence and scope

The module routes were `/admin?module=stories`, `gallery`, `partners`, `media`, `events`, `members`, `notifications`, and `settings`. The four create states add `&view=create`. Screenshots and measured observations are in the local worktree under `test-results/site-content/modules/`. Media was reviewed with an empty library. Upload, resend, and other mutations were outside this pass.

The Website Content before and after screenshots use the same fixture and widths. The separate editor check exercised a synthetic draft through save, publish, reload, and unpublish. Its evidence is in `test-results/site-content/`.
