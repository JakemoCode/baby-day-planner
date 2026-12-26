# §F111: A save the SDK gives up on is refused, not sent later

**Source**: `/code-review high` on PR #367, 2026-12-24. Not reproduced:
the SDK did not give up in 300 seconds of a connection that never
confirmed.

**Status**: pending.

**What a parent could see**: on a connection that never confirms, if the
Firestore SDK ends the transaction with `deadline-exceeded`, `saveDay`
treats it as a refusal and the change is dropped, where a retry once
the connection returns would have landed it.

**Fix direction**: in the save step, tell a give-up from a refusal and
retry the first. Reproduce it before changing anything.
