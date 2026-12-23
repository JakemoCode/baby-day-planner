# §F93: A wake window can be drawn across a logged nap in a later slot

**Source**: the F90 session (PR #351), 2026-12-23. Pre-existing; PR #351
fixed the bedtime half of this and left the wake-window half.

**Status**: `pending`

**What**: two cases, both from naps logged out of slot order.

- A wake window is drawn over forecast naps when an early nap holds a
  high slot number. Proven by a grader on PR #351, declined there as P3
  because main does the same.
- With a logged bedtime, the last wake window can still run across a
  logged nap in a later slot. Read from `naps.ts`, not reproduced.

Smaller leftovers from the same grade: two overlapping logged naps that
end in the same minute, one of them short, can take the short-nap cut
(10 minutes); no forecast bedtime is emitted if a slot number passes
48; `ENGINE_SPEC.md` R3.7 does not say that a nap ended before wake
takes no cut.

**What a parent sees**: on the Timeline, an "awake" band overlapping a
nap they logged. Sleep totals are not affected.

**Fix direction**: PR #351 made the bedtime read one "last real sleep"
record. The wake windows should read the same record. Extend the
cascade invariant block in `naps.test.ts` to logged naps in any slot
order before changing code.
