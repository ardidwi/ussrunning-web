# Homepage particle choreography

Continuation of `feature/home-hero-motion-refinement` at `746c828`; not a homepage
rebuild. Main remained `3f91007f9382599723cefbb987706d387029cbd3` at the final fetch.
The previous motion branch is still unmerged, so the existing branch is retained.
This task explicitly excludes automatic main integration.

## Visible language and scope

The central USS and Monas are now made entirely from canvas particles. Removed:
solid logo disc, concentric rims, orbital planes, reflection overlays, visible Monas
SVG/energy underlay, and static mobile artwork. The existing navigation logo and
background photograph remain separate from the particle artwork. Copy, headings,
CTA destinations, four chapters, native scrolling and distance/progress UI remain.
No fake community metric or partner dataset was added.

## Architecture / files

- `components/HomeMotionExperience.tsx`: existing content, scroll/cache/lifecycle owner; substantially smaller after moving rendering out of React.
- `components/home/ParticleField.ts`: single Canvas 2D renderer, one persistent particle population, frame-independent attraction, internal life, depth, restrained pointer disturbance and short directional trails.
- `components/home/particle-targets.ts`: offscreen image sampling; USS PNG and Monas SVG are references only. Transparent/dark pixels are excluded, with 40% of samples explicitly allocated to contours. Targets are Float32 arrays.
- `components/home/particle-motion.ts`: typed FREE / ATTRACTING / FORMED / DISPERSING / TRAVELING choreography, seeded timing variation, adaptive budgets and mobile framing/progression.
- `components/home/hero-motion.ts`: retained shared easing helpers; obsolete orbit pose removed.
- `app/home-motion.css`: removes conflicting ring/solid-art styling; preserves page and control geometry.
- Existing homepage unit/browser scripts now verify particle formations instead of obsolete orbit/image layers. Earlier evidence remains preserved in the prior task folders.

USS particles arrive from scattered origins across several directions, resolve into
the sampled mark, shimmer during the hold, then leave their targets and stream
diagonally. The **same position buffer and particle IDs** gather into Monas, remain
alive with a restrained traveling red accent, then release toward the later scene.
There is no shape-layer opacity crossfade. Initial formation also runs over roughly
2.6 seconds without waiting for scroll; no interaction is gated by that entrance.

Desktop progression: assemble USS (0–20%), hold (20–35%), disperse/stream (35–50%),
assemble Monas (50–70%), hold (70–85%), release (85–100%). On mobile this same
continuous timeline is mapped to the existing reserved artwork slots so holds are
visible above their copy. Framing caps keep the whole monument below the header.

## Performance / accessibility

Budgets: **1,300 mobile, 2,800 compact desktop, 3,800 wide desktop**; DPR capped at
1.5. Sampling resolution is lower on mobile. Source images are cached; target
generation happens when the density budget changes, not on scroll. Positions,
previous positions and rendering geometry use preallocated typed arrays. Six
batched fills and at most two trail strokes replace thousands of fill submissions.
There are no per-frame React updates or geometry reads, no DOM particle nodes and
no added animation/3D dependency.

Pointer displacement is limited to five pixels and disabled on touch/coarse input.
Reduced motion immediately resolves stable particle USS/Monas targets, without
drift, trails or pointer effects; scroll changes remain available. Offscreen and
hidden-document presentation pauses the renderer. Late target callbacks, observers,
events and RAF are cleaned up. A disconnected-canvas guard also prevents a queued
frame between App Router DOM detachment and passive effect cleanup.

## Executed validation

- `npm run build`: PASS on final product source.
- `node node_modules/typescript/bin/tsc --noEmit --incremental false`: PASS.
- `npm run deps:check`: PASS; no manifest/lockfile change or new install.
- `node --test tests/home-hero-motion.test.mjs`: **23/23 PASS**.
- `node scripts/verify-home-motion.cjs` against local `next start`: **11 cases / 53 assertions PASS**. Includes actual rendered pixel agreement with invisible USS/Monas masks, idle formation, held life, material departure, population preservation, reverse scroll, touch, reduced motion, missing-mask degradation, visibility-handler pause/resume, and App Router remount with **zero orphan draws**.
- Existing `node scripts/verify-home-hero.cjs`, output redirected through `HERO_EVIDENCE_DIR`: **15 cases / 267 assertions PASS**. Obsolete ring/solid-image checks were replaced with single-renderer/no-overlay checks; navigation, text, CTA, focus and scrolling checks are retained.
- Existing `scripts/verify-public-shell.cjs`, only its evidence destination redirected at execution: **80 route/viewport checks, 2 navigation checks, 1 motion check, 4 zoom checks; errors 0**.
- Runtime exceptions **0**, hydration warnings **0**, canvas/animation findings **0** in homepage probes.
- `git diff --check`: PASS. Unsupported Next.js 16 `next lint` was not run or changed.

Matrix: **320, 375, 430, 768, 1024, 1440, 1920**, plus **860/861** breakpoint
boundaries, **1366×500**, **200% CSS zoom**, keyboard/focus/Escape/skip, touch
emulation and live reduced motion. Intrinsic 44px CTA size is verified separately
from subpixel-translated DOMRect rounding. Opening, gather/stream/formed/release,
320px and tablet framing screenshots were reviewed. The renderer teardown defect
found in the stricter App Router test was fixed, not suppressed. Evidence is in
`docs/home-particle-evidence`.

## Limitations / safety

Chromium/local production build and touch emulation only. Physical-device, Safari,
Firefox, long-session heap/battery and sustained FPS profiling remain unvalidated;
no universal frame-rate claim is made. Visibility handling uses a controlled browser
visibility-event probe, not physical tab/device QA. Failed mask loading degrades to
atmosphere/fallback targets; a full reload retries failed cached sources. Future
partner/community data-driven visuals still require authoritative inputs.

No backend, auth, CMS, admin, database, migrations, providers, dependencies or
non-homepage product source changed. No persistent data mutations, migrations,
production email or deployment operations.
Feature branch delivery only; main was not merged or pushed, and deployment/CI
verification is not claimed.

## Logo legibility pass (brand polish)

Owner observation at 1280px: the USS letters formed, but particles filled the letter gaps and S
counters, edges blurred and the ® became a blob. Changes, all homepage-only:

- `particle-targets.ts`: the logo uses `sampleStratifiedMask` instead of random-with-replacement
  sampling. Only solid pixels count (no anti-aliased fringe); a chamfer distance transform erodes the
  mask so every target is at least ~1.5 formed-particle radii (converted through the projection scale)
  inside the letters. 15% of particles (was 40%) form a blue-noise contour band (greedy dart throwing);
  the rest sit on a jittered hex lattice kept clear of the contour points. Mask resolution is now
  1024×384 desktop / 512×192 mobile. Logo targets are flat (z = 0). Output order is a seeded shuffle,
  so transitions stay organic. Monas keeps the previous contour sampler unchanged.
- The ® ring touches the final S, so it is partitioned by a radius constant tied to `/public/uss-logo.png`
  (`LOGO_REGISTERED_MARK`). Superseded by the particle-only pass below: the ® is now particles.
- `particle-motion.ts` `logoHoldAmount()` ramps a "hold" in over the last 20% of assembly and out
  over the first 20% of dispersal. While held, `ParticleField` removes positional jitter and alpha
  twinkle, drops red accents, shrinks particles by 18%, flattens depth, and snaps each particle onto its
  target once within 0.002 units, so the hold is pixel-still. Pointer disturbance is unchanged.
- ~~Legibility fallback: real logo drawn at 20% under the particles, ® at 62%, crisp logo in reduced
  motion.~~ **Removed** — the owner rejected the visible bitmap (see next section).

## Particle-only logo and stronger red motion (owner hotfix, 2026-12-02)

The owner rejected any visible bitmap. The source PNG/SVG are now used **only** for offscreen mask
sampling; nothing is drawn from them on the visible canvas (`data-particle-art` is always `off`, and the
browser QA counts `drawImage` calls on `.uss-motion-canvas` and requires zero, including reduced motion).

- `sampleLogoParticles()` reserves ~12% of logo targets for the ® (sampled inside its ring with erosion
  × `REGISTERED_RADIUS_RATIO` .72) and the rest for USS outside it; the two sets are merged with a seeded
  shuffle and flagged in `registered`. The region partition never erodes a fictitious seam in the
  letters. Formed radius scales with projection (`formedParticleRadius`, .85–1.6px); ® dots are 72% of that.
- During the hold the logo stays white/silver: red accents are suppressed when `hold > .5`.
- Red accents while moving: base ratio 1 in 13 (~7.7%, was 1 in 53); the Monas energy band widens from
  .085 to .19 world units with every 3rd particle red inside it; red trails every 3rd particle at .38 alpha.
  Population budgets are unchanged (1300 / 2800 / 3800).
- Reduced motion is static and particle-only.

Evidence: `tests/home-logo-particles.test.mjs` adds deterministic full-logo sampling (®-region
membership, gap regions empty, z = 0, no duplicate sites) at the 1300/3800 configurations **and** at every
shipped viewport class 320–2560px (budget and projection scale taken from `particleBudget` /
`particleProjection`), so the sampler's shortfall fallback (which would reuse sites) is proven unused.
Red density is asserted at 7–9% base with a denser Monas band.

Evidence: `tests/home-logo-particles.test.mjs` (seeded: known gap regions in the real asset stay
empty, every target is eroded, the ® is never particles, no clumps/holes) and
`scripts/verify-home-motion.cjs` (strict 2px rendered-pixel containment > 97%). The "held logo keeps
internal life" assertions were intentionally replaced by "held logo settles still"; Monas life checks
are unchanged.
