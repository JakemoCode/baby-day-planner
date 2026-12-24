"use client";

import { Fragment, useId, useState, type ReactNode } from "react";
import styles from "./EventEditDrawer.module.css";

const OZ_STEP = 0.25;
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import type { Event, EventType, OwnerRef, OwnersConfig, TimeMin } from "../../schemas";
import { isRecorded, NO_OWNER } from "../../schemas";
import {
  isFutureProjected,
  isNextProjectedOfType,
  isActiveNap,
  isFocusNap,
  isFocusBedtime,
  isNearestBottle,
  recordedLifecycle,
} from "../../lifecycle";
import { isRenderSynthetic } from "../../lib/syntheticEvents";
import {
  fixedDocId,
  isDreamFeed,
  isEngineEmittedId,
  isSkippableNap,
  recordedIdFor,
} from "../../lib/eventConventions";
import { useEscapeKey } from "../../ui/useEscapeKey";
import { formatHM24, formatTimeForDisplay, nextDayAt, parseHM24 } from "../../ui/time";
import { SaveRefusedError } from "../../lib/saveRefusal";
import { OwnerPickerV3 } from "./OwnerPickerV3";
import { formToEvent, type FormState } from "./formToEvent";
import { drawerDestructiveAction, type DrawerDestructiveAction } from "./drawerDeletePolicy";
import { DRAWER_FIELD_SCHEMA, type DrawerField } from "./drawerFieldSchema";

export type EventEditDrawerV3Mode = "edit" | "create";

export type EventEditDrawerV3Props = {
  open: boolean;
  mode: EventEditDrawerV3Mode;
  event: Event | null;
  owners: OwnersConfig;
  /** Current time as TimeMin; stamps lifecycle.committedAt / annotatedAt at save. */
  nowMinutes: TimeMin;
  /**
   * Settings.bedtimeThreshold — drives the "Change to bedtime?" prompt
   * when a nap edit moves startTime from below to at/after threshold.
   * Per spec PR #146 R2 (physiology cascade).
   */
  bedtimeThreshold: TimeMin;
  /**
   * Settings.defaultWakeTime — used to compute the bedtime block's
   * endTime when a nap is converted to bedtime via the past-threshold
   * prompt. Per DOMAIN.md §3, bedtime extends to the next morning's
   * wake (defaultWakeTime + 24h), NOT the source nap's endTime.
   */
  defaultWakeTime: TimeMin;
  /**
   * Today's actual wakeTime (from `Day.wakeTime`),
   * used to validate that an edited startTime isn't accidentally
   * AM/PM-confused below the day's wake (e.g. user types 12:30 meaning
   * 12:30pm but the picker reads it as 0:30am, which silently wrecks
   * the cascade by anchoring a pre-wake nap).
   *
   * Optional for backwards compatibility with the few call sites
   * (Tomorrow page) that don't have a live wakeTime.
   */
  dayWakeTime?: TimeMin;
  /**
   * Settings.napDurationMin — the "Min nap duration" soft floor. Drives the End-now
   * short-nap confirm: ending a nap shorter than this prompts before filling the field.
   * Optional; call sites without baby-event editing (e.g. /tomorrow) may omit it,
   * which disables the guard (End now fills directly).
   */
  napDurationMin?: TimeMin;
  onSave: (event: Event) => void | Promise<void>;
  onCancel: () => void;
  onDelete?: (event: Event) => void | Promise<void>;
  /**
   * Other events on the same day, used for overlap validation. Excludes
   * the event being edited (see isSelf). Only RECORDED neighbours flag
   * an overlap — projected ones get freely recalculated by the engine.
   */
  existingEvents?: Event[];
};

type FormErrors = { startTime?: string; endTime?: string };

// Instant events have no duration, so proximity guards against duplicate logging.
const BOTTLE_MIN_GAP_MIN = 10;
const MINUTES_PER_DAY = 24 * 60;

// Clock-face distance in minutes: handles the midnight wrap (11:58 PM vs 12:01 AM
// is 3 min apart, not ~1437) and cross-day TimeMin operands (mod 1440).
function clockGapMin(a: TimeMin, b: TimeMin): number {
  const raw = Math.abs(a - b) % MINUTES_PER_DAY;
  return Math.min(raw, MINUTES_PER_DAY - raw);
}

/** The event being edited. Saving a projected event re-ids it, and the optimistic projection
 * shows that copy under `savedId` before the drawer closes. A forecast bottle has none: a feed
 * the other phone saved from the same slot is a neighbour, or the save would log it twice. */
type EditingIdentity = Pick<Event, "id" | "eventKey"> & { savedId: string | undefined };

const isSelf = (e: Event, editing: EditingIdentity | undefined): boolean => {
  if (editing === undefined) return false;
  if (e.id === editing.id) return true;
  return e.id === editing.savedId && e.eventKey === editing.eventKey;
};

function findIntervalOverlap(
  type: EventType,
  startTime: TimeMin,
  endTime: TimeMin,
  editing: EditingIdentity | undefined,
  existingEvents: Event[],
): Event | undefined {
  return existingEvents.find((e) => {
    if (isSelf(e, editing)) return false;
    if (e.type !== type) return false;
    // Putdown synthetics share type "nap" for geometry but aren't real naps; skip.
    if (isRenderSynthetic(e)) return false;
    if (e.endTime === undefined) return false;
    if (!isRecorded(e.lifecycle)) return false;
    return e.startTime < endTime && startTime < e.endTime;
  });
}

function validateForm(
  type: EventType,
  startTime: TimeMin | undefined,
  endTime: TimeMin | undefined,
  editing: EditingIdentity | undefined,
  existingEvents: Event[] | undefined,
  dayWakeTime: TimeMin | undefined,
): FormErrors {
  const errors: FormErrors = {};
  // Pre-wake guard: an AM/PM picker mistake (12:30pm stored as 0:30am)
  // anchors a nap before wakeTime and silently wrecks the cascade. Naps
  // only — a baby asleep overnight is the overnight sleep, not a nap.
  // Bottles are exempt: per DOMAIN.md, overnight feeds are normal, do
  // NOT anchor the cascade (the engine filters anchors to
  // startTime >= wakeTime), and a pre-wake bottle time is
  // indistinguishable from a real 4am feed.
  const isCascadeAnchoring = type === "nap";
  if (
    isCascadeAnchoring &&
    dayWakeTime !== undefined &&
    startTime !== undefined &&
    startTime < dayWakeTime
  ) {
    const wakeStr = formatTimeForDisplay(dayWakeTime);
    errors.startTime = `Before today's wake time (${wakeStr}).`;
  }
  if (!errors.endTime && endTime !== undefined && startTime !== undefined && endTime <= startTime) {
    errors.endTime = "Must be after start time.";
  }
  // Same-type interval overlap for duration blocks (nap, pump).
  if (
    !errors.endTime &&
    (type === "nap" || type === "pump") &&
    endTime !== undefined &&
    startTime !== undefined &&
    existingEvents
  ) {
    const overlap = findIntervalOverlap(type, startTime, endTime, editing, existingEvents);
    if (overlap && overlap.endTime !== undefined) {
      const startStr = formatTimeForDisplay(overlap.startTime);
      const endStr = formatTimeForDisplay(overlap.endTime);
      errors.endTime = `Overlaps ${overlap.label} (${startStr} – ${endStr}).`;
    }
  }
  // Bottles are instant: flag another bottle logged within 10 min. A forecast that has passed is
  // not a logged feed, so a + beside one adds.
  if (!errors.startTime && type === "bottle" && startTime !== undefined && existingEvents) {
    const tooClose = existingEvents.find((e) => {
      if (isSelf(e, editing)) return false;
      if (e.type !== "bottle") return false;
      if (isRenderSynthetic(e)) return false;
      if (isEngineEmittedId(e.id) || e.passedForecast) return false;
      if (!isRecorded(e.lifecycle)) return false;
      return clockGapMin(e.startTime, startTime) < BOTTLE_MIN_GAP_MIN;
    });
    if (tooClose) {
      errors.startTime = `Within ${BOTTLE_MIN_GAP_MIN} min of ${tooClose.label} (${formatTimeForDisplay(tooClose.startTime)}).`;
    }
  }
  return errors;
}

const hasErrors = (e: FormErrors) => !!(e.startTime || e.endTime);

const EDIT_TITLE_BY_TYPE: Record<EventType, string> = {
  wake_window: "Edit wake window",
  nap: "Edit nap",
  bottle: "Edit bottle",
  pump: "Edit pump",
  bedtime: "Edit bedtime",
  extra: "Edit event",
  daily_recurring: "Edit recurring event",
  daycare_dropoff: "Edit daycare dropoff",
  daycare_pickup: "Edit daycare pickup",
};

const CREATE_TITLE_BY_TYPE: Partial<Record<EventType, string>> = {
  bottle: "Add bottle",
  nap: "Add nap",
  pump: "Add pump",
  extra: "Add event",
};

const NAP_DEFAULT_MINUTES = 60;

type InternalForm = {
  startTime: TimeMin | undefined;
  endTime: TimeMin | undefined;
  amountOz: number | undefined;
  owner: OwnerRef; // always defined; NO_OWNER for unassigned
  label: string;
  // Pump per-side volume, ounces. Default 0; assembled into pumpVolumeOz on save.
  pumpLeftOz: number;
  pumpRightOz: number;
};

function eventToForm(event: Event | null): InternalForm {
  return {
    startTime: event?.startTime,
    endTime: event?.endTime,
    amountOz: event?.amountOz,
    owner: event?.owner ?? NO_OWNER,
    label: event?.label ?? "",
    pumpLeftOz: event?.pumpVolumeOz?.left ?? 0,
    pumpRightOz: event?.pumpVolumeOz?.right ?? 0,
  };
}

function timeInputValue(t: TimeMin | undefined): string {
  return t === undefined ? "" : formatHM24(t);
}

function confirmCopyFor(action: DrawerDestructiveAction, event: Event) {
  if (action === "reset") {
    return {
      title: "Reset to projected time?",
      body: "This returns to the app's predicted time and clears what you recorded.",
      confirmLabel: "Reset",
    };
  }
  if (event.type === "daily_recurring") {
    return {
      title: `Skip ${event.label} today?`,
      body: "It'll come back tomorrow.",
      confirmLabel: "Skip today",
    };
  }
  if (isSkippableNap(event)) {
    return {
      title: `Delete ${event.label}?`,
      body: "It didn't happen today. The rest of today re-forecasts from the last sleep.",
      confirmLabel: "Delete",
    };
  }
  return {
    title: `Delete this ${event.type === "extra" ? "event" : event.type.replace("_", " ")}?`,
    body: "This cannot be undone.",
    confirmLabel: "Delete",
  };
}

function failureMessage(error: unknown): string {
  return error instanceof SaveRefusedError ? error.message : "That didn't save. Try again.";
}

export function EventEditDrawerV3({
  open,
  mode,
  event,
  owners,
  nowMinutes,
  bedtimeThreshold,
  defaultWakeTime,
  dayWakeTime,
  napDurationMin,
  onSave,
  onCancel,
  onDelete,
  existingEvents,
}: EventEditDrawerV3Props) {
  const sourceEvent = event;
  const [form, setForm] = useState<InternalForm>(() => eventToForm(sourceEvent));
  const [confirmOpen, setConfirmOpen] = useState(false);
  // Holds a nap that crossed bedtimeThreshold pending "Change to bedtime?" confirmation.
  const [pendingPastThresholdNap, setPendingPastThresholdNap] = useState<Event | null>(null);
  // True while the End-now short-nap confirm is open (fires on button press, not Save).
  const [shortNapConfirmOpen, setShortNapConfirmOpen] = useState(false);
  // True from Save until the write settles. The optimistic projection changes under the open
  // drawer during that window, so the form locks and validation stays quiet.
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | undefined>(undefined);
  const titleId = useId();
  const startTimeId = useId();
  const endTimeId = useId();

  useEscapeKey(open, onCancel);

  if (!open) return null;
  if (!sourceEvent) return null;

  const type = sourceEvent.type;
  const baseTitle =
    mode === "create" ? (CREATE_TITLE_BY_TYPE[type] ?? "Add event") : EDIT_TITLE_BY_TYPE[type];
  // §F23: labels carry the chronological number from R5.4 ("Nap 2", "Bottle 3").
  let title = baseTitle;
  if (mode === "edit" && sourceEvent.label) {
    if (type === "daily_recurring") title = `${baseTitle}: ${sourceEvent.label}`;
    else if (type === "nap" || type === "bottle") title = `Edit ${sourceEvent.label}`;
  }

  // Destructive-action shape (delete / reset / none) delegated to drawerDeletePolicy.
  const destructiveAction = drawerDestructiveAction(sourceEvent, {
    mode,
    hasOnDelete: onDelete !== undefined,
  });
  const showDestructive = destructiveAction !== "none";
  // "Reset" reverts a recorded rhythm slot to the cascade projection (§F71); it routes
  // through the same onDelete path (delete the doc → engine re-projects the slot).
  const confirmCopy = confirmCopyFor(destructiveAction, sourceEvent);
  const destructiveLabel = destructiveAction === "reset" ? "Reset" : "Delete";

  const schema = DRAWER_FIELD_SCHEMA[type];
  const showVolumes = schema
    .flatMap((r) => (typeof r === "string" ? [r] : r.row))
    .includes("volumes");

  // Lock time/amount on future-projected rhythm events except the chronologically-next
  // nap/bottle (editable so the user can pin the current rhythm anchor).
  const isNextOfType = isNextProjectedOfType(sourceEvent, existingEvents ?? [], nowMinutes);
  const futureProjected =
    mode === "edit" && isFutureProjected(sourceEvent, nowMinutes) && !isNextOfType;

  const siblings = existingEvents ?? [];
  const showStartNow =
    mode === "edit" && type === "nap" && isFocusNap(sourceEvent, siblings, nowMinutes);
  const showEndNow = showStartNow && isActiveNap(sourceEvent, nowMinutes);
  // Dream feed is excluded from isNearestBottle (not in the rhythm chain) but is always its own nearest.
  const isLogNowBottle =
    type === "bottle" &&
    (isDreamFeed(sourceEvent) || isNearestBottle(sourceEvent, siblings, nowMinutes));
  // Bedtime Log now pins its start to now (endTime/default wake untouched); same
  // focus window as naps — next sleep, through start + grace (isFocusBedtime).
  const isLogNowBedtime = isFocusBedtime(sourceEvent, siblings, nowMinutes);
  const showLogNow = mode === "edit" && (isLogNowBottle || isLogNowBedtime);

  const liveErrors = validateForm(
    type,
    form.startTime,
    form.endTime,
    {
      id: sourceEvent.id,
      eventKey: sourceEvent.eventKey,
      savedId: fixedDocId(sourceEvent),
    },
    existingEvents,
    dayWakeTime,
  );
  const errors: FormErrors = saving ? {} : liveErrors;
  const locked = futureProjected || saving;
  const stepAmount = (delta: number) =>
    setForm((prev) => ({
      ...prev,
      amountOz: Math.max(0, Math.round(((prev.amountOz ?? 0) + delta) * 1e6) / 1e6),
    }));

  /** A write that is refused leaves the drawer open, with the reason. */
  const run = async (write: () => Promise<void> | void) => {
    setSaving(true);
    setFailure(undefined);
    try {
      await write();
    } catch (error) {
      setFailure(failureMessage(error));
    } finally {
      setSaving(false);
    }
  };
  const submit = (next: Event) => run(() => onSave(next));

  const applyStartTime = (next: TimeMin | undefined) => {
    // Naps and pumps preserve duration on startTime nudge. Extras don't auto-fill endTime.
    const preservesDuration = type === "nap" || type === "pump";
    if (!preservesDuration || next === undefined) {
      setForm((prev) => ({ ...prev, startTime: next }));
      return;
    }
    let durMin = NAP_DEFAULT_MINUTES;
    if (form.startTime !== undefined && form.endTime !== undefined) {
      const prevDur = form.endTime - form.startTime;
      if (prevDur > 0) durMin = prevDur;
    }
    setForm((prev) => ({ ...prev, startTime: next, endTime: next + durMin }));
  };

  const handleStartTimeChange = (raw: string) => applyStartTime(parseHM24(raw));

  // Form-state only — can't trigger a cascade. See CONTEXT.md "drawer now shortcut".
  const handleStartNow = () => applyStartTime(nowMinutes);

  const setEndNow = () => setForm((prev) => ({ ...prev, endTime: nowMinutes }));

  const handleEndNow = () => {
    const isShort =
      napDurationMin !== undefined &&
      form.startTime !== undefined &&
      nowMinutes - form.startTime < napDurationMin;
    if (isShort) {
      setShortNapConfirmOpen(true);
      return;
    }
    setEndNow();
  };

  const handleSave = () => {
    if (saving || hasErrors(errors)) return;
    if (form.startTime === undefined) return;
    const formForTransform: FormState = {
      startTime: form.startTime,
      endTime: form.endTime,
      amountOz: form.amountOz,
      owner: form.owner,
      label: form.label,
      ...(showVolumes ? { pumpVolumeOz: { left: form.pumpLeftOz, right: form.pumpRightOz } } : {}),
    };
    const built = formToEvent(formForTransform, sourceEvent, nowMinutes, mode);
    // Sanitize future-projected saves back to source values so the edit routes through
    // setOwnerOverride (owner-only path) and never promotes the slot to recorded.
    // Label is included: isOwnerOnlyEdit checks it, so a label change would route to saveEvent.
    const next: Event = futureProjected
      ? {
          ...built,
          startTime: sourceEvent.startTime,
          label: sourceEvent.label,
          ...(sourceEvent.endTime !== undefined && { endTime: sourceEvent.endTime }),
          ...(sourceEvent.amountOz !== undefined && { amountOz: sourceEvent.amountOz }),
        }
      : built;

    // Trigger prompt when a nap's startTime crosses bedtimeThreshold in this edit.
    const crossedThreshold =
      next.type === "nap" &&
      sourceEvent.startTime < bedtimeThreshold &&
      next.startTime >= bedtimeThreshold;

    if (crossedThreshold) {
      setPendingPastThresholdNap(next);
      return;
    }

    void submit(next);
  };

  const handleConfirmChangeToBedtime = () => {
    if (!pendingPastThresholdNap) return;
    const napCandidate = pendingPastThresholdNap;
    setPendingPastThresholdNap(null);
    // Bedtime endTime is next-morning wake (defaultWakeTime + 24h), not the source nap's endTime.
    const bedtimeBase: Event = {
      // Deterministic id so subsequent edits write to the same Firestore doc.
      id: recordedIdFor("bedtime"),
      dayId: napCandidate.dayId,
      eventKey: "bedtime",
      type: "bedtime",
      kind: "block",
      label: "Bedtime",
      startTime: napCandidate.startTime,
      endTime: nextDayAt(defaultWakeTime),
      hasPutdown: false,
      owner: napCandidate.owner,
      lifecycle: recordedLifecycle(nowMinutes),
    };
    // Delete original first to avoid a brief dual-chip state.
    void run(async () => {
      if (isRecorded(sourceEvent.lifecycle) && onDelete) {
        await onDelete(sourceEvent);
      }
      await onSave(bedtimeBase);
    });
  };

  const handleKeepAsNap = () => {
    if (!pendingPastThresholdNap) return;
    const napCandidate = pendingPastThresholdNap;
    setPendingPastThresholdNap(null);
    void submit(napCandidate);
  };

  const handleDismissPrompt = () => {
    // Dismiss without committing; user returns to the drawer with edits intact.
    setPendingPastThresholdNap(null);
  };

  const handleConfirmShortNap = () => {
    setShortNapConfirmOpen(false);
    setEndNow();
  };

  const fieldNodes: Record<DrawerField, ReactNode> = {
    label: (
      <label className={styles.field}>
        <span className={styles.label}>Label</span>
        <input
          type="text"
          className={styles.input}
          value={form.label}
          disabled={locked}
          onChange={(e) => setForm((prev) => ({ ...prev, label: e.target.value }))}
          placeholder="Pediatrician, library trip…"
        />
      </label>
    ),
    startTime: (
      <div className={styles.field}>
        <label className={styles.label} htmlFor={startTimeId}>
          Start time
        </label>
        <div className={styles.fieldRow}>
          <input
            id={startTimeId}
            type="time"
            className={styles.input}
            value={timeInputValue(form.startTime)}
            onChange={(e) => handleStartTimeChange(e.target.value)}
            required
            disabled={locked}
            {...(errors.startTime ? { "aria-invalid": true } : {})}
          />
          {(showStartNow || showLogNow) && (
            <button
              type="button"
              className={`${styles.nowButton} ${styles.nowStart}`}
              disabled={saving}
              onClick={handleStartNow}
            >
              {showStartNow ? "Start now" : "Log now"}
            </button>
          )}
        </div>
        {errors.startTime && (
          <span className={styles.fieldError} role="alert">
            {errors.startTime}
          </span>
        )}
      </div>
    ),
    endTime: (
      <div className={styles.field}>
        <label className={styles.label} htmlFor={endTimeId}>
          End time
        </label>
        <div className={styles.fieldRow}>
          <input
            id={endTimeId}
            type="time"
            className={styles.input}
            value={timeInputValue(form.endTime)}
            onChange={(e) => setForm((prev) => ({ ...prev, endTime: parseHM24(e.target.value) }))}
            disabled={locked}
            {...(errors.endTime ? { "aria-invalid": true } : {})}
          />
          {showEndNow && (
            <button
              type="button"
              className={`${styles.nowButton} ${styles.nowEnd}`}
              disabled={saving}
              onClick={handleEndNow}
            >
              End now
            </button>
          )}
        </div>
        {errors.endTime && (
          <span className={styles.fieldError} role="alert">
            {errors.endTime}
          </span>
        )}
      </div>
    ),
    amount: (
      <div className={styles.field}>
        <label className={styles.label} htmlFor="drawer-amount-oz">
          Amount (oz)
        </label>
        <div className={styles.fieldRow}>
          <input
            id="drawer-amount-oz"
            type="number"
            step={OZ_STEP}
            min="0"
            className={styles.input}
            value={form.amountOz ?? ""}
            disabled={locked}
            onChange={(e) => {
              const raw = e.target.value;
              setForm((prev) => ({
                ...prev,
                amountOz: raw === "" ? undefined : Number(raw),
              }));
            }}
          />
          <button
            type="button"
            className={`${styles.stepButton} ${styles.stepMinus}`}
            aria-label="Remove a quarter ounce"
            disabled={locked}
            onClick={() => stepAmount(-OZ_STEP)}
          >
            -
          </button>
          <button
            type="button"
            className={`${styles.stepButton} ${styles.stepPlus}`}
            aria-label="Add a quarter ounce"
            disabled={locked}
            onClick={() => stepAmount(OZ_STEP)}
          >
            +
          </button>
        </div>
      </div>
    ),
    volumes: (
      <div className={styles.field}>
        <span className={styles.sectionTitle}>Volumes</span>
        <div className={styles.fieldPair}>
          <label className={styles.field}>
            <span className={styles.label}>Left</span>
            <input
              type="number"
              step="0.25"
              min="0"
              className={styles.input}
              value={form.pumpLeftOz}
              disabled={locked}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, pumpLeftOz: Number(e.target.value) || 0 }))
              }
            />
          </label>
          <label className={styles.field}>
            <span className={styles.label}>Right</span>
            <input
              type="number"
              step="0.25"
              min="0"
              className={styles.input}
              value={form.pumpRightOz}
              disabled={locked}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, pumpRightOz: Number(e.target.value) || 0 }))
              }
            />
          </label>
        </div>
      </div>
    ),
    owner: (
      <OwnerPickerV3
        owners={owners}
        label="Owner"
        value={form.owner}
        onChange={(next) => setForm((prev) => ({ ...prev, owner: next }))}
      />
    ),
  };

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={styles.drawer}
        onClick={(e) => e.stopPropagation()}
      >
        <span className={styles.handle} aria-hidden="true" />
        <h2 id={titleId} className={styles.title}>
          {title}
        </h2>

        {futureProjected && (
          <p className={styles.futureNotice} role="note">
            This hasn&apos;t happened yet — only the owner is editable. Open the drawer again after
            it occurs to record an actual time.
          </p>
        )}

        {schema.map((entry) =>
          typeof entry === "string" ? (
            <Fragment key={entry}>{fieldNodes[entry]}</Fragment>
          ) : (
            <div key={entry.row.join(",")} className={styles.fieldPair}>
              {entry.row.map((f) => (
                <Fragment key={f}>{fieldNodes[f]}</Fragment>
              ))}
            </div>
          ),
        )}

        {failure && (
          <p className={styles.error} role="alert">
            {failure}
          </p>
        )}

        <div className={styles.actions}>
          {showDestructive && (
            <button
              type="button"
              className={styles.delete}
              disabled={saving}
              onClick={() => setConfirmOpen(true)}
            >
              {destructiveLabel}
            </button>
          )}
          <button type="button" className={styles.cancel} onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className={styles.save}
            disabled={saving || hasErrors(errors) || form.startTime === undefined}
            onClick={handleSave}
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title={confirmCopy.title}
        body={confirmCopy.body}
        confirmLabel={confirmCopy.confirmLabel}
        cancelLabel="Keep"
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false);
          if (onDelete) void run(() => onDelete(sourceEvent));
        }}
      />

      <ConfirmDialog
        open={pendingPastThresholdNap !== null}
        title="Change to bedtime?"
        body="This nap starts at or after your bedtime threshold. Saving as bedtime is usually what physiology calls for; keep it as a nap if you specifically intend an extra sleep before bedtime."
        confirmLabel="Yes, change to bedtime"
        cancelLabel="No, keep as nap"
        onCancel={handleKeepAsNap}
        onConfirm={handleConfirmChangeToBedtime}
        onDismiss={handleDismissPrompt}
      />

      <ConfirmDialog
        open={shortNapConfirmOpen}
        title="Are you sure?"
        body={`This nap is shorter than your minimum nap setting of ${napDurationMin} minutes.`}
        confirmLabel="Confirm"
        cancelLabel="Cancel"
        onCancel={() => setShortNapConfirmOpen(false)}
        onConfirm={handleConfirmShortNap}
        onDismiss={() => setShortNapConfirmOpen(false)}
      />
    </div>
  );
}
