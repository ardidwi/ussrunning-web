# Dashboard copy and control inventory

Reviewed 7 December 2026 against `origin/main` at `53bc3cfecdbd56c8977aed13e39b3c8f06e0623e`. Phase A/B rules are from the supplied `DASHBOARD-REDESIGN-SPEC.md` in Downloads. The spec was absent from the reviewed tree.

The source scan covered `app/dashboard/**`, `features/member-*/**`, `components/auth/**`, `components/ui/**` and `features/cms/**`. The additional entries identify dashboard components imported from neighboring folders and the admin workspace filters reached through the Control Room. Source lines refer to the reviewed commit. Reference-only examples are marked.

## A. Implementation wording

| Source | Current wording or rendered state | Suggested English |
| --- | --- | --- |
| `components/auth/AuthFlow.tsx:173` | Use an active email. Account verification will be sent here. | Use an email you can open. We’ll send your verification link there. |
| `components/auth/AuthFlow.tsx:217–219` | Check your inbox to confirm your email and make your account active. | Check your inbox to verify your email and join the crew. |
| `components/auth/AuthFlow.tsx:222–229` | Sign in to request USS verification for … / Verification is required for … | Sign in to get a verification email for … / Verify your email at … |
| `components/auth/AuthFlow.tsx:268` | Reading secure link… | Opening your link… |
| `components/auth/AuthFlow.tsx:302–303` | Your session has expired. Sign in again to continue. | Please sign in again to pick up where you left off. |
| `components/auth/AuthFlow.tsx:326` | Use your real name for your USS Running membership profile. | Use the name you’d show the crew at check-in. |
| `components/auth/AuthFlow.tsx:368–369` | Its validity will be checked securely / request another email below. | Confirm your email to continue. / Open the link from your inbox, or ask for a fresh one below. |
| `components/auth/AuthFlow.tsx:484` | Required to create an account. Opens in a new tab so your form stays here. | Please read the Privacy Policy before joining. The link opens in a new tab. |
| `components/auth/AuthStatus.tsx:7` | Email verification completed. Sign in to check your account status. | Your email is verified. Sign in to MY USS. |
| `components/auth/AuthStatus.tsx:17` | If an account exists for this email, password reset instructions have been sent. | If this email is linked to a USS account, you’ll get a password reset link. |
| `components/auth/AuthStatus.tsx:70` | Signed-in account is active / status could not be confirmed / current account guidance. | You’re active. Check MY USS for any profile steps left. / Sign in to check your account. / Check your inbox to finish verifying your email. |
| `components/auth/ResendVerification.tsx:38` | Requests go only to your signed-in account email. Sign in again if your session has expired. | We’ll use the email on your USS account. Sign in again if you need to. |
| `components/auth/ResendVerification.tsx:56,76,78` | Verification email requested / signed-in account email is already verified / refresh your account. | Check your inbox for a verification link. / Your email is already verified. Continue to MY USS. |
| `app/dashboard/onboarding/page.tsx:31` | Confirm your identity when you show your Member Card. | Add a clear photo of your face so the crew can recognize you at check-in. |
| `features/member-onboarding/OnboardingPrivacy.tsx:38,57` | Reload the page / acknowledgment recorded once and cannot be withdrawn through this form. | Your profile changed. Open it again to continue. / You only need to acknowledge the Privacy Policy once. |
| `features/member-onboarding/OnboardingDetails.tsx:44–45` | Reload the page before saving again / check the fields. | Your profile changed. Open it again before saving. / We couldn’t save your details. Check your answers and try again. |
| `features/member-onboarding/AvatarEditor.tsx:49` | At least 128 pixels wide and high, with a smaller total resolution. | Choose a photo at least 128 pixels on each side. If it’s very large, try a smaller copy. |
| `features/member-onboarding/AvatarEditor.tsx:76,90,93,148` | Your crop is kept / save over the latest profile / first onboarding step / update profile and save photo. | Your photo is ready to save. Try again. / Your profile changed. Save this photo again or pick another. / Accept the Privacy Policy first, then add your photo. / Save this photo again. |
| `features/member-dashboard/components/DashboardOverview.tsx:54–56` | Your permanent membership identity. Event registrations and passes are separate. | Show your Member Card when the crew asks to confirm your membership. |
| `features/member-dashboard/components/DashboardOverview.tsx:93,102,110` | Registered event information / registration history is not available yet / explore your account preferences. | We couldn’t show your runs right now. / We couldn’t show your registrations right now. / Edit your profile or open Settings. |
| `features/member-dashboard/components/AttendanceHistory.tsx:15,35` | Refresh the page / no check-ins recorded yet. | We couldn’t show your attendance right now. / Your first run will appear here once the crew checks you in. |
| `features/member-dashboard/components/MemberSummaryPanels.tsx:19–25,31,56` | Separate from your Member Card / pass issuance states / refresh the dashboard / event pass promised alongside registration / activity changes “will appear here.” | Show this Event Pass at check-in. Use your Member Card to confirm membership. / Your Event Pass is on its way. / We couldn’t show this right now. / Once you’re confirmed, find your run here. / No recent activity yet. Your next registration or check-in will show here. |
| `features/member-card/components/MemberCard.tsx:18,45` | Refresh account status to try the download or load the photo. | We couldn’t download your card. Try again in a moment. / Your photo couldn’t load, so your card isn’t ready to download. |
| `features/member-card/components/MemberCard.tsx:48` | Staff see your current status when they scan it. | Show this card when the crew needs to confirm your membership. |
| `features/member-card/components/MemberBarcode.tsx:8` | Permanent USS member barcode for staff identity checks. | Show this code to the crew to confirm your membership. |
| `features/member-card/components/MemberCardScreen.tsx:74` | Your member profile could not be found. | We couldn’t find your membership. Contact the crew for help. |
| `features/member-dashboard/components/DataRightsSettings.tsx:63–65` | Get a JSON file with … consents … internal security records / Download my data. | Download a copy of your USS account, profile and run activity as a JSON file. / Download a copy of your data. |
| `features/member-dashboard/components/DataRightsSettings.tsx:160–161,175` | A super admin reviews each request / records kept without contact details, such as security logs and anonymised attendance counts. | The USS team will review your request before deleting anything. / We may keep limited safety records and attendance totals without your contact details. |
| `features/member-scanner/MemberScanner.tsx:90,106` | Verify identity and current account status / lookups count toward the same limit as scans. | Scan the Member Card or enter the Member ID to check membership. / Enter the ID printed on the card, such as USS-000123. |
| `features/cms/CmsModuleBoundary.tsx:19` | No connected service in this environment. No records were read or changed. | This workspace is unavailable right now. |
| `features/cms/admin-slot-metadata.ts:13,17,21,25,29` | Uploads, alt text and usage for CMS images / registrations per event, status filters, cancellations and exports / queued, sent and failed member emails / member data exports and account deletion requests / email copy, contact and social links. Super Admin only. | Manage website images and their descriptions. / See who’s coming, manage registrations and download the list. / Review emails to members and follow up on failures. / Review requests to download data or delete an account. / Manage USS email copy, contact details and social links. |
| `features/cms/CheckInWorkspace.tsx:20` | Every check-in is verified against that event. | Choose today’s event to open its scanner. |
| `features/cms/OverviewView.tsx:20,34,95,98` | Data source not ready in this environment (pending migration or service outage) / event numbers could not be loaded / live numbers from the protected services / modules in the menu still work. | Unavailable right now. / Event numbers are unavailable right now. / Remove the overview explanation. / Overview numbers are unavailable. Use the menu to open a workspace. |
| `features/cms/OverviewView.tsx:147` | Lifecycle, roles, audit and data requests stay explicitly authorized and audited. The last active Super Admin cannot be removed. | Use the menu to manage accounts and review changes. Keep the last-Super-Admin guidance with role management. |

### Dashboard dependencies outside the scan directories

| Source | Current wording or rendered state | Suggested English |
| --- | --- | --- |
| `features/event-registration/components/DashboardRegistrations.tsx:39–40` | Bounded history preview, not a list of every upcoming event. | Your latest registrations. |
| `features/event-registration/components/RegistrationHistory.tsx:100` | Registration records are separate from event passes and attendance. | See what you’ve signed up for. Open Attendance history for runs you checked in to. |
| `features/event-registration/components/EventRegistration.tsx:95–96` | Eligibility, registration window and available places are checked on submit. | Request a spot to see whether you can join this run. |
| `features/event-pass/components/EventPassScreen.tsx:222–223` | Event-specific pass / permanent Member Card is separate and does not grant event entry. | Show this Event Pass to check in to this run. |
| `components/dashboard/MemberProfileDetailsFields.tsx:10,12,15,19–20` | Saved without timezone conversion / used when applicable / distances and goals remain preserved / legal acknowledgment is separate from marketing communication / recorded only when you explicitly choose it. | Your date of birth. / Choose the jersey size that fits you. / Pick the days you like to run. / Choose whether to hear from USS. / You’ve acknowledged the Privacy Policy, or please read and acknowledge it if you haven’t yet. |
| `components/dashboard/MemberProfileForm.tsx:258` | Reload the latest details before retrying. | Your profile changed while you were editing. Your edits are still here. Open your latest profile before saving again. |
| `features/shared/ServiceFeedback.tsx:87` | This service is temporarily unavailable. | We couldn’t open this right now. |

## B. Manual refresh controls

| Source | Control | Phase A treatment |
| --- | --- | --- |
| `features/member-dashboard/components/DashboardScreen.tsx:72–73` | Refresh dashboard | Remove the standing refresh control. |
| `features/member-card/components/MemberCardScreen.tsx:102–103` | Refresh account status | Remove the standing refresh control. Recover photo loading from the card flow. |
| `features/event-registration/components/DashboardRegistrations.tsx:65–66` | Refresh registrations | Remove and update after a registration change. |
| `features/event-registration/components/RegistrationHistory.tsx:131–136` | Refresh / first page | Remove refresh and keep “Latest registrations” when browsing older entries. |
| `features/event-registration/components/EventRegistration.tsx:111–116` | Refresh registration | Remove and update after RSVP or cancellation. |
| `features/event-pass/components/EventPassScreen.tsx:214–215` | Refresh pass status | Remove the standing button. |
| `features/event-pass/components/PassFeedback.tsx:30–31` | Refresh pass status | If the state can recover, use a contextual “Try again.” |
| `features/event-registration/components/RegistrationFeedback.tsx:21–22` | Reload registration | Use “Try again” for recoverable failures. |
| `components/dashboard/MemberProfileForm.tsx:266` | Reload latest profile | Keep conflict recovery with “Open latest profile” and retain the unsaved-changes guard. |
| `components/dashboard/MemberReference.tsx:149–151` | Browser reload button in the development reference | Update the reference when the production recovery flow changes. |

Error recovery and resend actions remain distinct. `app/dashboard/error.tsx:11` retries a route error, `features/member-dashboard/components/DataRightsSettings.tsx:152` retries a failed request status, and `features/member-onboarding/AvatarEditor.tsx:148` retries saving after a conflict. The auth and onboarding router refresh calls run programmatically after actions.

## C. Internal links with ↗

| Source | Affected internal links |
| --- | --- |
| `components/auth/AuthShell.tsx:45,68,94` | Back to site, View run, Join USS |
| `components/auth/AuthStatus.tsx:71` | Sign in |
| `components/auth/AuthFlow.tsx:230,246,276,287–288,504,526,528` | Open email verification, Back to sign in, Request a password reset link, Request a new reset link, Forgot your password, New to USS |
| `features/member-dashboard/components/DashboardOverview.tsx:59,80,96,112,114` | View Member Card, profile completion action, Events overview, Edit profile, Account settings |
| `features/member-dashboard/components/MemberSummaryPanels.tsx:32,49,91` | See upcoming runs, Open Event Pass, View registration, Attendance history |
| `features/member-dashboard/components/AttendanceHistory.tsx:37–38` | Older check-ins, Latest check-ins |
| `features/cms/CmsShell.tsx:46,79,94` | Every generated admin module link, Back to MY USS in both layouts |
| `features/cms/CmsModuleBoundary.tsx:22` | Back to overview |
| `features/cms/CmsStatusShell.tsx:21` | Back to USS Running |
| `features/cms/CheckInWorkspace.tsx:29,34–35` | Open scanner, Next events, First events |
| `features/cms/OverviewView.tsx:22,36,59–60,134,138,151` | All metric links, Create or publish an event, Participants, Event check-in, every Operations shortcut plus audit fallback, every Governance shortcut |
| `components/dashboard/MemberDashboardShell.tsx:81,120,132,137,164,176,181` | Every MY USS nav item, Back to USS Running, Event check-in, USS CMS in both layouts |
| `components/dashboard/MemberFeedback.tsx:45,57` | Verify or resend email, Sign in again |
| `components/dashboard/MemberOverview.tsx:40,55,67,77,79` | View Member Card, both View all events links, Edit profile, Account settings in the older overview component |
| `components/dashboard/ProfileCompletion.tsx:31` | Profile completion link |
| `features/shared/ServiceFeedback.tsx:43,53,104` | Sign in again, Verify or resend email, Back to MY USS |
| `features/event-registration/components/DashboardRegistrations.tsx:63` | View registration history |
| `features/event-registration/components/EventRegistration.tsx:119` | Manage registrations |
| `features/event-registration/components/RegistrationHistory.tsx:143,147` | Next page, Find a run |
| `features/event-pass/components/EventPassScreen.tsx:218` | Registration history |
| `features/event-pass/components/PassEntry.tsx:36,40` | View Event Pass, Request Event Pass |
| `features/event-pass/components/PassFeedback.tsx:26` | Open registration history |
| `features/notifications-cms/NotificationsWorkspace.tsx:50` | Event participants |

The same arrow appears on in-app buttons in `components/auth/USSNotice.tsx:45` and the five submit labels in `components/auth/AuthFlow.tsx:292–296`. `components/ui/FormReference.tsx:187` uses it on a reference icon button. “Contact USS support” in `AuthStatus.tsx:55` and `MemberCardScreen.tsx:77` uses a mail link. The map link at `features/event-registration/components/PublicEventDetail.tsx:98` leaves the site.

## D. Button styles outside the two approved treatments

`components/ui/Button.tsx:4–5,28,61` provides the shared variant API. `components/ui/ui.css:354–370` styles ghost, icon, text and filled danger. Its primary and secondary selectors at `345–353` need the Phase A token update as well, including a transparent secondary background and strong border. Preserve button semantics for actions and use plain text links for navigation. Use a secondary outline for destructive confirmation, with danger text where the spec calls for it.

| Source | Current variant and use |
| --- | --- |
| `components/auth/AuthFlow.tsx:262` | Text button for returning to the form from the notice state |
| `components/auth/USSNotice.tsx:42` | Danger when the notice is an error |
| `features/member-card/components/MemberCardScreen.tsx:102` | Text refresh button |
| `features/member-dashboard/components/DashboardScreen.tsx:72` | Text refresh button |
| `features/member-dashboard/components/DashboardOverview.tsx:95` | Text variant on Events overview |
| `features/member-dashboard/components/MemberSummaryPanels.tsx:32,91` | Text variants on See upcoming runs and Attendance history |
| `features/member-dashboard/components/DataRightsSettings.tsx:165,188–189` | Filled danger for Request account deletion and Send deletion request, text variant for Keep my account |
| `features/cms/CheckInWorkspace.tsx:35` | Text variant on First events |
| `features/cms/OverviewView.tsx:22` | Text variant on every metric link |
| `components/ui/FormReference.tsx:180–187,210,230` | Ghost, danger, text and icon examples, plus both filled danger controls in the modal example |
| `components/ui/Toast.tsx:36–43`, `components/ui/ui.css:523–530` | Independent outline for toast dismissal, a dedicated icon control |
| `components/ui/PasswordInput.tsx:16–26` | Inline reveal button, a dedicated field control |
| `features/member-onboarding/AvatarEditor.tsx:121–135`, `features/member-onboarding/onboarding.css:33–44` | Native photo and camera file-picker buttons with their own CSS |
| `components/dashboard/MemberDashboardShell.tsx:23–24` | Text sign-out button |
| `components/dashboard/MemberNavigationGuard.tsx:94` | Filled danger for leaving with unsaved edits |
| `components/dashboard/MemberOverview.tsx:54,66` | Text variants on View all events from the older overview component |
| `components/dashboard/MemberReference.tsx:149` | Text button on the reference reload |
| `features/shared/ServiceFeedback.tsx:103` | Text variant on Back to MY USS |
| `features/event-registration/components/DashboardRegistrations.tsx:62,65` | Text variants for history link and refresh |
| `features/event-registration/components/EventRegistration.tsx:112,118` | Text variants for refresh and registration management |
| `features/event-registration/components/RegistrationHistory.tsx:117,146,167` | Text variants for cancellation entry and Find a run, filled danger for cancel confirmation |
| `features/event-pass/components/EventPassScreen.tsx:217`, `features/event-pass/components/PassFeedback.tsx:25` | Text variants on registration history links |
| `features/events-cms/ParticipantsWorkspace.tsx:45,78` | Text variants on All events and First page |
| `features/notifications-cms/NotificationsWorkspace.tsx:34,50,57` | Text variants on Clear, Event participants and First page |

## E. Lowercase select labels

No fully lowercase labels are declared directly in the five scan areas. The shared form reference includes `components/ui/FormReference.tsx:96`, “Unavailable option,” which can be “Unavailable Option” if the reference adopts Title Case. The shared `Select` renders the provided labels without altering the submitted values. These imported screens display enum values directly.

| Source | Current labels | Suggested labels |
| --- | --- | --- |
| `components/dashboard/MemberProfileDetailsFields.tsx:11` from `lib/member/profile-policy.ts:4` | female, male, non binary, prefer not to say | Female, Male, Non-binary, Prefer not to say |
| `components/dashboard/MemberProfileDetailsFields.tsx:11–12` | Not supplied, in Gender and Jersey size | Not Specified |
| `features/events-cms/ParticipantsWorkspace.tsx:53–54` | All statuses, pending, confirmed, waitlisted, cancelled, rejected | All Statuses, Pending, Confirmed, Waitlisted, Cancelled, Rejected |
| `features/notifications-cms/NotificationsWorkspace.tsx:31–32` | All statuses, pending, sending, sent, failed, cancelled, All types | All Statuses, Pending, Sending, Sent, Failed, Cancelled, All Types |

## F. Activation email (owner copy, 8 December 2026)

Verbatim owner strings, rendered from `lib/auth/activation-copy.ts`. Member-facing: no "queue", "quota", "deferred", "error" or "code".

| Screen | Source | Wording |
| --- | --- | --- |
| After signup, email waiting (title) | `components/auth/AuthFlow.tsx` | You're in! Check your inbox soon |
| After signup, email waiting (body) | `components/auth/AuthFlow.tsx` | Thanks for joining USS Running. Your activation email is on its way. When lots of runners sign up at once it can take a bit longer, but it will reach you within 24 hours. No need to sign up again or press resend, we've got you. Keep an eye on your inbox, and peek at the spam folder just in case. |
| After signup, email sent right away (title) | `components/auth/AuthFlow.tsx` | Check your inbox |
| After signup, email sent right away (body) | `components/auth/AuthFlow.tsx` | We've sent your activation email. Open it and tap the link to activate your account. Can't find it? Check your spam folder. |
| Resend while waiting (button disabled) | `components/auth/ResendVerification.tsx` | Your email is already on its way. It will arrive within 24 hours. |
| Resend countdown | `components/auth/ResendVerification.tsx` | You can ask for a new one in {mm:ss}. |
| Daily limit reached | `components/auth/ResendVerification.tsx` | You've asked a few times today, so we're holding off for now. Your latest email is still on its way and will arrive within 24 hours. |
| Signing in before activating | `components/auth/AuthFlow.tsx` | Almost there! Your account isn't activated yet. We've sent your activation email, and it will arrive within 24 hours. Tap the link inside, then come back to sign in. |
| Signing up again with the same email | `components/auth/AuthFlow.tsx` | Same as the signup screen above (waiting or sent, matching what a new signup sees at that moment), never an error. |
