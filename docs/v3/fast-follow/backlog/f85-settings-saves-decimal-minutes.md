# §F85: Settings saves decimal minutes

**Source**: grade of PR #339 (rollover), 2026-12-21. Pre-existing.

**Status**: `pending`

**What**: `NumberRow` in `settings/page.tsx` saves any finite number, so
a bottle interval of 187.5 minutes is stored. The forecast then has
fractional start times, and `firestore.rules` refuses an event whose
`startTime` is not an int.

**Seen**: with the forecast-bottle freeze, a 187.5 interval kept today
from ever opening. PR #339 rounds the forecast bottles it saves at day
close. Other saves built from a forecast time (logging a forecast
bottle, pump or nap from the drawer) may still be refused; not tested.

**Fix direction**: round in `NumberRow` for minute fields, and repair a
stored decimal on read in `settingsDefaults.ts` the way the wake-window
floor is. Round-trip test: store 187.5, read, log the next forecast
bottle, the write succeeds. `## Contaminated data`: stored decimals are
repaired on read.
