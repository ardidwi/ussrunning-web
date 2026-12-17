# USS HER V2 token and contrast handoff

Source: owner master brief pp. 2-5, 9-10; V2 HTML; DESIGN.md and components/ui/ui.css at `07992505716eb99c074a3535160f8d6b6f5df2db`. New stylesheet components/ui/her-tokens.css is deliberately not imported. One selector, custom property declarations only. Lead owns the authenticated member shell, components, theme resolution, settings and integration. Never place data-theme=her on html/body, a public/auth/admin/scanner subtree or QR content. Preserve Classic tokens, spacing, display/body fonts, 52px existing controls and 44px minimum touch actions. No new dependencies. This is a palette-level calculation, not a rendered WCAG audit.

## Mapping and use

| Existing token family | HER mapping |
| --- | --- |
| --uss-bg / --uss-ground | Canvas #FFF5F8 |
| --uss-surface / --uss-card | Near-white #FFFAFB |
| --uss-text / --uss-muted / --uss-text-muted | Ink / dark muted |
| --uss-control-bg / --uss-control-border / --uss-border / --uss-border-strong | White fields / dark boundary |
| --uss-primary-bg / --uss-primary-text | #DB006A / white (not Classic dark text) |
| --uss-accent / --uss-on-accent | Deep magenta #8B0053 / white, for legible text and badges on all HER light surfaces |
| --uss-focus | Deep magenta on light surfaces; existing shared controls use a 3px outline with 3px offset |
| --uss-danger / --uss-success / --uss-warning / --uss-success-text / --uss-success-border / --uss-attention / --uss-attention-fill | Distinct semantic pairs; retain state text and icons |
| --uss-divider | Decorative separator only, not a required boundary |
| --radius-sm / --radius-md | 12px controls / 20px panels; 16px compact alias available |

The six owner palette colors are exact. Hero, lilac, lemon, sidebar, dark header, pink wordmark and compact radius are semantic HER aliases for lead consumption, not global overrides. Do not redefine --black, --white, --red or the public --uss-red alias; legacy hard-coded styles and member navigation/progress using --uss-red must be reconciled by the lead when wiring. No component selectors or color-scheme rules are added here. Color values are solid, no opacity assumptions. Dark header uses explicit white text and lemon focus; do not inherit light-surface text/focus onto it. A portal outside the theme subtree must remain Classic or receive explicitly scoped member theme from lead; never set global theme to fix it.

## WCAG contrast calculations

WCAG relative luminance from sRGB (linearization threshold 0.04045, coefficients 0.2126/0.7152/0.0722); (lighter + 0.05)/(darker + 0.05). Ratios displayed to two decimals; pass evaluated before rounding. Normal text target 4.5:1; required UI boundaries/focus target 3:1 (large text 3:1 where applicable). Actual proposed solid foreground/background pairs, not measured pixels.

| Use | Foreground | Background | Ratio | Minimum | Result |
| --- | --- | --- | ---: | ---: | --- |
| Normal text | ink #26101F | canvas #FFF5F8 | 16.72:1 | 4.5:1 | PASS |
| Normal text | ink #26101F | surface #FFFAFB | 17.27:1 | 4.5:1 | PASS |
| Normal text | ink #26101F | hero #FF9ED0 | 9.40:1 | 4.5:1 | PASS |
| Normal text | ink #26101F | secondary #E7DCFF | 13.67:1 | 4.5:1 | PASS |
| Normal text | ink #26101F | sticker #FAFFAB | 16.97:1 | 4.5:1 | PASS |
| Normal text | ink #26101F | white #FFFFFF | 17.85:1 | 4.5:1 | PASS |
| Normal text | ink #26101F | attention-fill #FFE0EF | 14.59:1 | 4.5:1 | PASS |
| Normal text | ink #26101F | sidebar #FFE2F0 | 14.78:1 | 4.5:1 | PASS |
| Normal text | muted #594052 | canvas #FFF5F8 | 8.63:1 | 4.5:1 | PASS |
| Normal text | muted #594052 | surface #FFFAFB | 8.91:1 | 4.5:1 | PASS |
| Normal text | muted #594052 | hero #FF9ED0 | 4.85:1 | 4.5:1 | PASS |
| Normal text | muted #594052 | secondary #E7DCFF | 7.05:1 | 4.5:1 | PASS |
| Normal text | muted #594052 | sticker #FAFFAB | 8.75:1 | 4.5:1 | PASS |
| Normal text | muted #594052 | white #FFFFFF | 9.21:1 | 4.5:1 | PASS |
| Normal text | muted #594052 | attention-fill #FFE0EF | 7.53:1 | 4.5:1 | PASS |
| Normal text | muted #594052 | sidebar #FFE2F0 | 7.63:1 | 4.5:1 | PASS |
| Normal text | danger #8A1C36 | canvas #FFF5F8 | 8.55:1 | 4.5:1 | PASS |
| Normal text | danger #8A1C36 | surface #FFFAFB | 8.83:1 | 4.5:1 | PASS |
| Normal text | danger #8A1C36 | hero #FF9ED0 | 4.81:1 | 4.5:1 | PASS |
| Normal text | danger #8A1C36 | secondary #E7DCFF | 6.99:1 | 4.5:1 | PASS |
| Normal text | danger #8A1C36 | sticker #FAFFAB | 8.68:1 | 4.5:1 | PASS |
| Normal text | danger #8A1C36 | white #FFFFFF | 9.13:1 | 4.5:1 | PASS |
| Normal text | danger #8A1C36 | attention-fill #FFE0EF | 7.46:1 | 4.5:1 | PASS |
| Normal text | danger #8A1C36 | sidebar #FFE2F0 | 7.56:1 | 4.5:1 | PASS |
| Normal text | success #24542D | canvas #FFF5F8 | 8.26:1 | 4.5:1 | PASS |
| Normal text | success #24542D | surface #FFFAFB | 8.53:1 | 4.5:1 | PASS |
| Normal text | success #24542D | hero #FF9ED0 | 4.64:1 | 4.5:1 | PASS |
| Normal text | success #24542D | secondary #E7DCFF | 6.75:1 | 4.5:1 | PASS |
| Normal text | success #24542D | sticker #FAFFAB | 8.38:1 | 4.5:1 | PASS |
| Normal text | success #24542D | white #FFFFFF | 8.82:1 | 4.5:1 | PASS |
| Normal text | success #24542D | attention-fill #FFE0EF | 7.21:1 | 4.5:1 | PASS |
| Normal text | success #24542D | sidebar #FFE2F0 | 7.30:1 | 4.5:1 | PASS |
| Normal text | warning #644600 | canvas #FFF5F8 | 8.13:1 | 4.5:1 | PASS |
| Normal text | warning #644600 | surface #FFFAFB | 8.40:1 | 4.5:1 | PASS |
| Normal text | warning #644600 | hero #FF9ED0 | 4.57:1 | 4.5:1 | PASS |
| Normal text | warning #644600 | secondary #E7DCFF | 6.65:1 | 4.5:1 | PASS |
| Normal text | warning #644600 | sticker #FAFFAB | 8.25:1 | 4.5:1 | PASS |
| Normal text | warning #644600 | white #FFFFFF | 8.69:1 | 4.5:1 | PASS |
| Normal text | warning #644600 | attention-fill #FFE0EF | 7.10:1 | 4.5:1 | PASS |
| Normal text | warning #644600 | sidebar #FFE2F0 | 7.19:1 | 4.5:1 | PASS |
| Normal text | attention #7B2448 | canvas #FFF5F8 | 8.99:1 | 4.5:1 | PASS |
| Normal text | attention #7B2448 | surface #FFFAFB | 9.29:1 | 4.5:1 | PASS |
| Normal text | attention #7B2448 | hero #FF9ED0 | 5.05:1 | 4.5:1 | PASS |
| Normal text | attention #7B2448 | secondary #E7DCFF | 7.35:1 | 4.5:1 | PASS |
| Normal text | attention #7B2448 | sticker #FAFFAB | 9.12:1 | 4.5:1 | PASS |
| Normal text | attention #7B2448 | white #FFFFFF | 9.60:1 | 4.5:1 | PASS |
| Normal text | attention #7B2448 | attention-fill #FFE0EF | 7.84:1 | 4.5:1 | PASS |
| Normal text | attention #7B2448 | sidebar #FFE2F0 | 7.95:1 | 4.5:1 | PASS |
| Accent text / link | focus #8B0053 | canvas #FFF5F8 | 8.85:1 | 4.5:1 | PASS |
| Accent text / link | focus #8B0053 | surface #FFFAFB | 9.14:1 | 4.5:1 | PASS |
| Accent text / link | focus #8B0053 | hero #FF9ED0 | 4.97:1 | 4.5:1 | PASS |
| Accent text / link | focus #8B0053 | secondary #E7DCFF | 7.23:1 | 4.5:1 | PASS |
| Accent text / link | focus #8B0053 | sticker #FAFFAB | 8.98:1 | 4.5:1 | PASS |
| Accent text / link | focus #8B0053 | white #FFFFFF | 9.45:1 | 4.5:1 | PASS |
| Accent text / link | focus #8B0053 | attention-fill #FFE0EF | 7.72:1 | 4.5:1 | PASS |
| Accent text / link | focus #8B0053 | sidebar #FFE2F0 | 7.82:1 | 4.5:1 | PASS |
| Required control boundary | border #79556B | canvas #FFF5F8 | 5.92:1 | 3:1 | PASS |
| Required control boundary | border #79556B | surface #FFFAFB | 6.11:1 | 3:1 | PASS |
| Required control boundary | border #79556B | hero #FF9ED0 | 3.32:1 | 3:1 | PASS |
| Required control boundary | border #79556B | secondary #E7DCFF | 4.84:1 | 3:1 | PASS |
| Required control boundary | border #79556B | sticker #FAFFAB | 6.00:1 | 3:1 | PASS |
| Required control boundary | border #79556B | white #FFFFFF | 6.32:1 | 3:1 | PASS |
| Required control boundary | border #79556B | attention-fill #FFE0EF | 5.16:1 | 3:1 | PASS |
| Required control boundary | border #79556B | sidebar #FFE2F0 | 5.23:1 | 3:1 | PASS |
| Offset focus ring | focus #8B0053 | canvas #FFF5F8 | 8.85:1 | 3:1 | PASS |
| Offset focus ring | focus #8B0053 | surface #FFFAFB | 9.14:1 | 3:1 | PASS |
| Offset focus ring | focus #8B0053 | hero #FF9ED0 | 4.97:1 | 3:1 | PASS |
| Offset focus ring | focus #8B0053 | secondary #E7DCFF | 7.23:1 | 3:1 | PASS |
| Offset focus ring | focus #8B0053 | sticker #FAFFAB | 8.98:1 | 3:1 | PASS |
| Offset focus ring | focus #8B0053 | white #FFFFFF | 9.45:1 | 3:1 | PASS |
| Offset focus ring | focus #8B0053 | attention-fill #FFE0EF | 7.72:1 | 3:1 | PASS |
| Offset focus ring | focus #8B0053 | sidebar #FFE2F0 | 7.82:1 | 3:1 | PASS |
| Primary action label | white #FFFFFF | action #DB006A | 4.98:1 | 4.5:1 | PASS |
| Primary hover label | white #FFFFFF | action-hover #B60058 | 6.71:1 | 4.5:1 | PASS |
| Dark accent badge label | white #FFFFFF | focus #8B0053 | 9.45:1 | 4.5:1 | PASS |
| Header text | white #FFFFFF | header #160B14 | 19.23:1 | 4.5:1 | PASS |
| Pink artwork / header | wordmark #FF73BA | header #160B14 | 7.70:1 | 4.5:1 | PASS |
| Dark header focus | sticker #FAFFAB | header #160B14 | 18.27:1 | 3:1 | PASS |
| Action fill boundary | action #DB006A | canvas #FFF5F8 | 4.66:1 | 3:1 | PASS |
| Action fill boundary | action #DB006A | surface #FFFAFB | 4.81:1 | 3:1 | PASS |
| Action fill boundary | action #DB006A | secondary #E7DCFF | 3.81:1 | 3:1 | PASS |
| Action fill alone on hero (not allowed) | action #DB006A | hero #FF9ED0 | 2.62:1 | 3:1 | FAIL - avoid |
| Dark label on action (not allowed) | ink #26101F | action #DB006A | 3.59:1 | 4.5:1 | FAIL - avoid |
| Ring directly against action (not allowed) | focus #8B0053 | action #DB006A | 1.90:1 | 3:1 | FAIL - avoid |
| Action as small text on hero (not allowed) | action #DB006A | hero #FF9ED0 | 2.62:1 | 4.5:1 | FAIL - avoid |
| Action as small text on sidebar (not allowed) | action #DB006A | sidebar #FFE2F0 | 4.12:1 | 4.5:1 | FAIL - avoid |

## Required integration review

- White on #DB006A passes normal text. Ink on #DB006A fails; do not reuse Classic on-accent text. Magenta fill on hero pink is only 2.62:1, so use deep-magenta boundary (--her-action-border, 4.97:1 on hero) or dark ink action with white text, as V2 illustrates. Existing primary button does not guarantee that boundary; lead must wire it. Do not use raw action magenta as small text on pink/lilac/sidebar.
- Offset focus ring must contrast with surrounding light surface, not directly adjacent to magenta fill; use lemon on dark header. Confirm ring visible and unobscured, with native keyboard focus. Keep decorative divider separate from required controls. Do not derive state solely from color.
- Preserve opaque QR background/quiet zone and scanner behavior; no floral overlay. Do not use new colors for barcode or exported Member Card without separate approval.
- Verify actual computed pairs including hover/disabled, links, modal/backdrop, toast, error/empty/loading, chart labels and overlays in both themes at 390/1440, 320/768/1920. Inspect portal scope and no Classic/public/auth/admin drift. No rendered component tests, device tests or integrated visual screenshots performed for this isolated stylesheet. No new global CSS imports or protected changes.
