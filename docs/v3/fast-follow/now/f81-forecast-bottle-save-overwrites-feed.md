# §F81: Saving a forecast bottle can overwrite a different logged feed

**Source**: grader probe on PR #332 (f77), 2026-12-21. Pre-existing.

**Status**: `pending`

**What**: a logged bottle's document id comes from its start time when
it was first saved (`recorded_bottle_t<start>`), and keeps that id when
its time is edited later. A forecast bottle saved from the drawer is
written to the id for its own start time (`useDrawer.ts`, the save that
calls `recordedIdForEvent`). If an edited feed still holds that id, the
save replaces it.

**Example**: a feed logged at 8:00 is corrected to 8:20 and keeps the id
`recorded_bottle_t480`. The 7:50 forecast is then edited to 8:00 and
saved. It writes `recorded_bottle_t480`, and the 8:20 feed is gone.

**Why now**: it loses a real feed with no error, and it is the same
family as the "bottles disappear" reports PR #320 worked on.

**Fix direction**: the save must refuse or re-key when the target id is
held by a different event. PR #332 noted the "id this save writes" rule
now lives in three places (drawer, `useDrawer.ts`, the dashboard page);
fix it in one. Round-trip test against the emulator: log, edit the time,
save a forecast onto the old time, both feeds still stored. Needs
`## Contaminated data` (feeds already overwritten cannot be recovered).
