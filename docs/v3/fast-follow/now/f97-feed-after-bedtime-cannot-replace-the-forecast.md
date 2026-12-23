# §F97: A feed logged at or after bedtime cannot replace the forecast before it

**Source**: Jake, 2026-12-23 ("zombie bottles that repopulate after
being deleted"). Reproduced the same day by the F81 session on main
(dc7528b) and on PR #353 alike.

**Status**: `pending`. Do not patch alone: see "Why not a patch".

**What a parent sees**: bedtime is logged at 7:15 PM, the last forecast
bottle sits at 7:10, and the feed is logged at 7:20. The 7:10 forecast
stays beside the logged feed and counts as given. Delete the feed and
edit the 7:10 forecast to the real time and amount: the forecast stays
where it was and a new bottle appears at the typed time. It repeats
every time, and a passed forecast has no Delete. Two more effects of
the same cause: correcting bedtime from 7:45 to 7:15 brings back a
forecast a feed had already replaced, and closing the day writes both
into History, so the day's total is too high.

**How sure**: on `makeDefaultSettings`, wake 7:00, a feed 10 or 15
minutes after the forecast is wrong through the + button and through
Record; 10 or 15 minutes before is right. About 10,200 randomized days
gave 74 cases, every one with the feed at or after bedtime. A
2,408-case sweep of plain days gave none. If a parent sees this at
midday, there is a second cause not yet found.

**Cause**: `realizeForecast.ts` (lines 43 and 49) tags the feed
`realizedForecast: true` without looking at bedtime.
`engine/rules/bottles.ts:120-127` accepts only feeds before bedtime as
anchors, and `:195` reads the tag only from an anchor. So the tag is
stored and never read, and no slot yields. `drawerDeletePolicy.ts:48`
returns "none" for a forecast bottle, so the leftover cannot be
removed.

**Why not a patch**: `DOMAIN.md` §2 already says the nearest forecast
yields to a feed logged after the fact, and that a passed forecast can
be deleted. The code never stores which forecast a feed stands in for.
Five places work it out again: the save-time tag, the cascade's
anchors, the cascade's absorb, the day-close freeze, and the delete
policy. F73, F92 and this are the same gap, and PR #320, PR #332 and
PR #353 each fixed one more consequence of it. Next step is a scope
doc against `DOMAIN.md` §2, then code.

**Proof**: `zombie_at_bedtime.txt` (6 of 10 cases red on both trees)
and screenshots in `docs/code-health/fix-bottle-save-id-collision/`.
