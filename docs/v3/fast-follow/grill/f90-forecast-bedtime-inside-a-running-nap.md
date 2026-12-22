# §F90: A forecast bedtime can land inside a nap that is still running

**Source**: second grade of the Scoreboard dashboard PR, 2026-12-22 (a
P2 there, justified and routed here).

**Status**: `pending`

**What**: the forecast bedtime can follow a nap that is not the latest
one. The grader's test proves the outcome below. The cause is read, not
traced: the sleep cascade in `engine/rules/naps.ts` appears to walk nap
slots in slot order (`nap_1`, `nap_2`, ...), and a nap added with the +
button takes the next slot number whatever its time.

Example, default settings, wake 7:00: at 7:15 PM add a nap (it becomes
`nap_4`, 7:15 to 8:15 PM). While it runs, add a forgotten 4:30 PM nap
(it becomes `nap_5`). The forecast bedtime is now 8:00 PM, worked out
from the 4:30 nap, inside Nap 4.

At 8:05 PM the dashboard's state line reads "Asleep for the night" and
the End nap button is gone, because a bedtime the clock has passed
counts and the night ranks above a nap. The Timeline drawer can still
end the nap. A sweep over two added naps found this only when the
running nap started at 7:15 PM or later; one added nap never produced
it.

**Why it was not patched on the dashboard**: the patch on offer was "a
logged nap in progress beats a bedtime that is only a forecast". That is
a display rule covering for a forecast the engine should not produce,
and it would be the second change to the same line in one PR.

**Options**:

1. Engine: the forecast bedtime follows the latest nap by clock time, so
   it cannot start before a logged nap ends. Read `docs/v3/ENGINE_SPEC.md`
   and `DOMAIN.md` §3 first.
2. Dashboard: rank a logged nap in progress above a forecast bedtime.
3. Leave it: it needs a nap that starts after 7:15 PM plus a second nap
   added out of order while the first runs.

**Proof**: `f90-proof.test.tsx.txt` beside this note is the grader's
failing test. It runs from `src/app/(signed-in-with-child)/` with the
`.txt` dropped.
