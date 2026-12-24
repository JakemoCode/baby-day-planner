/** One save to a day, and what it leaves on the day. */

import type { Day, Event, OwnershipTemplate, Settings, TimeMin } from "../schemas";

export type DayState = {
  day: Day;
  stored: Event[];
  settings: Settings;
  template?: OwnershipTemplate;
};

export type DayChange =
  /** `source` is the event the drawer was opened on. Absent for a new event. */
  | { kind: "save"; event: Event; source?: Event }
  | { kind: "delete"; ids: string[] }
  | { kind: "wake"; wakeTime: TimeMin }
  | { kind: "skip"; field: "suppressedNapKeys" | "suppressedRecurringIds"; value: string }
  | { kind: "skip"; field: "suppressedDaycareDay" | "suppressedDreamFeed" }
  | { kind: "settings"; settings: Settings };

export function applyChange(state: DayState, change: DayChange, _now: TimeMin): DayState {
  switch (change.kind) {
    case "save": {
      const rest = state.stored.filter((e) => e.id !== change.event.id);
      return { ...state, stored: [...rest, change.event] };
    }
    case "delete":
      return { ...state, stored: state.stored.filter((e) => !change.ids.includes(e.id)) };
    case "wake":
      return { ...state, day: { ...state.day, wakeTime: change.wakeTime } };
    case "skip":
      return state;
    case "settings":
      return { ...state, settings: change.settings };
  }
}

export function closeDay(state: DayState): DayState {
  return state;
}
