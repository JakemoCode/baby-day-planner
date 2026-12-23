# §F101: Tomorrow shows the wrong message after the server refuses a save

**Source**: grade of PR #358 (F83), 2026-12-23. Two P3s, listed in the
PR body and left unfixed.

**Status**: pending. Both need a save the server refuses, and only a
message is wrong.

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

The graders' proof tests were not kept in the repository. PR #358's
body quotes their assertions.
