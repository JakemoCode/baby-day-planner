# §F99: One logged feed can erase two passed forecasts

**Source**: the F81 session, 2026-12-23, while reproducing F97.
Pre-existing on main.

**Status**: `pending`. Do not patch alone: same root as F97.

**What a parent sees**: a nap at 9:40 pulls a forecast bottle close to
the one before it. Log a feed at 9:45 and both the 9:40 forecast and the
7:10 forecast vanish. The morning now shows one bottle where two were
due, and the day's total is one bottle short.

**How often**: 108 of 10,401 randomized saves.

**Cause**: the absorb in `engine/rules/bottles.ts:195` takes the first
forecast within one interval before the feed, not the nearest, then
jumps to the feed and drops the rest. A nap that moves a forecast puts
two inside that window.

**Proof**: `f99-proof.test.ts.txt` beside this note, red on main. It
runs from `src/v3/__tests__/` with the `.txt` dropped.

**Fix**: none here. The scope doc for "which forecast does this feed
stand for" (see F97) has to turn this test green.
