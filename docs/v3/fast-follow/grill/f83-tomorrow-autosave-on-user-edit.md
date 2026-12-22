# §F83: Tomorrow autosave fires when form and stored plan differ, not when the user edits

**Source**: PR #337 (B14), 2026-12-21. Jake to decide; rides with B11.

**Status**: `pending`, needs a decision before code.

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
