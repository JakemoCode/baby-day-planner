# §F107: A save that is waiting on the server has no owner

**Source**: slow-connection runs against PR #367's head, 2026-12-24,
headless Chromium on the emulator at 2 s latency, 10 s latency, and a
connection that is up but never answers. Run after the merge.

**Status**: pending, live. Proof tests and a one-fix proposal are being
written. No patch per symptom: the four below are one gap.

**What a parent sees**

1. **A drawer that cannot be left.** On a connection that is up but
   never answers, the wake time drawer greys out both Cancel and Save
   for as long as it was watched (75 seconds). Only a reload gets out.
   The version before PR #367 does the same.
2. **A save lost with nothing on screen.** Tap "End nap" at 2 s latency
   and close the app within about 7 seconds: the nap is still running.
   The button shows no sign that a save is under way. A bottle, an edit,
   a delete or a wake time change closed 1 second after the tap is lost
   too, but those drawers do say "Saving…" or grey out.
3. **Two bottles from one.** New in PR #367. Tap + for 10:00, tap Cancel
   while it says "Saving…", and add 10:00 again. Both are saved. Before,
   the first showed at once and the second was refused ("Within 10 min
   of Bottle 2").
4. **A long wait with no message.** If the connection dies after the
   save has read the day and before the server confirms it, the drawer
   says "Saving…" for at least 75 seconds. Cancel works there.

A second tap on Save, Delete or End nap never doubled anything. A locked
phone finishes or refuses the save once unlocked. Nothing was lost in a
run where the app stayed open.

**The gap**: PR #367 made a save take time, about 0.2 seconds online,
because it reads the day from the server first. Nothing on the page owns
a save that is on its way. Each place that starts one decides alone what
to show, whether it can be left, what the next action is checked
against, and when to give up.

**Fix direction**: one owner for a save in flight that every save goes
through, in the page layer. No new stored field, and no change to the
save step. To be confirmed with Jake before it is built.

**Not fixable that way**: a transaction is not kept if the app closes
before it lands, where a plain queued write is. Which saves could be a
plain write is part of the proposal.
