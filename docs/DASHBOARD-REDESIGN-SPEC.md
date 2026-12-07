# MY USS + Control Room — redesign spec (2026-12-07)

Source: owner-approved design canvas "USS Running — Dashboard redesign" (4 artboards: Member Overview,
Member Card, Scan mode (phone), Admin Overview) and the 2026-12-07 UI/UX audit.
Deliver directly to `main` under the K-07 rules: full gates on the exact tree, ask the owner before every push.

## Phase order (do not reorder)

1. **P0 – signup sends verification automatically** (functional bug, ships first, own commit).
2. **Phase A – shared foundation** (tokens, buttons, card heading, nav, copy rules).
3. **Phase B – member screens** (Overview, Member Card + scan mode, Profile, Runs, Settings, mobile tab bar).
4. **Phase C – admin Control Room** (sidebar groups, overview "Needs attention", stat numbers).

Each phase: one commit (or a small series), gates green, before/after screenshots at 1440×900 and 390×844, owner approval, push.

---

## P0 – signup must issue verification in the same request

Evidence: production signups at 10:31 and 10:37 WIB on 2026-12-07 logged no `email.verification` event; both
users had to sign in and press Resend. Neon Auth "Verify at Sign-up" is OFF. Root cause (to confirm against the QA
branch with real Neon Auth): after `signUp.email` the same server action cannot read the new session, so
`deps.account()` returns null and `register` returns `{ state: "verification_required", requiresSignIn: true }`
without provisioning, without recording signup privacy consent, and without issuing verification.

Fix so that a successful register, in one request: provisions the account, records the signup privacy consent,
and issues the verification email (respecting cooldown). Options: sign in with the just-created credentials
before `account()`, or read the session/token from the signUp response. Keep the anti-enumeration behaviour for
existing emails exactly as today.

Also:
- Login of a `pending_verification` account issues verification automatically when no unexpired link exists
  (respect cooldown) instead of requiring Resend.
- Verify screen shows one clear action: signed in → "We sent a link to u•••@… · Resend in Xs"; not signed in →
  one "Sign in to send the link" button that returns to this screen. Hide Resend when unauthenticated.
- Onboarding step counter is consistent: 1/3 Privacy, 2/3 Photo, 3/3 Contact; skip Privacy when already accepted.

Acceptance: a real-provider test (QA branch) asserts `VERIFICATION_ISSUED` is logged on register and that the
privacy consent row exists afterwards; onboarding no longer shows the privacy step for a fresh signup.

---

## Phase A – shared foundation

### Tokens (keep existing brand tokens; add only what is missing)
| Token | Value | Use |
|---|---|---|
| ground | `#070707` | page background |
| surface | `#141414` | cards, panels |
| border | `#262626` | card borders, dividers |
| border-strong | `#525252` | secondary button outline |
| text | `#F5F5F5` | body text |
| text-muted | `#A3A3A3` | labels, helper text (passes 4.5:1 on surface) |
| accent | `#FF3B21` | primary actions, accents |
| on-accent | `#070707` | text on accent (white on accent fails contrast — never use it) |
| success | `#8EE59B` text, `#3C6B44` border | status pill "Active · Email verified" |
| attention | `#FF8A78` text, `#2A1310` fill | admin counts that need action |

Type: display = existing Impact stack (uppercase, line-height 0.95–1); body = existing sans; IDs = existing mono.
Stat numbers in admin use the body font, 40px/700, `tabular-nums` (never the display font — that caused the
"capsule" look).

### Components
- **Buttons: exactly two styles.** Primary = accent fill, on-accent text, 800 weight, 13–15px, letter-spacing 1px,
  uppercase, min height 44px. Secondary = transparent, 1px `border-strong`, text colour, 700 weight. Everything else
  is a plain text link ("All runs →"). Remove pink/filled destructive buttons (see Settings).
- **Card heading: one style.** Overline label = 12–13px, 700, letter-spacing 2px, uppercase, text-muted.
  Card title (when needed) = 20px/700 sentence case. Do not mix both styles across sibling cards.
- **Arrow icon ↗ only on links that leave the app** (Instagram, Strava, external docs). Internal nav and
  buttons have no ↗.
- **Remove every manual refresh control** ("Refresh dashboard", "Refresh registrations", "Refresh account status",
  "Refresh / first page"). Revalidate after mutations instead.

### Copy rules
Member-facing text is short and warm, second person, no implementation detail. Delete or rewrite at least:
"This is a bounded history preview, not a list of every upcoming event", "Registration records are separate from
event passes and attendance", "It is saved as a date, without timezone conversion", "Existing distances and goals
remain preserved", "Legal acknowledgment is separate from optional marketing communication",
"Live numbers from the protected services…". Select options in Title Case ("Female", "Male", "Non-binary",
"Prefer not to say").

---

## Phase B – member (MY USS)

### Navigation (all member pages)
- Desktop/tablet: top bar, max-width 1280px, padding 16px 32px, bottom border `border`.
  Left: USS logo. Middle: tabs **Home · Member Card · Runs · Profile · Settings** (active tab = light fill
  `#F5F5F5` with ground text; others `#D4D4D4`). Right: 36px avatar (photo, or initials on `#2A2A2A`), member name,
  "Sign out" text link. Staff links (Event check-in, USS CMS) appear as a small "Crew tools" item at the right for
  accounts that have those permissions only.
- Phone (<768px): logo + avatar on top, and a **fixed bottom tab bar** with Home, Card, Runs, Profile
  (icons + labels, 56px tall, safe-area padding). Settings moves into Profile's top-right menu on phone.
- Replace the current left sidebar on member pages.

### Home (Overview) – artboard "MY USS — Overview"
Container max-width 1280px, padding 48px 32px 80px, vertical gap 40px.
1. Intro: overline "MY USS"; H1 display 72px "WELCOME BACK, {FIRST NAME}." (first word of full name, rendered as
   typed but capitalised on first letter); lead 18px "Your card, your next run, and every run you showed up for."
2. Row (wrap): **Member Card hero** (flex 3, min 560px) + **Stats** (flex 2, min 340px), gap 24px.
   - Card hero: surface, 6px accent top bar, padding 32px; photo 128×160 (object-fit cover); overline "USS MEMBER";
     name 32px/700; status pill; USS ID mono 30px/700; QR 120×120 on white with 8px padding.
     Buttons: Primary "SHOW CARD FOR SCANNING" (opens scan mode), Secondary "OPEN MEMBER CARD".
   - Stats: 2×2 grid: "Runs attended" (display 64px number + "Counted when crew check you in."), "Weekly streak"
     ("0 WKS"), and a full-width "First milestone" panel (fill `#1A0C0A`, border `#5C1D14`, overline `#FF8A78`)
     shown only while runs attended = 0: "Your first run unlocks your attendance history." + "Pick a run →".
3. **Your next run**: H2 display 40px + "All runs →" link; 3-column grid (1 column on phone) of the next 3
   published runs. Card: date block (day in accent, date display 30px, month muted), type overline, title 20px/700,
   meta line "Venue · HH:MM WIB · distance", footer row with spots text and Primary "RSVP" (or "Going ✓" state when
   registered). Empty state: "No runs on the calendar yet. We'll email you when the next one opens."
4. Profile completion card appears **only when completion < 100%**, above the row in (2), with a single
   "Finish your profile" primary button. Recent activity is removed from Home.

### Member Card – artboards "Member Card" and "scan mode"
- Desktop: two columns centred, gap 64px. Left: the card (max 460px) — accent header band with logo + "MEMBER
  CARD", photo 96×120, name 28px/700, status pill, ID mono 24px, QR 240×240 on white, dashed footer "Member since
  {month year}" · "Jakarta · Community in Motion"; subtle shadow `0 30px 80px rgba(255,59,33,.12)`.
  Right: overline, H display 64px "ONE CREW. YOUR IDENTITY.", lead copy, Primary "SHOW FOR SCANNING",
  Secondary "DOWNLOAD CARD (PNG)" (existing PNG export), three numbered tips (accent numbers).
- QR must be visible without scrolling at 1440×900 and at 390×844.
- **Scan mode** (new, route or full-screen dialog): white background, accent header with logo and a 44px close
  button, avatar 56px + name 22px/700 + "Active member" (green `#1F7A35`), QR 300×300, ID mono 30px, helper
  "Turn your screen brightness up, then hand your phone to the crew member.", full-width outline "DONE".
  A web page cannot change screen brightness: never claim it does. Request a Screen Wake Lock while open (keeps the
  screen from sleeping) where supported; no copy about it.
  Inactive/suspended accounts show their real status instead of "Active member" (same data as today's scan).

### Profile
- Photo section moves to the **top** (photo + "Change photo"), not after Save.
- Two-column grid that keeps fields aligned (no empty spacer cells); optional sections (Running profile,
  Personal details, Running preferences) collapsed by default with a summary line.
- **Sticky save bar** at the bottom of the viewport when the form is dirty: "Unsaved changes" + Secondary "Cancel" +
  Primary "Save changes".
- Emergency contact: either required (keep `*`, copy "Someone we can call during USS activities.") or optional
  (drop `*`) — match the actual validation; today the copy and the marks disagree.
- Remove the duplicate profile-completion card when 100%.

### Runs (was "Events")
- Top: upcoming published runs with RSVP (same card as Home, paginated), then "Your registrations", then
  "Attendance history" (runs attended, streak, list of check-ins). Short explainer only under attendance:
  "A run counts when crew check you in on the day."

### Settings
- Sections: **Account** (change password; email shown read-only with "Contact USS to change"), **Notifications**
  (move the marketing toggle here from Profile), **Your data** (Download my data — call it "Download a copy of
  your data"), **Delete account** at the bottom as a quiet secondary outlined button with danger text colour and the
  existing review flow.

---

## Phase C – admin (Control Room)

### Sidebar
Groups, each collapsible with remembered state: **Content** (Website, Stories, Gallery, Partners, Media),
**Events** (Events, Participants, Event check-in), **Members** (Members, Photo review, Scan member),
**System** (Notifications, Roles & access, Data requests, Audit history, Settings & health). Overview on top.
Items show an attention badge (`#FF8A78`) with a count when there is work (pending verification, photos waiting,
failed emails, open data requests). Permission-gated items stay hidden as today. Remove the duplicated
"Operations" and "Governance (Super Admin)" button blocks from the overview.

### Overview
1. Header: "Signed in as {name} · {highest role}"; H1 display 56px greeting by local time ("Good morning/afternoon/
   evening."); actions Primary "+ CREATE EVENT", Secondary "SCAN MEMBER CARD" (each only if permitted).
2. **Needs attention** list: one row per non-zero item (count chip, title, one-line detail, action button):
   pending email verification, photos waiting, failed emails, open deletion requests, and configuration blockers
   from System Health (e.g. event pass keys missing, CRON_SECRET missing). A final green line summarises what is
   clear. When nothing needs attention: "All clear. Nothing needs you right now."
3. Key numbers: 4 cards — Active members, Pending verification, Upcoming events, Check-ins (30 days) — body font
   40px/700 tabular-nums, label above, short note below. "Unavailable" when a metric fails to load (keep today's
   semantics).
4. Two panels: **Upcoming events** (next 5, or an empty state with "Create first event") and **Content**
   (Stories, Gallery, Partners, Website pages with a short state each).

---

## Out of scope
No schema/migration changes, no permission changes, no new third-party services, no changes to the public
marketing pages, no change to the member-card data or barcode format.

## Acceptance (all phases)
- Gates: diff-check, deps, audit, lint (0 errors), typecheck, unit, build, e2e, signed-in e2e all green.
- Accessibility: keyboard reachable nav and tab bar, visible focus, 44px targets, text contrast ≥ 4.5:1,
  `aria-current` on the active tab, QR has an accessible label.
- Screenshots before/after for every changed screen at 1440×900 and 390×844 attached to the push request.
- No "Refresh …" controls remain; no ↗ on internal links; no capsule numbers.
