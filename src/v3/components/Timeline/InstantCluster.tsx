"use client";

import styles from "./InstantCluster.module.css";
import type { Event, OwnersConfig } from "../../schemas";
import { InstantChip } from "./InstantChip";

export type InstantClusterProps = {
  items: Event[];
  topPx: number;
  rightPx: number;
  widthPx: number;
  owners: OwnersConfig;
  colorMode: "type" | "owner";
  onEventTap?: (event: Event) => void;
};

/** Places chips in the right column, centered on their time. */
export function InstantCluster({
  items,
  topPx,
  rightPx,
  widthPx,
  owners,
  colorMode,
  onEventTap,
}: InstantClusterProps) {
  return (
    <div
      data-testid="instant-cluster"
      className={styles.cluster}
      style={{ top: `${topPx}px`, right: `${rightPx}px`, width: `${widthPx}px` }}
    >
      {items.map((event) => (
        <InstantChip
          key={event.id}
          event={event}
          owners={owners}
          colorMode={colorMode}
          {...(onEventTap ? { onClick: () => onEventTap(event) } : {})}
        />
      ))}
    </div>
  );
}
