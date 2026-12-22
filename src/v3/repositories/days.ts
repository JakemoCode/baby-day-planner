/**
 * V3 days repository. Path-compatible with V2 (`children/{childId}/days/{dayId}`).
 * Note: `archiveDay` omits `archivedAt` (V2 carried it); V3 uses `Day.date` for sorting.
 */

import {
  arrayUnion,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  type DocumentReference,
  type Firestore,
  type Transaction,
} from "firebase/firestore";
import { dayPath, daysCollectionPath, eventsCollectionPath } from "@/lib/firestore/paths";
import { v3DayConverter, v3EventConverter } from "../firestore/converters";
import { addDays } from "../lib/history/series";
import { recordedIdFor } from "../lib/eventConventions";
import { reduceLifecycle } from "../lifecycle";
import type { Day, Event, OwnerRef, TimeMin, TomorrowPlan } from "../schemas";
import { eventRef } from "./events";
import { isPromotable, planRef } from "./tomorrowPlans";

function dayRef(db: Firestore, childId: string, dayId: string) {
  return doc(db, dayPath(childId, dayId)).withConverter(v3DayConverter);
}

function daysRef(db: Firestore, childId: string) {
  return collection(db, daysCollectionPath(childId)).withConverter(v3DayConverter);
}

export async function createDay(db: Firestore, day: Day): Promise<void> {
  await setDoc(dayRef(db, day.childId, day.id), day);
}

export async function getDay(db: Firestore, childId: string, dayId: string): Promise<Day | null> {
  const snap = await getDoc(dayRef(db, childId, dayId));
  return snap.exists() ? snap.data() : null;
}

export async function getDayByDate(
  db: Firestore,
  childId: string,
  date: string,
): Promise<Day | null> {
  const q = query(daysRef(db, childId), where("date", "==", date), limit(1));
  const snap = await getDocs(q);
  return snap.empty ? null : snap.docs[0]!.data();
}

/**
 * Get the day doc for a calendar date, lazy-creating a `planned` doc if absent.
 * Uses `planned` (not `active`) so existing active-day subscriptions are unaffected.
 * A later `startNewDay`/`promoteFromPlan` for the same date overwrites this stub
 * in place (same deterministic id) — planned→active, event subcollection intact.
 */
export async function getOrCreatePlannedDay(
  db: Firestore,
  childId: string,
  date: string,
  defaultWakeTime: TimeMin,
): Promise<Day> {
  const existing = await getDayByDate(db, childId, date);
  if (existing) return existing;
  const newDay: Day = {
    id: deterministicDayId(childId, date),
    childId,
    date,
    status: "planned",
    wakeTime: defaultWakeTime,
    suppressedRecurringIds: [],
    suppressedDaycareDay: false,
    suppressedDreamFeed: false,
    suppressedNapKeys: [],
  };
  await setDoc(dayRef(db, childId, newDay.id), newDay);
  return newDay;
}

export async function archiveDay(db: Firestore, childId: string, dayId: string): Promise<void> {
  await updateDoc(dayRef(db, childId, dayId), { status: "archived" });
}

export async function updateDay(
  db: Firestore,
  childId: string,
  dayId: string,
  patch: Partial<Day>,
): Promise<void> {
  await updateDoc(dayRef(db, childId, dayId), patch);
}

/**
 * Write a single owner override to `Day.ownerOverrides[eventKey]` without anchoring the event's time.
 * Owner-only edits on projected events must route here — writing a recorded doc would prevent cascade re-projection.
 * Uses Firestore dot-notation to merge into the existing map.
 */
export async function updateDayOwnerOverride(
  db: Firestore,
  childId: string,
  dayId: string,
  eventKey: string,
  owner: OwnerRef,
): Promise<void> {
  await updateDoc(dayRef(db, childId, dayId), {
    [`ownerOverrides.${eventKey}`]: owner,
  });
}

/**
 * Suppress a daily-recurring event for today only (R11.6). Uses arrayUnion so
 * duplicate calls are safe. Resets automatically on the next day's fresh Doc.
 */
export async function suppressRecurringForDay(
  db: Firestore,
  childId: string,
  dayId: string,
  recurringId: string,
): Promise<void> {
  await updateDoc(dayRef(db, childId, dayId), {
    suppressedRecurringIds: arrayUnion(recurringId),
  });
}

/** Skip a projected nap slot (`nap_N`) for today only (R3.11). arrayUnion keeps repeats safe. */
export async function suppressNapForDay(
  db: Firestore,
  childId: string,
  dayId: string,
  napKey: string,
): Promise<void> {
  await updateDoc(dayRef(db, childId, dayId), {
    suppressedNapKeys: arrayUnion(napKey),
  });
}

/** Set a singleton boolean suppression flag for today. Resets on the next day's fresh doc. */
function setDayBooleanFlag(
  db: Firestore,
  childId: string,
  dayId: string,
  field: "suppressedDaycareDay" | "suppressedDreamFeed",
): Promise<void> {
  return updateDoc(dayRef(db, childId, dayId), { [field]: true });
}

/** Per-day daycare opt-out (R21.5). */
export function suppressDaycareForDay(
  db: Firestore,
  childId: string,
  dayId: string,
): Promise<void> {
  return setDayBooleanFlag(db, childId, dayId, "suppressedDaycareDay");
}

/** Per-day dream-feed opt-out (R5.5). */
export function suppressDreamFeedForDay(
  db: Firestore,
  childId: string,
  dayId: string,
): Promise<void> {
  return setDayBooleanFlag(db, childId, dayId, "suppressedDreamFeed");
}

type StoredEvent = { ref: DocumentReference<Event>; event: Event };

/** The day's in-progress bedtime. Transactions cannot run collection queries, so read it first. */
async function findOpenBedtime(
  db: Firestore,
  childId: string,
  dayId: string,
): Promise<StoredEvent | null> {
  const snap = await getDocs(
    collection(db, eventsCollectionPath(childId, dayId)).withConverter(v3EventConverter),
  );
  for (const d of snap.docs) {
    const event = d.data();
    if (event.type === "bedtime" && event.lifecycle.state === "recorded") {
      return { ref: d.ref, event };
    }
  }
  return null;
}

/** End and lifecycle of a bedtime closed by a wake-up, in the frame of the day it started on. */
function closedAtWake(bedtime: Event, wakeTime: TimeMin): Pick<Event, "endTime" | "lifecycle"> {
  const endTime = wakeTime + 24 * 60;
  return {
    endTime,
    lifecycle: reduceLifecycle(bedtime.lifecycle, { type: "TIME_EDIT", at: endTime }),
  };
}

/**
 * Update wakeTime AND close any in-progress overnight bedtime in a single transaction.
 * Without the bedtime trim the dashboard treats yesterday's open bedtime as still in-progress.
 * Idempotent: if no in-progress bedtime exists, only the Day write runs.
 */
export async function editWakeTime(
  db: Firestore,
  childId: string,
  dayId: string,
  newWakeTime: TimeMin,
): Promise<void> {
  const bedtime = await findOpenBedtime(db, childId, dayId);
  await runTransaction(db, async (tx) => {
    tx.update(dayRef(db, childId, dayId), { wakeTime: newWakeTime });
    if (bedtime) tx.update(bedtime.ref, closedAtWake(bedtime.event, newWakeTime));
  });
}

/**
 * One date can hold several archived docs: the old wake confirm minted `day-<Date.now()>`
 * and archived the deterministic doc minutes into the morning, so the timestamped one is
 * the day that was lived. Between two timestamps, the newest.
 */
function supersedes(id: string, existingId: string): boolean {
  const timestamped = isTimestampedDayId(id);
  if (timestamped !== isTimestampedDayId(existingId)) return timestamped;
  if (timestamped) return id.slice(-13) > existingId.slice(-13);
  return id > existingId;
}

function isTimestampedDayId(id: string): boolean {
  return /-\d{13}$/.test(id);
}

/**
 * Archived days with `from <= date <= to`, newest first, one per calendar date.
 * Either bound may be omitted. Status is filtered client-side so the query needs
 * only the single-field `date` index (a `status ==` + `orderBy(date)` query needs
 * a composite index that this project never declared).
 */
export async function listArchivedDaysInRange(
  db: Firestore,
  childId: string,
  range: { from?: string; to?: string },
): Promise<Day[]> {
  const bounds = [
    ...(range.from !== undefined ? [where("date", ">=", range.from)] : []),
    ...(range.to !== undefined ? [where("date", "<=", range.to)] : []),
  ];
  const snap = await getDocs(query(daysRef(db, childId), ...bounds, orderBy("date", "desc")));
  const byDate = new Map<string, Day>();
  for (const d of snap.docs) {
    const day = d.data();
    if (day.status !== "archived") continue;
    const existing = byDate.get(day.date);
    if (!existing || supersedes(day.id, existing.id)) {
      byDate.set(day.date, day);
    }
  }
  return Array.from(byDate.values());
}

/** Date of the child's earliest archived day, or null when nothing is archived yet. */
export async function getFirstArchivedDate(db: Firestore, childId: string): Promise<string | null> {
  // Planned and active docs sit at the newest end, so the first archived doc is
  // among the oldest few.
  const snap = await getDocs(query(daysRef(db, childId), orderBy("date", "asc"), limit(10)));
  for (const d of snap.docs) {
    const day = d.data();
    if (day.status === "archived") return day.date;
  }
  if (snap.size < 10) return null;
  const all = await listArchivedDaysInRange(db, childId, {});
  return all.at(-1)?.date ?? null;
}

export function watchActiveDay(
  db: Firestore,
  childId: string,
  cb: (day: Day | null) => void,
): () => void {
  const q = query(daysRef(db, childId), where("status", "==", "active"), limit(1));
  return onSnapshot(q, (snap) => {
    cb(snap.empty ? null : snap.docs[0]!.data());
  });
}

// ---------------------------------------------------------------------------
// startNewDay
// ---------------------------------------------------------------------------

export type StartNewDayInput = {
  /** When omitted, `startNewDay` uses a deterministic id so concurrent rollover calls are idempotent. */
  newDayId?: string;
  newDate: string;
  newWakeTime: TimeMin;
  templateId?: string;
  /** Per-event owner overrides from a promoted TomorrowPlan; engine applies at projection time. */
  ownerOverrides?: Record<string, OwnerRef | null>;
  /**
   * §F66 Slice 4 — recorded docs to freeze into the CLOSING (archived) day so its
   * forecast survives in history (projections are ephemeral; see `forecastSnapshotDocs`).
   * Written under the active day being archived; no-op when there's no active day.
   */
  freezeForecast?: Event[];
  /** Plan extras, written with the day: the new day never exists without them. */
  extras?: Event[];
};

/** Deterministic day id — prevents concurrent rollover calls from creating duplicate docs. */
export function deterministicDayId(childId: string, date: string): string {
  return `day-${childId}-${date}`;
}

export type StartNewDayResult = {
  archivedDayId: string | null;
  newDayId: string;
};

type ClosingDay = { id: string; date: string; ref: DocumentReference<Day> };

async function findActiveDay(db: Firestore, childId: string): Promise<ClosingDay | null> {
  const snap = await getDocs(
    query(daysRef(db, childId), where("status", "==", "active"), limit(1)),
  );
  const active = snap.docs[0];
  return active ? { id: active.id, date: active.data().date, ref: active.ref } : null;
}

/**
 * Archive the closing day, end its open bedtime at the new wake time, and freeze its
 * forecast bottles (archived days read static docs, no recompute). Reads before it writes.
 */
async function closeDay(
  tx: Transaction,
  db: Firestore,
  childId: string,
  closing: ClosingDay,
  bedtime: StoredEvent | null,
  input: Pick<StartNewDayInput, "newWakeTime" | "freezeForecast">,
): Promise<void> {
  // Create-if-absent: a recorded_bottle_t<T> doc keeps its id after a time-edit, so the
  // forecast at T must not overwrite it (R5.14).
  const frozen = (input.freezeForecast ?? []).map((e) => ({
    e,
    ref: eventRef(db, childId, closing.id, e.id),
  }));
  const existing = await Promise.all(frozen.map(({ ref }) => tx.get(ref)));
  tx.update(closing.ref, { status: "archived" });
  frozen.forEach(({ e, ref }, i) => {
    if (!existing[i]!.exists()) tx.set(ref, e);
  });
  if (bedtime) tx.update(bedtime.ref, closedAtWake(bedtime.event, input.newWakeTime));
}

function openDay(tx: Transaction, db: Firestore, childId: string, input: StartNewDayInput): string {
  const id = input.newDayId ?? deterministicDayId(childId, input.newDate);
  tx.set(dayRef(db, childId, id), {
    id,
    childId,
    date: input.newDate,
    status: "active",
    wakeTime: input.newWakeTime,
    suppressedRecurringIds: [],
    suppressedDaycareDay: false,
    suppressedDreamFeed: false,
    suppressedNapKeys: [],
    ...(input.templateId !== undefined ? { templateId: input.templateId } : {}),
    ...(input.ownerOverrides !== undefined ? { ownerOverrides: input.ownerOverrides } : {}),
  });
  for (const extra of input.extras ?? []) {
    tx.set(eventRef(db, childId, id, extra.id), { ...extra, dayId: id });
  }
  return id;
}

/**
 * Archive the current active day and create a new one in a Firestore transaction,
 * replacing any day already stored under the new id. Calendar rollover goes through
 * `rolloverToToday`, which does not replace a day that is already open.
 */
export async function startNewDay(
  db: Firestore,
  childId: string,
  input: StartNewDayInput,
): Promise<StartNewDayResult> {
  const closing = await findActiveDay(db, childId);
  const bedtime = closing ? await findOpenBedtime(db, childId, closing.id) : null;
  return runTransaction(db, async (tx) => {
    if (closing) await closeDay(tx, db, childId, closing, bedtime, input);
    return { archivedDayId: closing?.id ?? null, newDayId: openDay(tx, db, childId, input) };
  });
}

// ---------------------------------------------------------------------------
// promoteFromPlan
// ---------------------------------------------------------------------------

/** The day a plan describes. */
function dayFromPlan(plan: TomorrowPlan, wakeTime: TimeMin): StartNewDayInput {
  return {
    newDate: plan.date,
    newWakeTime: wakeTime,
    ...(plan.startTemplateId !== undefined ? { templateId: plan.startTemplateId } : {}),
    ownerOverrides: plan.ownerOverrides,
    extras: plan.extras,
  };
}

/**
 * Promote a TomorrowPlan into an active Day for `plan.date`. Facade over `startNewDay`.
 * Rejects if the day or any extra cannot be written; nothing is written then.
 */
export async function promoteFromPlan(
  db: Firestore,
  childId: string,
  plan: TomorrowPlan,
  defaultWakeTime?: TimeMin,
): Promise<StartNewDayResult> {
  const wakeTime = plan.wakeTime ?? defaultWakeTime;
  if (wakeTime === undefined) {
    throw new Error(
      "promoteFromPlan: plan has no wakeTime and no defaultWakeTime fallback supplied",
    );
  }
  return startNewDay(db, childId, dayFromPlan(plan, wakeTime));
}

// ---------------------------------------------------------------------------
// rolloverToToday
// ---------------------------------------------------------------------------

export type RolloverInput = {
  /** Local calendar date, `YYYY-MM-DD`. */
  today: string;
  /** Used when neither a parent nor the plan gives a wake time. */
  defaultWakeTime: TimeMin;
  /** The wake time a parent just confirmed. Beats the plan's, and applies to an open day too. */
  confirmedWakeTime?: TimeMin;
  /** The clock when they first confirmed it, if not the wake time itself. */
  nowMinutes?: TimeMin;
  /** Template for a day that has no plan. */
  templateId?: string;
  /** See `StartNewDayInput.freezeForecast`. Ignored unless it belongs to the closing day. */
  freezeForecast?: Event[];
  /** Aborted when a newer rollover replaces this one; nothing is written after that. */
  signal?: AbortSignal;
};

/** Same evening cutoff as the dashboard's "End overnight sleep" (`decideMode`). */
function startedAfterMidnight(bedtime: Event): boolean {
  return bedtime.startTime < 12 * 60;
}

type ConfirmedWake = { wakeTime: TimeMin; nowMinutes: TimeMin };

/**
 * Whether an open bedtime on the day being woken into is last night's, not tonight's. For
 * an evening start this is the test that shows "End overnight sleep" (`decideMode`), and
 * the bedtime must have been there then: a retry can come after tonight's was planned.
 */
function isLastNights(bedtime: Event, { wakeTime, nowMinutes }: ConfirmedWake): boolean {
  if (bedtime.lifecycle.state !== "recorded") return false;
  return startedAfterMidnight(bedtime)
    ? bedtime.startTime < wakeTime
    : bedtime.lifecycle.annotatedAt <= nowMinutes && nowMinutes < bedtime.startTime;
}

/**
 * Set the wake time a parent confirmed on `day` and end last night at it: the two are one
 * action (R14.4). A night is one block on the eve, from its first put-down to the wake-up
 * (DOMAIN.md §3), so a bedtime logged on `day` after midnight becomes it or merges into it.
 */
async function confirmWake(
  db: Firestore,
  childId: string,
  day: { id: string; date: string },
  confirmed: ConfirmedWake,
): Promise<void> {
  const { wakeTime } = confirmed;
  // These queries only find ids. The transaction re-reads each doc before it writes.
  const found = await findOpenBedtime(db, childId, day.id);
  const eve = addDays(day.date, -1);
  const [shown] = await listArchivedDaysInRange(db, childId, { from: eve, to: eve });
  const eveId = shown?.id ?? deterministicDayId(childId, eve);
  const eveRef = dayRef(db, childId, eveId);
  const eveBedtimeRef = (eventKey: string) => eventRef(db, childId, eveId, recordedIdFor(eventKey));

  await runTransaction(db, async (tx) => {
    const eveDay = (await tx.get(eveRef)).data();
    const evening = (await tx.get(eveBedtimeRef("bedtime"))).data();
    // A bedtime the eve holds from after midnight is the night before last, so a night
    // that itself began after midnight has its own slot.
    const eventKey = evening && !startedAfterMidnight(evening) ? "bedtime" : `bedtime_${day.date}`;
    const nightRef = eveBedtimeRef(eventKey);
    const night = (await tx.get(nightRef)).data();
    const open = found && (await tx.get(found.ref)).data();

    tx.update(dayRef(db, childId, day.id), { wakeTime });
    if (!found || !open || !isLastNights(open, confirmed)) {
      if (night) tx.update(nightRef, closedAtWake(night, wakeTime));
      return;
    }

    const putDown = startedAfterMidnight(open) ? open.startTime + 24 * 60 : open.startTime;
    tx.set(nightRef, {
      ...(night ?? open),
      ...closedAtWake(open, wakeTime),
      id: recordedIdFor(eventKey),
      eventKey,
      dayId: eveId,
      startTime: Math.min(night?.startTime ?? putDown, putDown),
    });
    // Left on this day, the engine would read it as the end of the day.
    tx.delete(found.ref);
    if (!eveDay) {
      tx.set(eveRef, {
        id: eveId,
        childId,
        date: eve,
        status: "archived",
        suppressedRecurringIds: [],
        suppressedDaycareDay: false,
        suppressedDreamFeed: false,
        suppressedNapKeys: [],
      });
    } else if (eveDay.status !== "archived") {
      tx.update(eveRef, { status: "archived" }); // History lists archived days only.
    }
  });
}

/**
 * The only path from yesterday's day to today's. Today already open: apply a confirmed
 * wake time, if any. Otherwise archive the active day and open today's from the plan when
 * one qualifies, or plain. Safe to repeat and to race with another phone.
 */
export async function rolloverToToday(
  db: Firestore,
  childId: string,
  input: RolloverInput,
): Promise<void> {
  const { today, confirmedWakeTime } = input;
  const applyConfirmedWake = async (day: { id: string; date: string }) => {
    if (confirmedWakeTime === undefined) return;
    await confirmWake(db, childId, day, {
      wakeTime: confirmedWakeTime,
      nowMinutes: input.nowMinutes ?? confirmedWakeTime,
    });
  };

  const closing = await findActiveDay(db, childId);
  // One day ahead is a phone in a later time zone, not a stale day: rolling back to this
  // phone's date would archive the open day and blank the one before it.
  if (closing && (closing.date === today || closing.date === addDays(today, 1))) {
    await applyConfirmedWake(closing);
    return;
  }
  const bedtime = closing ? await findOpenBedtime(db, childId, closing.id) : null;
  const todayId = deterministicDayId(childId, today);

  await runTransaction(db, async (tx) => {
    // The active-day query ran outside the transaction, so re-read what it found.
    const todayDay = (await tx.get(dayRef(db, childId, todayId))).data();
    const stillClosing = closing ? (await tx.get(closing.ref)).data()?.status === "active" : false;
    const plan = (await tx.get(planRef(db, childId, today))).data();

    if (input.signal?.aborted) throw new Error("rolloverToToday: superseded");
    const open = todayDay?.status === "active";
    if (closing && !stillClosing && !open) {
      throw new Error("rolloverToToday: the active day changed underneath; retry");
    }

    const promotable = isPromotable(plan) ? plan : undefined;
    const newWakeTime =
      confirmedWakeTime ??
      (open ? todayDay.wakeTime : promotable?.wakeTime) ??
      input.defaultWakeTime;

    if (closing && stillClosing) {
      await closeDay(tx, db, childId, closing, bedtime, {
        newWakeTime,
        freezeForecast: (input.freezeForecast ?? []).filter((e) => e.dayId === closing.id),
      });
    }
    if (!open) {
      const plain: StartNewDayInput = {
        newDate: today,
        newWakeTime,
        ...(input.templateId !== undefined ? { templateId: input.templateId } : {}),
      };
      openDay(tx, db, childId, promotable ? dayFromPlan(promotable, newWakeTime) : plain);
    }
  });

  // Also when this call opened today: its planned stub may hold an open bedtime.
  await applyConfirmedWake({ id: todayId, date: today });
}
