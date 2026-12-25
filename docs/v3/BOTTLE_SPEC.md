# Bottle cascade & identity — spec

The single authoritative doc for the bottle subsystem. Supersedes the earlier
`F66_SCOPE.md`, `F66_PLAN.md`, `F66_PR4_PLAN.md`, and the
`f66-cascade-and-state-model-audit` grill doc (all archived under
`docs/_archive/v3/`). Update this doc, not the code, if implementation reveals drift.

Born when the step-back rule fired on a three-bug chain (2026-06-01 → 06-02):

1. **Zombie duplicates** — concurrent auto-promote persisted the same feed under
   divergent `recorded_<eventKey>` ids (fixed by PR #301 / ADR-0007, deterministic
   `recorded_bottle_t<startTime>`).
2. **Nav flicker** — cold-start capped at `bottlesPerDay`, the anchored chain filled
   to the time cap; persisting-on-view flipped the day cold-start→anchored mid-view
   (fixed: cold-start now fills to the cap too, commit `81e2554`).
3. **FAB-add relocates a feed** — logging a bottle at 6:25 made it *absorb* the 4:10
   forecast (the absorption window was one full interval wide). **Fixed in #303** by
   removing absorption entirely: recorded bottles re-cascade forward, never absorb a
   forecast slot.

All three traced to **two mechanisms doing too much** (§2). The collapse is in §3;
how it shipped is §5.

> **Status — SHIPPED (2026-06-02, PR #303).** The whole collapse landed as a single
> PR (not the planned PR-K → PR-B → PR-D split — see §5): no-absorption cascade,
> ephemeral projections (`useAutoPromotePersistence` deleted), day-close forecast
> freeze, chronological owners. #300/#301 were closed superseded; their keepers were
> extracted onto #303. This doc is now the historical record of *why* the subsystem
> looks the way it does, except §4, which is the current behaviour (2026-12-23).
>
> **Sequencing constraint (PROVEN — see §8), why it forced one PR:** the flicker fix
> (`81e2554`) could NOT ship in isolation — on its own it makes the full-day chain
> **re-phase off every recorded/added feed** (logging a bottle reshuffles the day)
> and leaves the time-edit duplicate (C) live. The fixes were coupled (can't remove
> the persist-on-view hook without the full-day cascade; can't ship the cascade
> without removing the hook), so the split plan collapsed into #303.

---

## §1 The model (DOMAIN.md §2, in Jake's words)

Babies eat at **roughly regular intervals**. A **smaller feed → hungry sooner**
(interval-until-next flexes with actual intake, not a fixed grid). There are
**opportunistic extra feeds** — pre-nap top-offs, post-nap extra hunger, overnight
bottles. **Babies don't skip feeds.** **Bottles can't fall inside a nap.** A
bottle's **number is its chronological position** — pure emission of order.

Two consequences the implementation must honor:
- "I added a bottle" can mean **an extra feed** (top-off), *not* "the forecast
  actually happened here." Adding/logging a feed must never delete another feed.
- The day's feeds = **recorded facts** + a **forecast that fills the rest**. The
  forecast is a guess; reality wins and the forecast re-flows around it.

---

## §2 Current mechanisms & where they overflow the model

| Mechanism | Bug | Overflow |
|---|---|---|
| **Persist projections on view** (`useAutoPromotePersistence` writes now-crossed forecasts to Firestore) | zombie, flicker | A *forecast* (derived, should be ephemeral) becomes *stored state* that re-feeds the engine. Only exists because archived days read static docs — i.e. persistence is needed **at day-close**, not on every view. |
| **Absorption window** (`anchorAbsorbs`: a recorded feed within one *full interval* claims a projected slot) | FAB-add "moved" 4:10→6:25 | Conflates "the forecast came true" with "an extra feed happened." A feed 135 min from a slot eats it → a skipped feed, which the model forbids. |
| **Slot eventKey machinery** (`maxRecorded`, `nextFreeSlot`, projected eventKeys = `bottle_{maxRecorded+1}`, frozen recorded keys) | (latent; fed renumber churn) | Post-PR #301 **nothing reads the bottle eventKey number** (owner-by-index → label position, overrides → `bottle_pos_N`, doc id → startTime). It only feeds itself. |
| **`bottlesPerDay`** | flicker (cold-start cap) | Already retired from the engine (commit `81e2554`); a count-clamp that violates predicts-not-prescribes. Field removal pending. |
| **Deterministic `recorded_bottle_t<startTime>` id** (PR #301) | none | Solves multi-client auto-promote convergence. **Only needed because projections are auto-persisted concurrently.** Remove that, and the reason for it goes too (see §7). |

---

## §3 Target collapsed shape

1. **Projections are ephemeral during the active day.** Pure recompute from the
   recorded facts every render; **never persisted**. No write-on-view ⇒ no zombie,
   no flicker, *by construction*. The "zero-edit forecast sticks in history"
   feature is preserved by snapshotting the forecast into recorded docs once, at
   day-close: the only moment history must freeze.
2. **Absorption realizes only the imminent next slot.** A recorded/added feed
   re-flows the forecast **forward** from itself (consumption-adjusted interval) and
   never deletes an earlier or extra feed. An added bottle **inserts**; it is a fact.
3. **Bottle number = chronological position. Pure.** Retire `maxRecorded` /
   `nextFreeSlot` / projected-slot reservation. eventKey stops carrying a number
   for bottles (recorded bottles were targeted to use a uuid like pumps/extras;
   see §7. PR #303 kept `recorded_bottle_t<startTime>`, see §5/§7).
4. **Retire `bottlesPerDay`** from schema/UI/defaults (engine already ignores it).

---

## §4 The past is fixed: what a save does to a bottle

Rewritten 2026-12-23. Until then a save guessed which forecast a feed stood
for (`realizedForecast`, ENGINE_SPEC R5.14, PR #320), and passed forecasts
were worked out again on every render. Both brought deleted bottles back. The
design, the evidence and Jake's decisions are in
[BOTTLE_IDENTITY_SCOPE.md](./BOTTLE_IDENTITY_SCOPE.md).

**The step.** Every save to an open day first stores the forecast bottles that
have passed, at the times they show, and then makes its change. After that no
save can move, bring back or add a bottle in the past. `applyChange`
(`src/v3/lib/fixPast.ts`) is the step, and `saveDay`
(`src/v3/repositories/daySave.ts`) runs it in one transaction. Logging, editing
and deleting an event, the wake time, skips, settings and removing duplicate nap
docs all go through it. `everyWriteTakesTheStep.test.ts` fails when a new write
does not. Closing the day uses the same step and writes the bottle numbers on
screen, so History holds what the screen showed.

**What each action does.**

| Action | Result |
|---|---|
| + (a new bottle) | Adds. It never replaces a passed forecast. Forecasts ahead carry on from it. |
| Edit a passed forecast | That bottle moves to the time and amount typed. |
| Move a forecast to later | It keeps `movedFrom`. The forecast at its old time, and any up to its new time, give way. It stays `recorded`. |
| Delete a bottle | It is gone for the day, and no passed bottle moves or returns. Deleting the latest feed can change the bottles ahead. |
| Correct the wake time | His first bottle is forecast again as one still to come. If a feed was logged since he woke, that is his first. If a later forecast counts already, nothing moves. |

**What is stored.**

| Field | Meaning |
|---|---|
| `Day.pastFixedUntil` | The time of the last save. The chain forecasts nothing at or before it. |
| `Day.nextBottleAt` | The next bottle's own time, before a nap nudged it. |
| `Day.forecastDeletedAt` | The latest forecast time a parent deleted. |
| `Day.saveCount` | Raised by every save, so two phones' saves cannot cross. |
| `Event.passedForecast` | A forecast that passed and nobody has touched. The 10-minute check skips it. |
| `Event.reforecast` | A corrected wake time took this bottle. It counts as gone, and setting the wake time back returns it. |
| `Event.movedFrom` | The time a forecast had before it was moved to later. |

**Two phones.** The transaction reads the Day doc and then the day's events from
the server, never from the phone's own copy. A save that lands in between raises
`saveCount`, so the transaction starts over. A stored passed forecast has the id
`recorded_bottle_t<T>`, where T is its own slot and not the time a nap holds it
to, so both phones edit the same doc. An edit of a bottle the
other phone deleted is refused with "This bottle was deleted". A new nap whose
slot another nap took first gets the next slot, so neither replaces the other.

**No connection.** Adding, or editing a stored bottle, naps, bedtime, skips and
settings are sent later, without the step. Three things are refused with "No
connection, try again": editing a passed forecast that has no doc yet, deleting
any bottle, and the wake time. A forecast that passes while a phone is offline
can still be worked out again when its save arrives.

**Settings** are written whole, from the form. The SDK does not show a
transaction until it hears it back, so `src/v3/repositories/settings.ts` shows
the Settings page what was typed until then. Every other page reads what is
stored, so with no connection it shows there at once too. An edit made during a save starts from the last one.

**The dream feed** is saved as an ordinary bottle with its own id. The label
"Dream Feed" is added at render to the first bottle after bedtime, so it follows
bedtime. An ordinary forecast that passed untouched does not count: bedtime
corrected to 7:05 PM after the 7:10 passed leaves the 10:00 dream feed ahead.

Two rules from before still hold. The 10-minute check compares logged bottles
only. Duplicate `eventKey`s are not merged for bottles, because each phone
computes `bottle_{max+1}` from its own view (ADR-0007).

---

## §5 How it shipped — one PR (#303)

The rebuild was *planned* as a three-step split (PR-K keepers+extras → PR-B
no-persist-on-view → PR-D retire `bottlesPerDay`) re-based on the open #300/#301
stack. In practice the steps were **too coupled to separate**: you can't remove the
persist-on-view hook without the full-day cascade already in place, and you can't
ship the full-day cascade without removing the hook (it would persist the wider
forecast and re-feed the engine). So #300/#301 were **closed superseded** and the
whole collapse landed as **one PR, #303**, built via TDD on `feat/f66-prb-ephemeral-projections`.

What #303 delivered, against the planned steps:

| Planned step | Disposition in #303 |
|---|---|
| PR-K, keepers (flicker `81e2554`, R12.6 chronological owners, R12.10 positional overrides) + FAB-add fix | **Landed.** Keepers extracted; absorption *removed entirely* (stronger than the planned "narrow the window"). |
| PR-B — no persist-on-view; ephemeral projections; day-close snapshot; recorded bottles → uuid | **Landed**, with one deviation: recorded *bottles* kept the deterministic `recorded_bottle_t<startTime>` id (`recordedIdForEvent`/`isRecordedBottleId` retained) rather than moving to uuid. The zombie/flicker root was killed by deleting `useAutoPromotePersistence` (projections never persist on view); the day-close `forecastSnapshotDocs` freeze is the single moment history is written. The uuid migration was judged unnecessary once persist-on-view was gone. |
| PR-D — retire `bottlesPerDay` | **Deferred.** Engine already ignores it (`81e2554`); schema/UI field removal is still pending as a mechanical fast-follow. |

---

## §6 What stays untouched
- Day/Event schema, lifecycle states (projected/recorded/completed), Firestore
  persistence layer. The overgrowth is in the **rules + the persist-on-view hook**,
  not the data model (same finding as the prior bottle simplification).
- Nap/bedtime identity (`recorded_<eventKey>`) — their keys don't renumber.
- Midnight rule, no-eating-during-naps, interval-from-amount, dream-feed.

## §7 Open questions — resolved in #303
- ~~§4: supersede vs. build-on #301.~~ **Superseded #301** (keepers extracted), but
  recorded bottles kept `recorded_bottle_t<startTime>` rather than moving to uuid —
  the no-persist-on-view change alone closed the zombie/dup, so the migration wasn't
  needed. (Revised by §F81 below.)
- ~~Day-close snapshot: which device writes it / what triggers archival.~~ Written by
  the rollover (`rolloverToToday`), in the transaction that archives the day, from the
  day's events as the server holds them. Bottle docs are created only when absent: a
  moved `recorded_bottle_t<T>` keeps its id and must not be overwritten. A dream feed
  that passed is saved too (§4). A day that never opened has no forecast to save.
- **Revised (§F81, then §4): a bottle's id is not its time.** A forecast saved while still
  ahead gets `recorded_bottle_t<T>_<uuid>`, because a moved feed keeps its id and a later one
  could otherwise replace it. A passed forecast is stored as `recorded_bottle_t<T>`, so two
  phones store the same doc. `docIdForSave` (`eventConventions.ts`) picks the id. Two phones
  that save the same forecast while it is ahead store two bottles, and either can be deleted.
- ~~Does any *projected* bottle need to survive a reload mid-day?~~ No. One
  still ahead is recomputed on every render. One that has passed is stored by the
  next save or the day close (§4), never by viewing the day.
- ~~PR A model decision (below).~~ Resolved: a FAB-add is an intentional **extra**
  that inserts and never deletes/relocates a forecast; recorded bottles re-cascade
  the forward forecast but never absorb an earlier slot.

Still pending (fast-follow): retire the `bottlesPerDay` field from schema/UI/defaults
(engine already ignores it).

## §8 Diagnostic findings (verified 2026-06-02, `/diagnose`)

A throwaway harness drove the real `projectDay` + a simulation of the
persist-on-view (auto-promote) cycle on Jake's "Lil Timmy" day (1:00 AM wake).
Sharp pass/fail per scenario:

| Scenario | Result | Root cause |
|---|---|---|
| **A — flicker** (write-cycle idempotency) | ✅ **fixed** by `81e2554` | cold-start count cap vs anchored time cap; now both fill to cap → identical set across navs. Survives the collapse (still correct for the cold-start case). |
| **B — FAB-add @6:25** | ❌ **deletes the 4:10 feed** | `anchorAbsorbs` (window = one full interval): cursor at 4:10 sees the 6:25 anchor 135 min ahead (<180) and suppresses the 4:10 slot; the chain then re-phases from 6:25 → `1:10, 6:25, 9:25, …`. The morning forecast "moves." |
| **C — time-edit duplicate** | ❌ **divergent id** | edited bottle doc id `recorded_bottle_t190` (frozen at the 3:10 original) vs a fresh cold-start projection at the edited 4:10 → `recorded_bottle_t250`. A loading-race persists a 2nd doc. The startTime-id has a correctness hole under edits. |
| **D — zombie** (two clients) | ✅ **fixed** by #301 | divergent `eventKey` (`bottle_1` vs `bottle_2`) → same `recorded_bottle_t70`. Converges. |

**Implications:**
- **Sequencing (Jake's constraint, now proven):** `81e2554` alone converts "numbers
  flicker" into "logging a feed reshuffles the day" (B) and leaves the dup (C). Ship
  it bundled with A, not in isolation.
- **§4 supersede:** C is a correctness hole in #301's startTime-id that only the
  collapse closes (no persist-on-view → uuid → nothing to re-derive). Strengthens
  "supersede #301."

### PR A model decision — what does logging/adding a feed mean?
B is **not a clean bug** — it encodes a domain choice. After a real feed at 6:25
with a prior real feed at 1:10, the 4:10 was only a *forecast*. Per DOMAIN §2 a
long early-morning stretch (1:10→6:25) is normal, so dropping the 4:10 forecast and
re-flowing from 6:25 is arguably **correct**. But the absorption window is a blunt
instrument that would also delete a legitimate *daytime* forecast, and it reads as
"my added bottle moved an existing one."

Decision needed: when a feed is logged/added, the forward forecast should re-flow
from it (DOMAIN: interval flexes with intake) — but should an **earlier** forecast
slot be (a) **dropped** (treat the logged feed as the realized rhythm), or (b)
**kept** (treat the logged feed as an *extra*, e.g. a top-off, and flag the earlier
slot as an unlogged feed)? PR A implements whichever Jake picks; absorption is
narrowed to fire only at/after the cursor reaches the anchor, never suppressing a
full-interval-earlier slot.
