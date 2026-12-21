# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Two parents (Jake and Kelly) sharing the care of one baby, plus occasional
other caregivers. They use the app on a phone, usually one-handed, often
half-asleep at 5 AM or standing in a dark nursery at bedtime. The primary
case is a pumping mother and a bottle-fed baby around 4 months old, with
enough room to serve newborn through about 12 months.

_Inferred from README.md, DOMAIN.md and the tokens file; not yet confirmed
by Jake in his own words._

## Product Purpose

Answer one question at a glance: what happens next, and how did the latest
bottle or nap change the rest of today? The app projects the day's naps,
wake windows, bottles, pumps and bedtime, re-projects when a real event is
recorded, and shows which parent owns each one.

## Positioning

A forecast, not a log. Recorded events replace guesses and the rest of the
day re-flows from them (predict, don't prescribe). Ownership of each nap
and bottle is part of the plan, so two parents read the same day.

## Operating Context

- Private PWA for one family, realtime sync between two phones.
- Daily destinations are Dashboard, Timeline and Tomorrow. History,
  Settings and Day templates are occasional and live in the header kebab.
- Night use is real: the screen is opened in a dark room next to a baby
  who is falling asleep.

## Capabilities and Constraints

- Next.js App Router, CSS Modules, one token file (`src/styles/tokens.css`).
- Mobile-first, content capped at 480px. Tap targets at least 44px.
- The timeline component stays as it is until Jake picks a replacement. He
  built it deliberately. On 2026-12-21 he asked to see three new versions,
  drawn in `docs/design/timeline-concepts/index.html`.
- The bottom nav holds exactly three tabs on purpose.
- Domain language comes from `DOMAIN.md` and `CONTEXT.md`.

_The 480px column and three-tab nav are documented decisions in the repo;
Jake did not restate them for this refresh._

## Brand Commitments

- Soft, baby, natural colors are binding (Jake, 2026-12-20).
- The palette is Oat, day and night (Jake, 2026-12-21).
- Night mode exists because the app is too bright in the nursery at
  bedtime (Jake, 2026-12-20). It is switched by hand.
- Never the Inter typeface. Roboto (proportional) is the sanctioned
  fallback when a named face is needed.

## Evidence on Hand

- A working app with real components on every route.
- `docs/DESIGN_AUDIT.md` lists known visual issues and acknowledged ones.
- No brand assets, logo system or illustration set exist.

## Product Principles

1. The next thing comes first. Everything else on a screen is secondary
   to what happens next and when.
2. Reality wins. A recorded event always outranks a forecast, and the
   interface should make that difference readable.
3. Usable when exhausted. One hand, low light, no reading required for
   the common action.
4. Calm over clever. Nothing on screen should raise the temperature of a
   hard night.

## Accessibility & Inclusion

Component a11y is gated in CI with axe. Contrast is checked in the
browser-driven design audit, and it has to hold in the dark theme too.
