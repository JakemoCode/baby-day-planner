# Engine model

A rewrite of the V3 engine specification from the domain up. `DOMAIN.md`
sections 1 to 7 are the authority. Where this document and the current
code disagree, the code is what has to move, unless a line below says
"needs Jake's sign-off", in which case nothing moves until he has read
that line.

Status: proposal. Nothing here is accepted until Jake has reviewed every
row in section 6 marked "changed" and every "approve or restore" line in
section 5. Jake settled four things on 2026-11-06, now written into
DOMAIN sections 2 and 5 and folded in below: a passed forecast counts
until edited or deleted; the bottle chain stops at bedtime, with the
dream feed as the one configurable concession after it; past midnight
is tomorrow and the chain never runs to tomorrow's wake; and newborn
mode is a toggle that runs the chain through the night. A grill the
same day settled the rest of the approve-or-restore lines: a deleted
passed forecast is dismissed for today; a bottle before a nap sits at
the wind-down's start; an overnight bottle never moves the morning
bottle; the cold-start count yields to bedtime; a logged bedtime
suppresses forecast naps at or after it and nothing else moves; daycare
times never move; a forecast bottle inside a nap whose start was logged
goes to its end; owners are never derived and never make a fact; the
bottle family ships first; each family PR rewrites the ENGINE_SPEC and
EDGE_CASES text it touches. Section 6 reflects all of it.

Sources, in reading order: `DOMAIN.md` twice (at PR #322, b526ab1, with
the 2026-11-05 paragraphs on after-the-fact feeds and missed naps), the
four `docs/v3` specs, the ADRs, `CONTEXT.md`, `EDGE_CASES.md`, then
`src/v3/engine/**` and the render seam.

Settings used in every worked example below, unless the example says
otherwise: wake 07:00, wake windows [120, 135, 135, 150], default nap
60 min, bedtime threshold 19:00, earliest bedtime 18:00, short nap
threshold 35 min and adjustment 10 min, default bottle 5 oz, interval
rules 0 to 5.5 oz gives 150 min and 5.6 oz and up gives 180 min,
buffer after wake 10 min, wind-down lead 15 min, default wake 07:00.

## 1 The model

A day starts when the baby wakes up in the morning. That wake is the
only anchor. Nothing that happened overnight drives the morning rhythm.

From wake the baby is awake, then sleeps, then is awake again, and so
on. The awake stretches are wake windows. Their lengths come from a
configured sequence, and when the sequence runs out the last value
repeats. A wake window is a soft target, so a predicted sleep time is a
forecast, not a deadline. When a sleep is logged it replaces the guess
at that position, and every forecast after it moves. A short sleep makes
the baby tired sooner: only the wake window right after it shrinks, by a
configured amount. Naps get missed, daycare being the usual reason. A
missed nap is not a nap that moved; it did not occur, and the cascade
carries on from whenever he next actually sleeps. A missed middle nap
leaves the next nap's forecast where it was. When the missed nap was
the last one of the day, bedtime comes earlier: he has been awake since
the nap before it. A nap he does take later is logged as the nap it
was, not as an extra tacked on after the forecast.

Physiology ends the day, not configuration. When the next forecast sleep
would run past the bedtime threshold, that sleep is bedtime, the last
sleep of the day. From the baby's side there is no separate kind of
event; it is the sleep that lasts until tomorrow's wake. Overnight
wakings are interruptions inside bedtime, never new naps. Bedtime is
fuzzy, so the forecast gives it a floor (earliest bedtime) and otherwise
lets the chain place it. A logged bedtime is the last sleep, full stop.

Babies eat at roughly regular intervals. The first bottle is expected a
few minutes after wake. Each later bottle is expected one interval after
the previous one, and the interval depends on how much the baby drank: a
smaller bottle means hungry sooner. Feeds move, they do not skip. A
bottle comes early, late, small, or extra, but a forecast feed never
simply fails to happen. A feed logged after the fact stands in for the
forecast feed it corresponds to: the household is correcting the record,
not adding a feed. A baby cannot eat during a nap, so a forecast
bottle that would land inside a nap lands at the nearer edge instead.
Bedtime is different: babies wake overnight for a bottle, and that is
an interruption inside bedtime, not a nap. Wind-down is not sleep; a
bottle before a nap is drunk during the wind-down, so it sits at the
wind-down's start. Bottles
belong to the calendar day their clock time falls on. The chain stops at
bedtime; the dream feed is the one concession after it, optional and at
a configured time. Past midnight is tomorrow: an overnight bottle counts
for the day it happened on and does not anchor the morning, and the
chain never runs to tomorrow's wake. Before anything is logged the day
shows a seed of `bottlesPerDay` placeholders; after the first logged
bottle the chain follows cadence to bedtime. A newborn eats around the
clock, so newborn mode is a toggle that runs the chain through bedtime
to the morning wake at the same intervals, with no dream feed.

Bottle numbers are positions. The Nth bottle by the clock is "Bottle N",
counting logged and forecast bottles together. That is a label. A logged
bottle keeps a stable identity that never changes when the labels
re-sort. Dream feed, when the setting is on, is one forecast bottle at
its configured time after bedtime; the first bottle after bedtime starts
carries the label at render. Nothing else.

Pumping is the parent's parallel schedule. Pump times are configured,
not predicted from the baby, and the first pump of the day sits at wake
because the morning pump yields the most. Pumps have a duration. Other
scheduled things (a recurring "cook dinner", daycare dropoff and pickup)
have the same shape: one slot per configured entry, on its days.

Predictions are educated guesses. Reality wins: when a logged event
disagrees with a guess, the guess moves and the logged event does not.
The engine never fixes reality. A forecast the clock has passed counts
as having happened, at its forecast time and amount, until someone
edits or deletes it, and that promotion is a pass over the engine's
output, not a rule inside it. Owners are metadata for the adults; the baby is indifferent, so
who is assigned never changes when anything happens.

Tomorrow begins when bedtime ends: the parent confirms the wake, which
closes bedtime and anchors the new day.

## 2 Slots and identity

### Facts and forecasts

Two kinds of thing exist. A **fact** is something a person logged: a
time, an amount, an end. A **forecast** is the engine's guess. The
engine takes the day's facts and the settings and returns the day as a
list of slots. It does not take the clock. The same facts and settings
always give the same slots.

A day is two chains plus a set of scheduled slots: the sleep chain
(wake window, sleep, wake window, sleep, ending in bedtime), the feed
chain (bottles from wake plus buffer to bedtime), and the scheduled
slots (pumps, daily recurring entries, daycare dropoff and pickup).

Wake windows are not slots. A wake window is the gap between two
sleeps (or between wake and the first sleep). The engine emits them for
convenience; they carry nothing of their own except an owner.

### Slot states

| State | Meaning |
|---|---|
| `forecast` | The engine's guess. Has a position and a time. Never stored during the day. |
| `logged` | A fact with at least one real time: a sleep that has started, a bottle, a pump. |
| `done` | A fact with every time it needs. A sleep with an end. An instant is `done` the moment it is logged. |
| `dismissed` | A slot the parent said did not happen today: a sleep slot, a pump, a recurring entry, the daycare pair. |

The stored vocabulary (`projected`, `recorded`, `completed`) can keep
its names; the mapping is one to one. Feed slots cannot be dismissed,
because feeds move and do not skip. Sleep slots can, because naps get
missed and a missed nap did not move; the drawer's action on a forecast
nap is called Delete, and it is a dismissal, since there is no doc to
delete.

### What moves a slot

| Event | Effect |
|---|---|
| Logging onto a forecast (editing its time or amount, "Log now", "Start now") | The fact takes that slot's place. The chain emits no forecast where that slot was and re-flows forward from the fact. |
| Logging a bottle free-standing (the FAB) with a time already past | The fact stands in for the nearest forecast by distance: if that one is before the fact and within one interval, it yields; if it is ahead, it yields instead. The chain carries on from the fact. |
| Logging a bottle free-standing with a time still ahead | A new `logged` slot, an extra. Forecasts re-flow around it and no earlier forecast is removed. |
| Logging a sleep free-standing | The fact takes the first forecast nap slot (never bedtime) whose end is after the nap's start, past or ahead of now; a nap starting at or after the end of every forecast slot is a new slot after them. The chain re-flows from its end. |
| Logging a pump free-standing | A `logged` pump with no entry id. It fills the scheduled pump nearest its start when that is within 90 minutes and not already filled; otherwise it is an extra pump (P1). |
| Ending a `logged` sleep | `done`. |
| Editing a fact's time or amount | Still a fact, at the new values. The chain after it re-flows. A bottle moved later than its old time stands in for the forecast it left behind. |
| Deleting a fact that took a forecast's place | The slot returns to `forecast`; the chain refills it. This is "Reset". |
| Deleting a passed forecast | `dismissed` for today, remembered on the Day doc by position; later forecasts keep their times, the last recorded feed stays the anchor, and the promotion pass never promotes the refilled slot. |
| Deleting a free-standing fact | The slot is gone. |
| Dismissing a slot | `dismissed` for today only. A dismissed middle nap leaves the next nap's forecast where it was; a dismissed last nap moves bedtime earlier (S3). A scheduled slot can be toggled back (ENGINE_SPEC says suppression can be undone; not verified in code). A dismissed nap has no undo: the slot comes back only by logging a nap from the FAB, which takes it per the row above. |
| The clock passing a forecast's time | Nothing in the engine, which never reads the clock. A pass over its output treats the forecast as a fact at its time and amount for display, totals and the day-close freeze, until it is edited (a real fact) or deleted (the chain refills the slot and the count updates). See below. |

Whether a logged bottle is "after the fact" is decided when it is
written, by comparing its time with the clock at that moment, and
stored on the doc. The engine reads the stored answer; it never reads
the clock.

### A forecast the clock has passed

Two readings of `DOMAIN.md` were possible: A, the current code (ADR-0001
and ADR-0006), where a passed forecast counts as having happened at its
forecast time and amount; and B, where a forecast stays a forecast until
someone logs something. Jake chose A on 2026-11-06 and DOMAIN section 2
now says so: a passed forecast counts until someone edits or deletes it,
and then what it counts for updates.

The engine still does not take the clock. The promotion is one pure
pass over the engine's output, given now: every forecast at or before
now reads as `logged` at its forecast time and amount, for the timeline,
the totals and ordinals, and the day-close freeze. Today `evaluator.ts`
does this inside the engine loop; it moves out and does the same thing.
An edit replaces the promoted forecast with a real fact. A delete
dismisses it for today: the chain refills the position as a forecast,
and the delete is remembered on the Day doc so the pass does not promote
the refilled slot again (the write path's job, section 4).

The one place the ordering shows is F3: the engine sees a forecast nap
as a forecast even when the clock says it has started, so a bottle that
falls inside it goes to the nearer edge, where today's clock-aware
clause sent it to the far edge (EC-B6). Section 6 lists it as a model
choice.

### Identity

A fact's identity is an id minted once, at logging time, from nothing:
a uuid. It is never derived from the bottle number, the clock time, or
the slot key. A time edit keeps the id. The stored doc id is that id.

A forecast has no durable identity. Its handle is its position: type
plus ordinal by clock among all slots of that type, logged and forecast
together. "Bottle 3" and "Nap 2" are positions. Anything a person
attaches to a forecast (an owner, a skip) is keyed by position and
re-attaches after every recompute. When the forecast becomes a fact, the
write path copies the attachment onto the fact and the positional entry
is no longer read.

A scheduled slot's identity is its settings entry: the recurring entry's
id, the pump entry's index, the daycare pair. A fact logged onto a
scheduled slot carries that entry id. A free-standing pump carries no
entry: which scheduled pump it stands for is a guess from its time, and
a stored guess goes stale when the wake time or another pump moves, so
P1 matches it at each projection.

Day membership follows the midnight rule for bottles: the day's bottles
are the ones whose clock time falls in the calendar day. Bedtime is one
block from its start to tomorrow's wake in the day's own frame (31:00
is 07:00 tomorrow), so it crosses midnight while a 02:00 bottle is tomorrow's.

The output is sorted by start time.

## 3 Rules

Each rule is a name, one sentence, and a worked example. They run in
this order, once, in a single walk: sleeps first, because feeds need to
know where the naps are; scheduled slots last, since they depend on nothing.

### S1 Wake window length

Wake window n (counting from 1) lasts `wakeWindowsMinutes[n - 1]`, the
last entry repeating past the end of the list, less
`shortNapAdjustmentMinutes` when the sleep just before it is `done` and
shorter than `shortNapThresholdMinutes`.

Example. Wake 07:00. Wake window 1 is `wakeWindowsMinutes[0]`, 120 min,
so sleep 1 is forecast at 09:00. Nap 1 is logged 09:05 to 09:30, 25
minutes, under the 35 minute threshold, so wake window 2 is 135 minus
10, and sleep 2 is forecast at 09:30 plus 2:05, which is 11:35. Wake
window 5, past the end of a four-entry list, is 150 again.

### S2 Sleep forecast

The next sleep starts where its wake window ends and lasts
`defaultNapLengthMinutes`; a logged sleep at that position replaces the
forecast, a logged sleep with no end yet is assumed to last the default
length until it is ended, and a dismissed nap emits nothing while the
forecast nap after it keeps the time it already had (its span still
advances the clock for nap placement; bedtime is S3's business).

Example. Wake 07:00, nothing logged: nap 1 09:00 to 10:00, nap 2 12:15
to 13:15, nap 3 15:30 to 16:30. Nap 2 is logged as started at 12:20 with
no end: it is assumed to run to 13:20, so wake window 3 starts at 13:20
and nap 3 is forecast at 15:35. The parent ends it at 13:05: wake window
3 starts at 13:05 and nap 3 is forecast at 15:20.

Example, dismissed. Nap 2 is deleted for today. No nap 2 is emitted, nap
3 stays at 15:30, and wake window 2 runs 10:00 to 15:30. If the parent
then logs a nap from the FAB at 14:00 to 14:45, it takes the first
forecast slot whose end is after 14:00, the 15:30 slot, so it is nap 3;
the next sleep is forecast from 14:45 plus 150, at 17:15.

### S3 Last sleep

A forecast sleep whose end would pass `bedtimeThreshold` is bedtime
instead, starting at the later of `earliestBedtime` and its own start,
or, when the nap before it was dismissed, the later of `earliestBedtime`
and the last real sleep's end plus its own wake window; bedtime ends
at tomorrow's `defaultWakeTime`, logged with no end or not; a logged
bedtime is the last sleep, a forecast nap at or after its start is not
emitted, and nothing else moves.

Example, forecast bedtime. Nap 3 ends 16:30, wake window 4 is 150 min,
so sleep 4 would run 19:00 to 20:00. 20:00 is past 19:00, so sleep 4 is
bedtime at max(18:00, 19:00), which is 19:00, ending at 31:00. Wake
window 4 runs 16:30 to 19:00, its natural length. A sleep 4 that would
run 17:30 to 18:30 stays a nap, and bedtime then comes from sleep 5.

Example, dismissed last nap. Nap 3 (15:30 to 16:30) is deleted. It was
the last nap, since sleep 4 would have been bedtime. The last real sleep
ended at 13:15 and sleep 4's wake window is 150, so bedtime is
max(18:00, 15:45), which is 18:00, an hour earlier than before, and the
wake window runs 13:15 to 18:00 (it keeps slot 3's key, per R3.11).

Example, logged bedtime. He fights nap 3 and goes down for the night at
18:30, logged as bedtime. By then the 15:30 nap 3 forecast has already
been promoted as happened or deleted, so there is no forecast nap left
to decide about; the wake window before bedtime runs from the last real
sleep to 18:30. Bedtime logged at 19:00 with nap 4 forecast 18:30 to
19:30: nap 4 starts before bedtime but it is a forecast past the last
real sleep's cascade, and R7.4's rule applies to its slot: it is not
emitted because its end would run past the logged bedtime's start.
A logged nap is never clipped or dropped; if it overlaps the bedtime,
both show. A bedtime logged with no end ends at 31:00.

### F1 First feed

The chain's cursor starts at wake plus `bufferAfterWakeMinutes`, a
bottle logged at or after wake but before that point re-seeds it from
itself, and until a bottle is logged the day shows `bottlesPerDay`
placeholders from the start, fewer when that many do not fit before
bedtime at the interval.

Example. Wake 07:00, buffer 10, `bottlesPerDay` 6, nothing logged:
placeholders at 07:10, 10:00, 12:15, 14:45, 17:15, 19:45 (see F2 and F3
for why the second and third are not on the 150 minute grid). The
parent logs 07:10 as 5 oz: the seed count no longer applies and the
chain runs to bedtime. A bottle logged at 07:00 instead: no 07:10
placeholder, and the chain runs from 07:00. Its next bottle would be
09:30, a tie inside nap 1 (09:00 to 10:00), so 09:00, then 11:30.

### F2 Feed interval

Each forecast bottle lands one interval after the previous bottle,
where the interval is the one from the narrowest matching amount range
for what that previous bottle held, a forecast holding the default
amount and an open-ended range losing to any bounded one.

Example. Rules: 0 to 5.5 oz gives 150, 5.6 oz and up gives 180, 0 to 6
oz gives 165. A 5.5 oz bottle at 10:00 matches two rules; 0 to 5.5 is
narrower, so the next bottle is forecast at 12:30. A 7 oz bottle at
10:00 matches only the open-ended rule, so 13:00. A 3 oz bottle logged
at 11:00 matches 0 to 5.5, so 13:30: smaller bottle, hungry sooner. An
amount outside every rule, or a bottle with no amount, uses
`defaultBottleIntervalMinutes`.

### F3 Feed meets nap

A forecast bottle that falls strictly inside a nap moves to the nearer
edge of that nap, ties going before, where "before" is the nap's start
minus `putdownLeadMinutes` because he drinks during the wind-down,
except that when the nap's start is logged the bottle moves to the
nap's end, because whoever logged the nap logged no feed before it (a
bottle they did log is a fact the chain already runs from, so no
forecast lands inside the nap from it). Bedtime is not a nap for this
rule: babies wake for bottles during it (DOMAIN section 2, "Overnight
bottles"; section 3, "normal interruptions, not new naps"), so a
forecast bottle inside bedtime stays where the interval put it.

Example. Nap 1 is forecast 09:00 to 10:00 and the chain wants a bottle
at 09:40. 09:40 is 40 min from the start and 20 from the end, so it lands
at 10:00. Nap 2 is forecast 12:15 to 13:15 and the chain wants 12:30: 15
from the start, so before the nap, at 12:00, the start of its
wind-down. A bottle wanted at exactly 13:00 inside a 12:30 to 13:30 nap
is a tie and goes before, to 12:15. A bottle wanted at 19:45
inside a 19:00 bedtime stays at 19:45.

Example, logged nap. The last bottle is the 10:00 fact. The parent logs
nap 2 as started at 12:20. The chain wants 12:30, inside 12:20 to 13:20, so the bottle goes
to 13:20, not 12:20. If the parent later backfills a 12:10 bottle, that
is a fact between the two, it sits where it was logged, and the chain
runs from it.

Overlapping naps are one region for this purpose, so a bottle never
moves out of one nap into another.

### F4 Stand in or insert

A bottle that stands in for a forecast (a forecast edited to a later
time, or a bottle logged after the fact whose nearest forecast by
distance lies before it within one interval) makes the chain skip that
one forecast, while any other logged bottle, including an after-the-fact
one whose nearest forecast lies ahead and a bottle logged for a time
still ahead, leaves every forecast before it in place; either way the
chain carries on from the fact, so the forecast just ahead is never
emitted.

This is DOMAIN section 2 ("if the nearest one is still ahead, that one
yields instead") and R5.14 as shipped, which tags the doc only when the
slot before is the nearer. The write path measures; the engine reads the
tag.

Example, stand in. Forecasts 07:10, 10:00, 12:15, 14:45. The parent
edits the 12:15 chip to 12:45 and 4 oz. The chain walks 07:10, 10:00,
then would emit 12:15, which is within one interval before the 12:45
fact, so it is skipped. From 12:45 at 4 oz the next bottle is 15:15.

Example, after the fact. At 15:30 the parent types in a 14:05 bottle
from the daycare sheet. The nearest forecast by distance is 14:45, 40
min ahead, against 12:15, 110 min behind, so 14:45 yields: the chain
walks 07:10, 10:00, 12:15, reaches the 14:05 fact, and continues from it
to 16:35. The 12:15 forecast stays and, being passed, counts. Had the parent typed
13:00 instead, 12:15 (45 behind) is nearer than 14:45 (105 ahead) and
within an interval, so it yields and the chain runs 07:10, 10:00,
13:00, 15:30.

Example, insert. Same day; at 10:30 the parent adds a bottle through
the FAB for 11:00, 3 oz, a planned top-off before the nap. The chain
walks 07:10, 10:00, reaches the 11:00 fact, and continues from it:
13:30, then 16:00, which is inside nap 3 at 15:30 to 16:30 and a tie,
so 15:30. The 10:00 forecast is untouched.

### F5 Day edge

The chain stops at the last forecast before bedtime's start, then, when
the dream feed setting is on, places one more bottle at
`dreamFeedTime`; a bottle logged before wake counts toward today's
bottles and totals but the chain still starts at wake plus buffer; and
with newborn mode on the chain's cap is bedtime's end (tomorrow's wake,
in the day's own frame) instead of its start, and no dream feed slot is
placed.

Example. Bedtime 19:00. The chain reaches 17:15; 17:15 plus 150 is
19:45, past bedtime's start, so 17:15 is the last forecast. Dream feed
on at 22:00: one more bottle at 22:00, which carries the label. A 02:00
bottle logged last night counts as today's first bottle and is
"Bottle 1", and the forecast still starts at 07:10. Newborn mode on
instead: no 22:00 slot; the chain continues 19:45, 22:15, 24:45 and
27:15 inside the bedtime block and stops before 31:00. The 24:45 slot
is 00:45 tomorrow: a feed logged onto it stores on tomorrow's day and
counts there, since forecasts are never stored.

### P1 Scheduled slots

Each enabled settings entry (a pump time, a recurring entry, the daycare
pair on its weekdays) is one slot at its configured time, the first pump
moved to wake when the day has a wake time; a fact logged onto an entry
fills it, a dismissal removes it for the day, and none of this needs the
wake anchor except the first pump. A free-standing pump fills the entry
nearest its start when that is within 90 minutes and not already filled,
the earlier entry on a tie, and is an extra otherwise. A forecast is
never drawn over a logged pump's block, whichever entry that pump fills,
because a forecast cannot be deleted.

Example. Pump times [10:30, 14:30], wake 07:15, 20 minutes each: pumps
at 07:15 and 14:30. The parent logs the first by editing its chip to
07:40: entry 1 is filled and the 07:15 projection is gone, overlap or
not. A FAB pump at 12:00 is 150 minutes from the nearest entry, so it
is an extra; one at 13:45 would fill the 14:30 entry. "Cook dinner" at
17:00, dismissed today: back tomorrow. Daycare Monday to Friday at 08:30
and 17:30: both present on a Wednesday, both absent on a no-daycare day,
and a dropoff logged at 08:42 replaces the 08:30 slot.

## 4 What the engine does not decide

One line each, with where it lives.

- Labels. "Bottle N", "Nap N", "Wake window N", "Bed", "Pump". Assigned
  by position over the engine's sorted output. `src/v3/ui/renderProjection.ts`
  (today the engine's `R5.4` pass does the bottle labels; it moves out).
- Dream feed label. When enabled, the first bottle after bedtime start
  by the clock, whatever its state. `src/v3/ui/dreamFeedLabel.ts`,
  unchanged.
- Wind-down (putdown) blocks. Drawn before any sleep still ahead of the
  clock, `putdownLeadMinutes` long, suppressed while another sleep is in
  progress. Never stored. `src/v3/components/Timeline/expandPutdown.ts`.
- Passed forecasts. The pass that treats every forecast at or before
  now as a fact at its time and amount, for the timeline, the totals and
  the freeze, and remembers a deleted one so the refilled slot is not
  promoted again. Today the auto-promote rule in `evaluator.ts` and
  ADR-0006's `bottleSnap.ts` guards; it becomes one map over
  `projectDay`'s output in `src/v3/ui/`.
- In progress. A `logged` sleep with no end draws to now, growing in
  default-length steps up to four lengths. `src/v3/lib/effectiveEnd.ts`.
- Totals and ordinals. Bottles and ounces today are sums over `logged`
  and `done` bottles in the calendar day, passed forecasts included;
  pump minutes and volume likewise; "next nap is nap N" is the first
  sleep slot without a fact. A forecast still ahead counts for nothing.
  Dashboard selectors, as today.
- Which forecast a logged bottle stands in for. Decided at write time
  from the clock and the current projection, stored as
  `realizedForecast`. `src/v3/lib/realizeForecast.ts`, `useDrawer.ts`.
- Owners. Resolved after the engine, and never derived. A fact keeps
  the owner it carries, none included: a cleared owner is a choice, and
  facts are never stamped. A forecast takes, in order, `Day.ownerOverrides`
  by position (`null` meaning cleared, which stops the template too),
  the template's list by position (naps, wake windows, bottles,
  bedtime), the configured pump owner, then none; a blank template slot
  stays blank; wind-down inherits its sleep. No "last nap's owner" or
  "opposite of bedtime" rules. Today in `src/v3/engine/rules/owners.ts`;
  it becomes a pass in `src/v3/ui/`.
- Daycare tint. Events between dropoff and pickup get a visual cue, not
  an owner. `docs/v3/fast-follow/backlog/f43-daycare-window-indicator.md`.
- Duplicate stored docs for one slot. Collapsed for display (never for
  bottles, whose identity is the doc id) until the write path stops
  producing them. `renderProjection.ts` pass 0.
- Drawer validation and prompts. End after start, duration warnings,
  "overlaps nap N, merge?", the minimum-interval confirm, the
  convert-to-bedtime prompt, locked time fields on future forecasts,
  Delete on a forecast nap or scheduled slot (a dismissal).
  `src/v3/components/shared/EventEditDrawerV3.tsx`.
- Dashboard button modes. End nap, log bottle now, end overnight sleep.
  `CONTEXT.md` "dashboard contextual button".
- Day lifecycle. One active day; confirming wake closes bedtime and
  starts the day; dismissals live on the Day doc and reset with it; the
  day-close freeze writes the day's facts and its passed forecasts as
  recorded, as today. `src/v3/repositories/days.ts`, `src/v3/lib/forecastSnapshot.ts`.
- Timeline geometry, z-order, chips, viewport, dimming, hour ticks.
  `docs/v3/RENDER_SPEC.md` section 16.
- Settings validation. Dropoff before pickup, duration input formats.
  Settings page.
- Legacy reads. Missing `kind`, missing `owner`, V2 `cookDinner`, old
  lifecycle names. The Firestore converters.

## 5 Mapping table

Verdicts: IMPLIED (a section 1 or 2 sentence produces it), PATCH (it
corrects another rule's output; the primitive that removes both is
named), RENDER (display or UI; moves to section 4), REAL (added to the
model and given a section 3 rule), DROPPED (with the reason). A DROPPED
row that changes what the user sees ends with "approve or restore".

### ENGINE_SPEC.md

| Old id | Verdict | New home | Note |
|---|---|---|---|
| R3.1 | IMPLIED | §1 sleeps; S1, S2, S3 | Cadence repeats the last entry; the threshold ends the day. |
| R3.2 | IMPLIED | S2 | Default nap length. |
| R3.3 | IMPLIED | §2 facts and forecasts | An owner-only edit is a positional attachment, never a fact. |
| R3.4 | IMPLIED | §2 "a wake window is the gap" | Nothing to clamp; the gap is defined by its sleeps. |
| R3.5 | IMPLIED | §2 "a wake window is the gap" | Stretch and shrink are the same sentence. |
| R3.6 | RENDER | §4 timeline geometry | Two overlapping logged sleeps are two facts; the gap between them is empty and the renderer draws nothing there. |
| R3.7 | REAL | §1 "a short sleep makes the baby tired sooner"; S1 | From DOMAIN section 8.2; sections 1 to 7 do not state it. |
| R3.8 | IMPLIED | §2 `done` | Only a sleep with both times has a duration. |
| R3.9 | RENDER | §4 drawer prompts | Merge prompt. The engine keeps both facts. |
| R3.10 | RENDER | §4 drawer validation | |
| R3.10.1 | RENDER | §4 drawer validation | |
| R3.11 (the deleted-nap rule; RENDER_SPEC reuses the number for the 24px clamp, listed in the render row below) | IMPLIED | §1 "naps get missed"; §2 `dismissed`; S2, S3 | Added to DOMAIN section 3 on 2026-11-05 and PR #322. The wake window runs on; the next nap keeps its time; a deleted last nap brings bedtime to max(earliest bedtime, last real sleep end plus wake window). No undo. |
| R3.12 | IMPLIED | §1 "logged as the nap it was"; §2 "logging a sleep free-standing" | PR #322. A FAB nap takes the first forecast slot whose end is after its start; after the last slot it is a new slot. |
| R4.1 | RENDER | §4 owners | |
| R4.2 | RENDER | §4 owners; §7 stored data | Stored `wake_window` docs become positional owner overrides at read time. |
| R4.3 | IMPLIED | §1 "that wake is the only anchor" | |
| R4.4 | IMPLIED | S1 | |
| R5.1 | IMPLIED | §1 "one interval after the previous one"; F2, F4 | The chain re-seeds at every fact it reaches. |
| R5.2 | REAL | F2 | Narrowest range wins; open-ended loses. DOMAIN gives amount-dependence but not the tie-break. |
| R5.3 | PATCH | DROPPED | Patches the renumber pass's key collisions by reserving `MAX(key) + 1`. Primitive: forecasts have no keys (§2 identity). No user-visible change. |
| R5.4 | IMPLIED | §1 "bottle numbers are positions"; §4 labels | The pass moves out of the engine. |
| R5.5 | IMPLIED | §2 identity | Stored docs are never rewritten. |
| R5.6 | IMPLIED, REAL | §1 "lands at the nearer edge"; F3 | The "if the closer edge is in the past, take the far edge" clause is replaced by the logged-nap clause of F3, which needs no clock, and bedtime is exempt. Approve or restore: a forecast nap (not logged) that is already in progress now sends the bottle to the near edge even when that is past; the old rule sent it to the far edge (EC-B6). |
| R5.7 | PATCH | DROPPED | Patches the nearer-edge move being a post-pass over a finished chain. Primitive: resolve each slot as the chain walks (F3 inside F2). No user-visible change. |
| R5.8 | IMPLIED, DROPPED | §1 "the chain stops at bedtime"; F1, F5 | The cap is bedtime's start (DOMAIN section 2, 2026-11-06), bedtime's end under newborn mode. The "no count-based stop" part contradicts DOMAIN section 2's cold-start seed and goes. Approve or restore: with nothing logged, the day shows `bottlesPerDay` placeholders instead of filling to bedtime. |
| R5.9 | IMPLIED | §1 "reality wins" | |
| R5.10 | IMPLIED | §1 "the clock never turns a guess into a fact" | |
| R5.11 | IMPLIED | F1, F4 | Anchor at wake plus buffer; a future extra never absorbs an earlier forecast. The "fills the day" clause follows the bedtime-cap row above. |
| R5.12 | DROPPED | | Retired by the old spec with `bottlesPerDay`. Under this model the count returns only as the cold-start seed (F1), never as a cap. |
| R5.13 | DROPPED | §4 drawer validation | Already deleted; the minimum-interval confirm is a UI guard. |
| R5.14 | IMPLIED | §1 "a feed logged after the fact stands in"; §2 transitions; F4 | Added to DOMAIN section 2 on 2026-11-05. The tagging table is the write path's (§4). |
| R6.1 | RENDER | §4 wind-down | |
| R6.2 | RENDER | §4 wind-down | |
| R6.7 | RENDER | §4 wind-down | |
| R6.8 | RENDER | §4 wind-down | |
| R7.1 | IMPLIED | §1 "the sleep that lasts until tomorrow's wake"; S3 | |
| R7.2 | IMPLIED | §1 "a logged bedtime is the last sleep" | |
| R7.3 | IMPLIED | S2, S3 | A logged sleep with no end gets its assumed end; for bedtime that is tomorrow's wake. |
| R7.4 | IMPLIED | §1 "the last sleep of the day" | |
| R7.5 | IMPLIED | S3 | |
| R7.6 | IMPLIED, RENDER | S3; §4 drawer prompts | Threshold as cascade terminator stays; the convert prompt is UI. |
| R7.6.1 | RENDER | §4 drawer prompts | Referenced by the old spec, never written. Lives in `EventEditDrawerV3.tsx`. |
| R7.7 | IMPLIED | §1 "reality wins"; S3 | A logged bedtime never clips a logged nap. The code's crowding check goes with nothing in its place (see the code rows below). |
| R7.8 | DROPPED | | Already removed by the old spec. |
| R7.9 | DROPPED | | Already removed by the old spec. |
| R7.10 | IMPLIED | settings | A default value, not a rule. |
| R7.11 | IMPLIED | S3 | Bedtime starts at max(earliest bedtime, the substituted sleep's start), per ADR-0002. |
| R9.1 | IMPLIED | §1 scheduled; P1 | |
| R9.2 | PATCH | P1; §2 | `pump_HH:MM` was the pump's identity, so a wake change gave the same pump a new one. It stays as the forecast's key and the doc id a tapped pump is saved under, and no longer says which entry a logged pump fills: the stored entry does, or the time match for a pump without one. |
| R9.3 | REAL | §1 "the first pump of the day sits at wake"; P1 | From DOMAIN section 6. |
| R9.4 | IMPLIED, REAL | §2 "a fact logged onto a scheduled slot carries that entry id"; P1 | A tapped pump fills the entry it stores, wherever the pump or the wake time later moves, which closes f76. A pump with no stored entry is matched by time at each projection. The block-overlap check stays as its own rule: a forecast is never drawn over a logged pump, because a forecast cannot be deleted. |
| R9.5 | DROPPED | §1 "pumps have a duration" | DOMAIN section 6 counts pump minutes. The code already projects blocks; no change in behaviour. |
| R10.1 | RENDER | §4 legacy reads | |
| R10.2 | RENDER | §4 labels | |
| R10.3 | RENDER | §4 | UI placement of the FAB. |
| R10.6 | RENDER | §4 owners | |
| R11.1 | IMPLIED | §1 scheduled | |
| R11.2 | IMPLIED | P1 | |
| R11.3 | RENDER | §4 | |
| R11.4 | IMPLIED | P1 | |
| R11.5 | IMPLIED | §2 scheduled identity | |
| R11.6 | IMPLIED | §2 `dismissed` | |
| R11.7 | DROPPED | §4 legacy reads | Defaults and the V2 migration are a read-seam concern, not engine. No change. |
| R12.1 | RENDER | §4 owners | |
| R12.2 | RENDER | §4 owners | |
| R12.3 | RENDER | §4 owners | |
| R12.4 | RENDER | §4 owners | |
| R12.5 | DROPPED | §4 owners | Bedtime inheriting the last nap's owner is a derived owner; a blank template slot stays blank (Jake, 2026-11-06). |
| R12.6 | RENDER | §4 owners | By position, as today. |
| R12.7 | RENDER | §4 owners | A write-path convention. |
| R12.8 | DROPPED | §4 owners | "Opposite of the bedtime owner" is a derived owner and goes; the dream feed takes the template's bottle owner at its position, else none. |
| R12.9 | RENDER | §4 owners | |
| R13.1 | RENDER | §4 | Templates are UI data. |
| R13.2 | RENDER | §4 | |
| R13.3 | RENDER | §4 | |
| R13.4 | RENDER | §4 | |
| R13.5 | RENDER | §4 | |
| R13.6 | RENDER | §4 | |
| R13.7 | RENDER | §4 | The synthetic day is a caller's input, not a rule. |
| R13.8 | RENDER | §4 | |
| R15.1 | PATCH | DROPPED | Topo-sorted rules iterated to a fixed point exist because rules were written as independent passes that patch each other. Primitive: one sequential walk (§3 order). No user-visible change. |
| R15.2 | IMPLIED | §2 "the output is sorted" | |
| R15.3 | IMPLIED | §2 "it does not take the clock" | Purity is now structural. |
| R15.4 | DROPPED | §4 passed forecasts | The clock is not an engine input; the promotion pass takes it instead. Tests that relied on the 24:00 default to disable the past-edge and putdown-anchor clauses lose nothing, because those clauses are gone too. |
| R21.1 | IMPLIED | §1 scheduled; P1 | |
| R21.2 | IMPLIED, DROPPED | P1 | The spec's rule (enabled, weekday, not dismissed) is implied. The code reuses the id for shifting a dropoff or pickup to the end of a nap it falls in; no DOMAIN sentence produces that, and it goes (approved 2026-11-06: a dropoff inside a nap 75 minutes after waking does not happen, and pickup is the parent's time). |
| R21.3 | DROPPED | | Already deleted in PR #189; the opt-in variant is `f44`. No change. |
| R21.4 | RENDER | §4 dashboard | |
| R21.5 | IMPLIED | §2 `dismissed` | |
| R21.6 | RENDER | §4 settings validation | |
| R21.7 | IMPLIED | §2 "a fact logged onto a scheduled slot" | |
| CC1 | IMPLIED | §3 "once, in a single walk" | |
| CC2 | IMPLIED | §2 "the same facts and settings always give the same slots" | |
| CC3 | IMPLIED | §2 identity; §4 labels | |
| CC4 | DROPPED | §4 legacy reads | Backward compatibility is the converters' job. No change. |

### Behaviour found in code, ADRs, BOTTLE_SPEC, DATA_MODEL and not in ENGINE_SPEC

| Old id or source | Verdict | New home | Note |
|---|---|---|---|
| ADR-0001 and ADR-0006 concern A (now-cross auto-promote, `evaluator.ts`) | RENDER | §2 "a forecast the clock has passed"; §4 passed forecasts | Kept, by Jake's 2026-11-06 decision: a passed forecast counts until edited or deleted. The pass leaves the engine loop and runs once over its output; what the user sees, the totals and the freeze stay as today. |
| ADR-0006 concern B (no retroactive shift, `bottleSnap.ts` guards) | DROPPED | §4 passed forecasts | The guards stop the engine placing a forecast relative to now. The engine no longer sees now, so nothing can shift relative to it; the promotion pass is a pure function of the output and the clock. |
| Putdown-anchor snap (`CONTEXT.md`, `snapToPutdown`) | IMPLIED | §1 "sits at the wind-down's start"; F3 | Stays. DOMAIN section 4 now says he drinks during the wind-down, so "before the nap" is nap start minus `putdownLeadMinutes`. |
| `snapForwardToNapEnd` (bottle in an opened putdown window goes to nap end) | DROPPED | F3 logged-nap clause | The logged-nap clause covers the case that mattered (ADR-0004's worked example). No separate approval. |
| Overnight-near-wake seed (`bottles.ts`, f54) | DROPPED | §1 "does not anchor the morning"; F5 | DOMAIN section 2 says in so many words that overnight bottles do not anchor the cascade, and Jake confirmed it on 2026-11-06: the household attempts the wake-time bottle as routine even after a 04:30 feed, and moves it by hand when not. The 07:10 forecast after a near-wake bottle is accepted. |
| Bottle chain capped at bedtime start (`forwardCapFor`) | IMPLIED | §1 "the chain stops at bedtime"; F5 | Stays. DOMAIN section 2 said midnight until 2026-11-06 and now says bedtime. Newborn mode moves the cap to bedtime's end. |
| Dream-feed emission in code (`RuleDreamFeedEmit` in `bottles.ts`, a projected bottle at `dreamFeedTime`, `Day.suppressedDreamFeed`) | IMPLIED | §1 "one forecast bottle at its configured time"; F5 | Stays: the one slot the chain places past bedtime, off under newborn mode, with its per-day dismissal. DOMAIN section 5 now says so. |
| R5 unified cascade (`bottles.ts`) | IMPLIED | F1 to F5 | The walk, the bedtime cap and the dream-feed slot stay; the clock and the overnight seed leave it; newborn mode is one more cap value. |
| `realizedForecast` tag (BOTTLE_SPEC section 4, `realizeForecast.ts`) | IMPLIED | §2 "logging a bottle free-standing with a time already past"; F4 | The tag stays as the write path's signal; its one-interval window is F4. |
| R12.10 (`Day.ownerOverrides`, `owners.ts`) | RENDER | §4 owners | |
| R14.7 (`Day.suppressed*` fields) | IMPLIED | §2 `dismissed`; §4 day lifecycle | Per-day, keyed by position or entry, reset with the Day doc. Scheduled ones toggle back; `suppressedNapKeys` does not. |
| Manual-bedtime crowding check (`naps.ts`, gap less than the following wake window) | DROPPED | S3 | Decides a case that does not occur: by the time bedtime is logged, any forecast nap before it has been promoted or deleted, so there is nothing to keep or drop. A forecast nap at or after the logged bedtime's start is not emitted (R7.4) and that is the whole rule. |
| `HARD_CAP = 48` sleeps and `guard < 64` bottles | DROPPED | | Defensive loop caps. Midnight and the threshold bound both walks. No change. |
| ADR-0007 identity (`recorded_bottle_t<startTime>`, `recorded_<eventKey>`) | REAL, DROPPED | §2 identity | The principle (never derive an id from a renumbering value) is kept and extended to clock time. The deterministic bottle id existed for concurrent auto-promote, which is gone; new facts get uuids. Existing ids are opaque and stay (§7). |
| R1.1 | REAL | §2 identity | `eventKey` is no longer an identity for forecasts; position is. |
| R1.4, R1.8 | IMPLIED | §2 "a fact stays a fact" | |
| R2.1, R2.2 | IMPLIED | §2 slot states | Same three stored states; the transitions table replaces the old one. Owner-only edits never create a fact (already true per `CONTEXT.md` "recorded"). |
| R2.3 | IMPLIED | §2 | |
| R2.4 | RENDER | §4 in progress | |
| R14.3 | IMPLIED | §1 "that wake is the only anchor" | Scheduled slots other than the first pump do not need it. |
| R14.4, R14.4.1 | IMPLIED, RENDER | §1 "tomorrow begins when bedtime ends"; §4 day lifecycle | |
| R14.6 | IMPLIED | §2 day membership | |
| R16.8 | RENDER | §4 timeline | |
| R18.1 | RENDER | §4 totals and ordinals | First slot without a fact. |
| R17.4, R17.5 | RENDER | §4 drawer | Lifecycle on save is the write path's; §2 says what the states mean. |
| R20.4 | RENDER | §4 duplicate stored docs | Dedupe by key for display, never for bottles. |
| R8.0 to R8.9 (archived ids still cited by EDGE_CASES) | DROPPED | | Already archived by the simplification campaign; covered by the dream-feed emission row. |
| RENDER_SPEC 3.11 (the 24px clamp), 3.12 and 3.13 (nap labels), R6.3, R6.4, R6.5, R6.6, R7.12, R10.4, R10.5, R16.1 to R16.7, R16.9 to R16.17, R17.1 to R17.3, R17.6 to R17.9, R18.2 to R18.6, R19.1 to R19.4, R20.1 to R20.3, R20.5, R20.6, R22.1 to R22.10 | RENDER | §4 | Display, drawer, dashboard, settings, persistence and membership rules. Not engine, unchanged. |

## 6 EDGE_CASES.md results

Every case in `docs/v3/EDGE_CASES.md`. "Reproduced": the model gives the
pinned outcome, or the case is outside the engine and untouched.
"Changed" cases are collected again under "Changes". The file reuses
`EC-DR1` to `EC-DR7` for two sections, tagged (recurring) and (drawer).

| Case | Result | Note |
|---|---|---|
| EC-N1 | reproduced | Gap ends at the logged nap. |
| EC-N2 | reproduced | Same. |
| EC-N3 | changed | The gap is empty, so the engine emits no wake window there and the renderer draws nothing; the pin has a zero-length `wake_window_2` at 09:30. Model choice. Needs Jake's sign-off. |
| EC-N4 | reproduced | The 13:10 nap takes the first forecast slot whose end is after 13:10, which is nap 3's; the next forecast is nap 4, from 13:50. |
| EC-N5 | reproduced | Drawer, outside the engine. |
| EC-N6 | reproduced | An owner-only edit is not a fact, so there is nothing to overlap. |
| EC-N7 | reproduced | Drawer. |
| EC-N8 | reproduced | Render. |
| EC-N9 | reproduced | Owner is a positional attachment; the time re-flows. |
| EC-N10 | reproduced | Write path. |
| EC-N11 | reproduced | S1. |
| EC-N12 | reproduced | S1 needs a `done` sleep. |
| EC-N13 | reproduced | Render. |
| EC-N14 | reproduced | Render. |
| EC-N15 | reproduced | Render. |
| EC-N16 | reproduced | Render. |
| EC-N17 | reproduced | Owner pass. |
| EC-N17b | reproduced | Owner pass. |
| EC-N18 | changed | The stored doc's owner is kept as a positional override; its label is not, since wake windows have no user-set label (the drawer offers only owner). Model choice, not forced by DOMAIN. Needs Jake's sign-off. |
| EC-N19 | reproduced | A `null` positional override is a cleared owner and stops the template. |
| EC-B1 | reproduced | The 07:00 bottle, at wake, re-seeds the chain (F1); 10:00 and 13:00 re-seed in turn; forecasts run from 13:00. |
| EC-B2 | changed | Forecasts carry no `eventKey`; there is no `bottle_5` to pin. The visible label (EC-B3) is the same. Model choice, not forced by DOMAIN. Needs Jake's sign-off. |
| EC-B3 | reproduced | Labels by position, in clock order. |
| EC-B4 | changed | The chain emits 07:10 and 10:00 as forecasts (the 12:00 bottle's nearest forecast is 12:15, ahead, so neither yields), the clock has passed them so they count, and 12:00 is "Bottle 3" and 14:00 "Bottle 4". Stored keys stay untouched. The pin predates auto-promote (ADR-0001); the shipped code already labels it this way. Needs Jake's sign-off. |
| EC-B5 | changed | The case gives no lifecycle, so the nap is read as a forecast: 13:30 in 13:00 to 14:00 is a tie and goes before, which is the wind-down's start, 12:45, not 13:00. The shipped code already does this (`snapToPutdown`); the pin predates it. Were the nap logged, F3 would send it to 14:00. Needs Jake's sign-off. |
| EC-B6 | changed | `nowMinutes` 14:30 and nothing logged, so inside the engine the nap is a bare forecast and F3 gives the near edge, 14:30, not 15:30; the promotion pass then counts both as happened. Model choice: the engine does not read the clock (section 2). Needs Jake's sign-off. |
| EC-B7 | reproduced | No iteration; each slot is resolved as the walk reaches it. |
| EC-B8 | reproduced | There is no `latestProjectedStart` setting; bedtime's start is the cap (F5). With bedtime at 19:00 the 19:30 forecast is not emitted. |
| EC-B9 | reproduced | Reality wins. |
| EC-B10 | changed | No forecasts past bedtime beyond the dream feed, and none past midnight; 02:00 and 06:00 belong to tomorrow. DOMAIN section 2 "the cascade never runs to tomorrow's wake" (2026-11-06). Under newborn mode they are emitted, in today's frame, and a feed logged onto one stores on tomorrow. Needs Jake's sign-off. |
| EC-B10b | changed | No count cap after the first logged bottle; the old spec retired R5.12 on 2026-11-05. DOMAIN section 2 "not a hard cap". Needs Jake's sign-off. |
| EC-B11 | reproduced | F2. |
| EC-B12 | reproduced | F2. |
| EC-B13 | reproduced | F2. |
| EC-B14 | reproduced | F2. |
| EC-B15 | reproduced | A UI guard on whatever log action exists; the button it names was removed by ADR-0001. |
| EC-B16 | changed | A uuid per tap and no shared `eventKey`, the same deviation as EC-DR13; the pinned `Date.now()` suffix goes. Model choice, not forced by DOMAIN. Needs Jake's sign-off. |
| EC-BD1 | reproduced | Render. |
| EC-BD2 | reproduced | S3. |
| EC-BD3 | reproduced | S3. |
| EC-BD4 | reproduced | S3: a logged bedtime with no end ends at tomorrow's default wake, 31:00. |
| EC-BD5 | reproduced | No sleep slot at or after bedtime exists. |
| EC-BD6 | reproduced | Assumed setup, since the default numbers cannot put a nap at 18:30: nap 3 logged 15:00 to 16:00, so nap 4 is forecast 18:30 to 19:30, bedtime logged at 19:00. Nap 4's slot runs past the logged bedtime's start and is not emitted. A logged nap at 18:30 to 19:30 is a different case: both show. |
| EC-BD7 | reproduced | Bedtime at max(18:00, 19:30). |
| EC-BD7b | changed | Cadence continues past the configured list until a sleep crosses the threshold, so a bedtime is always emitted. DOMAIN section 1 "cadence is a sequence, not a slot count". The current code already does this. Needs Jake's sign-off. |
| EC-BD7c | reproduced | Bedtime logged at 18:30 after nap 3 ran 15:30 to 16:30: nap 3 is a promoted or logged fact by then and stays; the wake window runs 16:30 to 18:30. The current code's crowding check would have dropped a still-forecast nap 3, a case that cannot arise once the clock has passed it. |
| EC-BD7d | reproduced | S3: nap 4 ends past bedtime, dropped; wake window 4 runs to 18:45. |
| EC-BD8 | reproduced | No slot after the last sleep. |
| EC-BD9 | reproduced | As EC-BD7d. |
| EC-BD10 | reproduced | Render. |
| EC-BD11 | reproduced | S3. |
| EC-BD12 | changed | No last-nap-owner fallback; a blank template bedtime owner stays blank. Jake settled the EC-OW6b conflict this way on 2026-11-06 (DOMAIN section 7, "a slot left blank stays blank"). |
| EC-BD13 | reproduced | Owner pass. |
| EC-P1 | reproduced | Render draws one wind-down per upcoming sleep. |
| EC-P2 | reproduced | Render. |
| EC-P3 | reproduced | A forecast with an owner is still a forecast. |
| EC-P4 | reproduced | Same. |
| EC-P5 | reproduced | Render. |
| EC-P6 | reproduced | Owner pass. |
| EC-P7 | reproduced | Owner pass. |
| EC-P8 | changed | No last-nap-owner fallback for the bedtime wind-down either; same decision as EC-BD12. |
| EC-P9 | reproduced | Render. |
| EC-P10 | reproduced | Render. |
| EC-P11 | reproduced | Render. |
| EC-P12 | reproduced | Render. |
| EC-DF1 | reproduced | No label when disabled. |
| EC-DF2 | reproduced | No bedtime, no label. |
| EC-DF3 | reproduced | Bedtime 19:00, the chain stops at 17:15 and places the dream feed slot at 22:00. The logged 21:30 bottle's nearest forecast is 22:00, ahead, so it yields (F4); only the 21:30 bottle shows after bedtime and it carries the label. |
| EC-DF4 | reproduced | Owner on the fact stays. |
| EC-DF5 | changed | The slot sits at `dreamFeedTime`; there is no `minMinutesAfterBedtime`, `earliestTime` or `latestTime`. The shipped code already dropped them (R8 archived; one `dreamFeedTime`). Needs Jake's sign-off. |
| EC-DF6 | changed | Same: one configured time, no floor. Already so in the shipped code. Needs Jake's sign-off. |
| EC-DF7 | reproduced | Label. |
| EC-DF8 | reproduced | It is a bottle in the drawer. |
| EC-PU1 | reproduced | P1. |
| EC-PU2 | reproduced | P1. |
| EC-PU3 | reproduced | P1: a day with no wake time has nothing to move the first pump to, so it stays at 10:30. |
| EC-PU4 | reproduced | A fact on entry k fills entry k. |
| EC-PU5 | changed | A tapped pump fills the settings entry it stores, not whichever forecast shares its `pump_10:30` key. A pump stored without an entry (the + button, or any pump from before the field) is matched to the nearest entry within 90 minutes at each projection. Model choice, not forced by DOMAIN. Needs Jake's sign-off. |
| EC-EX1 | reproduced | Read seam. |
| EC-EX2 | reproduced | Read seam. |
| EC-EX3 | reproduced | Render. |
| EC-EX4 | reproduced | Render. |
| EC-EX5 | reproduced | Render. |
| EC-DR1 (recurring) | reproduced | P1. |
| EC-DR2 (recurring) | reproduced | P1. |
| EC-DR3 (recurring) | reproduced | P1. |
| EC-DR4 (recurring) | reproduced | P1. |
| EC-DR5 (recurring) | reproduced | Entry identity. |
| EC-DR6 (recurring) | reproduced | `dismissed`. |
| EC-DR7 (recurring) | reproduced | Read seam. |
| EC-OW1 | reproduced | A fact keeps its cleared owner; facts are never stamped. |
| EC-OW2 | reproduced | Owner pass. |
| EC-OW3 | reproduced | Owner pass. |
| EC-OW4 | reproduced | Owner pass. |
| EC-OW5 | reproduced | Owner pass. |
| EC-OW6 | reproduced | Owner pass. |
| EC-OW6b | reproduced | Owner pass. |
| EC-OW7 | reproduced | Owner on the fact. |
| EC-OW8 | reproduced | Pump default. |
| EC-OW9 | changed | No opposite-of-bedtime owner; the dream feed is a bottle slot and takes the template's bottle owner at its position, else none. DOMAIN section 5 "just a bottle with a label" and section 7 "the app never derives one". Settled 2026-11-06. |
| EC-OW9b | changed | Unset unless the template's bottle-owner list has an entry at that position, in which case that owner applies, which the pin forbids. Same sentences as EC-OW9. Settled 2026-11-06. |
| EC-OW10 | reproduced | A manual owner wins under the bottle rules too. |
| EC-DR1 (drawer) | reproduced | Drawer. |
| EC-DR2 (drawer) | reproduced | Drawer. |
| EC-DR3 (drawer) | reproduced | Drawer. |
| EC-DR4 (drawer) | reproduced | Drawer. |
| EC-DR5 (drawer) | reproduced | Write path. |
| EC-DR6 (drawer) | reproduced | A time edit onto a forecast makes a fact. |
| EC-DR7 (drawer) | changed | An owner-only edit on a forecast is a positional attachment, not a fact; nothing becomes `recorded`. `CONTEXT.md` "recorded" already says so. Model choice, not forced by DOMAIN. Needs Jake's sign-off. |
| EC-DR8 (drawer) | reproduced | Write path. |
| EC-DR9 (drawer) | reproduced | Drawer. |
| EC-DR10 (drawer) | reproduced | Drawer. |
| EC-DR11 (drawer) | changed | For a forecast nap the drawer shows Delete (PR #322) and it dismisses the slot, with no undo; for other forecasts there is still no delete button. DOMAIN section 3 "a missed nap is not a nap that moved; it is a nap that did not occur". Needs Jake's sign-off. |
| EC-DR12 (drawer) | changed | Delete on a forecast nap writes the dismissal to the Day doc; it is not a no-op. Same sentence. Needs Jake's sign-off. |
| EC-DR13 (drawer) | changed | The new doc gets a uuid, not `manual-${Date.now()}`, and carries no `eventKey`; the forecast's position is what it realized. Model choice, not forced by DOMAIN. Needs Jake's sign-off. |
| EC-DA1 | reproduced | First sleep slot without a fact is nap 2. |
| EC-DA2 | reproduced | An owner attachment is not a fact. |
| EC-DA3 | reproduced | One slot. |
| EC-DA4 | reproduced | Dashboard. |
| EC-DA5 | reproduced | Dashboard. |
| EC-DA6 | reproduced | Dashboard. |
| EC-DA7 | reproduced | Hook. |
| EC-T1 | reproduced | Render. |
| EC-T2 | reproduced | Render. |
| EC-T3 | reproduced | Render. |
| EC-T4 | reproduced | Render. |
| EC-T5 | reproduced | Render. |
| EC-T6 | reproduced | Render. |
| EC-T7 | reproduced | Render. |
| EC-T8 | reproduced | Render. |
| EC-T9 | reproduced | Render. |
| EC-T10 | reproduced | Render. |
| EC-T11 | reproduced | Render. |
| EC-T12 | reproduced | Render. |
| EC-T13 | reproduced | Render. |
| EC-T14 | reproduced | Render. |
| EC-T15 | reproduced | Render. |
| EC-T16 | reproduced | Render. |
| EC-T17 | reproduced | Render. |
| EC-L1 | reproduced | Repository. |
| EC-L2 | reproduced | Repository. |
| EC-L3 | reproduced | Repository. |
| EC-PL1 | reproduced | Owner overrides apply after the engine; the bedtime math never sees them. |
| EC-PL2 | reproduced | A fact's owner, cleared included, is never re-stamped. |
| EC-PL3 | reproduced | Wind-down is drawn for the sleeps that exist. |
| EC-PL4 | reproduced | Bottles past bedtime are never emitted (F5), so the label pass runs over the surviving list and it is monotonic. |
| EC-PL5 | reproduced | Structural. |
| EC-S1 | reproduced | Converter. |
| EC-S2 | reproduced | Converter. |
| EC-S3 | reproduced | Converter. |
| EC-S4 | reproduced | Hook. |
| EC-SE1 | reproduced | Settings. |
| EC-SE2 | reproduced | Settings. |
| EC-SE3 | reproduced | Settings. |
| EC-SE4 | reproduced | Settings. |
| EC-CC1 | reproduced | One walk. |
| EC-CC2 | changed | The engine rewrites no `eventKey`; labels are assigned at render and the stored key is not read for bottles, so there is no in-memory key to differ. The chips on screen are the same. Model choice, not forced by DOMAIN. Needs Jake's sign-off. |
| EC-PUNT1 | reproduced | `dismissed` per day. |
| EC-PUNT2 | reproduced | Outside the engine. |
| EC-PUNT3 | reproduced | Outside the engine. |

### Changes

Each line: the case, the outcome this model produces, and what forces
it: a DOMAIN sentence, a conflict inside EDGE_CASES.md, a choice this
document makes, or code already shipped. Every one needs Jake's
sign-off.

Forced by DOMAIN:

- EC-B10: no 02:00 or 06:00 forecasts on today. Section 2, "anything
  past midnight belongs to tomorrow" and "the cascade never runs to
  tomorrow's wake" (2026-11-06). Newborn mode emits them in today's
  frame; a feed logged onto one stores on tomorrow.
- EC-B10b: a fifth bottle is forecast. Section 2, "NOT a hard cap". The
  old spec already retired this case with R5.12.
- EC-BD7b: bedtime is emitted. Section 1, "when entries run out, the
  cadence simply continues".
- EC-OW9 and EC-OW9b: dream feed owner follows the bottle owner rules,
  never "the opposite of bedtime". Section 5, "just a bottle with a
  label"; section 7, "the app never derives one".
- EC-BD12 and EC-P8: no last-nap-owner fallback for bedtime or its
  wind-down. Section 7, "a slot left blank stays blank". This was a
  conflict with EC-OW6 and EC-OW6b inside EDGE_CASES.md; Jake settled
  it for the blank.

Already changed by shipped code:

- EC-DR11 and EC-DR12 (drawer): Delete on a forecast nap dismisses the
  slot and writes to the Day doc, with no undo (PR #322, R3.11). The
  pins predate the branch; DOMAIN section 3's "a nap that did not
  occur" paragraph was added with it.
- EC-B4: 12:00 is "Bottle 3" and 14:00 "Bottle 4", because the 07:10
  and 10:00 forecasts count once the clock has passed them (ADR-0001,
  and DOMAIN section 2 since 2026-11-06). The pin predates auto-promote.
- EC-DF5 and EC-DF6: one configured `dreamFeedTime`, no clamp and no
  floor settings (R8 archived).
- EC-B5: a bottle that ties inside a forecast nap goes to the start of
  the wind-down (12:45), not the nap's start (13:00); `snapToPutdown`
  already does this and DOMAIN section 4 now says why.

Model choices, not forced by DOMAIN:

- EC-B6: the engine does not read the clock, so a forecast nap the
  clock says has started is still a forecast inside F3 and the bottle
  goes to its near edge, 14:30, not 15:30; the promotion pass then
  counts both. Putting the clock back inside the engine reverts it.
- EC-N3: no zero-length wake window is emitted for an empty gap.
- EC-B2, EC-B16, EC-DR13 (drawer), EC-CC2: forecasts carry no
  `eventKey`, facts get uuids, labels are assigned at render. The chips
  on screen are the same.
- EC-N18: a stored wake window doc contributes its owner, not its label.
- EC-PU5: a tapped pump fills the settings entry it stores, and a pump
  without one is matched by time; the time-encoded key as identity was
  the cause of f76.
- EC-DR7 (drawer): an owner-only edit on a forecast leaves it a
  forecast and writes no doc.

Changes versus the shipped code that EDGE_CASES.md does not pin, each
each settled on 2026-11-06: no overnight seed, the cold-start seed
capped by bedtime, no daycare nap-shift, no crowding check against a
logged bedtime, a deleted passed forecast dismissed for today, and
newborn mode, which is new.

## 7 Migration shape

Order, settled 2026-11-06: bottles first, because every daily
irritation is in the feed chain; then the clock relocation; then
sleeps, owners and scheduled slots. Each family is its own PR chain,
and each PR rewrites the ENGINE_SPEC sections and the EDGE_CASES pins
it touches, with every changed pin in the PR body for Jake; when the
last family lands this document replaces ENGINE_SPEC.md.

The clock family, after Jake's 2026-11-06 decision, is a relocation,
not a behaviour change. Removing
`nowMinutes` from the engine moves the auto-promote pass out of
`evaluator.ts` into one map over `projectDay`'s output in `src/v3/ui/`,
given now, and deletes the three `nowMinutes` guards in `bottleSnap.ts`
and `R15.4`. The timeline, the totals and the day-close freeze see the
same promoted events they see today, so the 144 tests ADR-0006 flipped
to `recorded` keep their assertions and only move to the seam that
applies the pass. One thing is new: a deleted passed forecast has to
stay deleted. Today the drawer's delete on a promoted bottle resets the
slot and the next evaluation promotes it again; the pass needs the
Day doc to remember the dismissal, the way `suppressedNapKeys` does for
naps. The one visible difference is EC-B6, listed in section 6.

The bottle family ships first and is mostly deletion. The overnight
seed from f54 and the `snapForwardToNapEnd` step go. What stays is the
walk in `computeBottleProjectionTimes`, the bedtime cap in
`forwardCapFor`, `snapToPutdown` (the wind-down offset), the dream-feed
slot (`RuleDreamFeedEmit`, `dreamFeedTime`, `suppressedDreamFeed`),
F3's logged-nap clause replacing the past-edge clause in `snapOutOfNap`,
and the `realizedForecast` window as is. New in this family: the
deleted-passed-forecast dismissal on the Day doc, and the cold-start
count capped by bedtime. Newborn mode is a boolean on
`settings.bottleChain`: when on, `forwardCapFor` returns bedtime's end
instead of its start and the dream-feed rule does not fire. The
cold-start seed returns as a count on `settings.bottleChain` (DOMAIN
section 2 names it `bottlesPerDay`; the engine stopped reading it in
commit `81e2554` and the schema still has it). Identity changes only
for new docs: `recordedIdForEvent` mints a uuid for bottles. Existing
`recorded_bottle_t<startTime>` ids are opaque strings and keep working;
`isRecordedBottleId` becomes "not a `proj_` id". Bottle `eventKey`
values on stored docs stop being read; the renumber pass and
`bottleIndexFromKey` go, and labels come from position at render.
`Day.ownerOverrides` already keys bottles by position, so nothing there
moves.

The third family is sleeps. `naps.ts` keeps its loop but matches a
logged sleep to a position by sorting the day's logged sleeps by start
time, not by parsing `nap_N` out of the key. Existing data agrees
wherever keys were assigned in clock order, which R3.12 now guarantees
for FAB naps too. `Day.suppressedNapKeys` already reads as positions;
it has no undo path and none is added. The crowding check against a
logged bedtime goes with nothing in its place, and the
dismissed-last-nap bedtime from PR #322 is S3's second clause.
Recorded `wake_window` docs stop being
events: the read seam turns each one into a positional owner override,
and `R4.2` and its `assertAfter` go. Nap and bedtime ids
(`recorded_nap_2`, `recorded_bedtime`) are fine as opaque ids; new ones
get uuids and the `id === eventKey` convention in DATA_MODEL `R1.1` is
retired.

Owners leave the engine as the fourth family: `owners.ts` and
`wakeWindowOverrides.ts` become one pass in `src/v3/ui/`, after
`projectDay` and before the label pass, with today's precedence. The
evaluator, `topoSort`, the fixed-point loop and `checkRealityWins` go
with them; one walk has nothing to order and no rule that could mutate
a fact, and reality-wins becomes a property test on `projectDay`.

Scheduled slots are last and smallest. A tapped pump stores its settings
entry index, and a pump without one is matched by time at each
projection (P1), which closes f76; the block-overlap check in `pumps.ts`
stays. Nothing stored is rewritten. Recurring and daycare already key
off their entries and lose only the nap-shift rule.

The wrong guess that would cost the most is EC-B6's near-edge outcome,
which reverts by letting the promotion pass run before F3 instead of
after; that puts one clock read back in the walk. F3's logged-nap
clause is the next: if a logged nap should not push the bottle after
it, the clause deletes and the near-edge rule stands alone, with
nothing stored depending on it.
