# Component Inventory

> Living map of the V3 component tree. Pre-V3 build-config detail
> (test paths, hook imports, build status) is archived at
> `_archive/v3/COMPONENT_INVENTORY_BUILD_PLAN.md`.

## Routes

| Route | File | Notes |
|---|---|---|
| `/sign-in` | `src/app/sign-in/page.tsx` | Public; Google OAuth via Firebase |
| `/` | `src/app/(authed)/page.tsx` | Dashboard (default after sign-in) |
| `/timeline` | `src/app/(authed)/timeline/page.tsx` | Today's vertical timeline |
| `/tomorrow` | `src/app/(authed)/tomorrow/page.tsx` | Tomorrow Plan editor + preview |
| `/day-templates` | `src/app/(authed)/day-templates/page.tsx` | Weekend / named templates |
| `/history` | `src/app/(signed-in-with-child)/history/page.tsx` | Last 7 days: field tiles + day list |
| `/history/trends/[metric]` | `src/app/(signed-in-with-child)/history/trends/[metric]/page.tsx` | One field over a chosen period |
| `/history/[date]` | `src/app/(authed)/history/[date]/page.tsx` | Read-only archived day |
| `/settings` | `src/app/(authed)/settings/page.tsx` | All settings inline |
| Authed layout | `src/app/(authed)/layout.tsx` | Wraps in `AppShell` |

## App shell — `src/components/shared/`

Framework-agnostic chrome; survived the PR-C1 V2 wipe.

| Component | Purpose |
|---|---|
| `AppShell` | Header + main + BottomTabs frame |
| `Header` | Title, date, sync icon |
| `BottomTabs` | 3 tabs + kebab |
| `KebabMenu` | Overflow menu (night mode, history, day templates, settings, sign out) |
| `FAB` | Floating + button → opens `FABTypePicker` |
| `FABTypePicker` | Event-type picker; uses `BottomSheet` chrome |
| `BottomSheet` | Reusable bottom-sheet primitive |
| `ConfirmDialog` | Destructive-action confirmation |
| `EmptyState` / `LoadingState` | Generic fallback panels |
| `SyncStatusIcon` | Firestore sync indicator |
| `StatusBarSync` | Renders nothing; keeps the phone's status bar the page color in day and night |

## Dashboard — `src/v3/components/Dashboard/`

| Component | Purpose |
|---|---|
| `Scoreboard` | Strip pinned under the header: ounces fed with the bottle count, ounces pumped with the pump count |
| `StateLine` | Awake, napping or asleep for the night, with how long; holds the End nap button |
| `NextEventCard` | The next bottle, nap, bedtime or pump, large, with the one button that opens it in the drawer |
| `ComingUp` | The rest of the day's events after the next one, one row each; a nap or bedtime row shows its putdown time |
| `OwnerPill` | Compact owner display |
| `PreviewCard` | Card scaffold reused across panels |
| `ActionButton` | Base CTA button used by the day actions |
| `StartDayButton` | Dev-only — see §F17 fast-follow for auto-anchor plan |
| `dashboardStats.ts` | Selector helpers (totals, last-X, next-event filtering) |

`EndOfDayCard` was retired in §F32 (PR #173); dashboard always shows
stats now.

## Timeline — `src/v3/components/Timeline/`

| Component | Purpose |
|---|---|
| `TimelineV3` | The vertical timeline; root |
| `Block` | Duration block (naps, bedtime, pump, duration extras) |
| `InstantChip` | Point-in-time chip (bottles, instant extras, daycare) |
| `InstantRow` | Dot, name, time and owner initial; shared by the two below |
| `InstantCluster` | Positions a single chip on its time |
| `CollapsedInstantCluster` | Bunched events, listed by name in one button |
| `NowBar` | Current-time line, with how long the baby has been awake or asleep |
| `laneLayout.ts` | Keeps the lane's labels off each other |
| `groupInstants.ts` | Chip-clustering logic |
| `expandPutdown.ts` | Putdown render-expansion pass |
| `ownerSlotKey.ts` | Owner-slot key helper |

## Tomorrow — `src/v3/components/Tomorrow/`

| Component | Purpose |
|---|---|
| `TomorrowForm` | Wake time + template + extras editor |
| `UnconfirmedChangesNotice` | Says a confirmed plan has changes that will not apply; confirm or discard |
| `TomorrowPreview` | Projected-day preview using the same engine |
| `PromoteTomorrowButton` | Promote plan → today (or auto-fires next morning if setting on) |

## Day templates — `src/v3/components/DayTemplates/`

| Component | Purpose |
|---|---|
| `TemplateOwnerPicker` | Per-event owner picker; owns its chrome (§F13 PR #175) |
| `setOwnerInTemplate.ts` / `templateSlot.ts` | Template helpers |

## History — `src/v3/components/History/`

| Component | Purpose |
|---|---|
| `HistoryList` | Last 7 archived days |
| `HistoryDayCard` | Single archived-day summary row |
| `MetricTile` | One field's 7-day average + sparkline, links to its trend |
| `Sparkline` | Tiny bar or line mark for a tile |
| `PeriodPicker` | 7D / 14D / 30D / 90D / All radio group |
| `TrendChart` | SVG bar or line chart with average line and tap-to-read |
| `NapTimingChart` | Date by time-of-day heat chart of recorded naps (Nap time trend only) |
| `MetricTrendView` | Trend page body: hero, chart, stats, by-day/by-week table |
| `ArchivedDayView` | Read-only archived timeline |

## Settings — `src/v3/components/Settings/`

The Settings page is mostly inline in `src/app/(authed)/settings/page.tsx`
(row helpers — `Section`, `TimeRow`, `NumberRow`, `WakeWindowsRow`,
`PumpTimesRow`, `OwnerSlotRow`, `ColorModeRow`, `CheckboxRow`).
The one extracted component:

| Component | Purpose |
|---|---|
| `OwnersConfigEditor` | Owners block with names + colors + add-other |

## Shared V3 — `src/v3/components/shared/`

| Component | Purpose |
|---|---|
| `EditWakeTimeDrawer` | Edits when the baby woke; opened from the wake marker on the timeline |
| `EventEditDrawerV3` | Edit drawer for all event types |
| `OwnerPickerV3` | Owner picker for the drawer |
| `SettingsAccount` | Account row (current user + sign-out) |
| `createEventTemplate.ts` / `formToEvent.ts` | Event conversion helpers |

## Auth — `src/lib/auth/`

| Component | Purpose |
|---|---|
| `AuthProvider` | Firebase Auth context |
| `SignIn` | Google sign-in screen |

## Tokens & styles

| File | Purpose |
|---|---|
| `src/styles/tokens.css` | All design tokens (palette, spacing, owner colors, type) |
| Per-component `*.module.css` | Co-located CSS Modules — no runtime CSS-in-JS |

## Engine + data (referenced by components, not components themselves)

| Layer | Path |
|---|---|
| Engine | `src/v3/engine/` (rules in `engine/rules/`) |
| Rendering | `src/v3/ui/renderProjection.ts` |
| Schemas | `src/v3/schemas.ts` |
| Repositories | `src/v3/repositories/` |
| Hooks | `src/v3/hooks/` |
