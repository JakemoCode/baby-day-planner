# §F82: Onboarding subscribes to the child before it exists

**Source**: headless click-test runs, 2026-12-21. Pre-existing; Jake hit
the same error on the timeline in November after an emulator restart.

**Status**: `pending`

**What**: every new sign-up logs
`@firebase/firestore: Uncaught Error in snapshot listener: FirebaseError: [code=permission-denied]: evaluation error at L103:38 for 'get'`
once during onboarding. A listener is attached to a path under
`children/{id}` before onboarding's batch has created the child, so the
`canAccessChild` rule's `get()` evaluates against a missing document.
Most flows still complete.

**Seen crashing**: 2026-12-22, one of four headless sign-ups. 93 ms
after the permission-denied error the SDK logged
`INTERNAL ASSERTION FAILED: Unexpected state (ID: ca9)` and the app
showed "This page could not load" until reload. Only new sign-ups are
exposed.

**Why it matters**: `AGENTS.md` (Firestore rules) records that a
permission-denied listener can cascade into
`FIRESTORE INTERNAL ASSERTION FAILED`, which only a reload clears.

**Fix direction**: find the listener (the signed-in layout's hooks are
the first place to look) and gate it on the child existing, the way
`useV3Events` skips an empty `dayId`. Test: sign up in the emulator and
assert no snapshot-listener error is logged.
