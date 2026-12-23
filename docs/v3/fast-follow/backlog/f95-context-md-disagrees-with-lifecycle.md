# §F95: CONTEXT.md and `lifecycle.ts` disagree about moving a logged time into the future

**Source**: the triage session, 2026-12-23. Pre-existing.

**Status**: `pending`

**What**: `CONTEXT.md` ("happened-fact", edit-into-the-future rule) says
that moving a logged event's time past now turns it back into a planned
event. `DRAWER_SAVE` in `src/v3/lifecycle.ts` does not do that: the
event stays `recorded`.

**What a parent sees**: nothing found. Every screen draws a future
event as planned and does not count it until its time. F75 is the same
state reached from the nap-to-bedtime confirm, and the triage session
recommends closing F75 for that reason.

**Fix direction**: decide which is right, then change the other. If the
document is right, a stored `recorded` event with a future time needs a
defaulter. If the code is right, fix the paragraph and close F75.
