# Build Status

> Last refresh: 2026-05-18 (evening)
> Repo: `github.com/JakemoCode/baby-day-planner`

## Where we are

The app runs locally against the Firebase emulator suite. Sign-in works
(Google emulator + email allowlist). Dashboard, Timeline, Tomorrow,
History, ArchivedDay, and Settings pages all render on V3.

**V3 engine is the single runtime** as of PR-C1 (2026-05-11). V2 was
wiped wholesale — no back-compat shim, no V2 hooks, no V2 components.
Post-cutover bug-fixes and feature restorations are tracked in
`docs/v3/FAST_FOLLOW.md`.

**Physiology cascade landed (PR #149, 2026-05-15)** — `wakeWindowsMinutes`
is now a cadence sequence (cascade extends to bedtime threshold using
the last WW value); FAB drops the nap option; drawer prompt converts
past-threshold nap edits to bedtime; dashboard CTA swaps to "Start
Bedtime Now" past threshold; pumps render in front of sleep blocks.
See `docs/_archive/superpowers/specs/2026-05-15-physiology-cascade-design.md`.

**Lifecycle simplification + slot ids landed (2026-05-16 campaign,
PRs #165 → #168)** — major reshape of how naps + bedtime persist:

- Slot events use deterministic ids (`id === eventKey === "nap_1"`,
  `"nap_2"`, `"bedtime"`). Eliminates the §F22/F24/F25 bug class.
- Lifecycle vocabulary: `projected | recorded | completed`. `started`
  dropped; `overridden` renamed to `recorded`. "In progress" is now
  a TIME property (`startTime ≤ now < effectiveEnd`), not a state.
- Auto-extend: `effectiveEndOf(event, napLen, now)` extends an
  in-progress recorded nap past its placeholder endTime, capped at
  3 extensions (= `startTime + 4 × napLen`). Render-only — cascade
  cursor uses raw endTime.
- "Start Nap Now" / "Start Bedtime Now" mint full events with
  endTime placeholders (`now + napLen` and `nextDayAt(defaultWakeTime)`
  respectively); "End Nap" and the wake edit do `TIME_EDIT → completed`.
- Render pipeline (`src/v3/ui/renderProjection.ts`) has three passes:
  dream-feed-label → effectiveEnd-bake → putdown-expand. R6.8 gate
  suppresses putdown chips inside in-progress sleep blocks.
- Legacy lifecycle migration at the read seam: pre-#166 `started`
  and `overridden` docs auto-rewrite to `recorded` on load.
- `inProgressNap` / `inProgressBedtime` selectors detect via shared
  `isInProgress` predicate from `src/v3/lib/effectiveEnd.ts`.
- NapActionButton CTA always actionable (defaults to "Start Bedtime
  Now" when nothing else applies); `primary` variant for visibility.

**§F32 landed (2026-05-17)** — `EndOfDayCard` retired; dashboard
always shows stats. `NowBanner` unifies wake-window + in-progress
sleep banners; `NextBottlePanel` and `NextSleepPanel` carry per-day
totals (recorded events only); `NextEventCard` filters vocab to
bottle/nap/bedtime and renders a putdown sub-line on sleep events;
wake gate is a slim `Wake up` CTA; `StartDayButton` is dev-only.
Spec/plan at `docs/_archive/superpowers/{specs,plans}/2026-05-17-f32-retire-eod*.md`.

**Scoreboard dashboard landed (2026-12-22)**: the "one thing at a time"
layout from the Oat looks. `Scoreboard` pins ounces fed and pumped under
the header, `StateLine` replaces `NowBanner` and the End nap button,
`NextEventCard` is the large next event with a Record button, and
`ComingUp` lists the rest of the day. `NextBottlePanel`,
`NextSleepPanel` and `PumpVolumeCard` are gone. Mock-ups at
`docs/design/dashboard-volumes/index.html`.

Wave 9 (PWA manifest + service worker + E2E + design audit) is the
last build wave on the original Plan C roadmap. Not yet started.

## Tomorrow's resume notes (2026-05-19)

**Confirmed merged today (2026-05-18) by this session:**

- **§F2a** — PR #176. Dashboard surface contrast lift (`--color-bg`
  deepened to oat `#f2ebde`; white cards now visibly pop). Stat panels
  got a sage `border-left` per Variant A. Hero times use
  `--color-success` (deeper sage) for stronger read. Eyebrow headings
  bumped to weight-semibold across all three cards.
- **§F2b** — PR #178. Timeline palette: chip dots indicate event type
  (bottle=rust, extra=honey/goldenrod, pump=purple, bedtime=sage-deep);
  honey fills for duration extras; bolder hour-tick labels; 2px owner
  border on chips. Plus mid-flight chip layout fixes (label phase
  switching, cluster right-anchoring, vertical-center via
  `translateY(-50%)`), goldenrod hue tuning, `body { overflow-x:
  hidden }` viewport backstop.
- **§F36** *(was §F37 in commit messages — renumbered during merge)*
  — PR #186. **Owner can now be unassigned.** Root cause was Firestore
  `updateDoc` field-merge dropping the owner-clearing patch. Schema
  migrated: `Event.owner` is now REQUIRED, `{ slot: "none" }` (exported
  as `NO_OWNER`) replaces `undefined` as absence-of-owner. Read-seam
  defaulter auto-promotes pre-F36 docs. Bonus: deterministic id on
  projected→recorded transitions (`recorded_${eventKey}`) fixes the
  wake_window "intermittent owner change" symptom that surfaced during
  click-test. Two new seam tests (PARENT1→NO_OWNER→PARENT2 round-trip
  + two-edit-collapse).

Test count post-merge: ~650 unit + 37 integration.

**Open verification before next code change:**

- **§F2c** *(needs repro check)*: Jake reported earlier today that
  the §F2b chip phase-switch + BottomTab regressed (long labels
  truncate eagerly OR just overflow; bottom nav scrolls off screen).
  Later click-testing on the §F36 dev server showed neither symptom
  — likely a stale-server artifact from a parallel worktree.
  **First action next session**: kill all other `next-server`
  processes, open `main` on a clean port, repro the symptoms. If they
  don't repro → drop the §F2c entry from `FAST_FOLLOW.md`. If they
  do → ~1–2 hour scope fix.

**Likely next priorities** (post-F2c-verify):

1. **§F37 (current numbering) — Smarter chip-label truncation**:
   tiny labels ellipsing-when-they'd-fit-without-the-dots. CSS-standard
   behavior; wants a `ResizeObserver` near-fit suppression. ~30 lines.
2. **§F3 onboarding + §F10 child name/DOB**: blocks any non-Jake
   user. Has not moved.
3. **§F11** (Settings explicit Save button + success feedback) and
   **§F17** (auto-anchor day at `defaultWakeTime`, retire
   `StartDayButton`) — both small, both leverage groundwork laid in
   §F32.
4. **Day-templates page doesn't show putdowns** *(unfiled)* — Jake
   noticed during F36 click-test. Page probably bypasses
   `renderProjection`. Worth filing as a new F-item before working it.
5. **Deploy to dogfood**: Firebase prod + Vercel + smoke. 1–2 evenings.

**Coverage gap worth noting:**

- The timeline page (`src/app/(authed)/timeline/page.tsx`) has ZERO
  RTL test coverage. The PR #186 seam test for the wake_window edit
  flow is repo-layer (Firestore round-trip), not page-handler-layer.
  A real RTL test for the timeline edit flow is a larger lift —
  worth filing when the next edit-flow bug bites.

**Things to be aware of (carrying forward + new):**

- `Event.owner` is now required; `{ slot: "none" }` (`NO_OWNER`)
  is the unassigned representation. Never use `undefined`. Engine
  rules check `isNoOwner(owner)`. `OwnerSlot` (parent1/parent2)
  is unchanged — `defaultOwnerSlot` / `pumpOwnerSlot` in Settings
  still can't be "none".
- `nextDashboardEvent` filters vocab to {bottle, nap, bedtime, pump} and
  skips synthetic putdown render-blocks and anything already started.
- `StartDayButton` is gated on `process.env.NODE_ENV === "development"`.
- `body { overflow-x: hidden; max-width: 100vw }` is a §F2b backstop;
  any new fixed/sticky elements should be verified against it.
- Timeline projected→recorded saves use deterministic id
  `recorded_${eventKey}` to avoid duplicate override docs.
- Many parallel worktrees still exist (`f1-settings-accordion`,
  `f13-template-owner-picker-chrome`, `f16-settings-css-modules`,
  `f39-pr1-tomorrowplan-schema`, `tomorrow-fab`, etc.). Worth a
  `git worktree list` sweep before starting fresh work — multiple
  dev servers on the same port caused real confusion this session.

## Active backlog

Authoritative source: `docs/v3/FAST_FOLLOW.md` (§F1 onward). Items
shipped post-cutover are condensed in `docs/v3/FAST_FOLLOW_COMPLETED.md`.

## Decisions locked (do not re-ask)

- **Auth**: Google sign-in via Firebase, email allowlist (`jake136@yahoo.com`, `kellyrbarber@gmail.com`). Sticky persistence — sign in once per device, ~forever.
- **Theme**: Oat (warm cream / sage / terracotta), chosen 2026-12-21. Night mode is a manual switch in the header menu, remembered per device; it never follows the system or the clock.
- **Time format**: 12-hour AM/PM in UI; engine internal is integer `TimeMin` (minutes since midnight, `≥1440` for cross-day).
- **Touch targets**: spacious (≥44pt), silent UI on actions, error-only toasts.
- **Editing**: tap an event on `/timeline` to open the edit drawer. Read-only view on `/history/[date]` with explicit edit affordance per event.
- **Day Templates**: day-picker (Sat/Sun), timeline rendering, inline owner picker beneath tapped event. Bottle slots derived from settings.
- **FAB type picker**: bottom-sheet, includes Custom (== extra), past-times today only.
- **Engine philosophy** (V3 §0): **predict, don't prescribe.** Engine output is a forecast; bedtime, naps, intervals all flex with reality. Recorded events win — never refuse a save because it conflicts with a projection.
- **Branch protection**: `main` requires PR + passing CI on `JakemoCode/baby-day-planner`. Direct pushes blocked.

## Known runtime gotchas (don't re-litigate)

1. **`process.env.NEXT_PUBLIC_*` direct property access only** — Next.js inlines at compile time. `process.env[name]` ships unchanged and reads as undefined in the browser. Documented in `src/lib/firebase/client.ts` header.
2. **No Proxy on Firestore handles** — SDK does `instanceof` checks on the handle internally; Proxy fails them. Documented in `client.ts` header.
3. **Each Firebase service connects its own emulator at init time** — a global "connect both" guard was a bug because AuthProvider mounts before Firestore is touched.
4. **`exactOptionalPropertyTypes: true`** — never assign `undefined` to an optional field; omit the key (`{ ... }` not `{ key: undefined }`). Use destructure-omit (`const { key: _omit, ...rest } = obj`).
5. **React 19 lint rules**:
   - `react-hooks/set-state-in-effect` — don't sync prop → state in `useEffect`. Use `key` prop pattern or derive directly.
   - `react-hooks/purity` — no `Date.now()` etc. in render. Use lazy `useState(() => Date.now())` or compute in handlers.
6. **`vitest.setup.ts`** sets default Firebase env vars so module-load doesn't crash in unit tests.
7. **Pre-push hook** runs emulator-backed integration tests. Reuses any emulator already on `:8080`; otherwise boots one via `firebase emulators:exec`. Use `pnpm test` (not `npx vitest run`) for the same harness CI uses — `npx vitest run` exposes a flaky `uniqueRecordedKeys` test from order pollution that `pnpm test` does not.
8. **`useEvents` skips subscription when `dayId` is empty** — placeholder strings like `"__no_day__"` were rejected by Firestore as reserved.

## Project conventions reminder

- `.toBeInTheDocument()` is **banned**. Prefer `.toBeVisible()` or behavior assertions. Codified in `frontend-orchestration` plugin's `standards/testing.md`.
- CSS Modules + `tokens.css` only — no inline styles, no runtime CSS-in-JS.
- E2E tests are immutable; fix the component, never the test.
- Per-component branch + PR; never commit directly to main. **Always branch off fresh `origin/main`** — see workspace `git.md` rule.

## How to resume

```bash
# Terminal 1
firebase emulators:start --only auth,firestore --project baby-day-planner-local

# Terminal 2
cd ~/Workspace/baby-day-planner
git checkout main && git pull
rm -rf .next
pnpm dev
```

→ `http://localhost:3000` → sign in as `jake136@yahoo.com` (emulator popup) → app fully usable.

## Resuming with Claude

```
/session-start
```

The skill reads `UI_REQUIREMENTS.md` + `COMPONENT_INVENTORY.md` + this file.
For active backlog and next-action triage, read `docs/v3/FAST_FOLLOW.md`.
