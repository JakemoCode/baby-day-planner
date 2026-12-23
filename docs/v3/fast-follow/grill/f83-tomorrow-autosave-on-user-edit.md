# §F83: Tomorrow autosave fires when form and stored plan differ, not when the user edits

**Source**: PR #337 (B14), 2026-12-21. Jake to decide; rides with B11.

**Status**: decided 2026-12-23, not built.

**Decision, Jake**: "once a Tomorrow has been confirmed once, that
version is confirmed and will apply regardless of whether edits are made
after. When edits are made after, though, we should *clearly* notify the
user that the edits will not be promoted until saved/confirmed."

So Confirm stays, and B11's other option (promote any saved plan, delete
the button) is out. A confirmed plan is kept as it was confirmed. Later
edits are a pending change on top of it, shown as not yet confirmed, and
they replace the confirmed plan only on the next Confirm. Bug 2 below
goes with this: an idle second device can no longer demote a confirmed
plan. "Save only on a user edit" is still wanted for bug 1.

**What the page does today** (read on main 9b53bfb, 2026-12-23):

- One stored version. An edit after Confirm autosaves 250 ms later as
  `draft` (`useAutosaveTomorrowPlan.ts:38-55`), and the confirmed
  content is gone.
- The only signs are the pill changing from its "Confirmed" text to
  "Draft" and a dot on the Tomorrow tab. No message.
  `F17_F12_SCOPE.md:125` specified an inline nudge to re-confirm that
  never reached `src/`.
- "Confirm plan" has no disabled style, so it looks the same before and
  after confirming.
- At rollover a draft is ignored without a word
  (`tomorrowPlans.ts:30`), and today opens on defaults.
- Trap: edit a confirmed plan back to all defaults and it is saved as a
  draft while Confirm is disabled (`hasEdits` is false), so it cannot
  be confirmed again.
- The pill's "will auto-apply at midnight" is wrong: the plan applies the next time the Dashboard
  or Timeline is open on the new day.
- Not run, read only: a device that opened `/tomorrow` before any plan
  existed can write plain defaults over a plan made elsewhere.

**Build notes**: the confirmed version and the pending edits live in
one doc (no rules change). A stored `confirmed` doc with no snapshot
reads as its own confirmed version. A phone on an old build overwrites
the whole doc and drops the new field, so the write must not be a full
overwrite. `useAutosaveTomorrowPlan.test.tsx:83` ("edit to a confirmed
plan reverts status to draft") pins the old behavior and flips.

**What**: `useAutosaveTomorrowPlan` saves a draft whenever the form and
the stored plan differ. Two bugs on main follow from that, both proven
during PR #337:

1. If the default wake time changes while `/tomorrow` is open, autosave
   writes a draft nobody asked for.
2. A second device idle on `/tomorrow` with an older draft writes that
   draft over a plan confirmed on another device.

PR #337 fixed the clear and confirm races with a suppression flag and a
content comparison. That is the fourth fix in this area.

**Proposed shape**: save only on a user edit. Both bugs go, and the
suppression flag and content comparison are no longer needed.

**The decision it rides with (B11)**: today only a confirmed plan
applies at rollover. Promoting any saved plan and deleting the Confirm
button is simpler and matches how the household uses the form, but must
not ship before this rewrite: with drafts promoting, bugs 1 and 2 would
change the real day.
