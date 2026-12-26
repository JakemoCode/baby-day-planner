# §F107: A save that is waiting on the server has no owner

**Source**: slow-connection runs against PR #367's head, 2026-12-24,
headless Chromium on the emulator at 2 s latency, 10 s latency, and a
connection that is up but never answers. Run after the merge.

**Status**: parked by Jake, 2026-12-25 ("park everything"). Nobody has
hit any of these in real use. They came from a throttled headless
browser; on wifi a save takes about 0.2 seconds. Three of the four are
not new, and the dashboard "End nap" button is rarely used. The proof
tests and the design are kept here. Build it if one of these is seen on
a phone. No patch per symptom: the four below are one gap.

**What a parent sees**

1. **A drawer that cannot be left.** On a connection that is up but
   never answers, the wake time drawer greys out both Cancel and Save
   for as long as it was watched (75 seconds). Only a reload gets out.
   The version before PR #367 does the same.
2. **A save lost with nothing on screen.** Tap "End nap" at 2 s latency
   and close the app within about 7 seconds: the nap is still running.
   The button shows no sign that a save is under way. A bottle, an edit,
   a delete or a wake time change closed 1 second after the tap is lost
   too, but those drawers do say "Saving…" or grey out. Losing a save by
   closing the app is not new: the version before PR #367 lost the same
   four saves at the same latency. PR #367 made the window longer (a
   bottle is stored after 9 seconds at 2 s latency, where it was 5) and
   "End nap" no longer shows its change at the tap.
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

A refusal on "End nap" shows nothing either: if the other phone deleted
the nap, the button just stays. And one save that is stuck holds up
every later save on that phone until the connection returns.

**The design, not built**: one list of saves in flight, held above the
pages in the signed-in layout, behind one hook. Every tap that saves to
the open day goes through it. It answers four questions once.

| Question | Today | With the list |
|---|---|---|
| What is shown | Depends on the button. "End nap" shows nothing | A line under the header on every page, after 1 second: "Saving nap end, 10:30 AM" |
| Can it be left | Not from the wake time drawer | Always. Leaving never cancels a save |
| Does the next action count it | No | Yes. A second 10:00 gets "Within 10 min of the bottle at 10:00 AM, which is still saving." |
| When does it give up | Never, with no message | It never abandons a save. After 8 seconds: "Still saving bottle, 10:00 AM" / "Weak connection. Keep the app open." A refusal shows its reason with an OK button |

It replaces the `saving` and `failure` flags in `EventEditDrawerV3`,
`saving` and `failed` in `EditWakeTimeDrawer`, and the bare `void` on
"End nap" and on Settings. No stored field, and no change to the save
step or the engine. About 150 to 200 lines of product code.

Open in the design: the mocked line pushes the page down by 45 to 60 px
when it appears, so buttons move under a thumb. One alternative is to
show the one-line "Saving…" state where the date sits in the header and
keep the band for the weak-connection and refused states. The mock is
`f107-save-line-mock.png` beside this note. It is drawn over the real
pages and shows the look only.

**Not fixable that way**: a save that has not been sent is lost if the
app closes. Firestore here uses its memory cache, so a plain queued
write dies with the page too. Keeping saves across a close is F110.

**Proof**: `f107-proof.test.tsx.txt` beside this note, five tests, all
red on main at 24ce4fd. It runs from `src/app/(signed-in-with-child)/`
as `saveInFlight.test.tsx`, with `f107-slowFirestore.ts.txt` placed at
`src/v3/__tests__/slowFirestore.ts`. Only the Firestore SDK is faked.
