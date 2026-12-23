# §F105: Nap leftovers from F93

**Source**: grade of PR #351 (F90), carried through PR #361 (F93),
2026-12-23. None was changed in either.

**Status**: pending.

- Two overlapping logged naps that end in the same minute, one of them
  short, can take the short-nap cut (10 minutes).
- No forecast bedtime is emitted if a nap slot number passes 48.
- `ENGINE_SPEC.md` R3.7 does not say that a nap ended before wake takes
  no cut.
