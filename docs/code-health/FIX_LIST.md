# Baby Day Planner code-health fix list

Measured 2026-11-04 at commit `54bf3d1` by `scripts/code-health/health.mjs`
(the ten checks from `~/Workspace/code-health-share/CODE-HEALTH-SPEC.md`,
adapted to this repo), plus `jscpd` and `knip`. Seven blind judges ruled
on the 60 judged candidates. Every CONFIRMED verdict below was re-checked
at the cited lines. Numbers come from the script, never from reading code.

## What the numbers say

| Metric | Value |
|---|---|
| Prod files / test files | 139 / 172 |
| Prod code lines | 9,730 |
| History | 185 days, 478 non-merge commits touching src or tests |
| Mutual area pairs (import cycles between layers) | 4 |
| File-level import cycles | 0 |
| Functions over 80 lines | 20 (longest 450, `EventEditDrawerV3`) |
| Highest cognitive complexity | 84 (`EventEditDrawerV3`) |
| Clones (70 tokens, 10 lines) | 23, 510 duplicated lines, 21 of 22 pairs are test files |
| Files over 630 code lines | 4 (one prod, three tests) |
| Non-null `!` assertions in prod | 17 |
| Prod files carrying `§F` tags | 16 (27 lines) |
| Engine spec | 1,122 lines, 85 rule headings, against a 406-line DOMAIN.md |
| Unit coverage (`pnpm test`, 1,028 tests) | 81% lines, 80% branches. Repositories and two hooks show 0% here because only the emulator suite exercises them |

Not a spaghetti codebase by the metrics. The layering is mostly right,
there are no file cycles, duplication is 2%, and the engine rules each
have a real test. The cost is concentrated: one 574-line drawer component
that has taken 36 commits (16 of them fixes), one 207-line timeline
component (29 commits, 17 fixes), and three page components that hold
async write handlers inline. Fix those and the rest is housekeeping.

The spec's checks measure structure. They found five real bugs along the
way (B1 to B5). Jake's own reports added four more (B6 to B9), two of
which are whole features that never worked in production: the tomorrow
plan and history. A pr-grade run over every prod surface then added
seven (B10 to B16) and fifteen P3s, each P2 with a failing test. Two
more came from daily use in November (B17, B18). The list is 18 bugs,
two of them decisions, and the structural work.

## Where it stands (2026-12-25, `origin/main` aac579a)

Every item was re-checked against the code on main, not against PR
titles. Of 45 items: 17 shipped, 3 moot, 3 partly done, 22 open. Every
bug on the original list is closed. What is left there is structure,
lint, tests and docs. The open bugs are the bottle follow-ups below.

| Group | Shipped or moot | Partly | Open |
|---|---|---|---|
| Bugs (B1 to B18) | B1, B2, B3, B4, B6, B7, B8, B9, B10, B11, B12, B14, B15, B16, B17, B18; B5 and B13 moot | none | none |
| Structure (S, H) | S6; S7 moot | S1 (step 1 of 6) | S2, S3, S4, S5, H1 |
| Layering (L) | none | none | L1, L2, L3, L5, L6, L7 |
| Lint and tests (E, T) | none | none | E1, E3, T1, T2, T3, T4, T5, T6 |
| Process and docs (P, D) | none | P4 (6 of 15 rows), D1 (1 of 11 sections) | P1, P2, P3 |

Two shipped items still need something outside the code:

- **B10.** Deployed 2026-12-23, after production was serving the new
  app. Nobody has reloaded and signed in on both accounts since, which
  is the check PR #333 asks for. Child ids a user granted themselves
  before the fix are not removed.
- **B8.** Fixed by filtering in the client, so no index is needed.
  Nobody has opened `/history` in production to confirm.

### Bugs found after this list was written

The December sweep and its grades filed these as follow-ups. They live
in `docs/v3/fast-follow/`, not here. This table tracks where each one
stands on 2026-12-24 (`origin/main` 24ce4fd).

| Item | What a parent sees | State on 2026-12-23 |
|---|---|---|
| F81 | Saving a forecast bottle silently replaces a different logged feed | Shipped: PR #353. With two phones, a second copy that lands in History cannot be deleted; Jake accepted that |
| F88 | A slow save that was cancelled closes the next drawer and drops what was typed | Shipped: PR #346 |
| F82 | A new sign-up logs a permission error, and one time in four the page fails to load | Shipped: PR #348 |
| F90 | The Timeline draws the forecast bedtime on top of a logged late nap | Shipped: PR #351, and PR #361 for the wake-window half (F93) |
| F85 | A bottle interval like 187.5 is saved, and logging a forecast event can then be refused | Shipped: PR #350 |
| F84 | Nothing (two copies of one input) | Shipped: PR #352 |
| F78 | Four screens render text at the wrong size | Shipped: PR #349 |
| F83 | A tomorrow plan autosaves back to draft and does not apply (the B11 decision) | Shipped: PR #358. A confirmed plan stays confirmed and applies; later edits are kept beside it until confirmed or discarded, and a bar on the page says so. Two wrong messages after a refused save are F101 |
| F89 | "Record bottle" on a bottle hours away changes nothing visible | Decided: a bottle saved for later is a forecast the parent set, and later bottles follow it. When nothing is soon the dashboard shows a disabled "No activity soon". Built with F97 |
| F86 | A bedtime first logged after midnight empties today | waits on a design talk; unlikely in this household |
| F87 | The day shifts when a phone changes time zone | waits on a design talk |
| F80 | Changing wake time recalculates events that already passed | Jake chose not to fix. PR #367 ended it for bottles: a wake time change no longer moves passed bottles. Naps still move |
| F97 | A passed forecast bottle stays beside the feed that replaced it, and editing it adds another bottle (Jake's zombie bottles). Three triggers: a feed at or after bedtime, an earlier feed added after the fact, and a feed typed a few minutes ahead | Shipped: PR #367. Passed forecasts are stored bottles; an edit or delete cannot bring one back |
| F99 | One logged feed erases two passed forecasts | Shipped: PR #367 |
| F73 | Moving a forecast bottle hours later leaves a bottle nobody gave counted as fed | Shipped: PR #367 |
| F92 | A feed whose time was corrected can appear twice in History | Shipped: PR #367 |
| F93 | An "awake" band is drawn over a logged nap | Shipped: PR #361. Nap numbers that do not follow the clock are F102 |
| F98 | Clearing a Settings number field saves 0 | Shipped: PR #362. Leftovers are F103, and the two-parents-one-field case is on F11 |
| F107 | On a slow connection a save can be lost, doubled or stuck: the wake drawer cannot be left, "End nap" shows nothing while it saves, and Cancel during "Saving…" then adding again saves two bottles | Parked by Jake 2026-12-25: never seen in real use, and three of the four are not new. Five failing tests, the design and a mock are kept with the note. Its small follow-ups are F108, F109, F110 (needs Jake) and F111 |
| F106 | A default wake time changed within a fraction of a second of opening today is missed, and today opens at the old default | Open, backlog. Left by PR #367's grade |
| F102 | Naps can read Nap 1, Nap 3, Nap 4, and an owner assigned by nap number lands one nap off | Needs Jake: should nap numbers follow the clock, as bottle numbers do |
| F100 | A logged dream feed stays "Dream Feed" after bedtime moves past it, stays out of the bottle chain, and a second "Dream Feed" can appear | Shipped: PR #359 for the stored label, PR #367 for the rest. A logged dream feed is an ordinary bottle |

F81, F97, F73, F92 and F99 are one problem: the app never stores which
forecast a logged feed stands in for, and five places work it out again.
PR #320, PR #332 and PR #353 each fixed one consequence. The next step
is a scope doc against `DOMAIN.md` section 2, not a sixth fix. Jake's
answers to its first draft (2026-12-23) are the spec, and `DOMAIN.md`
sections 2, 5 and 7 carry them: editing a passed forecast edits that
bottle and leaves nothing behind; a bottle added with + never replaces a
forecast; a deleted bottle is gone and deleting one never changes
another; one bottle per feed; bedtime is moved, never deleted. He called
the first draft's matching rules overengineering, so the doc was
reworked to one rule: the past is fixed. Once the clock passes a
forecast bottle it is a stored bottle, and only bottles ahead are
forecast. He has since decided two more things. A wake time entered late
does not drop the first bottle: it is forecast again. Deleting a skipped
bottle leaves the next forecast where it was.

PR #367 built it on 2026-12-24. What a parent notices beyond the
zombies being gone: + always adds and never replaces a forecast; "Reset"
on a bottle is now "Delete"; a feed before waking no longer delays the
first bottle; a save shows when it reaches the server, about 0.2 seconds
online, with "Saving…" in the drawer; and with no connection, deleting a
bottle, editing a passed forecast and changing the wake time are
refused. A slow-connection test run after the merge found four
problems with a save that is waiting on the server (F107). Jake parked
the fix on 2026-12-25. He also decided that a logged dream feed, once
deleted, puts the scheduled one back.

The same sessions filed F91 and F94 to F96 (a refused save shows no
error, stale copy, a doc that disagrees with the code, the worktree hook
path), then F101 and F103 to F105 (two wrong messages on Tomorrow after
a refused save and a wake time that can jump back under fast arrow
presses on a slow computer, Settings leftovers, nap leftovers). F104, a
Tomorrow test that failed about one run in four, was a test that
asserted too early; PR #365 fixed it. PR #345 re-checked the 33 older items against main and
retired 13.

## Verdict summary

| Check | Candidates | Confirmed | Cleared |
|---|---|---|---|
| God objects | 2 | 1 (drawer) | 1 (settings page: one job, 29 leaves) |
| Brain methods | 20 | 7 | 13 (templates, transition tables, cohesive loops) |
| Change coupling | 12 | 2 | 10 (type-checked, already extracted, or feature sweeps) |
| Kind lists | 1 | 0 | 1 (exhaustive switches, `tsc` catches a miss) |
| Duplication | 22 pairs | 6 groups | 0 |
| Navigation | 3 | 1 | 2 |

## pr-grade surface run (2026-11-04)

Six `pr-grade:grade` agents, one per surface, base = root commit, head
= `54bf3d1`, every lens held by someone. Full merge output in
`docs/code-health/grade-merge.txt`; scanner output in
`docs/code-health/check-then-act.txt`; caller lists under
`docs/code-health/callers/`.

```
## Grade

Mode: fan-out
Graded: 54bf3d15ed1c7f2bbd08c348f26cc44f44345365
Score: 3/5
Blocking: eight proven P2s across seven surfaces, two of them design decisions (B11, B13)
Verified and clear: L2, L3, L5, L9
Could not verify: B8 (production index, needs the deployed app), B10 (rules, confirmed by reading, no emulator run)
```

| Surface | Score | Proven P2 | Item |
|---|---|---|---|
| hooks | 3/5 | Clear plan resurrected by autosave | B14 |
| hooks | 3/5 | Failed rollover never retried | B15 |
| repos | 3/5 | `promoteFromPlan` drops an extra and reports success | B4 |
| shared | 4/5 | Escape in a nested confirm discards the drawer edit | B2 |
| pages | 4/5 | Wake confirm re-rolls today's day without the plan | B9 |
| engine | 3/5 | Zero wake window plus daycare throws CONVERGENCE, no error boundary | B12 |
| engine | 3/5 | Engine emits a dream-feed bottle DOMAIN.md says does not exist | B13 |
| views | 4/5 | Sleep panel reads actuals, banner reads the projection | B5 |

The 15 P3s are bundled under P4. Two "could not verify" P2 guesses
were settled by reading: B8 (index) stays a guess until someone opens
`/history` in production; B10 (rules) is confirmed from
`firestore.rules` lines 41-52.

What the run cost: about 900k subagent tokens and 25 minutes wall
clock, against six surfaces and 139 prod files. Every P2 came with a
failing test the grader wrote and ran in its proof copy.

## Fix process for every item

1. Branch off fresh `origin/main`. Write the failing test first (engine,
   helper, or seam test per `AGENTS.md`).
2. Implement. Run `pnpm test`, and `pnpm test:integration` when the item
   touches `repositories/`, `firestore/` or `lifecycle.ts`.
3. Commit. `/pr-grade` is the review (Jake, 2026-11-05: it is a
   correctness review too; `/code-review high --fix` runs only about
   every fifth PR as a sanity check). Keep declined findings with
   reasons.
4. The mode column below is what `grade_prep.py` will pick
   once `.claude/pr-grade.json` names the silent-failure paths (item P2).
   Silent paths grade as subagent or fan-out; ordinary UI grades in-thread.
   Lenses that matter most here: L4 (every other caller: the engine
   helpers and selectors have many), L8 (failure direction: every
   `catch` and fallback), L9 (old state: Firestore docs written by older
   code, which is the `## Contaminated data` rule in `AGENTS.md`).
5. Fix, re-grade from the fix commits, repeat until no P1 or P2. Paste the
   `## Grade` block in the PR body.
6. UI items get `/click-test` steps in the PR body and in chat.

Write-path items (B1, B4, S2) also carry the `## Contaminated data`
section from `AGENTS.md`.

## Sizes

- **sm**: under two hours, one PR, one or two files.
- **m**: half a day to a day, one PR.
- **l**: two to four days, two or three PRs.
- **xl**: a campaign. Scope doc first, then PRs. The step-back rule applies.

## XL

### S1. Split `EventEditDrawerV3` (god object, brain method, hotspot #1) (step 1 shipped, PR #334)

- Status 2026-12-23: Steps 2 to 6 are open. `validateForm` and the
  inline bedtime `Event` are still in the component, which has grown to
  about 500 lines (268-772), and no scope doc exists.
- Where: `src/v3/components/shared/EventEditDrawerV3.tsx` (574 code
  lines, component body 239-688, cognitive complexity 84, 13 props).
  Sibling test: 1,601 code lines.
- Evidence: 36 commits, 16 fixes. Three jobs in one file: form validation
  rules as pure functions at 78-165 (nap pre-wake guard, same-type overlap,
  bottle 10-minute proximity); nap-to-bedtime conversion building a domain
  `Event` inline at 404-428 (id, eventKey, `endTime = nextDayAt(defaultWakeTime)`,
  lifecycle); field rendering and dialog copy at 169-237 and 447-687.
  The save chain is order-dependent: `handleSave` (365-402) calls
  `formToEvent`, sanitizes if `futureProjected`, checks `crossedThreshold`,
  stashes `pendingPastThresholdNap`, which `handleConfirmChangeToBedtime`
  consumes. None of it is testable without mounting the drawer.
- Fix, in order, each its own PR:
  1. `useEscapeKey(open, onEscape)` shared hook (also closes bug B2).
  2. `drawerValidation.ts` with `validateForm` and its unit tests, moved
     out of the component.
  3. `napToBedtime(nap, defaultWakeTime, now)` into `formToEvent.ts`,
     next to the existing builders. This is the piece that follows
     `AGENTS.md` "events that copy an existing type".
  4. `deriveDrawerFlags` (303-320) as a pure function, `useShortNapGuard`
     (353-363, 442-445).
  5. `DrawerFields` child component for 447-589.
  6. Split `EventEditDrawerV3.test.tsx` by the same seams.
- Scope doc first: `docs/v3/DRAWER_SPLIT_SCOPE.md`, listing every old
  behavior and its new home, per the rewrite rule in `behavior.md`.
- pr-grade: subagent per PR (touches `formToEvent`, `lifecycle` callers).
  L4 on every `formToEvent` and `useDrawer` caller.

### T4. Split the three test files over 1,000 code lines

- Where: `src/v3/engine/rules/bottles.test.ts` (1,762), 
  `EventEditDrawerV3.test.tsx` (1,601), `naps.test.ts` (1,032). All three
  are also the top hotspots by score (32, 27 and 20 commits).
- Evidence: a 1,700-line test file is read whole by every agent that
  touches the rule family. Nothing enforces a cap today.
- Fix: split by rule number (`bottles.cascade.test.ts`,
  `bottles.overnight.test.ts`, `bottles.identity.test.ts`) and keep the
  cascade invariant block in one named file. Do the drawer test split
  inside S1. Then add `max-lines` (E1) so it holds.
- pr-grade: in-thread (tests only), but run `pnpm test` under the CI
  harness, since `npx vitest run` exposes the order-pollution flake.

## L

### S2. Welcome page: three jobs and two duplicated literals

- Where: `src/app/(signed-in-no-child)/welcome/page.tsx#WelcomePage`
  (285 lines, cognitive 38).
- Evidence: step state machine (44-65, 175-306), preview projection
  (68-112), and a four-document Firestore commit (114-171) in one
  component. The owners block with "Parent 1" / "Parent 2" fallbacks is
  written at 75-79 and again at 127-131. The `Day` literal is written at
  85-95 and again at 136-146. The preview is checked by eye only;
  `page.test.tsx:89` asserts the batch, not the preview, so the two can
  drift silently.
- Fix: `createChildWithFirstDay(db, uid, input)` in
  `src/v3/repositories/children.ts` (one `buildInitialSettings` and one
  `buildDay` used by both preview and commit), a `useWelcomeSteps` hook
  or three step components. Share the preview builder with S4.
- pr-grade: subagent (writes four docs in one batch; L8 on partial
  failure, L9 on children created by the current code).

### S3. Dashboard page: write handlers inline in the render function

- Where: `src/app/(signed-in-with-child)/page.tsx#DashboardPage`
  (166 lines, 28 commits, 12 fixes).
- Evidence: `handleEndNap` (85-95) re-keys an engine id to a recorded id
  then runs the `TIME_EDIT` lifecycle reduction; `handleConfirmWake`
  (97-108) closes the sheet then calls `startNewDay` with
  `freezeForecast` from `projected`; `handleStartDay` (109-124, dev only)
  deletes every event before replacing the day doc, and the order matters
  because the deterministic `dayId` would collide. Each is tested only by
  mounting the page with every repository mocked (`page.test.tsx:258`,
  `:313`). The delete-then-start order has no test.
- Fix: `useDashboardActions(deps)` hook returning `endNap`,
  `confirmWake`, `startDay`, with hook tests that use the real
  `projectDay` (the `AGENTS.md` seam-test rule). `useDashboardDerived`
  for 65-81.
- pr-grade: subagent. L1 (abandoned work: the delete loop before start),
  L4 on `startNewDay` callers.

### S5. TimelineV3: viewport math, scroll, ticks and block sizing in one body

- Where: `src/v3/components/Timeline/TimelineV3.tsx#TimelineV3`
  (207 lines, 29 commits, 17 fixes).
- Evidence: viewport max/min/origin/height math with the
  `DEFAULT_VIEWPORT_END` and midnight cap (143-172); scroll-to-now DOM
  geometry (177-198); hour ticks (213-219); per-block clamped end, 20/24
  px floors and tap gating (249-261). The scroll effect has no test
  (`TimelineV3.test.tsx` contains no scroll case). 17 fix commits on one
  file is the "many small fixes patching one abstraction" signal from the
  step-back rule.
- Fix: `computeViewport(events, opts)`, `hourTicks(origin, end, pxPerMin)`
  and `blockRect(event, opts)` as pure functions in
  `components/Timeline/layout.ts` with unit tests; `useScrollToNow(ref)`
  hook. Component becomes a template.
- pr-grade: in-thread (render only), L4 on `expandPutdownBlocks` callers.

### B9. The morning wake confirm throws the tomorrow plan away (shipped, PR #339)

- Status 2026-12-23: `rolloverToToday` in `days.ts` replaced the wake
  confirm. `PromoteTomorrowButton.tsx` is still in the tree with no
  caller.
- Where: `src/app/(signed-in-with-child)/page.tsx:97-108`
  (`handleConfirmWake`), `src/v3/hooks/useReconcileActiveDay.ts:52-66`,
  `src/v3/repositories/days.ts:264` (`startNewDay`).
- Evidence: two rollover paths disagree. The reconcile hook, on mount
  and when `today` advances, promotes a confirmed plan with
  `promoteFromPlan` (wake time, template, owner overrides, extras).
  The wake CTA, which `decideMode.ts:19` calls the sole entry to the
  morning flow, calls `startNewDay` directly with a `day-${Date.now()}`
  id, the current day's `templateId`, no `ownerOverrides` and no
  extras. If the reconcile already promoted at midnight, the confirm
  archives that promoted day (an archived entry dated today) and
  replaces it with a plain one. If it did not, the confirm is the
  rollover and never reads the plan. Either way the plan's contents
  never reach the day the user wakes into, which is the "never
  promoted" symptom. The `Date.now()` id also bypasses the
  deterministic-id idempotency the comment at `days.ts:233` promises.
  `PromoteTomorrowButton` is rendered nowhere (knip).
- Fix: one `rolloverToToday(db, childId, { wakeTime, freezeForecast })`
  in the repository that reads the active day and the confirmed plan
  and decides: active day is already today, so `editWakeTime` only;
  otherwise `promoteFromPlan` when a confirmed plan exists, else
  `startNewDay` with the deterministic id. Both the hook and the CTA
  call it; `handleConfirmWake` passes the wake time, nothing else.
  Emulator test: confirm a plan with one extra and one override, roll
  the date, tap wake, assert the active day carries both and history
  has no day dated today. `## Contaminated data`: archived days with a
  duplicate date and `day-<timestamp>` ids; `listArchivedDays` already
  dedupes by date, so waive, but say so.
- pr-grade: fan-out (repository transaction, hook, dashboard). L1 and
  L7 on the two paths racing at midnight, L4 on `startNewDay` callers,
  L9 on days written by the old path.

### B7. Projected naps cannot be skipped (shipped, PR #319)

Shipped 2026-11-05 as R3.11: `Day.suppressedNapKeys`, an engine skip
before the cascade, a "Skip today" drawer action with a "Skipped
today" restore row. Original analysis follows.

- Where: `src/v3/components/shared/drawerDeletePolicy.ts:44-47` returns
  `"none"` for any engine-emitted (`proj_`) id, so the drawer shows no
  destructive control on a projected nap. `DOMAIN.md` has no sentence
  about a missed nap; the original model assumed none are.
- Evidence: Jake, 2026-11-04. Daycare days miss naps. Today the only way
  to make the cascade skip a slot is to record something else over it.
- Fix, in order: `DOMAIN.md` §3 gets the sentence first (naps are
  missed, daycare is the common cause, the cascade continues from the
  next real sleep). Then `Day.suppressedNapKeys` beside the existing
  `suppressedRecurringIds` and `suppressedDaycareDay`, an engine rule
  that drops a suppressed slot before the cascade re-projects, a
  "Skip today" action through `hasSuppressionDelete`, and the
  dashboard and timeline rendering of a skipped slot. Cite the new
  R-number in the tests.
- pr-grade: fan-out (schema, engine, repository, drawer). L9 on days
  written before the field existed, L4 on `drawerDestructiveAction`
  callers.

### P2. Set up pr-grade for this repo

- Where: new `.claude/pr-grade.json` and `.claude/pr-grade-lenses.md`,
  new `.github/workflows/pr-grade-check.yml`.
- Evidence: neither file exists, so every grade today uses generic
  lenses and the selector's default path classes.
- Fix:
  - `silent`: `src/v3/repositories/**`, `src/v3/firestore/**`,
    `src/v3/lifecycle.ts`, `src/v3/engine/**`, `firestore.rules`,
    `.husky/**`, `scripts/**`, `.github/workflows/**`.
  - Lens file restating L9 as the `## Contaminated data` rule
    (Firestore docs written by older code are the old state), L3 as
    "which modules may call a repository write", L4 naming
    `projectDay`, `formToEvent`, `useDrawer`, `startNewDay` and
    `renderProjection` as the wide-caller functions, and the proof recipe
    as a failing vitest case run in the proof copy (emulator-backed for
    repositories).
  - `formats`: none yet. `scripts/dump-firestore.mjs` could later supply
    recorded instances for `history_replay.py`.
  - Copy the check workflow and make it required once two or three PRs
    have carried a `## Grade` block.
- Size is l because the lens file needs the real caller lists and one
  dry run on a small PR (B1 is a good first candidate).

## M

### B6. Validation errors show on valid values while the save is in flight (shipped, PR #321)

Shipped 2026-11-05. The cause was deterministic: the events hook applies the saved copy optimistically and a projected source gets a new id on save, so the drawer flagged the event against itself every time. Original analysis follows.

- Where: `EventEditDrawerV3.tsx:322-329` (validation runs every render
  from live `existingEvents`, excluding only `sourceEvent.id`),
  `useDrawer.ts:89-134` (`onSave` awaits `saveEvent` and closes the
  drawer only after the write resolves).
- Evidence: saving a projected event writes it under a `recorded_` id
  (`recordedIdForEvent`). The subscription echoes that doc into
  `existingEvents` before the await resolves, the form still excludes
  the old `proj_` id, so the overlap check at 138-148 and the bottle
  10-minute check at 152-161 flag the event against its own saved copy.
  "Overlaps Nap 2" appears on a form that was valid. The drawer has no
  in-flight state, so the Save button also accepts a second click.
- Fix: a `saving` state set before the await that disables the form and
  the buttons and suppresses validation display, and close the drawer
  before the write returns (the subscription owns the result). Also
  exclude by `eventKey` as well as `id` in `findIntervalOverlap` and
  the bottle check, so identity changes never self-collide. Seam test
  in `src/v3/__tests__/`: save a projected nap, resolve the write after
  the echo, assert no error text at any point.
- pr-grade: in-thread, then `/click-test` on a slow emulator. L1 and L7
  are the lenses (the window between click and close).

### B18. Retroactive bottles are refused, duplicated, or vanish (shipped, PR #320)

Shipped 2026-11-05 as R5.14. The rule that landed: if the nearest
forecast feed falls before or at the logged time, within one interval,
it yields; if the nearest one is still ahead, that one yields instead
and the forecast carries on from the logged feed. Bottles are out of
the `eventKey` dedupe and reconcile, the freeze is create-if-absent.
Original analysis follows.

- Where: `evaluator.ts:239-243` (past forecast slots flipped to
  `recorded` in the projection only, id still `proj_bottle_t<T>`),
  `EventEditDrawerV3.tsx:152-163` (10-minute check counts those
  phantoms because `DrawerShell.tsx:35` passes the projection),
  `bottles.ts:175-176, 188-209` (a plain FAB bottle never absorbs a
  slot), `renderProjection.ts:80-99` and `repositories/events.ts:77-105`
  (dedupe and delete by `eventKey`, which each client computes as
  `bottle_{max+1}` from its own view, `createEventTemplate.ts:94-113`),
  `lib/forecastSnapshot.ts:23-33` (day close freezes phantoms into
  history with `tx.set`).
- Evidence (Jake, 2026-11-05; research agent with a `projectDay` plus
  `renderProjection` probe): three symptoms, two causes.
  - Refuse: at 15:30 with no bottles logged, the screen shows three
    past forecast slots as recorded. Logging 13:20 from the daycare app
    hits "Within 10 min of Bottle 3 (1:15 PM)", a bottle nobody
    recorded, and Save is disabled.
  - Duplicate: logging 14:05 keeps the 13:15 phantom beside it (the
    cascade only absorbs for a `realizedForecast` edit). Both count in
    totals. At wake confirm the freeze writes the phantom into history
    for good. A time-edit of an already-recorded slot loses the tag
    (`useDrawer.ts:125-127`) and the freeze can then overwrite the
    user's doc, since the id still names the old time.
  - Disappear: two devices logging different feeds with the same
    computed `eventKey` (`bottle_9`) collapse to one in the render;
    the next dashboard mount deletes the loser doc. Winner is logging
    time, not feed time.
- Decision needed: BOTTLE_SPEC §4 says a FAB-added bottle is an extra
  and never realizes a forecast slot, on the DOMAIN §2 ground that
  babies don't skip feeds. A feed logged after the fact is the
  household correcting the record, so the slot it corresponds to
  should yield. Recommend: a FAB bottle with `startTime <= now`
  realizes the nearest past unpersisted slot within one interval
  (tag it `realizedForecast`), and DOMAIN §2 gets the sentence.
- Fix, in order: (1) exclude `proj_` ids from the 10-minute check;
  (2) the realize rule above, with a bottles.test case citing the
  R-number; (3) tag the recorded-slot time-edit path; (4) drop
  bottles from `eventKey` dedupe and reconcile, since ADR-0007 says
  bottle identity is the doc id; (5) make the freeze create-if-absent.
  `## Contaminated data`: phantom `recorded_bottle_t*` docs frozen
  into archived days, and loser docs already deleted; waive the
  deletions, and offer a one-off script to flag frozen phantoms.
- pr-grade: fan-out (engine, drawer, repository, freeze). L4 on every
  `isRecorded` caller, L9 on frozen days.

### B17. Days roll over at 7:00 when the setting says 6:15 (shipped, PR #318)

- Where: `useDayPageState.ts:51`
  (`useReconcileActiveDay(childId, today, settings?.defaultWakeTime ?? 7 * 60)`),
  `useReconcileActiveDay.ts:38-42, 58-66`.
- Evidence (Jake, 2026-11-05): wake set to 6:15, days start at 7:00.
  7:00 reaches a day doc through one code path only: the reconcile's
  fallback when the settings snapshot has not arrived. On a cold open
  after midnight the reconcile effect fires in the same commit as the
  settings subscription, runs two server reads, then writes
  `wakeTimeRef.current`. Firestore here uses the default memory cache
  (`client.ts:29`, no persistence), so every open is a network race.
  The welcome, wake confirm and edit-wake paths all carry the real
  value. Confirm in the Firebase console: today's day doc `wakeTime`
  is 420 and `settings/current.defaultWakeTime` is 375.
- Fix: do not run the rollover until settings have loaded. Gate the
  effect on `settings !== null` and pass `settings.defaultWakeTime`,
  no fallback; and enable `persistentLocalCache` so the first snapshot
  is instant on every open after the first. Hook test with the
  settings snapshot resolving after the active-day read.
- pr-grade: subagent (hook that writes the day doc). L7 on the new
  gate, L9 on days already created at 7:00 (EditableWakeTime fixes
  today; past days are history and stay).

### B11. A saved tomorrow plan never promotes unless it was also confirmed (decision) (shipped, PR #337 and PR #358)

- Status 2026-12-23: The autosave-over-confirm race is fixed. Jake
  decided the rest: Confirm stays, a confirmed plan keeps applying, and
  edits made after it are pending until confirmed again, with the page
  saying so. PR #358 built it and deleted `useAutosaveTomorrowPlan.ts`,
  so the paths below are the code as it was. F83 holds the decision.
- Where: `src/v3/hooks/useAutosaveTomorrowPlan.ts:43` (every autosave
  writes `status: "draft"`), `useReconcileActiveDay.ts:59` (promotes
  only `status === "confirmed"`), `tomorrow/page.tsx:164-171` (Confirm
  button, disabled until the form has edits and again once confirmed),
  `useTomorrowPlanState.ts:84-98`.
- Evidence: Jake, 2026-11-04: "a saved tomorrow is never promoted so we
  just don't use it". Filling the form autosaves a draft. A draft is
  inert by design. The only signal is the status label. A debounce
  pending when Confirm is tapped fires 250 ms later and writes `draft`
  over the confirmed plan (the confirm comment at 85-86 guards the
  reverse race only).
- Decision needed: promote any plan for today at rollover and delete
  the Confirm button, or keep Confirm and make the draft state loud on
  the dashboard. Recommendation: the first. Fewer moving parts, and it
  matches how the household uses it.
- Fix (first option): reconcile promotes `plan` when it exists for
  today, whatever its status; drop `status` and `confirmedAt` from the
  schema with a defaulter that ignores them on read; remove the button
  and `confirm()`. Fold B9 and B15 into the same `rolloverToToday`.
- pr-grade: subagent (schema plus hook). L9 on plans written with a
  status, L7 on the autosave debounce.

### B14. Clear plan is resurrected by autosave (shipped, PR #337)

- Where: `src/v3/hooks/useTomorrowPlanState.ts:64` (the `clearing`
  guard lifts when the plan snapshot goes null), `:104` (the awaited
  delete), `:112` (`form.reset()` after the await).
- Evidence (proven by the hooks grader, failing test): Firestore's
  latency compensation delivers the null snapshot as soon as the delete
  is issued, before the server acks. The guard lifts, the form still
  holds the old values, `hasEdits` is true, and the 250 ms autosave
  writes the pre-clear draft back after the delete. The emulator test
  in `tests/integration/hooks/useTomorrowPlanState.test.tsx` passes
  because the emulator acks in under 250 ms.
- Fix: lower `clearing` when the delete promise settles, and cancel
  the pending debounce in `clear()`. Unit test with a pending delete
  and fake timers (the grader's proof shape).
- pr-grade: in-thread. L7.

### B15. A rollover that fails once is never retried (shipped, PR #339)

- Where: `src/v3/hooks/useReconcileActiveDay.ts:71` (catch logs, sets
  `error` and `done`), effect deps `[childId, today]`,
  `useDayPageState.ts:51` ignores both return values.
- Evidence (proven by the hooks grader, failing test): `startNewDay`
  rejects once on a bad connection after midnight and nothing re-runs
  the effect; `useCurrentLocalDate` sets the same string on focus so no
  re-render. The app stays on yesterday's day until a full reload. This
  is the only rollover the household actually runs (the dashboard CTA
  is rarely tapped), so it carries the tomorrow feature.
- Fix: retry on `online` and `visibilitychange`, with a short backoff,
  and surface `error` on the dashboard. Part of `rolloverToToday`.
- pr-grade: subagent. L1.

### B12. Zero wake window plus daycare crashes the projection (shipped, PR #335)

- Where: `src/v3/engine/rules/daycare.ts:109` (R21.2 shifts a daycare
  event out of a nap one hop per pass), `evaluator.ts:230` (throws
  `EvaluationError CONVERGENCE` at 16 passes), `settings/page.tsx:405-411`
  (`WakeWindowsRow` accepts 0 and negatives), `useV3Projection` has no
  try/catch and `src/app` has no `error.tsx`.
- Evidence (proven by the engine grader, failing test): wake windows
  `[95, 0]`, default nap length, daycare on Monday 09:00-16:00. R3.1
  emits back-to-back naps, the daycare chip hops down the whole chain,
  passes exceed 16, `projectDay` throws, dashboard and timeline stop
  rendering until the setting changes. A 20,000-case fuzz with wake
  windows of 30 or more never threw.
- Fix: clamp wake windows to a minimum in the settings row and the zod
  schema (DOMAIN.md §1 has no zero-length wake window); cap the R21.2
  shift to one hop; add `src/app/error.tsx` so an engine throw shows a
  message instead of a blank page.
- pr-grade: subagent (engine and schema). L8.

### B13. The engine emits a dream-feed bottle the domain says does not exist (decision) (decided: keep, PR #340)

- Status 2026-12-23: Jake kept the scheduled dream feed and `DOMAIN.md`
  §5 now says so. Left over: `ENGINE_SPEC.md` still says no engine
  logic, the rule still uses id R5.5, and a `dreamFeedTime` before
  bedtime still emits a bottle labelled "Dream Feed".
- Where: `src/v3/engine/rules/bottles.ts:354` (`RuleDreamFeedEmit`, id
  R5.5), its eventKey, cascade exclusion, renumber and recorded-id
  paths; `src/v3/ui/dreamFeedLabel.ts:2` ("zero engine logic").
- Evidence (proven by the engine grader): DOMAIN.md §5 says the dream
  feed is the first bottle after bedtime, labelled at render time, with
  no scheduling logic. ENGINE_SPEC lists Dream Feed under Removed
  Concepts and R15.1 says the rule was removed. The code still appends
  a projected `bottle_dream` at `settings.dreamFeedTime`; with
  dreamFeedTime 17:00 and bedtime 19:00 it labels a 17:00 bottle
  "Dream Feed". The rule id R5.5 also collides with ENGINE_SPEC's R5.5
  (renumbering).
- Decision needed: DOMAIN.md wins per `AGENTS.md`, so delete the rule
  and its identity paths, or rewrite DOMAIN.md §5 if the household
  wants a scheduled dream feed. Recommendation: delete. This is the
  step-back canary (spec and domain both say no, code says yes).
- pr-grade: fan-out (engine, schema, drawer delete policy, settings
  UI). L4 on every `isDreamFeed` caller, L9 on recorded
  `bottle_dream` docs.

### B10. Any signed-in user can grant themselves access to any child id (shipped, PR #333; deployed 2026-12-23)

- Status 2026-12-23: Merged and deployed. The sign-in check on both
  accounts has not been done. Ids self-granted before the fix are not
  removed.
- Where: `firestore.rules:52` (`allow read, write` on `users/{uid}` with
  no field constraints), `:41-44` (`isLinkedToChild` trusts
  `childIds`), `:82` (invites readable by any signed-in user by token).
- Evidence (confirmed by reading; the repos grader could not run the
  emulator): writing `childIds: [<id>]` to your own user doc passes
  every `canAccessChild` check for that child. Invite expiry, single
  use and creator checks gate the invite doc only. Enumeration is
  blocked (no list rule), so it needs a leaked child id or token. No
  test in `tests/integration/rules.test.ts` denies a self-granted id.
- Fix: rules test first (deny an update that adds a child id). Then
  allow `childIds` to change only when the same write consumes a
  matching invite: the consumer transaction writes the token into the
  user doc and the rule checks `getAfter(invites/<token>).consumedBy ==
  uid` and `childId` matches the added id. Onboarding keeps the
  creator path.
- pr-grade: subagent (rules are silent-failure code). L3, L9.

### B16. Events from the previous day are served as today's actuals until the first snapshot (shipped, PR #330)

- Where: `src/v3/hooks/useV3Events.ts:33`.
- Evidence (proven by the hooks grader): the subscription swaps when
  `dayId` changes but `events` is not reset and `loading` not raised, so
  day-1's events (including its recorded bedtime) feed `projectDay` as
  day-2 actuals for one round trip. `useDayPageState.ts:46-49` names
  this mixing as the bug §F68 fixed, and it is half fixed.
- Fix: reset `events` to `[]` and `loading` to true on `dayId` change.
- pr-grade: in-thread. L5.

### B4. `promoteFromPlan` swallows failed extra-event writes (shipped, PR #339)

- Where: `src/v3/repositories/days.ts:367-383`.
- Evidence: each extra is written in its own `setDoc` inside a `try`
  whose `catch` only logs, then the function returns success. A user's
  tomorrow extras can vanish with no UI signal. Fails open on a write.
- Fix: write the extras in the same batch as the day, or collect
  failures and return them so the page can show the error. Add an
  emulator test that makes one `setDoc` fail. `## Contaminated data`:
  days with missing extras cannot be detected after the fact; waiver
  with that statement.
- pr-grade: subagent. L8 and L1 are the lenses.

### B5. Verify: `NextSleepPanel` reads `actuals`, `NextBottlePanel` reads the projection (moot, PR #344)

- Status 2026-12-23: PR #344 deleted both panels. Nap and bottle totals
  now read the projection.
- Where: `NextBottlePanel.tsx:20` (`events: Event[]`, with a JSDoc on why
  the projection), `NextSleepPanel.tsx:15` (`actuals: Event[]`).
- Evidence: PR #315 moved bottle totals to the projection so forecast
  bottles count. Nap totals did not get the same change. Whether they
  should is a `DOMAIN.md` question, not a code one.
- Fix: answer it against `DOMAIN.md` §1 and §3, then either change the
  prop or add a one-line comment on why naps differ. Do this inside S7.
- pr-grade: in-thread.

### S4. Preview day and owner-picker logic copied across three pages

- Where: `tomorrow/page.tsx:98-115` (preview `Day` builder, near-copy of
  `welcome/page.tsx:83-96` and `day-templates/page.tsx:52-64`);
  `tomorrow/page.tsx:127-142` and `welcome/page.tsx:98-112`
  (`handleOwnerOverrideChange` and `ownerForPicked`, line-for-line).
- Evidence: the override rules (undefined or `NO_OWNER` becomes null,
  bottles key by position) live in two files that do not import each
  other. A change reaches one.
- Fix: `buildPreviewDay(...)` next to `deterministicDayId`, and
  `useOwnerOverridePicker(overrides, setOverride)` next to
  `ownerOverrideKeyFor`. Three call sites.
- pr-grade: in-thread. L4 on `ownerOverrideKeyFor` callers.

### S7. `NextBottlePanel` and `NextSleepPanel` share a card by copy (moot, PR #344)

- Status 2026-12-23: PR #344 deleted both panels.
- Where: both TSX files (23-55 and 25-75) and both `.module.css` files.
- Evidence: 7 shared commits out of 10 and 11. Commit 6ec0cae made the
  same "ago" edit in both; 6c57438 added the same `.timeRow/.time/.delta/.footer`
  rules to both stylesheets; 008fe49 added the same `nowMinutes` filter
  to both. Drift has started (B5).
- Fix: `StatPanel` shell (heading, hero row, delta, owner pill, footer)
  with one stylesheet; the two panels become data. Fold B3 and B5 in.
- pr-grade: in-thread, then `/click-test` on the dashboard.

### E1. Lint gaps the spec assumes are closed

- Where: `eslint.config.mjs`.
- Evidence: the config is `next/core-web-vitals` plus `next/typescript`
  plus two rules. Nothing blocks `!` (17 sites in prod, 11 of them in
  the engine), `any`, `@ts-ignore`, `as unknown as`, or file length. The
  spec's checks 7 and 9 only mean something with a gate.
- Fix: add `@typescript-eslint/no-non-null-assertion`,
  `no-explicit-any`, `ban-ts-comment`, and `max-lines` at 700 with
  `skipBlankLines` and `skipComments`. Start them as `warn`, fix the 17
  `!` sites (`.at(0)`, a guard, or a typed helper for `snap.docs[0]`),
  then flip to `error`. `max-lines` goes to `error` after T4.
- pr-grade: in-thread. L4 on each engine helper you change while
  removing a `!`.

### T1. a11y tests copy their fixtures from the sibling test

- Status 2026-12-23: PR #344 deleted four of the ten (both panels,
  NowBanner, ContextualActionButton). Six remain.
- Where: 10 components, 260 lines. `NextBottlePanel.a11y.test.tsx:5-43`
  is a byte-for-byte copy of `NextBottlePanel.test.tsx:4-42`; same for
  NextSleepPanel, ArchivedDayView, TemplateOwnerPicker, NowBanner,
  TomorrowPreview, GroupedEventsSheet, TimelineV3, ContextualActionButton,
  AppShell.
- Evidence: a fixture change made in one file leaves the a11y test
  compiling and passing against stale state. The coverage gate checks
  existence only.
- Fix: `<Name>.fixtures.ts` beside each pair, or shared builders in
  `src/v3/__tests__/factories.ts`. `vi.mock` blocks stay per file
  (vitest hoists them).
- pr-grade: in-thread.

### T2. Emulator preamble copied into about 17 integration tests

- Where: `tests/integration/hooks/*.test.tsx` (7 files, from
  `useV3TomorrowPlan.test.tsx:11-58`), `src/v3/repositories/*.test.ts`
  (4 files), `users.test.ts`, `onboarding.test.ts`.
- Evidence: `let testDb`, the `vi.mock("@/lib/firebase/client")` getter,
  `startTestEnv` / `cleanup` / `clearFirestore` / `seedAllowedUser`, and
  the `authenticatedContext(...).firestore() as unknown as Firestore`
  cast, repeated. A change to seeding or the cast is 17 edits.
- Fix: `setupEmulatorDb()` and `authedDb(env)` in
  `tests/integration/firestore-test-utils.ts`. Also hoists the one
  `as unknown as` out of every test.
- pr-grade: in-thread.

### P3. Functional bug sweep (state, calculation, seams)

- Why: the health checks measure structure, and the UX lenses measure
  design. B6 is a class of bug (what the screen shows between a write
  and its subscription echo) that none of them catch. The finders below
  target functional, calculation and state-driven defects only.
- Passes, cheapest first:
  1. **Latency-window audit** (research agent, one surface per
     dispatch: drawer, dashboard actions, tomorrow form, welcome,
     settings). For every `await` that a click triggers, write what the
     user sees between the click and the echo, whether the control can
     fire twice, and what validation or derived state reads during that
     window. Output is a bug list in this file's format.
  2. **pr-grade pointed at a surface.** Its prep is diff-shaped, but
     the pieces underneath take paths. Verified on this repo:
     `check_then_act.py --whole src/v3/hooks src/v3/components/shared
     src/v3/repositories` runs in seconds with no tokens and already
     lists the reconcile hook's midnight window (B9) as a candidate.
     `grade_mode.py --base <root commit>` accepts the repository's root
     commit as the base (the empty tree does not, it needs a
     merge-base), which makes "everything since the beginning" a valid
     change. So the surface grade is: `proof_dir.py make <surface>`,
     then one `pr-grade:grade` agent per surface with base = root
     commit, head = HEAD, change = `git diff <root> HEAD -- <paths>`,
     lenses L1, L4, L5, L7, L8 (add L9 for `repositories/`), callers
     from `git grep -n -w` on the surface's exports, settled =
     `pnpm test` at HEAD, and the scanner's output pasted in. This is
     cheaper than `/code-review` on the same path because the scanner
     and the callers list are deterministic and the grader proves
     findings in a proof copy instead of arguing them. A `--paths`
     option on `grade_prep.py` (scope the diff command and the callers
     list) would make `/pr-grade src/v3/hooks` first-class; it is about
     twenty lines in the jakemocode plugin.
  3. **Model-based state tests.** `src/v3/__tests__/properties.test.ts`
     holds four fast-check properties over `projectDay` alone. Add
     `fc.commands` sequences over the real chain (`useDrawer`,
     `projectDay`, `renderProjection`, `reduceLifecycle`) with a fake
     repository whose echo can land before or after the awaited write.
     Invariants after every step: no validation error on a valid form,
     no duplicate `(type, eventKey)`, every lifecycle transition legal,
     the cascade invariant, dashboard and timeline agree on putdown and
     next event. B6 and B3 fall out of this on the first run.
  4. **Real-data replay.** `scripts/dump-firestore.mjs` reads the local
     emulator only; add an admin-SDK variant for production. Run
     `projectDay` plus `renderProjection` plus the dashboard selectors
     over every day since May and assert the same invariants. Daycare
     days, overnight feeds and missed naps are in that data and not in
     any fixture. This is pr-grade's L9 at scale.
  5. **Playwright flows against the emulator.** `playwright.config.ts`
     points at `tests/e2e`, which does not exist. Seed one realistic
     day, script the click-test flows from recent PR bodies, assert no
     error text and no `console.error`. This holds the line after
     passes 1 to 4, it does not find bugs on its own.
  6. **Mutation testing** (Stryker) on `engine/rules`, `lifecycle.ts`
     and `selectors.ts`, to show which branches the suite does not
     constrain. Points pass 3 at the weak spots. Last, because it finds
     weak tests, not bugs.
- pr-grade: passes 1 and 2 are reports, 3 to 6 are tests only
  (in-thread).

### P4. The pr-grade P3 bundle (6 of 15 closed)

Fifteen P3s from the surface run. None blocks on its own; each is one
small PR or rides along with the item named.

| Where | Defect | Ride with | State 2026-12-23 |
|---|---|---|---|
| `EventEditDrawerV3.tsx:474` | nap-to-bedtime is delete then save, not atomic; a failed save leaves no nap and no bedtime | S1 step 3 | open |
| `EventEditDrawerV3.tsx:322` | validation reads live events during the save window (the race form of B6) | B6 | closed, PR #321 |
| `useAutosaveTomorrowPlan.ts:51` | pending debounce dropped on unmount; `void saveTomorrowPlan` never catches | B11 | closed, PR #358 deleted the file |
| `useV3Templates.ts:19` | `.then` with no catch leaves `loading` true forever | own PR | open |
| every `watch*` in `days.ts` | `onSnapshot` with no error callback; a denied listener is a spinner forever | own PR | open (F82 is one case of it) |
| `page.tsx:61`, `settings/page.tsx:72`, `day-templates/page.tsx:163`, `tomorrow/page.tsx:168` | `void` writes with no catch and no UI signal | own PR | open |
| `days.ts:405` `startNewDay` | single-active-day invariant not enforced in the transaction | B9 | partly: `rolloverToToday` re-reads inside its transaction, `startNewDay` does not |
| `days.ts` | archived-day dedupe prefers the rollover stub over the real day | B9 | closed, PR #339 |
| `days.ts:59` `getDayByDate` | unordered `limit(1)` over any status | B9 | open |
| `TomorrowPreview.tsx:32` | `TomorrowPreview` omits `nowMinutes`, so the preview's bottle snaps differ from the real day | own PR | open |
| `expandPutdown.ts` and four siblings | putdown start in five places, two clamp and three do not | B3 | closed, PR #331 |
| `NowBanner.tsx` | elapsed clamps to 0 after the clock wraps, while `decideMode` treats the state as valid | B9 | moot, PR #344 deleted it |
| `schemas.ts` vs `bottleIntervalRules.ts` | range documented half-open, matched closed | B1 | closed, PR #336 |
| `settings/page.tsx` | wake windows accept 0 and negatives | B12 | closed, PR #335 |
| `schemas.ts:109` vs `evaluator.ts:238` | wake windows documented as always projected, auto-promote makes them recorded | D1 | open |

### D1. ENGINE_SPEC describes behavior the code replaced (1 of 11 sections fixed)

- Status 2026-12-23: Only `DATA_MODEL.md` R14.6 is fixed (PR #339).
  Still wrong: R6.2, R6.7, R7.6, R7.11, R9.5, R21.2, R21.3, R5.4. R5.3
  and R12.7 were not re-checked. `docs/v3/ENGINE_MODEL.md` (PR #340) is
  where the engine is headed, so decide per section whether to fix the
  old spec or retire it.
- Where: `docs/v3/ENGINE_SPEC.md` R6.2, R6.7, R7.6, R7.11, R9.5,
  R21.2, R21.3, R5.3, R5.4, R12.7; `docs/v3/DATA_MODEL.md` R14.6.
- Evidence (engine and pages graders, by reading): eight spec sections
  say one thing and the rule file does another (recorded naps get
  putdowns; pumps are blocks not chips; the nap-to-bedtime threshold
  compares the end, not the start; daycare events have no owner; R21.2
  in code is a different rule; bottle eventKeys are frozen, only labels
  renumber). R14.6 still says the day starts when "Start New Day" is
  tapped.
- Why it matters: `AGENTS.md` says do not re-derive cascade semantics
  from the code, cite the R-number. When the spec is wrong, that rule
  points the next agent at the wrong behavior. This is the drift the
  step-back rule calls the canary.
- Fix: one spec PR that rewrites each section to the shipped behavior
  or files the code change, with the decision stated per section.
  Read DOMAIN.md first for each.
- pr-grade: docs only, skip.

### H1. Settings page is 867 code lines

- Where: `src/app/(signed-in-with-child)/settings/page.tsx`.
- Evidence: the judge cleared it as a god object (one job, 29
  presentational leaves, one `saveSettings` call). It is still 124% of
  the 700-line cap E1 introduces, and `BottleIntervalRulesRow` is not
  exported, so its bug (B1) is reachable only by rendering the whole page.
- Fix: move the leaves (Section, NumberRow, TimeRow, CheckboxRow,
  PumpTimesRow, OwnerSlotRow, BottleIntervalRulesRow, DailyRecurringEditor)
  into `src/v3/components/Settings/`, where `OwnersConfigEditor` already
  lives. Mechanical. Also dedupe the owner-label fallback (885-886
  repeats `OwnerSlotRow.labelFor` at 671-674) and the omit-key-on-empty
  pattern (855-863 repeats `PumpTimesRow.setDuration` 449-461).
- pr-grade: in-thread, then `/click-test` on settings.

### L7. Add a layering gate so the cycles stay fixed

- Where: new `src/v3/__tests__/architecture.test.ts`.
- Evidence: nothing forbids `engine` importing `ui`, or `ui` importing
  `components`, which is how the four mutual pairs below appeared. The
  spec's own rule: a check is the fallback until a gate exists.
- Fix: a vitest case that parses value imports (reuse the walker in
  `health.mjs`) and asserts an allowed-imports map: `engine` imports
  only `engine`, `lib`, `schemas`; `ui` imports `engine`, `lib`,
  `schemas`; `components` and `hooks` import anything below; nothing
  imports `app`. Land it after L1, L2 and L3 so it passes on day one.
- pr-grade: in-thread.

## SM

### B8. History needs a composite index that was never created (shipped, PR #326)

- Status 2026-12-23: Shipped a different way: `days.ts` filters status
  in the client, so no index is needed. Not confirmed in production.
- Where: `src/v3/repositories/days.ts:198-203` (`listArchivedDays`:
  `where("status", "==", "archived")` plus `orderBy("date", "desc")`),
  `firestore.indexes.json` (`"indexes": []`, untouched since the
  scaffold commit bb4ed09).
- Evidence: a where-equality on one field with an orderBy on another
  needs a composite index in production Firestore. The emulator serves
  it without one, so local runs and the integration suite pass. In
  production the query rejects with `failed-precondition: The query
  requires an index`, the page catches it at `history/page.tsx:30` and
  shows "Could not load history. Please try again." The archived data
  layer note from 2026-05-05 (`docs/_archive/2026-05-05-data-layer.md:2121`)
  predicted exactly this. Confirm in one step: open `/history` on the
  deployed app with the console open; the error carries a console link
  that creates the index.
- Fix: add `{ collectionGroup: "days", fields: [status asc, date desc] }`
  to `firestore.indexes.json`, deploy with `firebase deploy --only
  firestore:indexes`, and add a line to `AGENTS.md` Runtime gotchas:
  every new where-plus-orderBy needs an index entry, because the
  emulator will not tell you. B9 is why history also shows duplicate
  dates once it loads.
- pr-grade: in-thread. L9: nothing changes for stored data.

### B1. Inverted bottle interval rule saves and silently never matches (shipped, PR #336)

- Where: `settings/page.tsx:533` (minOz handler), `:544-557` (maxOz
  handler), `src/v3/engine/bottleIntervalRules.ts:10-24`.
- Evidence: the maxOz handler clamps `maxOz >= minOz`, but the minOz
  handler calls `update(i, { minOz })` with no re-clamp, so raising minOz
  above an existing maxOz persists an inverted rule. `intervalForAmount`
  filters `amountOz >= minOz && amountOz <= maxOz`, which never matches,
  and returns the fallback. The comment at 554 says this cannot happen.
- Fix: pure `normalizeBottleIntervalRule(prev, patch)` with unit tests,
  and a zod refine on `Settings.bottleIntervalRules` so an inverted rule
  fails loudly at the write seam. `## Contaminated data`: existing
  inverted rules; the defaulter can swap min and max on read.
- pr-grade: subagent (schema change is silent-failure code). L8, L9.

### B2. Escape fires the drawer's cancel and its confirm dialog's dismiss together (shipped, PR #334)

- Status 2026-12-23: `EditWakeTimeDrawer.tsx` (PR #338) has its own
  Escape listener. Nothing nests inside it today.
- Where: `EventEditDrawerV3.tsx:265-275`, `ConfirmDialog.tsx:31-38`,
  also `BottomSheet.tsx:21-32`, `KebabMenu.tsx:21`.
- Evidence: four copies of the same `window.addEventListener("keydown")`
  Escape effect. None stops propagation. With the drawer's "change to
  bedtime?" confirm open, one Escape runs `handleDismiss` and the
  drawer's `onCancel`, closing both.
- Fix: `useEscapeKey(open, handler)` in `src/v3/ui/` that keeps a stack
  and fires only the top entry. Four call sites. First PR of S1.
- pr-grade: in-thread, then `/click-test`: open a projected nap, drag it
  past bedtime, press Escape in the confirm, expect the drawer still open.

### B3. Putdown time is computed three ways, and the timeline differs (shipped, PR #331)

- Where: `NextEventCard.tsx:29`, `NextSleepPanel.tsx:38` (both
  `Math.max(0, start - lead)`), `expandPutdown.ts:43` (no clamp).
- Evidence: commit 0558fe7 added the line to one card and re-clamped the
  other to match. The timeline's synthetic putdown has no clamp, so a nap
  within `putdownLeadMinutes` of midnight shows a different putdown on
  the dashboard and the timeline.
- Fix: one `putdownStartFor(event, lead)` in `src/v3/lib/` used by all
  three, with a test at `start < lead`. Decide the clamp against
  `docs/v3/RENDER_SPEC.md` and the engine's `putdown.ts` rule.
- pr-grade: in-thread. L4: `expandPutdownBlocks` callers.

### S6. `useTomorrowPlanState` ordering latch (shipped, PR #337)

- Where: `src/v3/hooks/useTomorrowPlanState.ts:58-66, 69-78, 84-98,
  100-113`.
- Evidence: `clear()` must set `clearing` before the delete, reset it on
  failure, and `form.reset()` only after success; the effect at 62-65
  re-arms autosave when `plan` goes null; `confirm()` writes the full
  plan so a debounced autosave cannot revert it. The judge said no test
  covers it; that is wrong for `clear()`, which
  `tests/integration/hooks/useTomorrowPlanState.test.tsx` covers
  including the failed-delete path. The `confirm()` revert race has no
  test.
- Fix: add the `confirm()` seam test. Extract `buildAutosaveInput` and
  `buildConfirmedPlan` as pure functions if the test is awkward
  without them.
- pr-grade: subagent (writes to `tomorrowPlans`). L7 on the latch.

### L1. Engine imports from `ui/time`

- Where: `src/v3/engine/projectDay.ts:4`, `engine/rules/naps.ts:10`,
  `engine/rules/bottles.ts:11` import `MINUTES_PER_DAY` and `nextDayAt`
  from `src/v3/ui/time.ts`; `ui/dreamFeedLabel.ts:8` imports
  `engine/helpers`.
- Evidence: `SOURCEMAP.md` calls the engine pure with no React. It
  depends on the ui layer, and the pair forms mutual area cycle
  `engine <-> ui`.
- Fix: move `time.ts` to `src/v3/lib/time.ts` and update imports. The
  `ui -> engine` direction is fine once the reverse edge is gone.
- pr-grade: in-thread. L4 lists every `ui/time` importer (about 20).

### L2. `ui/renderProjection` imports from `components/Timeline`

- Where: `src/v3/ui/renderProjection.ts:38` imports
  `components/Timeline/expandPutdown.ts`; 27 imports go the other way.
- Evidence: the ui layer depends on a component folder. Mutual pair
  `components <-> ui`.
- Fix: move `expandPutdown.ts` (and its test) to `src/v3/ui/`.
- pr-grade: in-thread.

### L3. Delete the dead `src/v3/index.ts` barrel

- Where: `src/v3/index.ts` (43 lines).
- Evidence: `knip` reports it unused; no file imports `@/v3` or the
  barrel. It is the only `root -> engine` edge, so removing it clears
  the `engine <-> root` mutual pair.
- Fix: delete. Add `knip` to the repo (`pnpm knip` script) so the next
  dead file is caught; it also flags 66 unused exported `*Props` types,
  which are convention and should go in its ignore list.
- pr-grade: in-thread.

### L5. Two `owners.ts`

- Where: `src/v3/engine/rules/owners.ts` (R12 owner inheritance) and
  `src/v3/ui/owners.ts` (display name and color lookup).
- Evidence: seven components import `ui/owners`, the rule registry
  imports `./owners`; a path citation or search for `owners.ts` returns
  both.
- Fix: rename `ui/owners.ts` to `ui/ownerDisplay.ts`.
- pr-grade: in-thread.

### L6. `src/components` and `src/hooks` are not in `SOURCEMAP.md`

- Where: 11 prod files in `src/components/shared` (AppShell, BottomSheet,
  ConfirmDialog, KebabMenu, FAB, ...), imported by 16 files; 2 files in
  `src/hooks` imported by 4.
- Evidence: the map says everything live is under `src/v3/` and names
  `src/app` and `src/lib` only. An agent reading the map never learns
  the app shell exists.
- Fix: add a row for `src/components/shared` (app shell primitives, no
  domain logic) and `src/hooks`, or move both under `src/v3/ui` and
  `src/v3/hooks`. The row is cheaper.
- pr-grade: docs only, skip.

### E3. Drop the `§F` tags from prod source

- Where: 27 lines across 16 files (list in
  `docs/code-health/report.json`, check 10).
- Evidence: `AGENTS.md` says to drop `§F<N>` tags once the item is in
  `fast-follow/completed/`, and keep `R<N>.<N>`, ADR and DOMAIN anchors.
- Fix: one comment sweep, compressing to the rule ref where one exists.
  No behavior change. Then teach `health.mjs` check 10 to fail CI on a
  new tag.
- pr-grade: skip (comments only).

### T3. `runAllRules(ctx)` test helper

- Where: `src/v3/__tests__/drawerEditNapPlusDaycare.test.ts:21-37`,
  `engine/rules/daycare.test.ts:28-44`, `__tests__/bottleRealizeSeam.test.ts:35`.
- Evidence: three hand-written `projectDay({...}, { rules: [...ALL_RULES] })`
  wrappers. A change to the `projectDay` input shape is three edits.
- Fix: export `runAllRules` beside `aContext` in
  `src/v3/__tests__/factories.ts`.
- pr-grade: in-thread.

### T5. `AGENTS.md` says integration tests are not in CI; they are

- Where: `AGENTS.md` testing section; `.github/workflows/ci.yml` has an
  "Integration tests" job with the emulator.
- Fix: correct the sentence. Doc only.

### T6. `firebase` CLI is not a devDependency

- Where: `package.json` `test:integration` runs `firebase emulators:exec`;
  `knip` reports the binary unlisted; `which firebase` finds nothing on
  this machine. CI installs `firebase-tools` in its own step.
- Fix: add `firebase-tools` to `devDependencies` and drop the CI step.
- pr-grade: in-thread.

### P1. Commit the health script and baseline

- Where: this branch, `scripts/code-health/health.mjs`,
  `docs/code-health/report.json`.
- Fix: add `"health": "node scripts/code-health/health.mjs measure
  --baseline docs/code-health/baseline.json"` to `package.json`, commit
  `report.json` as `baseline.json`, and run a pulse after each wave. The
  script already prints `NEW / WORSE / BETTER / RESOLVED` against a
  baseline. Add the judge step as a skill later, after one or two runs
  show which candidates recur.
- pr-grade: in-thread.

## Cleared, for the record

These were candidates and the judge cleared them with a reason I
checked. They do not need work.

| Key | Reason |
|---|---|
| `settings/page.tsx` god object | one job, 29 presentational leaves (but see H1) |
| `SettingsPage`, `DailyRecurringEditor`, `DayTemplatesPage`, `ArchivedDayPage`, `TimelinePage`, `KebabMenu`, `StartDayButton`, `OwnersConfigEditor`, `Block`, `InviteCoParentSection` | templates or flat handlers with no step order |
| `useDrawer` | one routing tree with early returns; `isOwnerOnlyEdit` already extracted |
| `projectSleepCascade` | one cursor loop, helpers extracted, 34 cases in `naps.test.ts` |
| `reduceLifecycle` | pure transition table, 55 direct tests |
| `paths.ts` with `converters.ts` / `schemas.ts` coupling | a new collection touches all three and `tsc` catches a miss |
| `decideMode`, `selectors`, `ContextualActionButton` coupling | whole-feature add-then-remove commits |
| `OwnerPickerV3` with `Block` / `InstantChip` coupling | extracted into `ui/ownerStyle.ts` in 405141c |
| `useV3Settings` with `settingsDefaults` coupling | the dependency no longer exists |
| kind list `none|other|parent1|parent2` | exhaustive switches over `OwnerRef`, `tsc` TS2366 on a miss |
| `RULES` exported from 8 modules | same concept, aliased on import |
| `schemas.ts` comment density | rule and ADR anchors, not restatement |

## Suggested order

| Wave | Items | State 2026-12-23 |
|---|---|---|
| 0 | P1, P2, L3, L1, L2, L5, L6, E3, T5, T6 | Not started. All sm, no behavior change. Still the cheapest next step, and P2 makes every later grade pick its own mode. |
| 1 (QOL) | B17, B18, B7 | Shipped 2026-11-05: PR #318, PR #320, PR #319. |
| 1a | B6, B2, B12, B8, B10 | Shipped: PR #321, PR #334, PR #335, PR #326, PR #333. B10's rules were deployed 2026-12-23. |
| 1b | B11, B15, B14, B9, B16 | Shipped: PR #339, PR #337, PR #330, and PR #358 for B11. |
| 1c | B13 (decided), B5, B4, B1, B3 | Done: PR #340, PR #344, PR #339, PR #336, PR #331. |
| 1d | F88, F82, F78, F90, F85, F84, F81 | Shipped 2026-12-23: PR #346, PR #348, PR #349, PR #351, PR #350, PR #352, PR #353. |
| 1e | F97, F73, F92, F99, F89, F100 | PR A shipped 2026-12-24: PR #367, the past is fixed before each save. It merged at 3/5 on Jake's say, with one open finding (F106). Still to come: PR B (pumps get the same step and Delete, "No activity soon" on the dashboard, F89) and PR C (remove the old code, then try removing the two wake-only fields). |
| 1f | F83 (B11) | Shipped 2026-12-23: PR #358. |
| 1g | F93, F98 | Shipped 2026-12-23: PR #361, PR #362. Both merged at 4/5 on Jake's say; the open findings are F102 and F11. |
| 2 | T1, T2, T3, E1, L7, P3, P4 | Not started. Test and lint infrastructure, the sweep's remaining passes, and the nine P4 rows still open. |
| 2b | D1 | One section of eleven fixed. Decide per section against `ENGINE_MODEL.md`. |
| 3 | S4, S2, S3, S5, H1 | Not started. Structural extractions, smallest blast radius first. S6 shipped, S7 is moot. |
| 4 | S1 steps 2 to 6, T4 | The drawer campaign. Scope doc, then five PRs. The step-back rule says to write the mental model of the drawer in plain English before PR one. |

Run `pnpm health` after each wave and read the delta table.
