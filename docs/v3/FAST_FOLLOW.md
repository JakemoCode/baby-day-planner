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

- [§F29](./fast-follow/now/f29-color-audit-terracotta-sage.md)
- [§F49](./fast-follow/now/f49-sync-button-refresh-animation.md)
- [§F73](./fast-follow/now/f73-realize-absorb-identity.md)
- [§F81](./fast-follow/now/f81-forecast-bottle-save-overwrites-feed.md)
- [§F97](./fast-follow/now/f97-feed-after-bedtime-cannot-replace-the-forecast.md)

## grill/

- [§F14](./fast-follow/grill/f14-settings-defaults-audit.md)
- [§F35](./fast-follow/grill/f35-named-multi-templates.md)
- [§F41](./fast-follow/grill/f41-onboarding-tutorial.md)
- [§F75](./fast-follow/grill/f75-bedtime-confirm-future-recorded.md)
- [§F83](./fast-follow/grill/f83-tomorrow-autosave-on-user-edit.md)
- [§F86](./fast-follow/grill/f86-bedtime-logged-after-midnight.md)
- [§F87](./fast-follow/grill/f87-one-home-time-zone-for-the-day.md)
- [§F89](./fast-follow/grill/f89-record-button-on-a-far-off-event.md)
- [§F92](./fast-follow/grill/f92-day-close-matches-forecast-by-first-saved-time.md)

## backlog/

- [§F6](./fast-follow/backlog/f06-time-duration-input-ux.md)
- [§F11](./fast-follow/backlog/f11-settings-explicit-save.md)
- [§F19](./fast-follow/backlog/f19-bottle-owner-picker-other.md)
- [§F31](./fast-follow/backlog/f31-responsive-timeline-widths.md)
- [§F33](./fast-follow/backlog/f33-user-color-themes.md)
- [§F37](./fast-follow/backlog/f37-smarter-chip-truncation.md)
- [§F38](./fast-follow/backlog/f38-template-extras-fab.md)
- [§F40](./fast-follow/backlog/f40-display-settings-density-presets.md)
- [§F43](./fast-follow/backlog/f43-daycare-window-indicator.md)
- [§F44](./fast-follow/backlog/f44-auto-assign-daycare-owner.md)
- [§F45](./fast-follow/backlog/f45-history-detail-header-totals.md)
- [§F50](./fast-follow/backlog/f50-display-settings-font-size.md)
- [§F51](./fast-follow/backlog/f51-overnight-bedtime-stitch.md)
- [§F79](./fast-follow/backlog/f79-day-accent-text-contrast.md)
- [§F80](./fast-follow/backlog/f80-wake-change-recalculates-past.md)
- [§F84](./fast-follow/backlog/f84-settings-draft-number-input-twice.md)
- [§F85](./fast-follow/backlog/f85-settings-saves-decimal-minutes.md)
- [§F91](./fast-follow/backlog/f91-refused-save-shows-no-error.md)
- [§F93](./fast-follow/backlog/f93-wake-window-across-a-logged-nap.md)
- [§F94](./fast-follow/backlog/f94-stale-copy-and-a-small-tap-target.md)
- [§F95](./fast-follow/backlog/f95-context-md-disagrees-with-lifecycle.md)
- [§F96](./fast-follow/backlog/f96-worktree-hooks-path-and-shared-emulator.md)
- [§F98](./fast-follow/backlog/f98-cleared-settings-number-saves-zero.md)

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
