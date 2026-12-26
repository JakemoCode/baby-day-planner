# §F109: Day templates shows nothing when a save is refused

**Source**: the slow-connection review after PR #367, 2026-12-24. Read
from the code, not run.

**Status**: pending.

**What a parent could see**: change an owner on a day template, and the
server refuses the save. The change shows at once and no message
follows, so the page and the stored template disagree until a reload.

**Fix direction**: show the refusal, as Tomorrow does. If F107 is built,
this goes through the same list.
