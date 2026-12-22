# §F90: The forecast bedtime can land inside a logged nap that is still running

**Source**: second and third grades of the Scoreboard dashboard PR,
2026-12-22.

**Status**: `pending`

**What**: the sleep cascade in `engine/rules/naps.ts` emits the forecast
bedtime and stops as soon as the next forecast nap would end past the
bedtime threshold (`naps.ts:97`). It stops before it reads a logged nap
in a later slot, so the bedtime can start while that nap is running.

Example on the app's default settings, wake 7:00: at 5:20 PM the +
button logs a nap, 5:20 to 6:05 PM (it becomes `nap_5`). At 5:25 PM
Nap 3's time is corrected in the drawer from 1:35 to 2:05 PM. The
forecast `nap_4` would now end at 5:35, past the 5:30 threshold, so the
forecast bedtime is 6:00 PM, inside the logged nap.

**What the dashboard does about it**: its state line lets a nap that is
still running win over a bedtime that is only a forecast, so it reads
"Napping" with End nap until the nap ends
(`page.napPastForecastBedtime.test.tsx`). A logged bedtime still wins
over a nap.

**What is left**: the Timeline draws the forecast bedtime overlapping
the logged nap, and anything else that reads the forecast bedtime sees
6:00 PM. Whether the forecast bedtime should move to after the logged
nap is an engine question: read `docs/v3/ENGINE_SPEC.md` R3 and
`DOMAIN.md` §3 first.
