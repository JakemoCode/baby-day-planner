# Domain Model — Baby Day Planning

This is the plain-English model of how babies actually behave —
the *domain* the app is trying to describe. It is **not** a spec,
**not** a list of requirements, and **not** rules for the engine.

The implementation is supposed to fit this model. If
implementation overflows the model (more abstractions than the
domain warrants), that's a signal to step back and audit
(`~/Workspace/.claude/rules/step-back.md`).

When Jake's plain-English description (sections §1–§7 below)
disagrees with the implementation, **Jake wins.** The research
notes in §8 are supporting context to round out edge cases the
app doesn't currently target — they are NOT authoritative over
Jake's lived experience.

Primary use case: **pumping mother, bottle-fed baby, ~4 months
old.** Designed with enough abstraction to also serve newborn
through ~12 months.

---

## §1 Sleep — naps, wake windows, and rhythm

Babies wake up in the morning. After they've been awake for a
while, they need a nap. After the nap they're awake again. After
being awake again, they need another nap. This wake → sleep →
wake → sleep rhythm repeats throughout the day.

Babies need roughly 16–20 hours of sleep per day for a while. As
they get older they need fewer total naps and each nap eventually
gets longer.

How long a baby can comfortably stay awake between sleeps — the
"wake window" — is biological, not chosen. It grows with age.
Wake windows are soft targets: the same baby might tolerate 90
minutes one morning and only 70 minutes the next afternoon. The
predicted nap time is a forecast, not a deadline.

**When the app projects naps**, it's making an educated guess
based on configured wake-window lengths. Recorded naps replace
those guesses with reality, and predictions for the rest of the
day adjust accordingly. The better the configured wake windows
match this particular baby, the more accurate the predictions
become.

**Wake-window cadence is a sequence, not a slot count.** The
configured `wakeWindowsMinutes` array describes the natural
cadence — when entries run out, the cadence simply continues with
the last configured value. Physiology, not configuration, ends the
day: when the cascade's next projected nap would cross the bedtime
threshold, the next sleep IS bedtime. A baby who happens to take
a 15-minute nap every hour for six hours just has six naps
projected for that part of the day; physiology will still drag
them to bedtime.

---

## §2 Feeding — bottles, intervals, and the no-eating-during-naps rule

Babies need food at generally regular intervals. Newborns need
to be fed roughly every 2 hours. As they age, they consume more
at each feed and feeds space out further. Eventually they stop
needing overnight bottles and settle into pretty regularly-spaced
larger bottles throughout the day.

**Babies cannot eat during a nap.** This is a hard constraint,
not a heuristic. A projected bottle that would fall inside a nap
needs to either land before the nap or after it.

**Smaller bottle = hungry sooner.** If a baby took a smaller-
than-usual feed, the next hunger cue will arrive earlier than
the nominal interval. The interval-until-next-feed depends on
what was actually consumed, not on a fixed schedule.

**Pre-nap top-off.** Babies have a hard time going to sleep if
they're hungry. If it's almost (but not quite) time for the
next bottle and baby is fussy heading into a nap, parents may
offer a top-off feed. This is opportunistic, not scheduled.

**Post-nap extra hunger.** Conversely, a content baby might
take a nap easily even though they're slightly under-fed,
then wake up extra hungry because they slept slightly longer
than the nominal interval would have allowed.

**Overnight bottles.** Babies can and will wake overnight for
a bottle (sometimes several). This is normal at younger ages
and tapers off as the baby grows.

**A bottle added by hand is a bottle someone meant to add.** It never
replaces a forecast. If the 10:10 forecast has passed and a parent adds
a 10:00 bottle, both stand until someone deletes one. A feed after
bedtime does not replace the last forecast before it either. Forecasts
still ahead carry on from the latest feed.

**To correct a passed forecast, edit it.** It moves to the time and
amount typed. Nothing stays at the old time and nothing new appears.

**A deleted bottle is gone for the day.** Deleting one never brings
back, moves or removes another, whether it was a passed forecast or a
bottle added by hand. The app shows one bottle per feed: if anything
would create a second copy, the bottle already there wins.

**The "midnight rule" — bottles belong to the calendar day
they happen on.** A bottle's day is determined by its clock
time, not by which wake-to-next-wake window it falls in. A
bottle at 2 AM Wednesday is **Wednesday's** bottle, not
Tuesday's — even though Tuesday's wake-to-next-wake window
might still feel "in progress" to the parent. The day
boundary is 12:00 AM, period.

Practically:
- Today's bottles = bottles with `startTime ∈ [00:00, 23:59]`
  of today's calendar date.
- Overnight bottles count toward the calendar day they fall
  in (tallied against the day's bottle list).
- Overnight bottles do **NOT anchor the day's cascade.** The
  morning rhythm is driven by wake-up, not a mid-night feed.
  The cascade still anchors at `wakeTime + buffer` regardless
  of any overnight bottles already recorded.
- The bottle cascade stops at bedtime. The dream feed is the
  one concession after it: optional, at a configured time,
  and off by default. Anything past midnight belongs to
  tomorrow: a bottle at 02:00 counts toward tomorrow's
  intake, and the cascade never runs to tomorrow's wake.
- A forecast bottle the clock has passed counts as having
  happened, at the forecast time and amount, until someone
  edits or deletes it; then what it counts for updates.

**`bottlesPerDay` is a cold-start target, NOT a hard cap.** If
no recordings exist yet, the engine projects exactly that many
placeholders starting at `wake + buffer` (a useful seed for the
parent). The moment a real recording exists, the cascade
follows cadence to bedtime — predicting the rest of the day
regardless of count. Sick days, growth spurts, and other
high-feed-count days don't suddenly leave the afternoon
unpredicted just because the cap was reached by noon. When
the count obviously does not fit the day (ten bottles at a
three-hour spacing before bedtime), the placeholders stop at
bedtime and the count is ignored.

**A passed forecast that is deleted did not happen.** It stops
counting, the slot is gone for today, and later forecasts keep
their times. If he skipped the 10:10 and last ate at 7:10, the
next forecast is still the 1:10. A feed he does take later is
logged, and the bottles ahead carry on from it.

**He has a bottle shortly after waking.** He is hungry first
thing in the morning. If the wake time goes in late, the first
bottle is not dropped and is not counted as already given: it
is forecast again as a bottle still to come. If a feed has been
logged since he woke, that feed is his first bottle. If a later
forecast already counts, nothing moves.

**A passed bottle stays put when a nap is logged over it.** The
app counted it at that time, and it stays there until someone
edits or deletes it.

**Bottles are numbered by when they happen, not when they were
logged.** The Nth bottle of the day is simply whatever bottle
happened Nth by the clock — counting recorded and
still-projected bottles together. "Bottle 1" is the earliest of
the day, "Bottle 2" the next, and so on. Editing a bottle's time,
or inserting an earlier one (a forgotten overnight feed, say),
re-sorts these display numbers so they always read in order. This
numbering is **purely a display label** — the app keeps a stable
internal identity for each logged bottle that does *not* change
when the labels re-sort.

**Newborn mode.** A newborn eats around the clock, every few
hours, night included. With newborn mode on, the bottle
cascade runs through bedtime to the morning wake at the same
interval rules, so the night feeds are forecast inside
bedtime like any other feed. Dream feed does not apply while
it is on. Switching it off returns the cascade to stopping at
bedtime.

---

## §3 Bedtime — a fuzzy emergent thing, not a clock time

When babies aren't sleeping, they're awake. After being awake
long enough, they need to sleep again. At a certain point in
the evening their circadian rhythm kicks in and says "okay
baby, it's time for the longer overnight sleep." That sleep
is bedtime.

**Bedtime is not a hard-and-fast clock time.** It's a
consequence of cortisol, sleep pressure, and how the rest of
the day went. The best a parent can do is take educated
guesses as to when it will land.

As babies get older, bedtime gets more consistent — both in
timing and in the length of the overnight sleep.

For the engine, this means: the projected bedtime is a
forecast based on configured thresholds and the day's
trajectory. A nap that lands at or after the bedtime
threshold IS bedtime — there's no separate event type from
the baby's perspective; it's just the last sleep of the day.

**Naps get missed.** Daycare is the usual reason: the room is
loud, the schedule slips, or he fights it and the second nap
never happens. A missed nap is not a nap that moved; it is a nap
that did not occur, and the cascade carries on from whenever he
next actually sleeps. When the missed nap was the last one of the
day, bedtime comes earlier: he has been awake since the nap before
it. A nap he does take later is logged as the nap it was, not as an
extra one tacked on after the forecast.

**Overnight wake-ups are normal interruptions, not new naps.**
A baby waking during the bedtime block (e.g., crying for a
bottle at 2 AM, then going back to sleep) is part of normal
bedtime — it does NOT create a separate nap event. The bedtime
block extends continuously until the next morning's wake.

---

## §4 Wind-down — why you can't just put a baby in a crib

When it's time for a baby to sleep, you don't simply place
them in a crib and turn the light off. Babies, for a long
time, lack any means to help themselves transition from
"awake" to "asleep." If you've heard a baby being put down
for a nap, they generally find this transition objectionable.

The fix: parents give themselves a little extra time before
the projected sleep to help baby wind down — dim the lights,
hold them quietly, swaddle, whatever this particular baby
needs. That wind-down window means baby is more relaxed and
closer to sleep when actually placed in the crib.

A bottle that falls right before a nap is drunk during the
wind-down: in every case he drinks for at least a few minutes
before falling asleep. So a forecast bottle that lands inside a
forecast nap goes to the nearer edge, and "before the nap" means
the start of the wind-down, not the moment he is placed in the
crib. The parent doing it then adjusts the time to what actually
happened. If a nap's start time is edited while a forecast bottle
sits inside it, the bottle moves to the end of the nap: whoever
logged the nap did not feed before it.

**Why not put them down earlier?** Because if you try to put
a baby down before they're tired, they get mad. Perfectly
reasonable response.

**Why is timing critical?** Because if you miss the sleep
window, cortisol rises. Baby becomes overtired — exhausted,
extremely irritable, frustrated they aren't asleep, but
overloaded with cortisol which actively prevents them from
sleeping. A dreadful state for everyone.

For the engine, wind-down (the app calls it "putdown") is
**purely a render-time concept** — a brief synthetic region
just before each projected nap or bedtime, useful for parents
to see the upcoming sleep window.

A bottle CAN land at the start of or as the entire wind-down
— in fact this happens frequently: baby drinks the bottle,
becomes drowsy, then sleeps. What you want to avoid is a
bottle landing in the *body* of an already-in-progress
wind-down (interrupting a parent who's already rocking baby
to sleep). But this is a behavioral preference, not an engine
constraint.

The engine's no-feed constraint applies **only to the nap
itself** (`[nap.start, nap.end]`), not the wind-down. A
projected bottle whose time lands at nap.start (or earlier,
during wind-down) is fine. Only a bottle inside the actual
sleep gets snapped to the nearest nap edge.

---

## §5 Dream feed — a specific top-off for evening sleep

A dream feed is a small bottle offered to a sleeping or
drowsy baby — without fully waking them — typically 1.5–3
hours after bedtime, often around 8:30 or 9 PM in our
household. The goal is to pre-load baby's stomach so the
longest overnight stretch aligns with the parents' own
sleep window.

Dream feed is **opt-in** via a settings flag. Some parents
feel baby is getting enough calories without it; others use
it to maximize overnight sleep and total daily intake.

**For the engine and UX, dream feed is just a bottle with a
label.** There is no `dream_feed` event type. When the
dream-feed setting is enabled, the cascade places one bottle
at the configured dream-feed time after bedtime, the only
bottle it places past bedtime, and the **first bottle that
lands after the actual bedtime gets labeled "Dream Feed" at
render time.** That's the entire mechanic.

The bottle itself comes from that one slot or from a user
recording it manually. If a parent disables the dream-feed
setting, the slot and the label disappear, and nothing else
changes.

A bottle given before bedtime is an ordinary bottle. If the
dream feed is logged and bedtime then turns out to be later
than it, that bottle is an ordinary bottle from then on.

A logged dream feed that is deleted puts the scheduled dream
feed back, if its time is still ahead. A feed logged by
mistake means the real one is still to come. To skip the
dream feed for the night, delete the scheduled one too.

Overnight bottles are logged, not forecast. They are real
feeds that count for the day they fall on, and nothing about
them changes the morning. The dream feed is the only bottle
the cascade places after bedtime.

---

## §6 Pumping — the parent's parallel schedule

A pumping mother whose baby is bottle-fed has her own
schedule running in parallel: she needs to pump to maintain
supply, ideally on a cadence that roughly matches what baby
consumes (so output and intake stay balanced).

Typical for a 4-month-old's mother: 5–8 pumps per day,
spaced every 3–4 hours, targeting ≥120 minutes of total
pump time daily.

**The morning pump (first after the overnight gap) yields
the most.** Prolactin is elevated overnight, so the morning
pump should not be skipped.

Pump times are scheduled, not predicted from baby's events.
They live alongside the baby's schedule but don't influence
it. Owners can be assigned (which parent is responsible for
that pump session) — assigning an owner doesn't change the
timing.

---

## §7 Predictions and owners — what does and does not matter

**Educated guesses, not commandments.** Based on when things
actually happen, we can make better-and-better educated
guesses about when remaining things for the day will happen.
The better we know our baby, the more accurate the guesses.

**Reality wins.** When a recorded event disagrees with a
prediction, the prediction adjusts. The engine never "fixes"
reality.

**A forecast the clock has passed can be deleted.** A passed
forecast counts as having happened until someone says
otherwise. A parent can delete a bottle, a nap or a pump. Then
it did not happen. Bedtime is the exception: it is moved, never
deleted, because the baby goes down for the night eventually.
A day that has closed into History is left as it is.

**Owners are metadata, not biology.** Deciding in advance
who might give baby a bottle, or who watches baby while
they're awake, or who puts baby down for a nap, in
absolutely no way influences when baby will want to do
these things. Owner assignment is for adult coordination —
the baby is indifferent. Events do not need owners. An owner
comes from the event itself, from the day's overrides, or from
a template slot the household filled in; a slot left blank
stays blank, and the app never derives one ("whoever did not
do bedtime"). Putting an owner on a forecast leaves it a
forecast.

**Planning tomorrow.** Some evenings we set up the next day
ahead of time: when baby will wake, who has which nap, the
appointment at two. Once we confirm that plan, it is
tomorrow's plan and it will apply. Changing something
afterward does not take that away. The changes only count
once we confirm them, and until then the app has to tell us
clearly that they do not count yet.

---

## §8 Reference notes — supporting context from research

The numbers below are population norms (for the rare case
the engine needs defaults for a baby it doesn't yet know).
Individual babies vary widely within these ranges. **Soft
defaults, never hard rules.**

### §8.1 Wake windows by age

| Age band | Typical wake window |
|---|---|
| 0–2 months | 45–60 min |
| 2–4 months | 60–90 min |
| **4–6 months (target)** | **90–150 min** (often 1.5–2.5 hr) |
| 6–9 months | 2–3 hr |
| 9–12 months | 2.5–4 hr |

First wake window of the day is usually shorter than later
ones.

### §8.2 Nap progression

Nap count descends 4 → 3 → 2 → 1 across the first year:

| Age band | Naps per day |
|---|---|
| 0–3 months | 4–5 |
| 3–5 months | 3–4 |
| **5–8 months** | 3, transitioning to 2 |
| 8–15 months | 2, then 1 |

Infant sleep cycles are ~30–50 min. A **"short nap" is a
nap where baby wakes BEFORE completing a sleep cycle** —
they fragment partway through. **One full sleep cycle is a
successful / complete nap.** After a short nap, baby is more
tired sooner; the engine shortens the wake window *following*
the short nap by a configured amount (and ONLY that one —
naps after the adjusted one cascade naturally from the
shifted timeline). The 4-month mark is the first major sleep
disruption point — see §8.7.

### §8.3 Bottle cadence by age (formula or pumped milk)

| Age band | Per feed | Interval |
|---|---|---|
| 0–1 month | ~2–3 oz | every 2–3 hr (8–12 feeds/day) |
| 1–3 months | ~3–4 oz | every 3 hr |
| **3–6 months (target)** | **~4–6 oz** | **every 3–4 hr** |
| 6–12 months | ~6–8 oz | every 4–5 hr (solids start) |

AAP guideline: roughly 2.5 oz/lb/day total formula, capped
~32 oz/day. Overnight feeds typically drop off between 3–6
months.

### §8.4 Smaller-bottle = sooner — why it's real

Stomach capacity at 4 months is ~4–5 oz. A 2 oz feed empties
faster than a 5 oz feed, so the next hunger cue arrives
sooner. The interval-until-next-feed resets from actual
intake, not from clock time. This justifies the
`bottleIntervalRules` lookup-by-amount in settings.

### §8.5 Bedtime emergence

A distinct, earlier "bedtime" (vs. just another nap) emerges
around 6–12 weeks as melatonin production starts and the
circadian system consolidates. By 3–4 months, evening sleep
is reliably longer and earlier (typically 6–8 PM). Bedtime
is a biological window, not a clock setting — it floats with
the day's total sleep, last nap timing, and cumulative wake
time.

### §8.6 Dream feed window

Dream feed is most useful from ~6 weeks through 5–6 months
and is commonly dropped between 4–8 months — especially once
baby consolidates overnight sleep without it. A dream feed
that stops extending sleep (or starts causing more frequent
wakings) is a signal to drop it.

### §8.7 4-month sleep regression

Around 3.5–4.5 months, infant sleep architecture
permanently matures from a two-state system (active/quiet)
toward adult-like multi-stage cycles (light/deep/REM). Each
cycle ~45–50 min, with natural partial awakenings at cycle
boundaries. Babies who haven't yet learned to re-settle
fully wake at those transitions. **This is not a temporary
regression — the new architecture is permanent.** It makes
sleep timing less predictable and short naps more common
exactly at the age this app targets.

### §8.8 Pumping schedule

Exclusively-pumping mother at 4 months: 5–8 pumps/day,
every 3–4 hours, ≥120 min total daily pump time. Target
output mirrors baby's intake: ~24–30 oz/day for a 4-month-
old (~10–14 lb). Morning pumps yield the most (overnight
prolactin). Sessions spaced >5–6 hours risk suppressing
supply.

### §8.9 Wind-down length

Typical wind-down routine is 5–20 min: dim lights, diaper
change, swaddle / sleep sack, brief soothing. The routine
is a learned cue that sleep is coming. Consistency matters
more than specific content. Overtired baby signs: arching,
frantic crying, inability to settle despite apparent
exhaustion.

### §8.10 Sources

- AAP / HealthyChildren.org — [Formula feedings amount + schedule](https://www.healthychildren.org/English/ages-stages/baby/formula-feeding/Pages/amount-and-schedule-of-formula-feedings.aspx), [How often and how much](https://www.healthychildren.org/English/ages-stages/baby/feeding-nutrition/Pages/how-often-and-how-much-should-your-baby-eat.aspx)
- Cleveland Clinic — [Wake windows by age](https://health.clevelandclinic.org/wake-windows-by-age)
- Huckleberry — [First year of sleep expectations](https://huckleberrycare.com/blog/first-year-of-sleep-expectations), [4-month-old sleep](https://huckleberrycare.com/blog/4-month-olds-and-sleep), [Dream feeding](https://huckleberrycare.com/blog/dream-feeding-how-to-dream-feed-your-baby)
- Blueberry Pediatrics — [Baby sleep cycles and milestones](https://www.blueberrypediatrics.com/health-tips/the-ultimate-guide-to-baby-sleep-cycles-and-milestones-birth-to-12-months)
- Taking Cara Babies — [The dream feed](https://www.takingcarababies.com/blogs/feeding/the-dream-feed), [Overtired baby](https://www.takingcarababies.com/blogs/sleep-basics/overtired-baby-or-toddler)
- La Leche League GB — [Exclusively expressing breastmilk](https://laleche.org.uk/exclusively-expressing-breastmilk-for-your-baby/)
- Exclusive Pumping — [Sample pumping schedules](https://exclusivepumping.com/sample-pumping-schedules/)
- Nanit — [4-month sleep schedule](https://www.nanit.com/blogs/baby-sleep-schedule/4-month-sleep-schedule-your-complete-guide-to-navigating-the-sleep-regression)
- The Bump — [4-month sleep regression](https://www.thebump.com/a/4-month-sleep-regression)
- KidsHealth / Nemours — [Formula feeding FAQs](https://kidshealth.org/en/parents/formulafeed-often.html)
- My Sweet Sleeper — [Melatonin and circadian rhythm](https://www.mysweetsleeper.com/newborninfantblog/melatoninandyourbaby)
- Little Ones — [Over/under-tiredness](https://www.littleones.co/blogs/our-blog/over-under-tiredness-your-sleep-enemies)
