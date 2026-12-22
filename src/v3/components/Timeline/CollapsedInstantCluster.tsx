"use client";

import styles from "./CollapsedInstantCluster.module.css";
import type { Event, OwnersConfig, TimeMin } from "../../schemas";
import { formatTimeShort } from "../../ui/time";
import { MAX_CLUSTER_ROWS } from "./groupInstants";
import { InstantRow } from "./InstantRow";

export type CollapsedInstantClusterProps = {
  /** The events that collapsed into this cluster (>= 2). */
  items: Event[];
  startMinutes: TimeMin;
  endMinutes: TimeMin;
  topPx: number;
  rightPx: number;
  widthPx: number;
  owners: OwnersConfig;
  colorMode: "type" | "owner";
  onTap: () => void;
};

/**
 * Instants too close together to tap apart: every name shows, and the whole
 * group is one button that opens a sheet with a full-size row per event.
 */
export function CollapsedInstantCluster({
  items,
  startMinutes,
  endMinutes,
  topPx,
  rightPx,
  widthPx,
  owners,
  colorMode,
  onTap,
}: CollapsedInstantClusterProps) {
  const when =
    startMinutes === endMinutes
      ? `at ${formatTimeShort(startMinutes)}`
      : `from ${formatTimeShort(startMinutes)} to ${formatTimeShort(endMinutes)}`;
  const names = items.map((e) => e.label).join(", ");
  const shown = items.length > MAX_CLUSTER_ROWS ? items.slice(0, MAX_CLUSTER_ROWS - 1) : items;

  return (
    <button
      type="button"
      data-testid="collapsed-instant-cluster"
      className={styles.cluster}
      style={{ top: `${topPx}px`, right: `${rightPx}px`, width: `${widthPx}px` }}
      onClick={onTap}
      aria-label={`${items.length} events ${when}: ${names}. Tap to view`}
    >
      {shown.map((event) => (
        <InstantRow key={event.id} event={event} owners={owners} colorMode={colorMode} oneLine />
      ))}
      {shown.length < items.length && (
        <span className={styles.more}>+{items.length - shown.length} more</span>
      )}
    </button>
  );
}
