# §F101: Tomorrow loses track of which write a snapshot belongs to

**Source**: grade of PR #358 (F83), 2026-12-23. Two P3s, listed in the
PR body and left unfixed.

**Status**: pending. Three symptoms, one gap. The first two need a save
the server refuses and only a message is wrong. The third needs a
keyboard and a slow computer, and leaves a wrong time on the page.

**What**:

1. Draft plan, press Confirm, edit the wake time before the Confirm is
   answered. The server refuses the Confirm and accepts the edit. The
   page drops back to "Draft" with no message. Before PR #358 it showed
   "The plan was not confirmed. Try again."
   `src/v3/hooks/useTomorrowPlanState.ts:83` (`last === mine` is false,
   so the failure is dropped).
2. A Confirm here is refused, then the other phone confirms the same
   draft. This phone shows the pill "Confirmed" beside "The plan was not
   confirmed. Try again." until it writes again or the page is reopened.
   `src/v3/hooks/useTomorrowPlanState.ts:97` (no later snapshot clears
   the stored error). Main behaved the same before PR #358.

3. Found by the F104 session (PR #365), 2026-12-23. On `/tomorrow`, with
   the CPU slowed 6x, eight up-arrow presses 33 ms apart in the wake time
   field made the time jump back in 8 of 15 runs, and it stayed wrong
   (05:02 where 05:08 was typed). 0 of 15 at normal speed, and 0 of 15 at
   80 ms apart. The session read the wrong time off the page and did not
   read the stored document separately.

**The gap**: the hook keeps one `lastWrite` and counts any snapshot after
a write as including it (`src/v3/hooks/useTomorrowPlanState.ts:67`).
Nothing links a write to its own snapshot or its own refusal. So a late
snapshot from an older write can replace what the page shows, and the
next press builds on the older time. Items 1 and 2 are the same missing
link, read from the code and not reproduced as one cause.

**Fix direction**: track each write until its own snapshot arrives, and
fix all three together. Do not patch them one at a time.

The graders' proof tests for items 1 and 2 were not kept in the
repository, and the F104 session's measurement scripts for item 3 are
untracked in the main checkout under
`docs/code-health/fix-tomorrow-discard-test-intermittent/`. PR #358's
body quotes their assertions.
