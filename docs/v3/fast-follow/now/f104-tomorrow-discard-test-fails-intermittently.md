# §F104: A Tomorrow integration test fails intermittently

**Source**: the F93 session's pre-push run, 2026-12-23.

**Status**: pending. Seen twice on 2026-12-23, in the F93 session's pre-push run and in a docs-only push, so it is a real intermittent failure and it blocks pushes when it fires. About 2 runs in 8 that day.

`tests/integration/hooks/useTomorrowPlanState.test.tsx:149` expected
`"confirmed"` right after `discard()` and got `"changed"`. The next two
full runs passed, and so did the pre-push run for PR #362. The
test came in with PR #358. The line reads the hook's status straight
after the discard resolves, with no wait, so a snapshot that arrives
late would produce this. That is a reading of the test, not a
reproduction.

If it fails again: check whether `discard()` can resolve before the
listener delivers the cleared plan, and whether the page can show
"Changes not confirmed" for a moment after Discard in the app.
