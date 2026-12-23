# Which forecast does this feed stand for: scope

**Decision proposed:** a logged feed stores the time of the forecast it
replaced, and one place, the bottle cascade, reads it. Deleted forecasts
of every type go in one list on the Day doc. A bottle saved for later is
a forecast the parent set.

Today a feed stores only a yes or no (`realizedForecast`), so each part
of the app works out for itself which forecast was meant, and they
disagree. PR #320, PR #332 and PR #353 each fixed one result of that.
F73, F92, F97 and F99 (`docs/v3/fast-follow/`) are four more.

Status: proposal, no code. Jake decides sections 5 and 8. File and line
references are main at fc25e64, with PR #353 merged. Clock examples use the default
settings: wake 7:00, a bottle every 3 hours, forecasts at 7:10, 10:10,
1:10 and 4:10.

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

Parts 1, 3, 4, 7 and 8 each hold their own answer. Parts 5, 10 and 11
are sound and stay.

## 2 The model, in Jake's words

From `DOMAIN.md` section 2. A feed logged after the fact stands in for
the forecast feed it corresponds to: we are correcting the record, not
adding a feed. If the nearest forecast is before it, within one
interval, that one yields. If the nearest one is still ahead, that one
yields instead, and the forecast carries on from the logged feed. A
forecast the clock has passed counts as having happened until someone
edits or deletes it. One that is deleted did not happen: it stops
counting, the slot is gone for today, and later forecasts keep their
times. The chain stops at bedtime.

## 3 Where the code overflows the model

| Overflow | Kind | What a parent sees |
|---|---|---|
| The tag says a feed replaced a forecast, never which one | Missing primitive | F73: at 2:00 PM the 4:05 forecast is moved to 7:25. By 7:30 a 4:10 bottle nobody gave counts as fed. |
| Parts 1, 3, 4 and 7 each recompute the answer | Several passes where one would do | F92: a 10:10 forecast logged at 10:20, then corrected to 12:00, leaves both 10:10 and 12:00. |
| The tag is set with no regard to bedtime but read only before it | Two passes that disagree | F97: bedtime 7:15, feed at 7:20, and the 7:10 forecast stays beside it. |
| The absorb takes the first forecast inside an interval, not the nearest | Special case | F99: nap at 9:40, feed logged at 9:45: the 9:40 and the 7:10 forecasts both vanish. |
| The tag is never revisited when an earlier feed moves the chain | Missing primitive | **New.** The midday pair below. |
| The absorb reads the tag only on the first logged feed after the forecast | Special case | **New.** The midday repeat below. |
| The freeze matches on an id that holds an old time | Identity used as a rule | A forecast nobody logged can be missing from History. |
| A forecast has no Delete because it has no doc | Storage detail shown as UI | A passed forecast that did not happen cannot be removed. |
| Deleted forecasts sit in four Day fields, one per type | Special case per type | Bottles, pumps and bedtime were never given one. |

### A midday zombie

Jake cannot say whether his zombies were at bedtime, so F97 may not be
what he saw. Three ordinary days on main leave a forecast standing 10
or 11 minutes from a feed before bedtime:

| | Steps | Result | Proposed shape |
|---|---|---|---|
| The pair | A feed is logged at 3:59 PM, replacing the 4:10 forecast. Then the forgotten 9:48 AM feed is added. | The chain restarts from 9:48. A 3:48 forecast appears beside the 3:59 feed and counts as given. | Fixed |
| The repeat | The same feed is logged on two phones, at 3:49 and 3:59. Then the 9:48 feed is added. Delete 3:59, and edit the 3:48 forecast to 3:59. | The forecast stays and a new bottle appears at 3:59, every round. | Fixed |
| Typed ahead | At 1:05 PM, + is used to log a feed at 1:20. | At 1:10 the forecast counts as given. By 1:30 the day has both. | Fixed, if Jake approves row 8 in section 5 |

In the first two, the save-time tag (part 1) and the absorb (part 4)
disagree. The tag is decided before the chain moves, and the absorb
reads it only on the first logged feed after the forecast, here 3:49.
In the third they agree: both treat a feed typed for later as an extra.

The repeat has the steps Jake described. That is a match, not proof that
it is what happened. The tests are local files in the main checkout,
under `docs/code-health/fix-bottle-save-id-collision/`:
`zombie_at_midday.txt` (the first two), `zombie_typed_ahead.txt` and
`one_feed_erases_two_forecasts.txt` (F99).

## 4 The collapsed shape

| | Proposed |
|---|---|
| Stored on a feed | `standsFor`: the clock time of the forecast it replaced, or `null` for an extra feed |
| Stored on the day | `deletedForecasts`: one list for every type (below) |
| A bottle saved for later | A forecast the parent set, stored as `recorded` (below) |
| Written by | The drawer: on save, and on delete of a forecast |
| Read by | The cascade, to drop the forecast. The drawer, only when it writes a new one. |
| Day close | Freezes whatever forecasts the cascade leaves, with no matching of its own (until PR E, feeds with no stored time keep the id match) |

**Writing it.** One function. The first row that fits decides:

| Save | `standsFor` |
|---|---|
| The time did not change on a logged feed | Unchanged |
| A forecast, or a feed that already has a stored time, saved at that time or later | The last forecast on screen between that time and the typed time that the clock has already passed. If there is none, that time itself. |
| A forecast moved earlier | Its own slot |
| A feed with no stored time, saved for later today | The nearest forecast time, if within 30 minutes. Otherwise `null`: it is an extra. |
| Any other feed: a + feed in the past, or one corrected to before its stored time | The nearest forecast time, before or ahead, within one interval. When none is ahead, within half an interval. Otherwise `null`. |

"Nearest" in the last two rows also counts times that were forecasts today
but are gone: deleted ones, and ones another feed stands for. Without
that, deleting the 10:10 forecast and logging the real feed at 10:00
would erase the 7:10 too, and a second copy of a feed would claim the
next bottle. A corrected feed is measured on the day without itself.

**Reading it, including when forecast times have moved since.** The
cascade walks the day in order. A forecast that lands within half an
interval of a stored time is the one meant, and each stored time is
used once. Half an interval is the distance at which the neighbouring
forecast becomes the nearer one.

- Matched by a feed: the forecast yields and the chain carries on from
  the next logged feed. Bedtime no longer matters.
- Matched by a deletion: the forecast goes and later ones keep their
  times.
- A feed's stored time expires once the walk passes that feed. So the
  10:10 forecast logged at 7:10 does not remove the new 10:10 forecast.

This is where commit d7d6e92 lost feeds. It stored the slot in the id,
but only the freeze read it while the cascade kept its own window, so
one 10:20 feed removed both 7:10 and 10:10 from History.

**What goes:** the `realizedForecast` tag, the one-interval absorb, the
freeze's id matching, and the meaning of the time inside a bottle id.

### A forecast the parent set

Jake, on F89 (Record on a bottle hours away): "Add a 'custom' projection
I guess? Bottles after are recalculated."

A saved bottle whose time is still ahead is that custom forecast. It
replaces the forecast it was opened from, the bottles after it are
recalculated from it, and it counts as given once the clock passes it.
Nothing new is stored: it is a bottle with a `standsFor` and a time ahead
of now.

| State it could have | Result in the spike |
|---|---|
| `recorded` (proposed) | At 2:00 PM the 4:05 forecast is moved to 7:25. The 4:05 goes, the 7:25 stays, and at 7:30 it counts as given. F73 is green. |
| `projected`, as `CONTEXT.md` says | The 7:25 bottle vanishes, live and at day close. The cascade drops every `projected` bottle and works them out again (`bottles.ts:238`). |

So `CONTEXT.md` changes to match `lifecycle.ts`, which closes F95. The
Timeline already draws a bottle ahead of now as planned, and "Fed today"
already waits for its time.

### A deleted forecast, for every type

Jake: "any passed forecast event can be deleted. don't worry about
History." Four Day fields store deletions now: `suppressedNapKeys` (PR
#319), `suppressedRecurringIds`, `suppressedDaycareDay` and
`suppressedDreamFeed`. One list replaces them, and it empties itself
because tomorrow has a new Day doc.

| Type | Entry in `deletedForecasts` | Delete today |
|---|---|---|
| Nap | `nap_2` | Yes |
| Daily event | `recurring_<id>` | Yes |
| Daycare | `daycare` (drop-off and pickup together, as now) | Yes |
| Dream feed | `bottle_dream` | Yes |
| Pump | `pump_entry_1`, its place in the pump schedule | **New** |
| Bedtime | `bedtime` | **New** |
| Bottle | `bottle_t610`, its clock time | **New** |

Bottles need a time because their numbers shift when an earlier feed is
added: "bottle 3" would delete a different bottle after a forgotten 5 AM
feed. The others keep their key all day, unless
the pump schedule itself is edited. Putdowns and wake windows are
worked out from the sleep beside them and get no entry of their own.
Pump and bedtime deletion were not in the spike.

A phone still running the old version would not see new entries until it
reloads.

**Docs that change with the code.** `ENGINE_MODEL.md` sections 2 and 7
say "by position" and keep the `realizedForecast` window as it is. PRs B
and D change those lines. D also changes ADR-0007 point 5, and the two
places that keep the pump overlap rule "because a forecast cannot be
deleted" (`ENGINE_SPEC.md:756`, `ENGINE_MODEL.md:424` and `:558`). C
changes `DATA_MODEL.md` R14.7, which owns the four old fields. B and E
change the `realizedForecast` paragraph in `AGENTS.md`.

### Evidence

I built this as a throwaway spike on PR #353 merged with main 032f827
(main now differs from it only in settings code),
driving the real drawer, engine and day close. None of it is committed.

| Check | Main | Proposed |
|---|---|---|
| Zombie sweep, about 10,300 random days | 55 zombies (51 at or after bedtime, 4 at midday) | 0 |
| Saves in random sequences | 10,401 | 10,398 |
| One save erased an extra passed forecast (F99) | 108 | 0 |
| An opened forecast was moved later and nothing gave way | 260 | 0 |
| A forecast stayed within 30 minutes of the feed just saved | 57 | 0 |
| A forecast came back within 30 minutes of an older feed | 37 | **15** |
| Days closed with a feed missing from History | 26 of 6,924 | 0 of 6,925 |
| The 20 zombie, F92 and lost-feed proof cases | 11 fail | 0 fail |
| The pair and the repeat | 2 fail | 0 fail |
| Typed ahead, the 1:20 feed | Fails | Passes |
| Feeds typed ahead that ever end beside a forecast (second sweep) | 76 of 1,385 | **5** of 1,378 |

- **Lost feeds: none found.** Of the 1,149 save-then-close sequences,
  291 store a different History from main. In 24 of them more of the
  7:10, 10:10 and 1:15 forecasts were gone than feeds saved. I read all
  24: the 10:10 had only moved to 10:20 behind a corrected 7:20 feed.
- **Duplicated feeds: 15 in 10,398 saves.** In each, a later edit to
  another feed, or to bedtime, puts a forecast more than half an
  interval from the stored time, or beside a feed that stands for
  nothing. Example: the 10:10 forecast is typed as 1:00 PM, then a 9:58
  feed is added, and a 12:58 forecast lands beside the 1:00 feed. That
  leftover can be deleted once PR D ships.
- **Feeds typed ahead** have their own sweep: 10,000 more random days
  where half the + feeds are up to 90 minutes ahead and the clock moves
  after every step. Without the 30-minute row, 75 of 1,378 end beside a
  forecast. With it, 5 do, when a later edit or the clock moves the
  forecast closer:
  a feed typed for 5:53 PM gets a 5:45 forecast beside it after the 9:55
  forecast is logged as 2:45. No save lost a feed.
- **A 7:10 forecast stays when the 10:10 one is typed as 7:30.** This
  accounts for 5 of the 1,149 sequences and is the same as today.
- **Deletes:** 2,657 deletions each removed exactly one forecast. In 106
  of 818 later saves, the deletion then hid a forecast more than 30
  minutes from the deleted time, and in 52 more than 60. See section 8.
- **Existing tests:** 1,478 of 1,495 unit tests pass, including the
  double-feed tests. The 17 failures assert the old tag or the old
  frozen id, and the PRs rewrite them. The integration tests were not
  run on the spike.

**What the sweeps cover.** The first two are the ones F97 quotes.

| Sweep | Covers | Does not cover |
|---|---|---|
| 2,408 plain days | One feed near one forecast, + and Record | Any earlier feed, so no chain that has moved |
| "About 10,200" random days | Naps, bedtimes, intervals, forecasts logged first. **Only 761 distinct days**, because the generator repeated. | A + feed or a correction before the zombie; two phones |
| The same, repeated with a fixed generator: 10,229 distinct days | Found the 4 midday zombies. All 4 have a logged feed between the forecast and the typed time. | As above |
| 10,000 random sequences | Up to 4 saves, corrections, deletions and bedtime moves, so chains that move under older feeds. A second run allows feeds 5 minutes apart: same counts for the proposal. | A nap logged after a feed; two phones; the dream feed; a wake time changed after a save |
| 10,000 random sequences, feeds typed ahead | The same, plus + feeds for later today and a clock that moves on | As above |

A forecast that a nap pushes to another time is in every random sweep.
A phone saving over a stale projection is in none: PR #353's tests hold
two phones logging one forecast, and PR B should add a feed saved from a
stale screen after the other phone moved the chain.

## 5 Behaviours that change: approve or restore

| # | Today | Proposed | Recommend |
|---|---|---|---|
| 1 | The 10:10 forecast is logged at 10:20, then corrected to 12:00. The 10:10 comes back. | The correction keeps its forecast, so 10:10 stays gone. | Approve |
| 2 | The 7:10 forecast is opened and typed as exactly 10:10. The 7:10 goes. (Typed as 10:20, the 7:10 stays.) | The 7:10 stays both times: the feed replaces 10:10, the nearest. | Approve |
| 3 | At 2:00 PM the 4:05 forecast is moved to 7:25. The 4:05 stays. | The 4:05 goes, and so does any forecast between it and 7:25. | Approve |
| 4 | A + feed at 1:20 is changed to 6:00 PM, still ahead. It becomes an extra and the 1:10 comes back. | It keeps standing for the 1:10, and nothing is forecast between them. | Approve |
| 5 | Bedtime 6:55, last forecast 4:10, feed at 6:50. The 4:10 goes. | The 4:10 stays, since 2 h 40 min is more than half an interval. | Approve |
| 6 | A passed forecast bottle, pump or bedtime has no Delete. | Each has one. ADR-0007 point 5 ruled this out for bottles. | **Approved** 2026-12-23 |
| 7 | The 7:10 forecast is logged at 7:12, and a separate feed at 8:30. Reset on the 7:12 feed brings 7:10 back. | The 7:10 stays gone: the 8:30 feed is now the nearest one to it, so it stands in. | Approve |
| 8 | At 1:05, + is used for a 1:20 feed. It is an extra, and the 1:10 forecast counts too. | It replaces the 1:10, because they are 30 minutes apart or less. An 11:00 top-off typed at 10:30 is still an extra beside the 10:10. | Approve |
| 9 | The 4:05 forecast is moved to 7:25, then Reset. The 7:25 goes. The 4:05 was there all along. | The 4:05 comes back. If it has passed, it can then be deleted too. | Approve |

These stay as they are: Reset on a feed brings its forecast back when no
other feed stands for it, a +
feed for later today, more than 30 minutes from any forecast, removes
nothing before it, two feeds logged for
one forecast both stay and either can be deleted, and a 6:30 AM feed
before a 7:00 wake still delays the first forecast to 9:30. With the
dream feed on, any feed after bedtime still hides it, so a 7:20 feed
would now replace both the 7:10 forecast and the dream feed.

## 6 Cost: five PRs

PR #353, which stops one save overwriting another, is merged. This work
builds on its ids.

| PR | Schema | Engine | Day close | Drawer | Turns green |
|---|---|---|---|---|---|
| **A. Store it** (small) | `standsFor`, optional | None | None | Writes it beside the old tag. A bottle saved for later is `recorded`, never `completed`. | Nothing visible. New round-trip tests. |
| **B. Read it** (medium) | None | Match replaces absorb. The old tag is read only on a feed without `standsFor`. | Id matching kept only for feeds with no `standsFor`. Frozen docs get an id no feed can hold. | The Reset wording (question 3) and the button label (question 5) | All 10 zombie cases, F73, both F92 tests, all three midday tests, and F99 |
| **C. One deletion list** (small) | `deletedForecasts`; the four old fields are read into it | Naps, daily events, daycare and the dream feed read the list | None | One write function replaces four | Nothing visible. The existing delete tests stay green. |
| **D. Delete any forecast** (medium) | None | Bottles, pumps and bedtime read the list | None: the engine already dropped it | Delete on those three. The `standsFor` writer also gets the deleted times. A Bedtime entry in the + menu (question 6). | New tests per type: delete, reload, close the day |
| **E. Remove the tag** (deletion) | `realizedForecast` and the four old fields go | Old branch goes | The last id matching goes | Old writer goes | Nothing new. Everything stays green. |

- C does not depend on A or B. D needs C, and its bottle half needs B.
- B also fixes the comment at `forecastSnapshot.ts:29`, which says an
  interval can hold half a minute. F85 ended that.
- The double-feed tests from PR #353 are green now and must stay green
  through all five.
- The cascade and freeze halves of B cannot be split. Splitting them is
  what lost feeds in d7d6e92.
- E waits until both phones have reloaded onto a version with A and C,
  and until the day the last one reloaded on has closed. Sooner, a nap
  deleted under the old version would come back.
- B rewrites R5.14 and the `BOTTLE_SPEC.md` text it touches, and closes
  F73, F92, F95, F97 and F99. The label question in section 8 settles
  the rest of F89.

## 7 Contaminated data

| Already stored | Handling |
|---|---|
| `realizedForecast` on feeds of the open day | B still reads it, and still matches ids at day close, for a feed with no `standsFor`. That feed keeps today's behaviour until the day closes. |
| `realizedForecast` on closed days | Harmless. History does not run the cascade. |
| Ids carrying a time (`recorded_bottle_t610`) | Kept as opaque ids. After E no rule reads the time in them. The Reset or Delete choice still matches the pattern. |
| History days holding a forecast and the feed that replaced it | **Not repaired.** A frozen forecast and a real feed look alike once stored, so a script would have to guess. Jake accepts this copy as it is (2026-12-23). |
| The four old deletion fields on the open day | PR C reads them into the list, so a nap deleted that morning stays deleted. |
| History days missing a forecast | Not recoverable: nothing recorded that it was dropped. |

## 8 Open questions for Jake

1. **Should a feed after bedtime stand in for the last forecast before
   it?** Recommended: yes, within half an interval. With bedtime 7:15
   and a 7:10 forecast, a feed up to 8:40 replaces it and a 9:00 feed is
   an extra. `DOMAIN.md` says "within one interval", so it would gain
   this line.
2. **When a deleted forecast's neighbours move, how far does the
   deletion reach?** Recommended: half an interval, the same as feeds.
   If the 3:50 bottle is deleted and a morning correction moves it to
   4:40, it stays deleted. A shorter reach would bring it back, which is
   the complaint that started this. The cost is that twice in 818 saves
   it hid a bottle still ahead.
3. **What should Reset say when another feed stands for the same
   forecast?** It now says "This returns to the app's predicted time",
   but nothing returns while the other feed is there. Recommended:
   "Delete this bottle? The forecast stays replaced by your other one."
4. **Is a feed typed a few minutes ahead the forecast, or an extra?**
   Recommended: the forecast, when they are 30 minutes apart or less
   (row 8). `BOTTLE_SPEC.md` section 4 says a + feed for later is always
   an extra, so that line would change. The 30 minutes is my choice. A
   larger number starts to swallow planned top-offs.
5. **What should the dashboard button say for a bottle hours away?** It
   says "Record bottle", but saving it only sets a forecast.
   Recommended: "Edit bottle" when the drawer would not offer "Log now",
   and "Record bottle" otherwise. The drawer never offers "Log now" for a
   pump, so a pump says "Edit pump" when it is more than 30 minutes away.
6. **What does deleting a passed bedtime do?** The forecast block is the
   only direct way to log bedtime: the + menu has no Bedtime. If the 7:15
   bedtime is deleted because he is still up, there is nothing to tap at
   8:30, and the night is missing from History. Recommended: the block
   goes, + offers Bedtime until one is logged (saved under the same id
   as a tapped bedtime, which day close looks for), and bottles and the last
   wake window still end at 7:15 until then. The alternative is no
   Delete on bedtime, since moving its time already says "not yet".

Answered on 2026-12-23: any passed forecast can be deleted, the History
copy stays as it is, a bottle saved for later is a forecast the parent
set, and Jake could not say whether his zombies were at bedtime (so
section 3 covers midday).
