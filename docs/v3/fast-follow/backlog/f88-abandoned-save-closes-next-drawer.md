# §F88: A save abandoned with Cancel closes the next drawer when it lands

**Source**: grade of the Scoreboard dashboard PR, 2026-12-22. It predates
that PR: the Timeline reaches the same line. The dashboard's Record
button and add button are two more ways in.

**Status**: `pending`

**What**: `useDrawer.ts` closes the drawer when a save's write is
acknowledged, whichever drawer is open by then. Tap Save while the write
is slow or the phone is offline, tap Cancel (it stays enabled during a
save), and open a drawer again. When the first write lands, the second
drawer closes and what was typed in it is gone. No stored data is wrong.

**Fix**: close only the drawer that started the save, for example by
comparing the open drawer's event with the one saved before calling
`setDrawer({ open: false })`.

**Proof**: `f88-proof.test.tsx.txt` beside this note is the grader's
failing test (the first write's ack closed the second drawer). It runs
from `src/app/(signed-in-with-child)/` with the `.txt` dropped.
