"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Event, OwnersConfig, TimeMin } from "../../schemas";
import { Block } from "./Block";
import { InstantCluster } from "./InstantCluster";
import { CollapsedInstantCluster } from "./CollapsedInstantCluster";
import { GroupedEventsSheet } from "./GroupedEventsSheet";
import { NowBar } from "./NowBar";
import { PUTDOWN_KIND_TAG } from "./expandPutdown";
import { groupInstants, mergeNearbyGroups, type InstantGroup } from "./groupInstants";
import { annotationTime } from "../../lib/annotationTime";
import { laneStatus, layoutLane, MIN_BLOCK_PX } from "./laneLayout";
import { formatHoursMinutes, formatTimeShort } from "../../ui/time";
import styles from "./TimelineV2.module.css";

export type TimelineV3Props = {
  /**
   * Events ready for render. Callers must apply `renderProjection`
   * (dream-feed label + putdown expansion) before passing in projected
   * events. Archived/recorded events pass through unchanged.
   */
  events: Event[];
  owners: OwnersConfig;
  /** Optional: render the now-bar. Omit on non-today screens. */
  nowMinutes?: TimeMin;
  onEventTap?: (event: Event) => void;
  scrollToNowOnMount?: boolean;
  pxPerHour?: number;
  /** Marks when the baby woke, above the first awake stretch. Tapping it calls `onEdit`. */
  wake?: { time: TimeMin; onEdit: () => void };
  /**
   * Draws every event as planned. For days that have not happened: the engine
   * promotes events by the clock it is given, which means nothing there.
   */
  allPlanned?: boolean;
  colorMode?: "type" | "owner";
  /**
   * Minutes of empty space added before the earliest event and after the
   * latest. Defaults to 30. Pages that always start at a known boundary
   * (e.g. Tomorrow preview always begins at the planned wake time) can
   * pass 0 to drop the gap.
   */
  viewportPaddingMin?: number;
  /**
   * Controls the viewport BOTTOM. When true (preview surfaces — Tomorrow,
   * History detail) the bottom hugs the latest event. When false (canonical
   * /timeline) it extends to at least 9 PM so the rest of the day stays in
   * view. The TOP always opens at the earliest event regardless. Defaults to false.
   */
  clampToEvents?: boolean;
};

// Width of the left time-axis (hour labels) in px.
const AXIS_W = 28;
// Width of the right gutter reserved for the instant chip column, in px.
const GUTTER_W = 124;
// Left edge of a full-width block, in px from the timeline's left edge.
const BLOCK_LEFT_INSET = AXIS_W + 8;
// Right edge of a full-width block, in px from the timeline's right edge (the "column break").
const BLOCK_RIGHT_INSET = GUTTER_W + 24;
// Right edge of a putdown block, in px from the right (stops short of the chip column).
const PUTDOWN_RIGHT_INSET = BLOCK_RIGHT_INSET + 26;
// Extra left indent for left custom-column blocks (pump, recurring), in px.
const CUSTOM_LEFT_EXTRA = 110;
// Width of the instant chip column, in px. It ends at the timeline's right edge.
const INSTANT_COLUMN_W = 144;
// Left edge of the text in the block lane, in px: past the 5px stripe and its padding.
const LANE_TEXT_LEFT = BLOCK_LEFT_INSET + 12;
// Height of the wake marker, in px; the viewport opens at least this far above it.
const WAKE_MARKER_H = 44;
// Width of the extra-duration band, in px (must match EXTRA_BAND_WIDTH_PX in Block.tsx).
const EXTRA_BAND_WIDTH_PX = 80;
// Empty minutes padded before the first and after the last event.
const VIEWPORT_PADDING_MIN = 30;
// Default viewport bottom (minutes since midnight) for the canonical timeline.
const DEFAULT_VIEWPORT_END = 21 * 60;
// Hard bottom of the viewport (minutes) — caps overnight blocks at midnight.
const DEFAULT_VIEWPORT_END_CAP = 24 * 60;
// Px of padding left above "now" when auto-scrolling the timeline into view.
const SCROLL_TOP_PADDING_PX = 80;
// Default vertical scale of the timeline, in px per hour.
const DEFAULT_PX_PER_HOUR = 120;
// Approx wrapped-chip height (px) used to detect vertically-colliding chips.
const COLLAPSE_CHIP_HEIGHT_PX = 38;
// Min vertical gap (px) between chips before they're collapsed into a cluster.
const COLLAPSE_VERTICAL_GAP_PX = 4;
// Height (px) each further row adds to a cluster, gap included. Rows in a cluster never wrap.
const CLUSTER_ROW_PX = 22;

function findScrollParent(el: HTMLElement): HTMLElement | Window {
  let node: HTMLElement | null = el.parentElement;
  while (node) {
    const style = window.getComputedStyle(node);
    if (/(auto|scroll)/.test(`${style.overflowY} ${style.overflow}`)) return node;
    node = node.parentElement;
  }
  return window;
}

function formatHourLabel(hour24: number): string {
  const h = ((hour24 % 24) + 24) % 24;
  const period = h < 12 ? "A" : "P";
  const display = h % 12 === 0 ? 12 : h % 12;
  return `${display}${period}`;
}

function blockGeometry(event: Event): { leftPx: number; rightPx: number } {
  if (event.eventKey === PUTDOWN_KIND_TAG) {
    return { leftPx: BLOCK_LEFT_INSET, rightPx: PUTDOWN_RIGHT_INSET };
  }
  // §F53: extra-with-duration flips to the right INSTANT column as a
  // fixed-width band, right-aligned under the chips (Block sizes the width).
  // It layers with chips by time via CSS z-index: future chips on top, past
  // chips behind. Pump + recurring stay in the left custom column, coexisting
  // with naps/bedtime.
  if (event.type === "extra") {
    return { leftPx: BLOCK_LEFT_INSET, rightPx: BLOCK_RIGHT_INSET - EXTRA_BAND_WIDTH_PX };
  }
  if (event.type === "pump" || event.type === "daily_recurring") {
    return { leftPx: BLOCK_LEFT_INSET + CUSTOM_LEFT_EXTRA, rightPx: BLOCK_RIGHT_INSET };
  }
  return { leftPx: BLOCK_LEFT_INSET, rightPx: BLOCK_RIGHT_INSET };
}

/**
 * DOM paint order — the tiebreaker when two blocks share a CSS z-index
 * (Block.module.css). recurring shares the sleep tier (z:2) with naps, so it
 * must sort AFTER naps here to win the tie and paint on top of them (§F53).
 */
function zOrder(e: Event): number {
  if (e.type === "extra" || e.type === "daily_recurring") return 4;
  if (e.eventKey === PUTDOWN_KIND_TAG) return 3;
  if (e.type === "nap" || e.type === "bedtime") return 2;
  return 1;
}

/**
 * Stored as recorded or completed, but not here yet. The clock restarts at 0 at midnight,
 * while the day before can still be showing, so the time it was entered has to agree.
 */
function isScheduledForLater(e: Event, now: TimeMin): boolean {
  return e.startTime > now && annotationTime(e) < e.startTime;
}

export function TimelineV3({
  events: sourceEvents,
  owners,
  nowMinutes,
  onEventTap: onSourceTap,
  scrollToNowOnMount = false,
  pxPerHour = DEFAULT_PX_PER_HOUR,
  colorMode = "type",
  viewportPaddingMin = VIEWPORT_PADDING_MIN,
  clampToEvents = false,
  wake,
  allPlanned = false,
}: TimelineV3Props) {
  const events = useMemo<Event[]>(
    () =>
      sourceEvents.map((e) =>
        allPlanned || (nowMinutes !== undefined && isScheduledForLater(e, nowMinutes))
          ? { ...e, lifecycle: { state: "projected" } }
          : e,
      ),
    [sourceEvents, allPlanned, nowMinutes],
  );
  // The planned look is only for drawing, so a tap hands back the event as it came in.
  const onEventTap =
    onSourceTap &&
    ((event: Event) => onSourceTap(sourceEvents.find((e) => e.id === event.id) ?? event));

  const rootRef = useRef<HTMLDivElement>(null);
  const hasScrolledRef = useRef(false);

  const pxPerMin = pxPerHour / 60;
  const wakeTime = wake?.time;

  const { blocks, groups, originMinutes, heightPx } = useMemo(() => {
    if (events.length === 0) {
      return {
        blocks: [] as Event[],
        groups: [] as ReturnType<typeof groupInstants>,
        originMinutes: 0,
        heightPx: 0,
      };
    }

    const starts = events.map((e) => e.startTime);
    const ends = events.map((e) => e.endTime ?? e.startTime);
    // Top always opens at the earliest event (no 5 AM floor). Bottom extends to at
    // least 9 PM on the canonical timeline; clampToEvents previews hug the events. Both cap at midnight.
    const minMin = Math.min(...starts);
    const maxRaw = clampToEvents ? Math.max(...ends) : Math.max(...ends, DEFAULT_VIEWPORT_END);
    const maxMin = Math.min(maxRaw, DEFAULT_VIEWPORT_END_CAP);
    const wakeRoom = wakeTime === undefined ? minMin : wakeTime - WAKE_MARKER_H / pxPerMin;
    const origin = Math.max(0, Math.min(minMin - viewportPaddingMin, wakeRoom));
    const height = (maxMin + viewportPaddingMin - origin) * pxPerMin;

    const rawGroups = groupInstants(events);
    const collisionMinutes = (COLLAPSE_CHIP_HEIGHT_PX + COLLAPSE_VERTICAL_GAP_PX) / pxPerMin;
    const mergedGroups = mergeNearbyGroups(rawGroups, collisionMinutes, CLUSTER_ROW_PX / pxPerMin);
    return {
      blocks: events.filter((e) => e.kind === "block"),
      groups: mergedGroups,
      originMinutes: origin,
      heightPx: height,
    };
  }, [events, pxPerMin, viewportPaddingMin, clampToEvents, wakeTime]);

  // Populated when user taps a collapsed cluster.
  const [groupedSheet, setGroupedSheet] = useState<InstantGroup | null>(null);

  useEffect(() => {
    if (hasScrolledRef.current) return;
    if (!scrollToNowOnMount || nowMinutes === undefined || events.length === 0) return;
    const root = rootRef.current;
    if (!root) return;
    // AppShell's <main> is the scroll container; walk up to find it, fall back to window.
    const scrollParent = findScrollParent(root);
    const targetTopWithinList = (nowMinutes - originMinutes) * pxPerMin;
    if (scrollParent instanceof HTMLElement) {
      const rootTopInParent =
        root.getBoundingClientRect().top -
        scrollParent.getBoundingClientRect().top +
        scrollParent.scrollTop;
      const scrollTo = Math.max(0, rootTopInParent + targetTopWithinList - SCROLL_TOP_PADDING_PX);
      scrollParent.scrollTo({ top: scrollTo, behavior: "auto" });
    } else {
      const rootTopOnPage = root.getBoundingClientRect().top + window.scrollY;
      const scrollTo = Math.max(0, rootTopOnPage + targetTopWithinList - SCROLL_TOP_PADDING_PX);
      window.scrollTo({ top: scrollTo, behavior: "auto" });
    }
    hasScrolledRef.current = true;
  }, [scrollToNowOnMount, nowMinutes, events.length, originMinutes, pxPerMin]);

  if (events.length === 0) {
    return (
      <div className={styles.outer}>
        <div className={styles.empty} role="status">
          Nothing scheduled yet.
        </div>
      </div>
    );
  }

  const yOf = (mins: TimeMin) => (mins - originMinutes) * pxPerMin;
  const status = nowMinutes === undefined ? null : laneStatus(events, nowMinutes);
  const markerTop = wake && Math.max(0, yOf(wake.time) - WAKE_MARKER_H);
  const lane = layoutLane(
    events,
    yOf,
    status ? nowMinutes : undefined,
    markerTop === undefined ? undefined : { top: markerTop, bottom: markerTop + WAKE_MARKER_H },
  );

  const endMinutes = originMinutes + heightPx / pxPerMin;
  const firstHour = Math.ceil(originMinutes / 60);
  const lastHour = Math.floor(endMinutes / 60);
  const hourTicks: { hour: number; topPx: number }[] = [];
  for (let h = firstHour; h <= lastHour; h++) {
    hourTicks.push({ hour: h, topPx: (h * 60 - originMinutes) * pxPerMin });
  }

  return (
    <div ref={rootRef} className={styles.outer}>
      <div
        data-testid="timeline-inner"
        className={styles.inner}
        style={{ height: `${heightPx}px` }}
      >
        {hourTicks.map((t) => (
          <span
            key={`tick-${t.hour}`}
            className={styles.hourTick}
            style={{ left: `${AXIS_W}px`, right: 0, top: `${t.topPx}px` }}
            aria-hidden="true"
          />
        ))}
        {hourTicks.map((t) => (
          <span
            key={`label-${t.hour}`}
            className={styles.hourLabel}
            style={{ width: `${AXIS_W}px`, top: `${t.topPx - 7}px` }}
          >
            {formatHourLabel(t.hour)}
          </span>
        ))}

        {blocks
          .slice()
          .sort((a, b) => zOrder(a) - zOrder(b))
          .map((event) => {
            const { leftPx, rightPx } = blockGeometry(event);
            const top = yOf(event.startTime);
            const end = event.endTime ?? event.startTime;
            // Putdowns are not tappable; parent event is what gets edited.
            const isPutdown = event.eventKey === PUTDOWN_KIND_TAG;
            // Tappable blocks: 24px thumb floor. Putdown: 20px legibility floor (single-row label).
            // Clamp bottom edge to viewport — overnight blocks otherwise bleed past midnight axis.
            const clampedEnd = Math.min(end, endMinutes);
            const naturalH = (clampedEnd - event.startTime) * pxPerMin;
            const minH = isPutdown ? 20 : MIN_BLOCK_PX;
            const heightPxBlock = Math.max(minH, naturalH);
            const label = lane.labels.get(event.id);
            const elapsedPx =
              nowMinutes !== undefined && event.id === status?.eventId
                ? yOf(nowMinutes) - top
                : undefined;
            const tap = onEventTap && !isPutdown ? () => onEventTap(event) : undefined;
            return (
              <Block
                key={event.id}
                event={event}
                topPx={top}
                heightPx={heightPxBlock}
                leftPx={leftPx}
                rightPx={rightPx}
                owners={owners}
                colorMode={colorMode}
                {...(label ? { label } : {})}
                {...(elapsedPx !== undefined ? { elapsedPx } : {})}
                {...(tap ? { onClick: tap } : {})}
              />
            );
          })}

        {groups.map((g) => {
          const topPx = yOf((g.startMinutes + g.endMinutes) / 2);
          // 2+ events share one tap target that opens the listing sheet.
          if (g.items.length >= 2) {
            return (
              <CollapsedInstantCluster
                key={g.key}
                items={g.items}
                startMinutes={g.startMinutes}
                endMinutes={g.endMinutes}
                topPx={topPx}
                rightPx={0}
                widthPx={INSTANT_COLUMN_W}
                owners={owners}
                colorMode={colorMode}
                onTap={() => setGroupedSheet(g)}
              />
            );
          }
          return (
            <InstantCluster
              key={g.key}
              items={g.items}
              topPx={topPx} /* self-centers via translateY(-50%) */
              rightPx={0}
              widthPx={INSTANT_COLUMN_W}
              owners={owners}
              colorMode={colorMode}
              {...(onEventTap ? { onEventTap } : {})}
            />
          );
        })}

        {nowMinutes !== undefined && (
          <NowBar
            topPx={yOf(nowMinutes)}
            axisWidthPx={AXIS_W}
            nowMinutes={nowMinutes}
            {...(status && lane.statusTop !== undefined
              ? {
                  status: {
                    text: `${status.asleep ? "Asleep" : "Awake"} ${formatHoursMinutes(status.minutes)}`,
                    topPx: lane.statusTop,
                    leftPx: LANE_TEXT_LEFT,
                  },
                }
              : {})}
          />
        )}

        {wake && (
          <button
            type="button"
            className={styles.wake}
            style={{
              left: `${BLOCK_LEFT_INSET}px`,
              top: `${markerTop}px`,
              height: `${WAKE_MARKER_H}px`,
            }}
            onClick={wake.onEdit}
            aria-label={`Woke ${formatTimeShort(wake.time)}, edit`}
          >
            <span className={styles.wakePill}>
              <svg className={styles.wakeSun} viewBox="0 0 16 16" aria-hidden="true">
                <circle cx="8" cy="8" r="3.25" fill="currentColor" />
                <path
                  d="M8 .8v2M8 13.2v2M.8 8h2M13.2 8h2M2.9 2.9l1.4 1.4M11.7 11.7l1.4 1.4M2.9 13.1l1.4-1.4M11.7 4.3l1.4-1.4"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
              </svg>
              Woke {formatTimeShort(wake.time)}
            </span>
          </button>
        )}
      </div>
      <GroupedEventsSheet
        open={groupedSheet !== null}
        items={groupedSheet?.items ?? []}
        startMinutes={groupedSheet?.startMinutes ?? 0}
        endMinutes={groupedSheet?.endMinutes ?? 0}
        owners={owners}
        onCancel={() => setGroupedSheet(null)}
        onTapEvent={(event) => {
          setGroupedSheet(null);
          onEventTap?.(event);
        }}
      />
    </div>
  );
}
