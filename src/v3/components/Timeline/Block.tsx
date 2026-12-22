"use client";

import type { CSSProperties } from "react";
import styles from "./Block.module.css";
import { isRecorded, type Event, type OwnersConfig } from "../../schemas";
import {
  formatHoursMinutes,
  formatRangeShort,
  formatTimeForDisplay,
  formatTimeShort,
} from "../../ui/time";
import { ownerColor, ownerDisplayName } from "../../ui/owners";
import { ownerStyleVar } from "../../ui/ownerStyle";
import { PUTDOWN_KIND_TAG } from "./expandPutdown";
import type { LaneLabel } from "./laneLayout";
import { ownerSlotKey } from "./ownerSlotKey";

// Below this height the extra band can't fit the label plus the time range legibly.
const EXTRA_LABEL_ONLY_THRESHOLD_PX = 56;
// §F53: extra-with-duration renders as a fixed-width band whose LEFT edge sits
// on the column break (cascade blocks' right edge). TimelineV3 sets the right
// offset so the left edge lands on the break; this width must match the
// EXTRA_BAND_WIDTH_PX there (6px gutter + 68px body + 6px gutter).
const EXTRA_BAND_WIDTH_PX = 80;

export type BlockProps = {
  event: Event;
  topPx: number;
  heightPx: number;
  owners: OwnersConfig;
  colorMode: "type" | "owner";
  onClick?: () => void;
  leftPx: number;
  rightPx: number;
  /** Where this block's text goes, from `layoutLane`. Set for awake, sleep and putdown. */
  label?: LaneLabel;
  /**
   * Set when this block is what the baby is doing now: px from the block's top
   * to the now line. The now line carries the running length, so the label drops it.
   */
  elapsedPx?: number;
};

/** Full-length range string for screen readers; timeline shows compact form. */
function formatRangeVerbose(start: number, end: number): string {
  return `${formatTimeForDisplay(start)} to ${formatTimeForDisplay(end)}`;
}

function blockLabel(event: Event, isCurrent: boolean): string {
  if (event.eventKey === PUTDOWN_KIND_TAG) return "Putdown";
  const mins = (event.endTime ?? event.startTime) - event.startTime;
  if (event.type === "wake_window") return `Awake ${formatHoursMinutes(mins)}`;
  if (event.type === "nap" && mins > 0 && !isCurrent) {
    return `${event.label}, ${formatHoursMinutes(mins)}`;
  }
  return event.label;
}

export function Block({
  event,
  topPx,
  heightPx,
  owners,
  colorMode,
  onClick,
  leftPx,
  rightPx,
  label,
  elapsedPx,
}: BlockProps) {
  const interactive = !!onClick;
  const Tag = interactive ? "button" : "div";
  const isPutdown = event.eventKey === PUTDOWN_KIND_TAG;
  const isAwake = event.type === "wake_window";
  // Pump owner conveyed by left-stripe color, not text; sized to max-content and inset from parent.
  const isPump = event.type === "pump";
  // §F53: extra-with-duration is a fixed-width band right-aligned in the instant column.
  const isExtra = event.type === "extra";
  const isCurrent = elapsedPx !== undefined;
  const planned = !isRecorded(event.lifecycle);

  const ownerName = ownerDisplayName(event.owner, owners);
  const slotKey = ownerSlotKey(event.owner);
  const rangeA11y =
    event.endTime !== undefined ? ` ${formatRangeVerbose(event.startTime, event.endTime)}` : "";
  const a11y = `${event.label}${rangeA11y}${ownerName ? ` ${ownerName}` : ""}${planned && !isAwake ? ", planned" : ""}`;

  const extraShortForm = isExtra && heightPx < EXTRA_LABEL_ONLY_THRESHOLD_PX;
  const oneRow = !isPutdown && (isAwake || label?.rows === 1);
  let range = "";
  if (event.endTime !== undefined && !oneRow && !extraShortForm && !isPutdown) {
    range = isCurrent
      ? `since ${formatTimeShort(event.startTime)}`
      : formatRangeShort(event.startTime, event.endTime);
  }
  const hideText = label?.rows === 0 || (isAwake && isCurrent);

  let positionStyle: CSSProperties;
  if (isPump) {
    positionStyle = { right: `${rightPx}px`, width: "max-content" };
  } else if (isExtra) {
    positionStyle = { right: `${rightPx}px`, width: `${EXTRA_BAND_WIDTH_PX}px` };
  } else {
    positionStyle = { left: `${leftPx}px`, right: `${rightPx}px` };
  }

  return (
    <Tag
      data-testid="timeline-block"
      data-type={isPutdown ? "putdown" : event.type}
      data-color-mode={colorMode}
      data-planned={planned || isCurrent}
      data-static={!interactive}
      {...(slotKey ? { "data-owner": slotKey } : {})}
      className={styles.block}
      style={{
        top: `${topPx}px`,
        height: `${heightPx}px`,
        ...positionStyle,
        ...ownerStyleVar(ownerColor(event.owner, owners)),
      }}
      {...(interactive
        ? { type: "button" as const, onClick, "aria-label": a11y }
        : { role: "presentation" as const })}
    >
      {isCurrent && !isAwake && (
        <span className={styles.elapsed} style={{ height: `${elapsedPx}px` }} aria-hidden="true" />
      )}
      {isExtra && (
        <>
          <span className={styles.markerLine} data-edge="top" aria-hidden="true" />
          <span className={styles.markerLine} data-edge="bottom" aria-hidden="true" />
        </>
      )}
      {!hideText && (
        <span
          className={styles.text}
          {...(label ? { style: { marginTop: `${label.top}px` } } : {})}
        >
          <span className={styles.label}>
            {blockLabel(event, isCurrent)}
            {isPutdown && <span className={styles.aside}>{formatTimeShort(event.startTime)}</span>}
            {oneRow && ownerName && <span className={styles.aside}>{ownerName}</span>}
          </span>
          {range && (
            <span className={styles.range}>
              {range}
              {ownerName && !isPump && ` · ${ownerName}`}
            </span>
          )}
        </span>
      )}
    </Tag>
  );
}
