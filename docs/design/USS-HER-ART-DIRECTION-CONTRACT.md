# USS HER V2 / In Bloom — art-direction contract
Owner reference: USS-HER-Global-Experience-and-Calendar-Master-Brief (17 Dec 2026), pp. 2–3, and USS-HER-Calendar-Interactive-Preview-v2. The PDF contains the desktop render; a separate screenshot was not available. The demo switch and fictional races are not product UI.
## Integration boundary
Import her-art.css after her-tokens.css and her-pages.css in the lead's member-only wiring. Existing styles remain the base. Apply `uss-her-page` to the existing content wrapper on the six approved pages only; never on scanner, public, login/join or Control Room. Theme root remains authenticated MY USS. No changes to routes, flag, data, labels, validation, cursor, calendar semantics, QR or account settings logic. Hooks must be neutral in Classic; render optional decorative nodes only in HER. Do not add extra metrics or duplicate headings. Localize visible real text as today.
## Prototype-to-hook map
| Prototype element | Hook / placement | Semantics |
| --- | --- | --- |
| Blush shell / dark header / logo | existing uss-member-shell/header, existing logo wiring | real navigation; keep official logo accessible name |
| Active sidebar pill | existing uss-member-nav link with aria-current=page | real link, not color-only state |
| Sidebar motto “Fast looks good” | uss-her-tagline on optional text | decorative, aria-hidden=true |
| Titlebar | uss-her-heading on existing heading/action wrapper | real controls |
| HER EDITION ✦ | uss-her-sticker on optional span beside kicker, never inside h1 | decorative, aria-hidden=true |
| YOUR NEXT / FINISH LINE. | uss-her-headline on single h1, uss-her-headline-accent on final span | one real heading; use approved copy, no hidden duplicate |
| Upcoming/history counts | existing uss-race-tabs, uss-her-tab-count on visible count inside link | actual counts, include in accessible name once |
| Hero + upcoming grid | uss-her-grid on existing card pair | real sections in source order |
| Pink hero | uss-her-hero-card on existing outer hero | real card |
| Flower corner | uss-her-hero-copy on hero intro wrapper; empty uss-her-hero-art span within it | aria-hidden=true; no focus, no pointer events |
| Race name | uss-her-hero-title on existing h2 | real heading |
| Countdown / goal facts | uss-her-hero-facts on existing facts container; uss-her-fact-value on actual value nodes | real values and visible labels, no invented numbers |
| PLANNING etc. | uss-her-chip on existing status text | real status; retain text and meaning |
| Lilac upcoming card | uss-her-card-soft on existing aside/section | real next race |
| Popular / history list | uss-her-card-surface on outer list panel | actual rows and counts |
| More miles / more smiles | uss-her-tagline on optional lilac footer | aria-hidden=true; no actionable content |
| Lemon theme tip | uss-her-tip on existing appearance hint if present | real text/action; optional decorative sticker hidden |
| Add race / save / calendar | existing uss-button-primary in uss-her-page | real button/link; disabled and focus preserved |
| Calendar chooser / form / empty/error | existing modal, form and state classes; optional uss-her-card-surface on non-QR panels | real content, preserve focus/validation and state announcements |
## Page-by-page placement
| Page | Exact hook targets | 390 vs 1440 |
| --- | --- | --- |
| My Races | content wrapper uss-her-page; titlebar uss-her-heading; h1 uss-her-headline, final span uss-her-headline-accent; sticker span uss-her-sticker; existing tab counts uss-her-tab-count; hero/side parent uss-her-grid; next-race card uss-her-hero-card, heading/meta wrapper uss-her-hero-copy with empty art span uss-her-hero-art, h2 uss-her-hero-title; facts uss-her-hero-facts, each value uss-her-fact-value; status text uss-her-chip; upcoming aside uss-her-card-soft; popular/history panel uss-her-card-surface; optional aside motto uss-her-tagline; appearance hint uss-her-tip | desktop 7:5 grid; mobile single column, 64px reserved flower, wrapped facts/tabs, full width add action |
| Overview | content wrapper uss-her-page; heading wrapper uss-her-heading; existing h1 uss-her-headline and optional final phrase uss-her-headline-accent; identity panel uss-her-hero-card; intro wrapper uss-her-hero-copy with empty uss-her-hero-art; identity heading uss-her-hero-title; existing activity/next-run secondary panel uss-her-card-soft; other panels uss-her-card-surface | desktop existing layout, mobile stack; keep next run prominent, never add statistics |
| Member Card | content wrapper uss-her-page; heading wrapper uss-her-heading; h1 uss-her-headline; existing EXTERNAL frame wrapper uss-her-frame; no hook inside uss-member-card (including QR, photo, ID, export) | frame fits viewport; unchanged QR dimensions/quiet zone and export; no floral art |
| Events + registration detail | content wrapper uss-her-page; heading wrapper uss-her-heading; h1 uss-her-headline; featured event panel uss-her-hero-card (intro uss-her-hero-copy + optional empty uss-her-hero-art); other event cards uss-her-card-soft; registration/detail sections uss-her-card-surface; existing RSVP label uss-her-chip, existing date/capacity values uss-her-fact-value only if labeled in a facts container uss-her-hero-facts | desktop existing cards, mobile stack; no art near check-in code; preserve RSVP and capacity |
| Profile | content wrapper uss-her-page; heading wrapper uss-her-heading; h1 uss-her-headline; existing form sections uss-her-card-surface; existing primary save unchanged class | desktop existing form grid, mobile single column; no art over input, consent or errors |
| Settings | content wrapper uss-her-page; heading wrapper uss-her-heading; h1 uss-her-headline; appearance panel uss-her-card-soft; existing appearance hint uss-her-tip if present; privacy/account panels uss-her-card-surface | desktop existing panels, mobile stacked; radio/select, cursor toggle and sign-out unchanged |
All pages: only sticker, optional taglines and empty flower span are decorative and must have aria-hidden=true. All headings, names, dates, status, tab counts, labels, controls and feedback remain real accessible content. Do not hide a parent containing real data. Use existing heading levels, keyboard order and focus management. The art span must be inside the intro wrapper, not behind facts/actions. If the wrapper cannot be safely identified, omit the optional art until the lead can isolate it.
## Acceptance / limitations
- Palette uses existing tokens: ink on canvas/hero/secondary/sticker/surface; focus on canvas/secondary; white on action-hover/focus; wordmark on header. Darker magenta button and headline text deliberately favor contrast over exact prototype color. No text over SVG. Validate actual computed colors including nested links, disabled controls and any existing inline styles against WCAG 4.5:1.
- Use system Impact/Arial Narrow fallback and italic Georgia for motto, not external handwriting fonts. Only existing magenta bloom SVG is used. Preserve 13px minimum metadata and 44px controls. Existing hero background art is overridden by the new gradient once hooks attach.
- At 390/1440 capture HER and Classic, long names/goals, empty/error/modal, keyboard and reduced motion, zoom, QR quiet zone/export and scanner isolation. Test at 320 too; optional flower disappears below 361px. Confirm no horizontal scroll and no overlap. Check direct nav and every page, including registration detail; do not change business logic.
- This PR is unimported CSS plus contract; CI cannot establish visual parity or integration contrast. Lead must wire hooks and run browser evidence against fixture data; owner approval before rollout. No production interaction.
