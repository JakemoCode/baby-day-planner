# Which forecast does this feed stand for: scope

**Decided (Jake, 2026-12-23: "go"):** stop recomputing the past. Once a forecast bottle's
time has passed it is a bottle like any other, stored with its own id.
Editing it edits that bottle and deleting it removes that bottle. Only
bottles still ahead are forecast.

Jake asked "How can a deleted item's time shift if its deleted?"
(2026-12-23). It can because the app works out every passed forecast again
whenever any feed changes. Every zombie found so far needs that.

Status: PR A shipped as PR #367 on 2026-12-24. PR B and PR C are not
started. What was built is in `docs/v3/BOTTLE_SPEC.md`; this doc is the
reasoning behind it. Two readings of
Jake's words are marked in section 8. File and line references are
main at c58fe79. Clock examples use the default settings: wake 7:00, a
bottle every 3 hours, forecasts at 7:10, 10:10, 1:10 and 4:10. All counts
are simulated days, not days in the app.

## 1 What answers the question today

| # | Part | What it does | Where |
|---|---|---|---|
| 1 | Save-time tag | Sets `realizedForecast` when the forecast just before the feed is the nearest one, or when a forecast was moved later. Never looks at bedtime. | `src/v3/lib/realizeForecast.ts:38`, `:94` |
| 2 | The one caller | The drawer passes the projection in, and for a corrected feed the projection without it. | `src/v3/hooks/useDrawer.ts:108`, `src/v3/hooks/useDayPageState.ts:114` |
| 3 | Cascade anchors | Only feeds between wake and bedtime replace a forecast or restart the chain. A feed before wake can only delay the first one (`:131`). | `src/v3/engine/rules/bottles.ts:120` |
| 4 | Cascade absorb (R5.14) | For a tagged anchor, drops the first forecast within one interval before it. | `bottles.ts:195` |
| 5 | Cascade re-seed (R5.1) | A forecast at or after a feed gives way, and the chain restarts from the feed. | `bottles.ts:168`, `:176` |
| 6 | Saved id | A saved forecast's id carries the time it was first saved at. PR #353 added a uuid after it. | `src/v3/lib/eventConventions.ts:57`, `:63`, `:97` |
| 7 | Day-close freeze | Writes the leftover forecasts to History, except one whose id is already on the day. | `src/v3/lib/forecastSnapshot.ts:22`, `src/v3/repositories/days.ts:216`, `:234` |
| 8 | Delete policy | Gives a forecast bottle, pump or bedtime no Delete button. Reads the id to pick Reset or Delete for a saved one. | `src/v3/components/shared/drawerDeletePolicy.ts:48`, `:59` |
| 9 | Near-duplicate check | Refuses a bottle within 10 minutes of another feed. Ignores forecasts. | `src/v3/components/shared/EventEditDrawerV3.tsx:88`, `:178` |
| 10 | Read defaults | Pass the tag through unchanged. | `src/v3/firestore/eventDefaults.ts:43` |
| 11 | Snap away from naps | Moves forecast times as naps and the clock move, so a forecast's time is not fixed. | `src/v3/engine/rules/bottleSnap.ts:116` |
| 12 | Dream feed key | A saved dream feed keeps the key `bottle_dream` for good, so it stays out of the bottle chain wherever bedtime moves. | `src/v3/lib/eventConventions.ts:18`, `bottles.ts:125` |

Parts 1, 3, 4, 7, 8 and 12 each hold their own answer to "which forecast
was this feed". Parts 5, 10 and 11 are sound and stay.

## 2 The model, in Jake's words

| Jake, 2026-12-23 | What it means here |
|---|---|
| "if I edit a passed forecast, i want it to be edited, period. I don't want any zombie bottles. None." | The bottle moves to the time and amount typed. Nothing stays at the old time and nothing new appears. No distance or bedtime rule overrules it. |
| "No duplicates, no overlaps, one bottle at a time [...] merge/defer to the one that already exists." | The app never adds a bottle on its own beside one that is there. What the parent adds is the next row. |
| "If a forecast has just passed and I enter another bottle manually, there's likely a reason. I still want to be able to delete either [...] without weird side effects either way." | + always adds. It never replaces a passed forecast: both sit there until one is deleted. |
| "A as long as the 10:10 bottle can be deleted without zombifying." (10:00 added at 10:30, beside a passed 10:10) | The 10:10 stays, and deleting it is for good. Section 8 is the test. |
| "How can a deleted item's time shift if its deleted?" | A deleted bottle is gone for the day. Deleting one never brings back, moves or removes another. |
| "No." (should a feed after bedtime replace the last forecast before it) | It does not. Editing that forecast to a time after bedtime does move it. |
| "Deleting bedtime doesn't make sense, just moving the bedtime start time. Deleting naps is real." | Bedtime gets no Delete. |
| "any passed forecast event can be deleted. don't worry about History." | Passed bottles and pumps get Delete. Naps have it. History is left alone. |
| "Maybe just nothing. 'No activity soon' or something, and disabled" | The dashboard button, when the next event is not soon. |
| "leave it" (the 10:10 is deleted at 11:00, his last feed was 7:10: should the next bottle come sooner than 1:10?) | It stays 1:10. The 6 hour gap is decided. |
| "it doesn't remove the bottle, it reforecasts it [...] he'll have a bottle shortly after waking up" (woke 7:45, entered at 8:00) | The 7:10 becomes a bottle still to come: 8:10. My reading of the rest: if a feed was logged since he woke, that is his first bottle and the 7:10 gives way to it. If a later forecast counts already, or you deleted one, nothing moves. |

`DOMAIN.md` sections 2 and 5 carry these answers since PR #360 and PR #363.

## 3 Where the code overflows the model

One cause: the past is worked out again on every change.

| What a parent sees on main | Why |
|---|---|
| **F97, bedtime.** Bedtime 7:15, the 7:10 forecast is edited to 7:20. The 7:10 stays and a new bottle appears. | The edit makes a new bottle and leaves a tag for the forecast to give way. The tag is ignored after bedtime. |
| **F97, midday.** A 3:59 PM feed is logged, then a forgotten 9:48 AM feed. A 3:48 forecast appears beside the 3:59 and counts as given. | The whole afternoon is recomputed from 9:48. |
| **F97, the repeat.** The same feed is on the day at 3:49 and 3:59. Delete 3:59, edit the 3:48 forecast to 3:59: the forecast stays and a new bottle appears, every round. | The tag is read only on the first feed after the forecast, here 3:49. These are the steps Jake described. |
| **F99.** Nap at 9:40, feed logged at 9:45: the 9:40 and the 7:10 forecasts both vanish. | The recompute drops the first forecast in range, not the nearest. |
| **F80.** At 1:00 PM the wake time is corrected from 6:15 to 6:50. Bottles already counted move too. | Same cause. |
| **F73.** At 2:00 PM the 4:05 forecast is moved to 7:25. The 4:05 stays, and counts as given at 4:10. | It is forecast again from the 1:10. |
| **F92.** The 10:10 is logged at 10:20, then corrected to 12:00. The 10:10 comes back. | Same. |
| **Dream feed** (Jake, 2026-12-23). A dream feed is logged at 7:00 PM, then bedtime moves from 6:30 to 7:15. It is still called "Dream Feed", and a 7:10 forecast appears beside it. | Part 12. It is skipped when the chain is worked out. |
| A passed forecast has no Delete. | It has no doc to delete. |

## 4 The collapsed shape

| | Proposed |
|---|---|
| When the past is fixed | On any save that can move a bottle: a feed, nap, bedtime, wake time, or a bottle or nap setting. Before the change, every forecast that has passed is written as a bottle. |
| What is stored | Those bottles, and the few facts in the table below. |
| What is forecast | Nothing at or before `pastFixedUntil`, except the next bottle. Later ones count from the latest bottle. |
| Why the next bottle is kept | It has not been given, even if its time is behind the clock. At 4:30 the 4:10 shows as 5:05 because he is asleep, and it still counts when the nap ends. At 4:05, correcting the 1:10 to 12:55 would make it 3:55, already past, so it stays the 4:10. |
| A + before the next bottle | The next bottle is counted from the +, as today: at 10:05, logging 10:00 moves the 10:10 to 1:00. This is the one forecast a + can move, because it is still ahead. If the + is deleted after the old time has passed, that forecast does not come back. |
| Editing or deleting a passed forecast | An ordinary edit or delete of its doc. Nothing refills the gap, because nothing is forecast there. The bottles ahead count from the latest one left on the day and skip what has passed, so a delete never brings the next one up to now. |
| A forecast moved later | It is stored as `recorded` with the time it had (`movedFrom`). Forecasts from half an interval before its old time up to its new time give way. Earlier ones stay: at 10:30, moving the 4:05 to 4:30 keeps the 1:10. Moving the 1:10 to 5:00 also removes the 4:05. |
| Deleting it before its time comes | The day is forecast as if it had not been moved. If the old time has passed, it does not come back. |
| The first bottle | 10 minutes after waking, whatever he was fed before that (row 12). |
| Correcting the wake time | The latest bottle nobody touched from before he woke gives way to his first one, one for one. **Nothing since he woke:** it is forecast again, 10 minutes after waking, or 10 minutes from now if that has passed. Woke 7:45, entered at 8:00: 8:10, then 11:10. **A feed logged since he woke:** that is the first bottle. Fed 7:50, then woke 7:45 entered: only the 7:50, in either order. If that feed is deleted before 8:10, the 8:10 is next again. **A forecast since he woke counts already, or you deleted one:** nothing moves. Setting the time back returns the 7:10, unless the forecast that replaced it was given or deleted. Nothing is written into the past, and a nap still nudges the forecast. |
| A logged dream feed | An ordinary bottle. Bedtime decides what it is called. Before bedtime it joins the chain, and the next dream feed is forecast at its usual time if that is still ahead. |
| Day close | The same step, run once more for the end of the day. It writes what the screen shows and deletes a bottle marked `reforecast`, because History counts every stored one. |

**What is added, and what it buys**

| Stored | What a parent gets |
|---|---|
| `pastFixedUntil`, on the day: when the past was last fixed | You delete the 10:10 and it stays deleted. Nothing new appears in the past. |
| `nextBottleAt`, on the day: the next bottle's own time | You log a feed by mistake and delete it. The bottle that was due next is due again. |
| `forecastDeletedAt`, on the day: the latest forecast you deleted | You delete the 7:10, then correct waking from 7:00 to 7:05. No new bottle appears at 7:15. |
| Save counter, on the day | Two phones save at the same moment. Neither undoes the other. |
| `passedForecast`, on a bottle nobody touched | You can log a 10:00 beside the 10:10 the app counted. Without it, + refuses as a duplicate. |
| `reforecast`, on the bottle a late wake time took | You type 8:00 as the wake time by mistake. Setting it back returns the 7:10. |
| `movedFrom`, on a forecast you moved | You move the 4:05 to 7:25. No bottle stays behind at 4:05. |

| Removed | What it did |
|---|---|
| `realizedForecast` tag, and the rule that reads it (R5.14) | Guessed which forecast a feed replaced (F97, F99). |
| Working out passed forecasts again | Moved and brought back bottles already counted (F73, F80, F92, F97 midday). |
| Matching ids at day close | Let History differ from the screen. |
| Fixed dream feed id and key | Kept a feed called "Dream Feed" after bedtime moved. |
| Delay after a feed before waking | Held the first bottle back (row 12). |

`nextBottleAt` is erased when no bottle is ahead (`deleteField()`), unless
bedtime is what hides it. A save never moves it later while it is still
ahead. `forecastDeletedAt` is read from the server's copy, and a bottle set
for later and deleted early counts at its old time.

I tried to cut two. Without `forecastDeletedAt`, 56 of 210 wake times at or
before the deleted bottle put another within 30 minutes of it, and none with
it. Without `reforecast`, setting a wrong wake time back lost a passed bottle
in about 2,000 of 7,875.

**What a delete does to the bottles ahead** (run on the spike):

| | Ahead before | Ahead after |
|---|---|---|
| 11:00, the 10:10 deleted | 1:10, 4:05 | The same. A feed logged at 11:15 then makes it 2:20, 5:20. |
| 10:30, 10:00 added with +, the 10:10 deleted | 1:10, 4:05 | 1:00, 4:00, 6:50, counted from the 10:00 |
| 2:00 PM, the 10:10 deleted (the 1:10 has passed) | 4:05 | The same |

**Why at a save and not when the time passes.** Between saves a passed
forecast holds still: 2 moved in 18,447 clock steps on main. Writing docs
from a timer on two phones is what caused the 2026-06 zombies (ADR-0007).

**Two phones.** The save reads the Day doc and then the day's events from
the server, as day close does (`days.ts:499`). A phone's own list can be
behind: when the grader let the save trust it, a deleted bottle came back
626 times in 9,681, and never with the server's list. The web SDK cannot query
inside a transaction, so the transaction reads the Day doc again and
starts over if another save got in between. That needs a counter on the
Day doc, raised by every such save. A passed forecast's id is made from
its time, the id day close uses today, so both phones edit the same doc.
If the other phone has already deleted that bottle, the edit is refused
with "This bottle was deleted" and nothing is written.

**No connection.** The step needs the server.

- Adding or editing a stored bottle still saves, without the step. So do
  naps, bedtime and settings. Changing the wake time already needs a
  connection today (`days.ts:269`).
- Two things are refused with "No connection, try again": editing a passed
  forecast that has no doc yet, and deleting any bottle.

**What goes:** the `realizedForecast` tag, the bottle half of
`realizeForecast.ts` (the nap half stays, R3.12), the absorb, day close's
id matching, and the fixed dream feed id. The spike added 137 lines to the
app's files and removed 51, without the database code. The four fields for
deleted naps, daily events, daycare and the dream feed stay as they are.

### Evidence

A throwaway spike on PR #353, driving the real drawer, engine and day
close, with the database simulated in memory. After every action the
sweep compares the passed bottles on screen with what they were, plus the
one change asked for. 10,000 simulated days per column, up to 5 actions
each.

| Check | Main | Proposed |
|---|---|---|
| Actions (edit, add, move, delete, nap, bedtime, wake, settings) | 18,447 | 19,446 |
| Actions after which a passed bottle had appeared or shifted | 6,551 | **0** |
| Of those, one within 30 minutes of another bottle | 145 | **0** |
| Actions that removed or shifted a passed bottle not asked for | 5,483 | **0** |
| Wake times that took a passed bottle with nothing in its place | not measured | **0** of 149 |
| Feed logged first or wake time first: a different day, also with the feed or a forecast deleted | not measured | **0** of 1,824 |
| Deletes that brought back or shifted another passed bottle | 1,020 of 1,800 | **0** of 3,586 |
| Moves of a forecast ahead that lost an earlier one | 6 | **0** |
| Days where History differs from the screen | 2,754 | **0** |
| Wake time changed and set back: a passed bottle lost | not measured | **0** of 7,875 |
| Wake time entered late, then again, with a feed or a delete between: a deleted bottle returns | not measured | **0** of 11,301 wake saves |
| A + or a move made by mistake and undone before the first bottle is due: that bottle is lost | not measured | **0** of 528 |
| First bottle edited, moved later or the interval changed, then deleted, then a wake time at or before it: another one is forecast soon | not measured | **0** of 1,405 |
| A feed before waking corrected or deleted after the wake save: the first bottle over 45 minutes late | not measured | **0** of 1,446 |
| Same runs as the wake saves, no bottle since waking and none deleted: no first bottle ahead | not measured | **0** of 3,885 |
| Saves that change nothing, but change the rest of the day | 0 of 25,281 | 37 of 25,218 |
| Jake's 10:00 and 10:10 test (section 8) | cannot run | **0** failures in 2,700 runs |
| Second phone online, acting on an old screen: one appears or shifts | 2,265 of 6,185 | **0** of 8,801 |
| Same, one removed or shifted | 2,148 | **0** |
| Second phone offline: one appears or shifts | 2,379 of 6,276 | **284** of 6,094 |
| Of those, within 30 minutes of another bottle | 133 | **4** |
| Same phone, one removed or shifted | 2,292 | **556** |

- **Offline is not zero.** That phone saves without the step, so a forecast
  that passed meanwhile is worked out again, as on main. At 3:24 a phone
  offline logs 12:27, and the 1:10 nobody logged becomes 2:58. No deleted
  bottle came back at its old time. But 68 cases followed an offline
  delete, and in about half of them the day then showed one bottle too many. That is
  close enough to a zombie that section 4 refuses offline deletes. The
  spike did not, so they are still in the 284 and 556.
- The other offline cases are adds and edits: a wrong time or one bottle
  too few, and in 18 cases one too many, which can be deleted once online.
  In 1 a nap length saved later showed a 6:51 that bedtime had hidden.
  Refusing every offline save would make it zero. I would not: a feed
  logged offline is worth more.
- **The 37** are forecasts still ahead, next to a nap. Once a save has fixed
  the past, a nap does not nudge a bottle back into it. One a nap already
  holds still can: with a bottle every 2.5 hours and naps set to 2.5 hours,
  an 8:50 showed up after a save at 10:37. Main does this too.
- **While a nap holds a bottle back** (168 actions): in 2 a + took its
  place. In 24 the change ended the hold and the bottle counted at once.
- After an interval or nap length change the next bottle can go (21 of
  3,487), mostly because it falls past bedtime. Sometimes it gives way to a
  feed that was added or moved.
- **The first bottle after a wake change** (233 random cases) came later than
  planned in 85: 31 after a delete, 19 where the parent had moved one to
  later, and 35 nudged by a nap, by at most 50 minutes except 83 and 99.
- **A second sweep checks the wake rule without repeating it:** 7,697 random
  wake saves in 2,500 days. None took more than one bottle, one the parent
  touched, or one with nothing in its place. In 1 a forecast due that minute
  appeared. Of 17,130 wrong times set back, 2 lost a passed bottle and 2
  brought back one a wake time had taken, never one you deleted. All 4 were
  on days with three wake times.
- **Setting a wrong wake time back** changed a forecast still ahead in 112 of
  7,875, and in 27 of those the next one was dropped. In another 26 one that
  a nap held back or bedtime hid shifted, went or showed.
- **An older next bottle can return.** The interval is set to 4 hours at 8:00,
  so the next is 10:45. Deleting the 7:10 at 9:00 makes it 10:10, the time it
  had before the interval changed.
- Main's counts include wake changes, where the first bottle is meant to
  move (1,702 actions). The 145 are what a parent would call a zombie.
- **All 32 named cases come out right** (I read each trace), including
  section 3 and the F100 session's dream feed test.
- **Unit tests:** 1,478 of 1,495 pass. Of the 17 failures, 14 assert the old
  tag or save without the new step, 2 assert row 12's delay, and 1 asserts
  the fixed dream feed id.
- **Not covered:** pumps, the save counter, the "This bottle was deleted"
  refusal, naps and settings saved offline,
  3 phones, a day left open across midnight, a phone whose clock is wrong,
  and the real database.

The spike, sweep and tests are in `docs/v3/bottle-identity-spike/`. They were first kept as local files in the main checkout,
`docs/code-health/fix-bottle-save-id-collision/fixed_past_*.txt`.

## 5 Behaviours that change

| # | Today | Proposed | Jake |
|---|---|---|---|
| 1 | Editing a passed forecast can leave it behind (bedtime 7:15, the 7:10 edited to 7:20). | It moves. Bedtime 6:55, the 4:10 edited to 6:50: the 4:10 is now the 6:50. | Asked for |
| 2 | A feed logged late with + replaces the forecast it stands for (PR #320): at 10:30, logging 10:00 removes the 10:10. | **No new equivalent.** Both stay until one is deleted. To correct a forecast, edit it. Bedtime 6:55, + at 6:50: the 4:10 stays too. | Decided, section 8 |
| 3 | At 1:05, + for 1:20. At 1:10 the forecast counts too and cannot be deleted. | Both count, and either can be deleted. | Asked for |
| 4 | Deleting a logged feed ("Reset") brings its forecast back. | It is gone for the day. The button says "Delete". | Asked for |
| 5 | Adding a forgotten morning feed, or changing the interval, rewrites the passed forecasts. | They stay. Only bottles ahead change. | Follows from his answers |
| 6 | + within 10 minutes of a logged feed is refused. A forecast does not count. | The same. The check skips bottles marked `passedForecast`, because + always adds. | Follows from section 8 |
| 7 | A forecast that has passed moves out of the way of a nap logged later. | It stays where it was, inside the nap, until someone edits it. | Approved |
| 8 | Correcting the wake time moves every bottle nobody logged. At 8:00, waking at 7:45 puts a 7:55 in the past. | The 7:10 becomes the 8:10, still to come. If you logged a feed since he woke, the 7:10 gives way to that. If a later forecast counts already, or you deleted one, nothing moves. | First part asked for. The rest is a reading, section 8 |
| 9 | At 10:05, + 10:00 by mistake, deleted at 10:12: the 10:10 comes back. | It does not. The next is 1:00. Deleted before 10:10, it does. | "Deleting one never brings back [...] another", `DOMAIN.md` 2 |
| 10 | Offline, a passed forecast can be edited and a bottle deleted. | Both refused until there is a connection. | Approved |
| 11 | Dashboard says "Record bottle" hours ahead. | "No activity soon", disabled, when the next event is more than 30 minutes away. | Approved |
| 12 | A feed before waking delays the first bottle: fed at 5:30, woke 7:45, the first is 8:30. | It does not: 7:55. Fed at 7:19, woke 7:20: a 7:30 is forecast. | Today a parent sees a first bottle at 8:30, after this at 7:55. Decided 2026-11-06 for the engine rewrite (`ENGINE_MODEL.md`). `DOMAIN.md` 2 says so too. A does it now |

## 6 Cost: three PRs, down from five

| PR | What changes | Turns green |
|---|---|---|
| **A. Fix the past** (large) | The step in section 4, `pastFixedUntil`, `nextBottleAt`, `forecastDeletedAt`, `movedFrom`, `passedForecast`, `reforecast` and the save counter. The chain skips fixed time. The server read and the wake rule. The two offline refusals and "This bottle was deleted". Day close uses the step. Dream feed saved as an ordinary bottle. Delete on passed bottles, and "Delete" in place of "Reset" for every bottle. | F73, F92, F97 (bedtime, midday, repeat), F99, F80 for bottles, the dream feed test. The sweep above and section 8 go in as tests. |
| **B. Pumps and the button** (small) | The step and Delete for pumps. "No activity soon" on the dashboard (F89). | New tests: delete, reload, close the day |
| **C. Remove the old way** (deletion) | The tag, the bottle half of `realizeForecast.ts`, the absorb, id matching. Then try removing `reforecast` and `forecastDeletedAt`: each guards one rare wake-time case (a mistyped wake time set back, and a first bottle deleted before the wake time is corrected), and without them a first bottle is simply forecast again. Remove one only if the sweep stays at zero outside those two cases and Jake accepts the simpler behaviour. | Nothing new. Everything stays green. |

- A cannot be split. If the past is fixed but the chain still forecasts
  into it, every bottle shows twice. If "Reset" keeps its name, it deletes
  for good while promising to bring the forecast back.
- The step must sit in one function that all these writes go through. A
  write that skips it is how a zombie would return. Today they share none:

| Write | Where |
|---|---|
| Create, update, delete an event | `events.ts:32`, `:36`, `:46` |
| An event on another calendar day | `eventRouting.ts:20` |
| Wake time | `days.ts:257` |
| Skip a nap, daycare, a daily event or the dream feed | `days.ts:131` to `:180` |
| Settings, which has no day loaded | `settings/page.tsx:73` |
| Removing duplicate nap docs when the dashboard opens | `events.ts:88` |

- `withV3DayDefaults` and `withV3EventDefaults` copy named fields only, so
  each new field has to be added there or every read drops it.
- Pumps use the same step, with the schedule entry each pump already
  stores (`pumpEntry`). That is designed and not tested.
- **After A deploys, reload both phones before using either.** A phone on
  the old code still forecasts a deleted bottle, and writes it to History
  if it is the one that closes the day.
- C waits until both phones run A and that day has closed.
- A removes `ENGINE_SPEC.md` R5.14, amends R5.11 (the chain starts at wake
  time plus 10 minutes), rewrites `BOTTLE_SPEC.md` section 4 and
  updates `ENGINE_MODEL.md` sections 2 and 7, ADR-0007 point 5,
  `CONTEXT.md` (a bottle set for later stays `recorded`, which closes F95)
  and the bottle paragraph in `AGENTS.md`. It fixes the comment at
  `forecastSnapshot.ts:29`: F85 ended half-minute intervals.
- `DOMAIN.md` needs two edits first: a line for row 7, and one for a wake time
  entered after a feed was logged or a later bottle counts.

## 7 Contaminated data

| Already stored | Handling |
|---|---|
| The open day when A ships | Its first save fixes the past as it stands on screen. A zombie already there becomes a bottle that can be deleted. If an edited feed already holds that id, the forecast is dropped instead (1 of 10,000 simulated days). |
| `realizedForecast` on feeds | Still read until C, for forecasts not yet fixed. Harmless after. |
| Ids carrying a time (`recorded_bottle_t610`) | Kept. The id says which bottle it is and no rule reads the time in it. |
| A saved dream feed with the key `bottle_dream` | Keeps today's behaviour until its day closes. |
| History days holding a forecast and the feed that replaced it | Not repaired. Jake accepts this copy as it is. |
| History days missing a forecast | Not recoverable: nothing recorded that it was dropped. |

## 8 Jake's decisions and their tests

He was fed at 10:00 and nobody logged it. The 10:10 forecast has passed. At
10:30 you tap + and log 10:00. **The 10:10 stays**, "as long as the 10:10
bottle can be deleted without zombifying".

| Step, after adding 10:00 and deleting the 10:10 | Must hold |
|---|---|
| Right away, and after a reload | Only the 10:00 is there. The number of bottles is what it was before the +. |
| Another feed logged, the interval changed, the nap length changed | Nothing within 30 minutes of 10:10 except the 10:00 |
| Bedtime set to 6:30, moved to 7:15, then to 6:00 | Same |
| End of the day, and in History | Same |

The spike passes this with the + saved at every minute from 10:11 to
12:40, the delete 0, 1 or 45 minutes later, with and without a morning
nap: on one phone, with a second phone online doing the delete, and with a
second phone online saving a feed from a screen older than both. That is
2,700 runs. Main cannot run it, because its 10:10 has no Delete.

**The wake time.** "He'll have a bottle shortly after waking up." 10 minutes
is my number, the same as the app uses after waking today.

| Woke, entered at | Past | Ahead |
|---|---|---|
| 7:45, at 8:00 | none | 8:10, 11:10 |
| Then corrected to 7:40, at 8:05 | none | 8:10, 11:10 |
| Or set back to 7:00, at 8:05 | 7:10 | 10:10, 1:10 |
| 7:45, at 8:00, after the 7:10 was deleted | none | 8:10, 11:10 |
| 7:05, at 9:00, after the 7:10 was deleted | none | 10:10, 1:10 |
| 7:45, at 8:00, with a 7:50 already logged | 7:50 | 10:50, 1:50 |
| 6:15, at 7:05 | none | 7:10, a nap nudges it from 7:15. Then 10:00. |
| 7:20, at 1:00 PM, nothing logged | 7:10, 10:10 | 1:10, 4:10 |
| 7:20, at 1:00 PM, with a 7:25 added and the 10:10 edited to 10:20 | 7:10, 7:25, 10:20 | 1:20, 4:20 |

- **A typo after a delete.** The 7:10 is deleted, then 8:00 is typed by
  mistake and set back. The app cannot tell this from sleeping late, so the
  8:10 it forecast stays until someone deletes it.

- **At 1:00 PM the 7:10 stays, though he woke at 7:20.** The 10:10 counts
  already, so a first bottle still to come makes no sense. This is a reading
  of "it doesn't remove the bottle". `DOMAIN.md` 2 covers only a first bottle
  still to come. The same goes if you deleted the later one: you
  log a 7:40, delete the 10:40, then correct waking to 7:30, and the 7:10 and
  7:40 both stay. If the 7:10 did not happen, delete it. In the sweep a
  counted bottle stood before the wake time after 448 of 1,691 wake saves.
  Those clock times run late, so real days will have fewer.
- **A feed logged since he woke takes the 7:10's place.** Also a reading. You
  log a 9:00 and at 9:05 correct waking from 7:00 to 7:20: only the 9:00 is
  left. Entering 7:20 at 7:25 instead would have shown a 7:30 and the 9:00.
- **A feed just before waking does not count as the first bottle** (row 12).
  You log a 7:19, and at 9:00 correct waking from 7:00 to 7:20. The next
  bottle is 9:40, where main says 10:19. Setting the wake time to 7:15 makes
  the 7:19 count, if done before the new forecast passes.
