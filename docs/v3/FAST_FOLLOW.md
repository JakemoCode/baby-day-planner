# V3 Fast-Follow Backlog

> Tracker for work to ship soon after V3. Per-entry files live
> under `fast-follow/{now,grill,backlog}/`. This file is a
> hand-maintained index — add new entries by creating a file
> in the right folder, then append a line here.

## Folders

- **`now/`** — CRITICAL + IMMEDIATE. Ship in next 1-2 weeks.
- **`grill/`** — needs design conversation before code.
- **`backlog/`** — valid but lower priority; revisit later.

Items move between folders via `git mv` as priorities shift.

Shipped items move to [`FAST_FOLLOW_COMPLETED.md`](./FAST_FOLLOW_COMPLETED.md) — a thin index of per-file entries under `fast-follow/completed/`.

## Status legend

- `pending` — not yet started
- `in-progress` — actively being worked on
- `done` — landed; entry file `git mv`-ed into `fast-follow/completed/`, line moved between indices

---

## now/

- [§F8](./fast-follow/now/f08-dashboard-ux-polish.md)
- [§F23](./fast-follow/now/f23-edit-drawer-title-event-number.md)
- [§F27](./fast-follow/now/f27-delete-button-extra-drawer.md)
- [§F29](./fast-follow/now/f29-color-audit-terracotta-sage.md)
- [§F49](./fast-follow/now/f49-sync-button-refresh-animation.md)
- [§F67](./fast-follow/now/f67-next-bottle-panel-blank.md)
- [§F81](./fast-follow/now/f81-forecast-bottle-save-overwrites-feed.md)

## grill/

- [§F14](./fast-follow/grill/f14-settings-defaults-audit.md)
- [§F35](./fast-follow/grill/f35-named-multi-templates.md)
- [§F41](./fast-follow/grill/f41-onboarding-tutorial.md)
- [§F54](./fast-follow/grill/f54-bottle-cascade-overnight.md)
- [§F57](./fast-follow/grill/f57-extra-pump-overlap-ellipses.md)
- [§F58](./fast-follow/grill/f58-dream-feed-default-time.md)
- [§F62](./fast-follow/grill/f62-cancascade-idempotency-hole.md) — _likely moot under the ephemeral-projections model now shipped in #303 ([BOTTLE_SPEC.md](./BOTTLE_SPEC.md)); verify, then archive_
- [§F64](./fast-follow/grill/f64-nap-bedtime-too-aggressive.md)
- [§F75](./fast-follow/grill/f75-bedtime-confirm-future-recorded.md)
- [§F83](./fast-follow/grill/f83-tomorrow-autosave-on-user-edit.md)
- [§F86](./fast-follow/grill/f86-bedtime-logged-after-midnight.md)
- [§F87](./fast-follow/grill/f87-one-home-time-zone-for-the-day.md)
- [§F89](./fast-follow/grill/f89-record-button-on-a-far-off-event.md)
- [§F90](./fast-follow/grill/f90-forecast-bedtime-inside-a-running-nap.md)

## backlog/

- [§F2c](./fast-follow/backlog/f2c-chip-phase-switch-bottomtab-regressions.md)
- [§F4](./fast-follow/backlog/f04-owner-color-picker-themes.md)
- [§F5](./fast-follow/backlog/f05-wake-windows-after-wakeup-label.md)
- [§F6](./fast-follow/backlog/f06-time-duration-input-ux.md)
- [§F11](./fast-follow/backlog/f11-settings-explicit-save.md)
- [§F19](./fast-follow/backlog/f19-bottle-owner-picker-other.md)
- [§F30](./fast-follow/backlog/f30-instant-chip-vertical-align.md)
- [§F31](./fast-follow/backlog/f31-responsive-timeline-widths.md)
- [§F33](./fast-follow/backlog/f33-user-color-themes.md)
- [§F34](./fast-follow/backlog/f34-explicit-hue-tokens.md)
- [§F37](./fast-follow/backlog/f37-smarter-chip-truncation.md)
- [§F38](./fast-follow/backlog/f38-template-extras-fab.md)
- [§F40](./fast-follow/backlog/f40-display-settings-density-presets.md)
- [§F43](./fast-follow/backlog/f43-daycare-window-indicator.md)
- [§F44](./fast-follow/backlog/f44-auto-assign-daycare-owner.md)
- [§F45](./fast-follow/backlog/f45-history-detail-header-totals.md)
- [§F50](./fast-follow/backlog/f50-display-settings-font-size.md)
- [§F51](./fast-follow/backlog/f51-overnight-bedtime-stitch.md)
- [§F59](./fast-follow/backlog/f59-write-path-id-conventions.md)
- [§F68](./fast-follow/backlog/f68-post-midnight-create-vanishes-from-timeline.md)
- [§F69](./fast-follow/backlog/f69-usedrawer-options-object.md)
- [§F73](./fast-follow/backlog/f73-realize-absorb-identity.md)
- [§F78](./fast-follow/backlog/f78-undefined-font-size-tokens.md)
- [§F79](./fast-follow/backlog/f79-day-accent-text-contrast.md)
- [§F80](./fast-follow/backlog/f80-wake-change-recalculates-past.md)

---
- [§F82](./fast-follow/backlog/f82-onboarding-listener-before-child-exists.md)
- [§F84](./fast-follow/backlog/f84-settings-draft-number-input-twice.md)
- [§F85](./fast-follow/backlog/f85-settings-saves-decimal-minutes.md)
- [§F88](./fast-follow/backlog/f88-abandoned-save-closes-next-drawer.md)

## §F64 — Nap→bedtime substitution fires too aggressively when projected end crosses threshold

**Source**: Jake, 2026-05-24 (sibling to §F63).

**Status**: `pending` — needs design grill before coding.

**What**: At `src/v3/engine/rules/naps.ts:121` the projected-nap → bedtime substitution rule fires if EITHER (a) `napStart >= threshold` OR (b) `napStart + napLen > threshold`. When (b) fires alone (nap starts well before threshold but its default-length end barely crosses), bedtime's `startTime` is set to `napStart` — converting a 4:46pm projected nap into "bedtime starting 4:46pm" with threshold at 7:00pm. ~5h early.

Jake's repro (2026-05-24): extended nap 3 such that projected nap 4 starts at 4:46pm with napLen big enough that 4:46pm + napLen > 7:00pm threshold → nap 4 converted to bedtime at 4:46pm. Visually wrong.

**DOMAIN.md §3 reference**: *"A nap that lands at or after the bedtime threshold IS bedtime."* The literal reading is case (a) — nap STARTING at/after threshold. Case (b) is an engineer extrapolation that's now misfiring.

**Design candidates** (grill to pick):
1. Tighten to case (a) only: `wouldCrossThreshold = napStart >= threshold`. A nap whose default end barely crosses stays a nap; subsequent wake_window gets clipped. May leak: nap that starts 10min before threshold and runs into evening, weird tiny wake_window between nap end and bedtime.
2. Keep case (b) trigger but set bedtime `startTime = max(napStart, threshold)`. Preserves "big nap = bedtime" intuition, kills the early-bedtime visual. Subtle engine change; affects projected bedtime startTime semantics elsewhere.
3. Bedtime fires only when `napStart` is "close enough" to threshold (e.g., `napStart >= threshold - napLen/2`, or `napStart >= threshold - some buffer`). Heuristic; needs threshold tuning.

**Pairing**: grill alongside §F58 (Dream Feed) and §F54 outcome (just shipped). Bottle/nap cascade rules are the canonical "step-back trigger zone" per `feedback_step_back_when_complex`.

**Why fast-follow**: visually wrong but not data-corrupting; the converted bedtime is still editable from the drawer. Real but rare-ish.

**Estimated effort**: grill (~30 min) → ~1-2 hr engine + tests once the rule shape is locked.

---

## How items land here

Two paths:
1. **From OUT_OF_SCOPE**: an item flagged `fast-follow` during V3 review.
2. **During V3 build**: a polish item discovered while building V3
   that's clearly not engine-shaped — flag here rather than
   side-tracking the engine PR.

When adding: pick the right folder (now/grill/backlog), write
`fast-follow/<folder>/F<N>-short-slug.md`, then append a line to
this index. Per-file structure avoids merge conflicts when
multiple PRs add entries in parallel.

When done: `git mv` the per-file entry from `fast-follow/<status>/`
into `fast-follow/completed/` (compress the entry body to title +
1-sentence + shipping PR), remove its line from this index, and
append a line to `FAST_FOLLOW_COMPLETED.md`. Parallel shipping PRs
no longer conflict on a monolithic completed file.

---

## Source References

- `OUT_OF_SCOPE.md` — V3 scoping decisions (largely historical).
- `REQUIREMENTS.md` — V3 engine requirements.
- `ARCHITECTURE_V3.md` — V3 architecture context.
