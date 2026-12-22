import styles from "./InstantRow.module.css";
import { isRecorded, type Event, type OwnersConfig } from "../../schemas";
import { formatTimeShort } from "../../ui/time";
import { ownerColor, ownerDisplayName } from "../../ui/owners";
import { ownerStyleVar } from "../../ui/ownerStyle";
import { ownerSlotKey } from "./ownerSlotKey";

export type InstantRowProps = {
  event: Event;
  owners: OwnersConfig;
  colorMode: "type" | "owner";
  /** Cuts a long name short instead of wrapping, so every row is the same height. */
  oneLine?: boolean;
};

function rowLabel(event: Event): string {
  if (event.type === "bedtime") return "Bed";
  if (event.type === "pump") return event.label.startsWith("Pump") ? event.label : "Pump";
  if (event.type === "daycare_dropoff") return "Daycare ↓";
  if (event.type === "daycare_pickup") return "Daycare ↑";
  return event.label;
}

/** One point-in-time event: a dot (filled once logged), its name, its time and the owner's initial. */
export function InstantRow({ event, owners, colorMode, oneLine = false }: InstantRowProps) {
  const ownerName = ownerDisplayName(event.owner, owners);
  const slotKey = ownerSlotKey(event.owner);
  return (
    <span
      data-testid="instant-row"
      data-type={event.type}
      data-color-mode={colorMode}
      data-planned={!isRecorded(event.lifecycle)}
      data-one-line={oneLine}
      {...(slotKey ? { "data-owner": slotKey } : {})}
      className={styles.row}
      style={ownerStyleVar(ownerColor(event.owner, owners))}
    >
      <span className={styles.dot} aria-hidden="true" />
      <span className={styles.text}>
        <span className={styles.label}>{rowLabel(event)}</span>
        <span className={styles.meta}>
          <span className={styles.time}>{formatTimeShort(event.startTime)}</span>
          {ownerName && (
            <span className={styles.owner} title={ownerName}>
              {Array.from(ownerName)[0]?.toUpperCase()}
            </span>
          )}
        </span>
      </span>
    </span>
  );
}
