# §F102: Nap numbers do not follow the clock

**Source**: grade of PR #361 (F93), 2026-12-23. A P2, left open with
Jake's go-ahead to merge at 4/5.

**Status**: needs a decision before any code.

**What a parent sees**: the Timeline can read Nap 1, Nap 3, Nap 4. A nap
logged with + takes the number of a forecast slot, not its place in the
day. The grader's case: wake 7:30, Nap 2 logged 9:40 to 10:25 over the
time Nap 1 was forecast. The parent then adds the forgotten earlier nap,
8:45 to 9:25, and it is saved as "Nap 3", ahead of Nap 2 on the clock.
Times and awake bands are right. The label is wrong, the next forecast
nap comes out 10 minutes late (Nap 4 at 12:25 where Nap 3 at 12:15 is
expected), and an owner assigned by nap number lands one nap off.

**How often**: of 8,515 simulated two-nap days logged only with +, later
nap first, the earlier nap got the higher number on 974, on main before
PR #361 and after it. PR #361 added cases that need an edit first.

**Where**: `intoFirstProjectedSlot`, `src/v3/lib/realizeForecast.ts:72`,
picks the slot for a + nap from the forecasts still in the projection
(ENGINE_SPEC R3.12). Template and per-day owners are keyed by slot
number (`owners.ts`; the grader read this and did not run it).

**The question for Jake**: should nap numbers simply follow the clock,
as bottle numbers do (`DOMAIN.md` section 2), so the first nap of the
day is always Nap 1? Then the number is a display label and the slot
picker stops mattering for it. The cost is owners: "Kelly has Nap 2"
would mean the second nap that happens, not a slot.

**Do not patch the slot picker alone.** The F93 session stopped here
under the step-back rule: it is a second rule in the same area.

**Proof**: `f102-proof.test.ts.txt` beside this note, red at PR #361's
head. It runs from `src/v3/__tests__/` with the `.txt` dropped.
