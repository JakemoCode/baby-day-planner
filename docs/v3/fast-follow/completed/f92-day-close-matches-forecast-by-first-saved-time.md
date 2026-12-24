# §F92: Day close can put one feed in History twice

**Source**: the F81 session (PR #353), 2026-12-23. Pre-existing on main.

**Status**: `pending`, needs a short design before code

**What**: when a day closes, the forecast bottles are frozen into
History. The freeze decides which forecast a logged feed stands for by
the time the feed was first saved at, not by where the feed is now.

**Examples**: the 10:10 forecast is logged at 10:20 and later corrected
to 12:00. History holds it twice. The same happens to a feed added with
the + button at 10:10 and corrected to 12:00. A forecast nobody logged
can also be missing from History.

**Evidence**: the session replayed 1,149 save-then-close sequences.
Main and PR #353 store the same History in all but two, where main
overwrote a feed (the F81 bug). It tried naming the forecast in the
saved id; that changed History in 442 sequences and lost feeds in some,
so it was reverted under the step-back rule. Two failing tests are
kept beside this note: `f92-proof-forecast-corrected.test.ts.txt` and
`f92-proof-plus-button.test.ts.txt`. Each runs from `src/v3/__tests__/`
with the `.txt` dropped.

**Why grill**: "which forecast does this feed stand for" is answered in
four places today (the drawer, `useDrawer`, the cascade's
`realizedForecast` tag, the day-close freeze). Read `DOMAIN.md` §2 and
`docs/v3/ENGINE_MODEL.md` first; this wants one answer, not a fifth
rule. See F73 for the same question in the cascade.
