# §F80: Changing the wake time recalculates events that already passed

**Source**: Jake, 2026-12-21, while click-testing PR #338. Same on `main`
before that PR.

**Status**: `pending`. Jake chose not to fix it now, because it has not come
up in real use.

**Bottles are done** (BOTTLE_SPEC §4): a wake time correction no longer
moves a bottle that has passed, except his first one when it is still to
come. Naps and pumps still move, as below.

**What**: a forecast whose time has passed is promoted to `recorded` in the
projection (ADR-0006), but no doc is saved. `editWakeTime` changes
`Day.wakeTime`, and the next projection counts every unsaved event from the
new time, past ones included. Logged events stay put.

Example at 1p, wake moved from 6:15a to 6:50a: nap 1 goes from 9:15a to
9:50a and bottle 3 from 12:15p to 12:50p, though both are over.

**Design candidate**: when the wake time changes, save the passed forecasts
at the times they show, in the same write, then project the rest. Tried
against the real engine: past events hold, and upcoming ones follow the last
nap and bottle.

To settle first:
- Saved guesses would count in History as if someone had logged them.
- An unlogged event earlier than the new wake time cannot stay where it is.
