"use client";

import styles from "./InstantChip.module.css";
import { isRecorded, type Event, type OwnersConfig } from "../../schemas";
import { formatTimeShort } from "../../ui/time";
import { ownerDisplayName } from "../../ui/owners";
import { InstantRow } from "./InstantRow";

export type InstantChipProps = {
  event: Event;
  owners: OwnersConfig;
  colorMode: "type" | "owner";
  onClick?: () => void;
};

export function InstantChip({ event, owners, colorMode, onClick }: InstantChipProps) {
  const row = <InstantRow event={event} owners={owners} colorMode={colorMode} />;
  if (!onClick) {
    return (
      <span data-testid="instant-chip" className={styles.chip}>
        {row}
      </span>
    );
  }
  const ownerName = ownerDisplayName(event.owner, owners);
  const a11y = `${event.label} at ${formatTimeShort(event.startTime)}${ownerName ? ` ${ownerName}` : ""}${isRecorded(event.lifecycle) ? "" : ", planned"}`;
  return (
    <button
      type="button"
      data-testid="instant-chip"
      className={styles.chip}
      onClick={onClick}
      aria-label={a11y}
    >
      {row}
    </button>
  );
}
