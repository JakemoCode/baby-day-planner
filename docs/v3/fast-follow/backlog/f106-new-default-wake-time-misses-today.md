# §F106: A new default wake time can miss the day it was meant for

**Source**: grade of PR #367 (bottles, fix the past), 2026-12-24. A P2,
left open with Jake's go-ahead to merge.

**Status**: pending.

**What a parent sees**: it is 6:45 AM and today is not open yet. You
change the default wake time in Settings from 7:00 to 6:30 and reach the
dashboard before that save lands, about 0.2 seconds later. Today opens
at 7:00, and every forecast counts from there until you tap "Woke 7a"
and correct it. Nothing is lost. Before PR #367 it opened at 6:30.

**Why**: PR #367 made a settings save a transaction, which the Firestore
SDK does not show to listeners until the server answers. The Settings
form shows what was typed in the meantime; every other page reads the
stored settings. The dashboard's rollover writes the stored default wake
time into the new day (`src/v3/hooks/useDayPageState.ts:60`), and that
write does not correct itself when the save lands.

The other version, where every page shows the unsaved setting, opens
today at 6:30. It was rejected: in the same 0.2 seconds after an
interval change, deleting a passed bottle could delete nothing.

Two more places read the default wake time the same way, read from the
code and not run: an event saved just after midnight, and an edit on
Tomorrow.

**Fix direction**: have the new day read its wake time from the server
after waiting for the settings save. That changes how a day opens, so
it was not patched into PR #367.

**Proof**: `f106-proof.test.tsx.txt` beside this note, 1 of 2 red on
main. It runs from `src/v3/hooks/` with the `.txt` dropped.
