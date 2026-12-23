# §F89: What should "Record bottle" do when the bottle is hours away?

**Source**: grade of the Scoreboard dashboard PR, 2026-12-22 (a P2,
declined there and routed here because it is a product decision).

**Status**: decided 2026-12-23, not built. It is built with the bottle
work the scope doc plans (F97, F73), not on its own.

**Decision, Jake**: "Add a 'custom' projection I guess? Bottles after
are recalculated". Read as: a bottle saved at a time still ahead is not
a logged feed. It is a forecast the parent set. It replaces the forecast
it was opened from, later bottles are recalculated from it, and it
counts as given once the clock passes it, like any forecast. That is
option 4, not one of the three below.

**Decision on the button, Jake 2026-12-23**: "Maybe just nothing. "No
activity soon" or something, and disabled". So when the next event is
not soon, the dashboard shows a disabled "No activity soon" where the
Record button would be. "Soon" is not defined yet; the drawer's "Log
now" rule (the bottle nearest to now) is the obvious line.

**What**: the dashboard's "Record ..." button opens the next event in
the drawer, exactly as tapping it on the Timeline does. The drawer opens
on the event's forecast time. If the parent presses Save without
changing the time, the app stores the bottle at that future time. "Fed
today" does not move until the clock gets there, and the dashboard goes
on offering the same bottle. Nothing is lost, but a button that says
"Record" has recorded nothing the screen shows.

Example: now 8:00, last bottle 7:10, next bottle 10:10. Record bottle,
Save. Still "5 oz, 1 bottle".

When the bottle is the one nearest to now, the drawer already offers
"Log now", which sets the time to now. The gap is the far-off case.

A pump behaves the same way: Record pump, enter ounces, Save with the
time unchanged, and "Pumped today" does not move until that time comes.

`f89-proof.test.tsx.txt` beside this note is the grader's failing test.
It runs from `src/app/(signed-in-with-child)/` with the `.txt` dropped.

**Options**:

1. Leave it. Parents press Record when the feed is happening, and the
   drawer shows the time before they save.
2. Open the drawer from this button with the time set to now. Careful:
   `useDrawer` compares the saved time with the forecast's to decide the
   `realizedForecast` tag (ENGINE_SPEC §R5.14), so the forecast must
   stay the source event and only the form's starting value may change.
   A feed hours before the next forecast is closer to an off-cycle feed
   than to that forecast, which is why "Log now" is not offered then.
3. Relabel the button when the event is far off ("Open bottle"), and
   keep "Record" for when the drawer would offer "Log now".
