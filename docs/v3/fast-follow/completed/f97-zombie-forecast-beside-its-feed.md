# §F97: A passed forecast bottle stays beside the feed that replaced it

**Source**: Jake, 2026-12-23 ("zombie bottles that repopulate after
being deleted"). Reproduced the same day by the F81 session on main
(dc7528b) and on PR #353 alike. Three triggers are known: one at bedtime
and two at midday.

**Status**: `pending`. Do not patch alone: see "Why not a patch".

**What a parent sees, at bedtime**: bedtime is logged at 7:15 PM, the last forecast
bottle sits at 7:10, and the feed is logged at 7:20. The 7:10 forecast
stays beside the logged feed and counts as given. Delete the feed and
edit the 7:10 forecast to the real time and amount: the forecast stays
where it was and a new bottle appears at the typed time. It repeats
every time, and a passed forecast has no Delete. Two more effects of
the same cause: correcting bedtime from 7:45 to 7:15 brings back a
forecast a feed had already replaced, and closing the day writes both
into History, so the day's total is too high.

**What a parent sees, at midday** (clock at 4:30 PM, no bedtime
involved): a feed is logged at 3:59 PM and replaces the 4:10 forecast.
Then a forgotten 9:48 AM feed is added. The chain restarts from 9:48,
and a 3:48 PM forecast appears 11 minutes before the 3:59 feed and
counts as given. If the 3:59 feed had been logged twice (3:49 and 3:59,
two phones; the drawer refuses two bottles under 10 minutes apart), the repeat is exactly Jake's: delete 3:59, edit the 3:48
forecast to 3:59, and the forecast stays while a new bottle appears,
every round.

**What a parent sees, typing a few minutes ahead**: at 1:05 PM the +
button is used to log a feed at 1:20. At 1:10 the forecast counts as
given, and by 1:30 the day has both. This is the simplest of the three.
The code treats a feed typed for later as an extra, on purpose
(`BOTTLE_SPEC.md` section 4), so whether it should replace the forecast
is a question the scope doc puts to Jake.

**How sure**: on `makeDefaultSettings`, wake 7:00, a feed 10 or 15
minutes after the forecast is wrong through the + button and through
Record; 10 or 15 minutes before is right. 10,229 distinct randomized
days gave 55 cases: 51 with the feed at or after bedtime and 4 at
midday, all 4 with another logged feed between the forecast and the
typed time. (An earlier count of 74 in "about 10,200 days" came from a
generator that repeated; it held only 761 distinct days.) Jake could not
say which of the two he hit.

**Cause, at bedtime**: `realizeForecast.ts` (lines 43 and 49) tags the feed
`realizedForecast: true` without looking at bedtime.
`engine/rules/bottles.ts:120-127` accepts only feeds before bedtime as
anchors, and `:195` reads the tag only from an anchor. So the tag is
stored and never read, and no slot yields. `drawerDeletePolicy.ts:48`
returns "none" for a forecast bottle, so the leftover cannot be
removed.

**Cause, at midday**: the tag is decided once, at save time, and never
revisited when an earlier feed moves the chain. The absorb at
`bottles.ts:195` then reads it only on the first logged feed after the
forecast, so a second logged feed in between gets it instead.

**Decided, Jake 2026-12-23**, in his words, answering the first draft
of the scope doc:

- "if I edit a passed forecast, i want it to be edited, period. I don't
  want any zombie bottles. None."
- A feed after bedtime standing in for the last forecast before it:
  "No."
- "No duplicates, no overlaps, one bottle at a time, if the reset would
  create a duplicate, merge/defer to the one that already exists. This
  si overengineering."
- "If a forecast has just passed and I enter another bottle manually,
  there's likely a reason. I still want to be able to delete either the
  passed forecast or the one I just entered in the future without weird
  side effects either way."
- A 10:00 bottle added with + after the 10:10 forecast has passed: the
  10:10 stays. "A as long as the 10:10 bottle can be deleted without
  zombifying."
- "Deleting bedtime doesn't make sense, just moving the bedtime start
  time. Deleting naps is real."
- A copy that lands in History stays as it is.
- A wake time entered late (woke 7:45, entered at 8:00), should the
  7:55 first bottle be dropped: "no, but it doesn't remove the bottle,
  it reforecasts it - he's hungry first thing in the morning so until we
  stop feeding him bottles and thus stop using the app, he'll have a
  bottle shortly after waking up".
- Deleting a skipped bottle (the 10:10 deleted at 11:00, last feed
  7:10): the next forecast stays at 1:10. "leave it".
- "all the extra activity sounds good": deleting a bottle and editing a
  passed forecast that is not stored yet are refused with no connection;
  a passed forecast stays where it was when a nap is logged over it
  later; the dashboard shows "No activity soon" when the next event is
  more than 30 minutes away.

`DOMAIN.md` sections 2, 5 and 7 carry these, apart from the last bullet, which the scope doc holds. The + answer reverses
PR #320's behavior (ENGINE_SPEC R5.14), where a bottle logged after the
fact removes the forecast just before it. The code still does that
until the bottle work lands.

**Why not a patch**: the code never stores which forecast a feed stands
in for.
Five places work it out again: the save-time tag, the cascade's
anchors, the cascade's absorb, the day-close freeze, and the delete
policy. F73, F92 and this are the same gap, and PR #320, PR #332 and
PR #353 each fixed one more consequence of it. The scope doc is
`docs/v3/BOTTLE_IDENTITY_SCOPE.md` (PR #356, merged). Jake approved it
as written on 2026-12-23 ("go"); the code follows it in three PRs. F100 is the dream feed's form of the
same gap.

**Proof**: beside this note, both red on main. `f97-proof-bedtime.test.ts.txt`
(6 of 10 cases red), `f97-proof-midday.test.ts.txt` (2 of 2 red) and
`f97-proof-typed-ahead.test.ts.txt`.
Each runs from `src/v3/__tests__/` with the `.txt` dropped. See F99 for
a third effect of the same absorb.
