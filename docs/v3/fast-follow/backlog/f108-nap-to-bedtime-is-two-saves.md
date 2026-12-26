# §F108: Changing a nap to bedtime is two saves

**Source**: the slow-connection review after PR #367, 2026-12-24. Read
from the code, not run.

**Status**: pending.

**What a parent could see**: change a nap to bedtime in the drawer on a
slow connection and close the app partway. The drawer deletes the nap
and then adds the bedtime as a second save, so closing between the two
would leave neither.

**Fix direction**: make it one save through `saveDay`.
