# HER V2 per-page stylesheet handoff

Base `a6ce1a3be3fa24164818d2e7b6dc3113c8bd3f6e`. Dependencies: #53 assets (fd6d8f6), #54 tokens (3bf37a2). No imports, markup, logic or existing files changed. Load after existing member/shared CSS. Master brief pp. 2-5, 9-10 and V2 HTML guide visual treatments. Background images are inherently decorative, not accessibility objects; no pseudo-element overlay, extra nodes, layout or size changes. Oversized blooms use a strong contrast veil behind content; rendered visual review remains required. V2 split title, logo lockup, calendar chooser, appearance choices and notice require lead markup; no guessed classes. Settings uses existing member data-rights panels, not admin settings.

Member Card: external article radius and shadow only; restore original Classic aliases at article boundary to retain interior colors, white mark and QR. Shared cosmetic controls/states exclude card descendants. No selector targets code, image, quiet zone, or export; existing PNG canvas renderer unchanged. Actual scan and PNG parity pending. No scanner selectors; check-in routes redirect to admin. Lead must keep theme off public/auth/admin and protected QR/pass views. Do not set attribute on html/body. ToastProvider portals to document.body; lead scopes member toast container with attribute, not body. Native modal remains in member tree. No portal wiring.

## Every selector dependency (including media)

- `[data-theme="her"].uss-member-shell`
- `[data-theme="her"] .uss-member-shell`
- `[data-theme="her"] .uss-member-sidebar`
- `[data-theme="her"] .uss-member-nav a`
- `[data-theme="her"] .uss-member-nav a:hover`
- `[data-theme="her"] .uss-member-nav a[aria-current="page"]`
- `[data-theme="her"] .uss-member-content h1`
- `[data-theme="her"] .uss-member-panel`
- `[data-theme="her"] .uss-form-section`
- `[data-theme="her"] .uss-registration-panel`
- `[data-theme="her"] .uss-race-popular`
- `[data-theme="her"] .uss-race-next`
- `[data-theme="her"] .uss-member-identity`
- `[data-theme="her"] .uss-member-completion`
- `[data-theme="her"] .uss-dashboard-section`
- `[data-theme="her"] .uss-member-completion progress`
- `[data-theme="her"] .uss-member-completion progress::-webkit-progress-bar`
- `[data-theme="her"] .uss-member-completion progress::-webkit-progress-value`
- `[data-theme="her"] .uss-member-completion progress::-moz-progress-bar`
- `[data-theme="her"] .uss-member-profile .uss-form-section`
- `[data-theme="her"] .uss-control:not(.uss-member-card *)`
- `[data-theme="her"] .uss-button:not(.uss-member-card *)`
- `[data-theme="her"] .uss-button-primary:not(.uss-member-card *)`
- `[data-theme="her"] .uss-button-primary:not(.uss-member-card *):hover:not(:disabled)`
- `[data-theme="her"] .uss-button-secondary:not(.uss-member-card *)`
- `[data-theme="her"] .uss-button-secondary:not(.uss-member-card *):hover:not(:disabled)`
- `[data-theme="her"] .uss-field-error:not(.uss-member-card *)`
- `[data-theme="her"] .uss-member-save-feedback[role="alert"]`
- `[data-theme="her"] .uss-field-success:not(.uss-member-card *)`
- `[data-theme="her"] .uss-member-card`
- `[data-theme="her"] .uss-registration-history`
- `[data-theme="her"] .uss-registration-list li`
- `[data-theme="her"] .uss-registration-list a`
- `[data-theme="her"] .uss-registration-feedback`
- `[data-theme="her"] .uss-race-header h1`
- `[data-theme="her"] .uss-race-tabs`
- `[data-theme="her"] .uss-race-tabs a[aria-current="page"]`
- `[data-theme="her"] .uss-race-next`
- `[data-theme="her"] .uss-race-hero-title`
- `[data-theme="her"] .uss-race-big`
- `[data-theme="her"] .uss-race-next .uss-race-facts`
- `[data-theme="her"] .uss-race-next .uss-button-secondary`
- `[data-theme="her"] .uss-race-side`
- `[data-theme="her"] .uss-race-count .uss-race-num`
- `[data-theme="her"] .uss-race-fieldset`
- `[data-theme="her"] .uss-race-tag`
- `[data-theme="her"] .uss-race-tag-registered`
- `[data-theme="her"] .uss-race-notice`
- `[data-theme="her"] .uss-race-preview`
- `[data-theme="her"] .uss-race-error`
- `[data-theme="her"] .uss-data-rights-panel`
- `[data-theme="her"] .uss-data-rights-request`
- `[data-theme="her"] .uss-empty-state:not(.uss-member-card *)`
- `[data-theme="her"] .uss-modal`
- `[data-theme="her"] .uss-toast`
- `[data-theme="her"] .uss-toast button`
- `[data-theme="her"] .uss-page-loading:not(.uss-member-card *)`
- `[data-theme="her"] .uss-skeleton:not(.uss-member-card *)`
- `[data-theme="her"] .uss-member-header`
- `[data-theme="her"] .uss-member-header .uss-member-kicker`
- `[data-theme="her"] .uss-member-header .uss-member-menu`
- `[data-theme="her"] .uss-member-header .uss-member-menu:hover:not(:disabled)`
- `[data-theme="her"] .uss-member-header a:focus-visible`
- `[data-theme="her"] .uss-race-next` — (max-width: 767px)
- `[data-theme="her"] .uss-member-identity` — (max-width: 767px)
- `[data-theme="her"] .uss-member-panel` — (max-width: 767px)
- `[data-theme="her"] .uss-race-next` — (max-width: 767px)
- `[data-theme="her"] .uss-race-popular` — (max-width: 767px)
- `[data-theme="her"] .uss-modal` — (max-width: 767px)
- `[data-theme="her"] .uss-race-next` — (forced-colors: active)
- `[data-theme="her"] .uss-member-identity` — (forced-colors: active)
- `[data-theme="her"] .uss-member-card` — (forced-colors: active)

## Existing class source map

| Class | Source |
| --- | --- |
| `.uss-member-shell` | `components/dashboard/member-dashboard.css` |
| `.uss-member-sidebar` | `components/dashboard/member-dashboard.css` |
| `.uss-member-nav` | `components/dashboard/member-dashboard.css` |
| `.uss-member-content` | `components/dashboard/member-dashboard.css` |
| `.uss-member-panel` | `components/dashboard/member-dashboard.css`, `features/race-journey/races.css` |
| `.uss-form-section` | `components/ui/ui.css` |
| `.uss-registration-panel` | `features/event-registration/registration.css` |
| `.uss-race-popular` | `features/race-journey/races.css` |
| `.uss-race-next` | `features/race-journey/races.css` |
| `.uss-member-identity` | `components/dashboard/member-dashboard.css` |
| `.uss-member-completion` | `components/dashboard/member-dashboard.css` |
| `.uss-dashboard-section` | `features/member-dashboard/dashboard.css` |
| `.uss-member-profile` | `components/dashboard/member-dashboard.css` |
| `.uss-control` | `features/race-journey/races.css`, `components/ui/ui.css` |
| `.uss-member-card` | `features/member-card/member-card.css` |
| `.uss-button` | `components/dashboard/member-dashboard.css`, `features/member-dashboard/dashboard.css`, `features/member-card/member-card.css`, `features/race-journey/races.css`, `components/ui/ui.css` |
| `.uss-button-primary` | `features/race-journey/races.css`, `components/ui/ui.css` |
| `.uss-button-secondary` | `components/ui/ui.css` |
| `.uss-field-error` | `components/dashboard/member-dashboard.css`, `components/ui/ui.css` |
| `.uss-member-save-feedback` | `components/dashboard/member-dashboard.css` |
| `.uss-field-success` | `components/ui/ui.css` |
| `.uss-registration-history` | `features/event-registration/registration.css` |
| `.uss-registration-list` | `features/event-registration/registration.css` |
| `.uss-registration-feedback` | `features/event-registration/registration.css` |
| `.uss-race-header` | `features/race-journey/races.css` |
| `.uss-race-tabs` | `features/race-journey/races.css` |
| `.uss-race-hero-title` | `features/race-journey/races.css` |
| `.uss-race-big` | `features/race-journey/races.css` |
| `.uss-race-facts` | `features/race-journey/races.css` |
| `.uss-race-side` | `features/race-journey/races.css` |
| `.uss-race-count` | `features/race-journey/races.css` |
| `.uss-race-num` | `features/race-journey/races.css` |
| `.uss-race-fieldset` | `features/race-journey/races.css` |
| `.uss-race-tag` | `features/race-journey/races.css` |
| `.uss-race-tag-registered` | `features/race-journey/races.css` |
| `.uss-race-notice` | `features/race-journey/races.css` |
| `.uss-race-preview` | `features/race-journey/races.css` |
| `.uss-race-error` | `features/race-journey/races.css` |
| `.uss-data-rights-panel` | `features/member-dashboard/dashboard.css` |
| `.uss-data-rights-request` | `features/member-dashboard/dashboard.css` |
| `.uss-empty-state` | `components/dashboard/member-dashboard.css`, `components/ui/ui.css` |
| `.uss-modal` | `components/ui/ui.css` |
| `.uss-toast` | `components/ui/ui.css` |
| `.uss-page-loading` | `components/ui/ui.css` |
| `.uss-skeleton` | `components/ui/ui.css` |
| `.uss-member-header` | `components/dashboard/member-dashboard.css` |
| `.uss-member-kicker` | `components/dashboard/member-dashboard.css`, `features/race-journey/races.css` |
| `.uss-member-menu` | `components/dashboard/member-dashboard.css` |

48 classes found in current CSS; 25 HER aliases verified against #54. Representative member shell, Overview, Profile, Card, Events, race parts, My Races, Settings, Modal and Toast source inspected. No claim of rendered selector match. White on action 4.98:1; dark boundary on hero 4.97:1; deep accent on light surfaces. No raw action text on hero/lilac/sidebar, dark text on action or ring directly against action without offset. Header uses lemon focus. Hero muted reset to ink; verify composite contrast and all states in browser. Forced-colors removes artwork. Existing responsive layout retained. Lead checks 390/1440 and 320/768/1920, long content, keyboard, dialogs, portal, scanner readability and exported PNG, Classic/public/admin regression. No integrated browser/device tests or screenshots run. Owner approves before activation.
