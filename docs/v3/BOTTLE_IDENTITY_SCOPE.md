# Which forecast does this feed stand for: scope

**Decision proposed:** stop recomputing the past. Once a forecast bottle's
time has passed it is a bottle like any other, stored with its own id.
Editing it edits that bottle and deleting it removes that bottle. Only
bottles still ahead are forecast.

This replaces the first version of this doc, which stored on each feed
which forecast it stood for. Jake called part of that overengineering
and asked "How can a deleted item's time shift if its deleted?"
(2026-12-23). It can shift because the app works out every passed
forecast again whenever any feed changes. Every zombie found so far
needs that.

Status: proposal, no code. One question is open (section 8). File and
line references are main at fc25e64. Clock examples use the default
settings: wake 7:00, a bottle every 3 hours, forecasts at 7:10, 10:10,
1:10 and 4:10. All counts are simulated days, not days in the app.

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
| 9 | Near-duplicate warning | Warns about another feed within 10 minutes. Ignores forecasts. | `src/v3/components/shared/EventEditDrawerV3.tsx:88`, `:178` |
| 10 | Read defaults | Pass the tag through unchanged. | `src/v3/firestore/eventDefaults.ts:43` |
| 11 | Snap away from naps | Moves forecast times as naps and the clock move, so a forecast's time is not fixed. | `src/v3/engine/rules/bottleSnap.ts:116` |
| 12 | Dream feed key | A saved dream feed keeps the key `bottle_dream` for good, so it stays out of the bottle chain wherever bedtime moves. | `src/v3/lib/eventConventions.ts:18`, `bottles.ts:125` |

Parts 1, 3, 4, 7, 8 and 12 each hold their own answer to "which forecast
was this feed". Parts 5, 10 and 11 are sound and stay.

## 2 The model, in Jake's words

| Jake, 2026-12-23 | What it means here |
|---|---|
| "if I edit a passed forecast, i want it to be edited, period. I don't want any zombie bottles. None." | The bottle moves to the time and amount typed. Nothing stays at the old time and nothing new appears. No distance or bedtime rule overrules it. |
| "No duplicates, no overlaps, one bottle at a time [...] merge/defer to the one that already exists." | The app never adds a bottle beside one that is there. |
| "If a forecast has just passed and I enter another bottle manually, there's likely a reason. I still want to be able to delete either [...] without weird side effects either way." | A bottle added with + sits beside the forecast until one is deleted. Section 8 asks about one case. |
| "How can a deleted item's time shift if its deleted?" | A deleted bottle is gone for the day. Deleting one never brings back, moves or removes another. |
| "No." (should a feed after bedtime replace the last forecast before it) | It does not. Editing that forecast to a time after bedtime does move it. |
| "Deleting bedtime doesn't make sense, just moving the bedtime start time. Deleting naps is real." | Bedtime gets no Delete. |
| "any passed forecast event can be deleted. don't worry about History." | Passed bottles and pumps get Delete. Naps have it. History is left alone. |
| "Maybe just nothing. 'No activity soon' or something, and disabled" | The dashboard button, when the next event is not soon. |

`DOMAIN.md` section 2 already says a passed forecast counts as having
happened, and a deleted one did not.

## 3 Where the code overflows the model

One cause: the past is worked out again on every change.

| What a parent sees on main | Why |
|---|---|
| **F97, bedtime.** Bedtime 7:15, the 7:10 forecast is edited to 7:20. The 7:10 stays and a new bottle appears. | The edit makes a new bottle and leaves a tag for the forecast to give way. The tag is ignored after bedtime. |
| **F97, midday.** A 3:59 PM feed is logged, then a forgotten 9:48 AM feed. A 3:48 forecast appears beside the 3:59 and counts as given. | The whole afternoon is recomputed from 9:48. |
| **F97, the repeat.** The same feed is on the day at 3:49 and 3:59. Delete 3:59, edit the 3:48 forecast to 3:59: the forecast stays and a new bottle appears, every round. | The tag is read only on the first feed after the forecast, here 3:49. These are the steps Jake described. |
| **F99.** Nap at 9:40, feed logged at 9:45: the 9:40 and the 7:10 forecasts both vanish. | The recompute drops the first forecast in range, not the nearest. |
| **F73.** At 2:00 PM the 4:05 forecast is moved to 7:25. The 4:05 stays, and counts as given at 4:10. | It is forecast again from the 1:10. |
| **F92.** The 10:10 is logged at 10:20, then corrected to 12:00. The 10:10 comes back. | Same. |
| **Dream feed** (Jake, 2026-12-23). A dream feed is logged at 7:00 PM, then bedtime moves from 6:30 to 7:15. It is still called "Dream Feed", and a 7:10 forecast appears beside it. | Part 12. It is skipped when the chain is worked out. |
| A passed forecast has no Delete. | It has no doc to delete. |

## 4 The collapsed shape

| | Proposed |
|---|---|
| When the past is fixed | On any save that changes the day: a feed, nap, bedtime, wake time or bottle setting. Before the change, every forecast that has passed is written as a bottle, at the time and amount on screen. |
| What is stored | Those bottles, plus one time on the Day doc, `pastFixedUntil`: now, at that save |
| What is forecast | Only times after `pastFixedUntil`, counted from the latest bottle |
| Editing or deleting a passed forecast | An ordinary edit or delete of its doc. Nothing refills the gap, because nothing is forecast there. |
| A bottle set for later | The forecast moves. It is the next bottle, so nothing is forecast before it. It is stored as `recorded` with the time it had (`movedFrom`), and deleting it early does not bring that time back. |
| A logged dream feed | An ordinary bottle. Bedtime decides what it is called. Before bedtime it joins the chain, and the next dream feed is forecast at its usual time if that is still ahead. |
| Day close | The same step, run once more for the end of the day |

**Why at a save and not when the time passes.** Between saves nothing
moves a passed forecast (0 moved in 21,130 clock steps), so there is
nothing to protect. Writing docs from a timer on two phones is what
caused the 2026-06 zombies (ADR-0007).

**Two phones.** The step runs in the transaction that saves. It reads
`pastFixedUntil` first, so the second phone adds nothing for time already
fixed. A passed forecast's id is made from its time, the id day close
uses today, so both phones edit the same doc.

**A phone with no connection** cannot run a transaction. It saves only its
own change, and the past is fixed at the next save made online. That gap
is the one place pinning does not reach zero (below).

**What goes:** the `realizedForecast` tag, all of `realizeForecast.ts` (112
lines), the absorb, day close's id matching, and the fixed dream feed id.
The spike added about 50 lines. Nothing remembers deleted bottles, because
their doc is simply gone. The four fields for deleted naps, daily events,
daycare and the dream feed stay as they are.

### Evidence

A throwaway spike on PR #353, driving the real drawer, engine and day
close. After every action the sweep compares the passed bottles on screen
with what they were, plus the one change asked for. 10,000 simulated days
per column, up to 5 actions each.

| Check | Main | + stays | + replaces |
|---|---|---|---|
| Actions (edit, add, delete, nap, bedtime, interval) | 18,761 | 21,130 | 21,142 |
| Actions after which a passed bottle had appeared or shifted | 8,529 | **0** | **0** |
| Of those, one within 30 minutes of another bottle | 161 | **0** | **0** |
| Deletes that brought back or shifted another passed bottle | 1,160 of 1,491 | **0** of 4,168 | **0** of 4,149 |
| Actions that also removed or shifted a bottle not asked for | 7,519 | **0** | **0** |
| Days where History differs from the screen | 2,525 | **0** | **0** |
| Second phone, both online: one appears or shifts | 3,107 of 8,705 | **0** of 9,582 | **0** of 9,557 |
| Second phone offline: one appears or shifts | 3,290 of 8,802 | **390** of 9,704 | **413** of 9,684 |
| Of those, within 30 minutes of another bottle | 188 | **8** | **12** |

- **Offline is not zero.** Example: one phone sets a 6:01 PM bottle, then
  the other, offline since 3:00, edits the 3:10 forecast to 3:25. The next
  forecast moves from 5:40 to 5:55, beside the 6:01. It can be deleted.
- Most of main's 8,529 are forecasts sliding a few minutes. The 161 are
  what a parent would call a zombie.
- Most of main's History differences are a passed dream feed, which day
  close leaves out. The dream feed is off by default and was on in a third
  of the simulated days.
- **All 17 named cases come out right** (I read each trace), including every row of section 3 and the
  F100 session's dream feed test.
- **A bottle added for later, then deleted while still ahead,** gives its
  place back to the normal forecast (15 of 33 such deletes). A 10:15 PM
  bottle deleted at 7:31 lets the 10:00 PM dream feed show again.
- **Unit tests:** 1,479 of 1,495 pass. Of the 16 failures, 15 assert the old
  tag or save without the new step, and 1 asserts the fixed dream feed id.
- **Not covered:** pumps, moving the wake time, 3 phones, and the
  integration tests.

The spike, sweep and named cases are local files in the main checkout,
`docs/code-health/fix-bottle-save-id-collision/fixed_past_*.txt`.

## 5 Behaviours that change

| # | Today | Proposed | Jake |
|---|---|---|---|
| 1 | Editing a passed forecast can leave it behind. | It moves. Bedtime 6:55, the 4:10 edited to 6:50: the 4:10 is now the 6:50. | Asked for |
| 2 | Bedtime 6:55, + at 6:50 removes the 4:10. | The 4:10 stays. | Follows from his answers |
| 3 | At 1:05, + for 1:20. At 1:10 the forecast counts too and cannot be deleted. | Both count, and either can be deleted. | Asked for |
| 4 | Deleting a logged feed ("Reset") brings its forecast back. | It is gone for the day. The button says "Delete". | Asked for |
| 5 | Adding a forgotten morning feed, or changing the interval, rewrites the passed forecasts. | They stay. Only bottles ahead change. | Follows from his answers |
| 6 | + within 10 minutes of a logged feed is refused. A forecast does not count. | A passed forecast is a bottle, so + 10:05 beside 10:10 is refused too. Edit the 10:10 instead. | "defer to the one that already exists" |
| 7 | A forecast that has passed moves out of the way of a nap logged later. | It stays where it was. | Follows from his answers |
| 8 | Dashboard says "Record bottle" hours ahead. | "No activity soon", disabled, when the next event is more than 30 minutes away. The 30 is my number. | Asked for |

## 6 Cost: three PRs, down from five

| PR | What changes | Turns green |
|---|---|---|
| **A. Fix the past** (medium) | The step in section 4, in every save that changes the day. `pastFixedUntil` and `movedFrom`. The chain skips fixed time. Day close uses the step. Dream feed saved as an ordinary bottle. | F73, F92, F97 (bedtime, midday, repeat), F99, the dream feed test. The sweep above goes in as a test. |
| **B. Delete and the button** (small) | Delete on passed bottles and pumps, and "Delete" in place of "Reset" for bottles. "No activity soon" on the dashboard (F89). | New tests: delete, reload, close the day |
| **C. Remove the old way** (deletion) | The tag, `realizeForecast.ts`, the absorb, id matching | Nothing new. Everything stays green. |

- A cannot be split. If the past is fixed but the chain still forecasts
  into it, every bottle shows twice.
- The step must sit in one function that all day writes go through. A write
  that skips it is how a zombie would return.
- Pumps use the same step, with the schedule entry each pump already
  stores (`pumpEntry`). That is designed and not tested.
- C waits until both phones have reloaded onto A and that day has closed.
- A rewrites `ENGINE_SPEC.md` R5.14 and `BOTTLE_SPEC.md` section 4, and
  updates `ENGINE_MODEL.md` sections 2 and 7, ADR-0007 point 5,
  `CONTEXT.md` (a bottle set for later stays `recorded`, which closes F95)
  and the bottle paragraph in `AGENTS.md`. It fixes the comment at
  `forecastSnapshot.ts:29`: F85 ended half-minute intervals.

## 7 Contaminated data

| Already stored | Handling |
|---|---|
| The open day when A ships | Its first save fixes the past as it stands on screen. A zombie already there becomes a bottle that can be deleted once B ships. |
| `realizedForecast` on feeds | Still read until C, for forecasts not yet fixed. Harmless after. |
| Ids carrying a time (`recorded_bottle_t610`) | Kept. The id says which bottle it is and no rule reads the time in it. |
| A saved dream feed with the key `bottle_dream` | Keeps today's behaviour until its day closes. |
| History days holding a forecast and the feed that replaced it | Not repaired. Jake accepts this copy as it is. |
| History days missing a forecast | Not recoverable: nothing recorded that it was dropped. |

## 8 Open question for Jake

**He was fed at 10:00 and nobody logged it. The 10:10 forecast has passed.
At 10:30 you tap + and log 10:00. Does the 10:10 go, or stay until you
delete it?**

| | It stays | It goes |
|---|---|---|
| What happens | 10:00 and 10:10 both count until you delete one. | The 10:00 takes the place of the 10:10. |
| Good | The app never removes a bottle you did not touch. | One step for the common case, as `DOMAIN.md` says today. |
| Bad | Forget to delete and the day's total is one bottle too high. | The app has to guess which forecast you meant: the nearest one, within half an interval. A true extra feed removes a forecast. |

The sweep is zero either way, and the answer is one condition in PR A.
Recommended: **it stays**. It matches "I still want to be able to delete
either", and editing the 10:10 to 10:00 is already one step.

If it stays, the clock matters: at 10:05 the 10:10 is still ahead, so
logging 10:00 moves the next bottle to 1:00 and the 10:10 goes.
