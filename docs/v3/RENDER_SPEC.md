# V3 Render Spec

Render-only rules for timeline display, the drawer, and the dashboard.
Engine rules (scheduling, lifecycle, cascade) live in
[`ENGINE_SPEC.md`](ENGINE_SPEC.md). Data model (schema, status
transitions, persistence) lives in [`DATA_MODEL.md`](DATA_MODEL.md).

Rule numbering is preserved from the original `REQUIREMENTS.md`
(archived at [`docs/_archive/v3/REQUIREMENTS_v3_legacy.md`](../
_archive/v3/REQUIREMENTS_v3_legacy.md)).

---

## §3 Nap render rules

### R3.11 Naps under 24px tall are clamped UP for tappability

Block height = `max(naturalHeightPx, 24)`. A 1-minute nap renders at
24px so the user can tap to fix it.

- **Why**: an invisible doc is worse than a slightly distorted one.
- **Edge case it prevents**: an accidental Start/End in quick succession
  creating a permanently uneditable doc.

### R3.12 Naps display inline duration, except the one in progress

Block label: `"Nap 2, 1h 20m"`. The nap in progress reads `"Nap 2"` with
`since 12:45p` under it, because its end is a guess and the now line
already carries the running length (R16.10).

### R3.13 Short naps collapse to single-row layout

When block height < 50px, render owner inline with the label, drop the
range row.

- **Why**: the length in the label already conveys duration.
  A separate range row at this height clips visually.

---

## §6 Putdown render rules

### R6.4 Putdown renders as one line of text

`"Putdown 1:45p"`, above the sleep it leads into. It has no box, stripe or
owner name: the sleep right below it says who is on. R6.3 and R6.5 (owner
tint, striped fill) were retired with the box.

### R6.6 Putdown renders ABOVE the parent wake window (z-order)

See R16.12.

---

## §7 Bedtime render rules

### R7.12 Bedtime looks like a nap

Same fill and edge, because both mean "asleep". Its length and its label
tell them apart.

---

## §10 Layout constants

### R10.4 Left-inset constants

`BLOCK_LEFT_INSET` and `BLOCK_RIGHT_INSET` define the standard left/right
padding for block events in the block lane.

### R10.5 Start/end marker lines

Block events render thin horizontal lines at their start and end times to
anchor them visually to the time axis.

---

## §16 Timeline Display

> The look below was simplified in December 2026 so the day reads at a
> glance. `docs/design/timeline-before-after/index.html` shows it beside
> the version it replaced.

### R16.0 Green means asleep

Sleep is the only big filled shape. A wake window is a 5px line down the
left edge of the lane, in its owner's color, with one line of text:
`"Awake 3h"` and the owner's name. The whole stretch is still tappable.

### R16.1 Three lanes: axis (left, hour labels), block lane (center), gutter (right, chips)

Layout constants: AXIS_W=28, GUTTER_W=124, total content max 640px on
desktop.

### R16.2 Vertical scale is `pxPerMin = pxPerHour / 60`

Default `pxPerHour = 120` (= 2 px/min). User-configurable 70–220 in
settings.

### R16.3 Hour ticks render at every whole hour visible in viewport

Format: `"10A"`, `"1P"` (compact, fits AXIS_W).

### R16.4 Default viewport is 7:00 AM – 9:00 PM, with 30 min padding

Events outside this range expand the viewport.

### R16.5 Putdown blocks anchor LEFT, narrower than wake windows

`leftPx = BLOCK_LEFT_INSET; rightPx = BLOCK_RIGHT_INSET +
PUTDOWN_RIGHT_EXTRA (30)` so the parent WW's text on the right stays
visible.

### R16.6 Custom blocks anchor RIGHT (sub-block under the parent WW)

`leftPx = BLOCK_LEFT_INSET + CUSTOM_LEFT_EXTRA (110)`.

### R16.7 Bunched instants list their names under one tap target

Instants too close to tap apart (under about 21 minutes at the default
scale) share one button, centered on the middle of their times. Each gets
a row with its own name and time, so stacking them does not suggest
different times. Past four lines the last reads `"+N more"`. Tapping
opens a sheet with a full-size row per event. A tall cluster claims more
room, so it never runs into the next chip, and long names are cut short.

### R16.8 Wake events that coincide with WW1 start are filtered

If a `type: "wake"` event has the same `startTime` as a `wake_window`
block, drop the wake instant. (Rendering both = visual redundancy.)

### R16.9 Filled is logged, dashed or hollow is planned

Keyed off `lifecycle.state`: `projected` is planned, anything else is
logged, unless it starts after now. An event scheduled for later is stored
as `recorded` and still draws as planned. Planned blocks get a faint fill
and a dashed edge; planned instants get a hollow dot. The sleep in progress
is filled down to the now line.

The engine promotes a planned event to `recorded` when its time passes
(ADR-0006), so filled does not prove that someone tapped. Tomorrow and Day
templates pass `allPlanned`, because nothing there has happened. Between
midnight and the rollover the day on screen is over, so it gets no now line,
and only logged events stay filled.

This replaced fading past events, and the "Dim past events" setting with
it. Hour lines are thin and solid so that dashes only mean planned.

### R16.10 Now indicator: 2px line, time pill, and how long it has been

The status reads `"Awake 20m"` or `"Asleep 35m"`, counted from the start
of the block covering now, and is absent when no block does. A planned nap
counts once its time passes, as on the dashboard (ADR-0006). It sits under
the line, or above it when a putdown, pump, recurring block or sleep
edge is in the way. Updates each minute via `useNowMinutes`.

### R16.11 Color encoding: type fills (default) or owner fills

User-toggleable via `settings.timelineColorMode`. In owner mode, block
fills and instant dots take the owner's color. In both modes an owned
block has a 5px owner stripe on the left edge.

### R16.12 Block z-order

Back to front: `wake_window` and `extra` (1), sleep, `daily_recurring` and
instants (2), putdown (3), `pump` (5). Set in `Block.module.css`; DOM order
from `zOrder()` breaks ties.

### R16.13 Labels never land on each other

`layoutLane` moves a lane label clear of any pump or recurring block over it,
and keeps the now line, its status, the putdown and the next sleep's label
apart. A label that finds no room below a pump stays under it. One that
finds no room beside the now line drops to one row, then hides; only a
short nap gets there, for a few minutes.

### R16.14 Instant layout: dot, label, time, owner initial

The initial sits in a circle of the owner's color. The time and initial
wrap under a long label together.

### R16.15 Chip label rules

- `bottle` → event.label (preserves "Bottle 1"/"Bottle 2" ordinal)
- `pump` → "Pump"
- `bedtime` → "Bed"
- `wake` → "Wake"
- `extra` → event.label

> **Note on dream feed**: there is no `dream_feed` event type. The
> "Dream Feed" label is applied at render time by `applyDreamFeedLabel`
> (see [Dream Feed Render-Only Label](#dream-feed-render-only-label)
> below) to the first projected bottle whose `startTime >
> bedtime.startTime`. That bottle surfaces in the chip as "Dream Feed"
> via its `event.label`; no special chip-label case needed here.

### R16.16 Wake marker

On `/timeline` only, a tab with a sun and `"Woke 6:40a"` sits on top of
the first awake line. Tapping it opens `EditWakeTimeDrawer`, which looks
like the event drawer with one time field. The wake time lives on the Day
and not in an event, so it cannot use the event drawer itself.

### R16.17 The timeline component is shared across 4 surfaces

`/timeline`, `/day-templates`, `/tomorrow`, `/history`. Same component;
different `nowMinutes` and `wake` props.

---

## §17 Drawer & Form Validation

### R17.1 Drawer field visibility per event type

| Type | start | end | amount | owner | label |
|------|-------|-----|--------|-------|-------|
| nap | ✓ | ✓ | | ✓ | |
| wake_window | | | | ✓ | |
| bottle | ✓ | | ✓ | ✓ | |
| pump | ✓ | | | | |
| bedtime | ✓ | | | ✓ | |
| extra | ✓ | ✓ | | ✓ | ✓ |

> **Note**: `dream_feed` is not a drawer-editable event type. Dream feed
> bottles surface as ordinary `bottle` events in the drawer. The
> "Dream Feed" label is render-only (see
> [Dream Feed Render-Only Label](#dream-feed-render-only-label)).

### R17.2 Validation errors render as field-level helper text

`startTime` errors below the start field; `endTime` errors below the
end field. Save button disables while any error is present.

- **Why**: a bottom-of-form error is harder to associate with the
  offending input.

### R17.3 Editing `startTime` auto-fills `endTime` to preserve duration; show a helper hint

When user changes `startTime` on a duration-having event:
- If `form.startTime` and `form.endTime` are both set, preserve the
  duration: `nextEnd = nextStart + (oldEnd - oldStart)`.
- Otherwise default to `nextStart + (settings.defaultNapLengthMinutes for naps; 60 min for extras)`.

A small helper text under the End time field reads (e.g.) "Auto-adjusts
when start time changes — edit to override" so the auto-fill is
discoverable.

- **Why**: saves re-entering both fields when the user is just shifting
  the event in time. Helper text demystifies the magic.

### R17.4 Saving a drawer-edited projected event counts as a recording

`recorded` becomes true. Status becomes `"completed"`. Source becomes
`"manual"`.

### R17.5 Owner-only re-edits don't change `recorded`

If `source.recorded === true` already (a previously-recorded event being
re-edited for owner), `recorded` stays true. If `source.recorded ===
false` and only owner changed, `recorded` stays false (status:
overridden).

### R17.6 Cleared owner field is omitted, not undefined

Drawer's `formToEvent` deletes the `owner` key when the picker is set
to "no owner." `exactOptionalPropertyTypes` requires omission rather
than `undefined` for the field to actually clear.

### R17.7 Drawer error messages use AM/PM display format

Times in error messages are `"1:11 PM – 1:56 PM"`, never raw 24h.

### R17.8 Delete button only shows for `actual`/`manual` source events

Projected events can't be deleted (they're not in Firestore).

### R17.9 Buttons use terse labels; no descriptive sub-labels or subtitles

Drawer / dashboard / FAB buttons render a single short label
("Save", "Cancel", "Delete", "Start Bottle", "Start Nap N"). No
secondary text under buttons explaining what they do. The label IS
the explanation.

- **Why**: V2 occasionally bundled subtext ("Tap to record a bottle
  now") that proved redundant. Users learn the buttons quickly.
- **Edge case it prevents**: stale subtext in non-English contexts or
  drift between subtext and behavior over time.

---

## §18 Dashboard

### R18.1 "Next ordinal" computation = unique `recorded:true` eventKeys + 1

Both for naps and bottles. Counts unique keys (Start+End pair = 1).

### R18.2 Start Bottle Now creates a `recorded:true` actual

Event has `source: "actual", status: "actual", recorded: true`.

### R18.3 Start Nap creates a `recorded:true` actual; End Nap updates it

Start: no `endTime`, `status: "actual"`. End: adds `endTime`, status
becomes `"completed"`. Same `eventKey`.

### R18.4 V3 OPEN: dashboard button labels show ordinal

V2 has buttons "Start Nap Now" / "End Nap"; V3 plan (per
`DASHBOARD_BUTTON_TODO.md`) is "Start Nap N" / "End Nap M". Tracked
separately.

### R18.5 The dashboard suppresses preview cards that overlap NextEventCard

If `NextEventCard` already announces the same category (e.g. bedtime),
the bottom-of-page bedtime preview is hidden.

### R18.6 End-of-day card replaces dashboard after bedtime + no upcoming events

`isEndOfDay = !nextEvent && nowMinutes >= bedtimeThreshold`.

---

## §19 Settings (render-relevant rules only)

### R19.4 Duration inputs use `H:MM` format, persist as minutes

`<DurationInput>` accepts "1:25" or bare "85", emits 85 minutes.
Display always `H:MM`.

- **Why**: 85 min is harder to read than 1:25.

---

## Dream Feed Render-Only Label

**Helper**: `applyDreamFeedLabel(events, settings)` in
`src/v3/ui/dreamFeedLabel.ts`.

Dream feed has zero engine logic. The label is applied at render time:

1. If `settings.dreamFeedEnabled` is `false`, return `events` unchanged.
2. Find the bedtime event in the projection. If none exists, return
   `events` unchanged.
3. Among all `bottle` events whose `startTime > bedtime.startTime`,
   select the one with the smallest `startTime` (earliest-by-startTime).
   An ordinary forecast that passed and nobody edited is not a candidate.
4. Relabel that bottle's `label` to `"Dream Feed"`. All other
   post-bedtime bottles keep their `"Bottle N"` labels.

**Lifecycle-agnostic**: both projected and recorded bottles are
eligible. If the user recorded a real 10 PM bottle, that IS the dream
feed — relabeling applies regardless of lifecycle state.

**No engine logic**: `applyDreamFeedLabel` is called by the render
layer, not by `projectDay`. The engine never emits a `dream_feed` event
type; the `EventType` union does not include it.
