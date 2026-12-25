# §F91: A save the server refuses shows no error

**Source**: the F88 session (PR #346), 2026-12-23. Pre-existing.

**Status**: `pending`

**Partly done**: "Bottles: fix the past" gave `submit` a `catch`, so an open
drawer shows the refusal. A drawer closed while saving still shows nothing.

**What (before that)**: `submit` in `src/v3/components/shared/EventEditDrawerV3.tsx` (line 371)
awaits the save inside a
`try` with a `finally` and no `catch`. When Firestore refuses the write
(a rules denial, a bad field), the button goes back to "Save" and
nothing says it failed. If the drawer was cancelled while the save was
in flight, there is no sign at all.

**What a parent sees**: taps Save, the drawer stays open looking
untouched, or it is already closed and the feed is not there later.

**Fix direction**: catch the rejection and show it in the drawer that
started the save (PR #346 already ties a save to its own drawer). For a
drawer that is gone (what is left), a toast or the sync icon. `docs/code-health/FIX_LIST.md`
P4 lists the same gap for the `void` writes on four pages; fix them with
one pattern.
