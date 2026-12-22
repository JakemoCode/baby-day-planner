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
  type Firestore,
  type Transaction,
} from "firebase/firestore";
import { auth } from "@/lib/firebase/client";
import { dayPath, daysCollectionPath } from "@/lib/firestore/paths";
import { v3DayConverter } from "../firestore/converters";
import { addDays } from "../lib/history/series";
import { projectDay } from "../engine/projectDay";
import { forecastSnapshotDocs } from "../lib/forecastSnapshot";
import { recordedIdFor } from "../lib/eventConventions";
import { reduceLifecycle } from "../lifecycle";
import type { Day, Event, OwnerRef, TimeMin, TomorrowPlan } from "../schemas";
import { eventRef, listEventsFromServer } from "./events";
import { settingsRef } from "./settings";
import { templateRef } from "./templates";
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
 * `rolloverToToday` later opens the same doc in place, with its events intact.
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
  // Another phone can open the day after the lookup, and a plain write would close it.
  return runWithToken(db, async (tx) => {
    const ref = dayRef(db, childId, newDay.id);
    const opened = (await tx.get(ref)).data();
    if (!opened) tx.set(ref, newDay);
    return opened ?? newDay;
  });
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

/**
 * `runTransaction` that rejects when the login token cannot be refreshed. The SDK's own
 * promise then never settles, so a caller waiting to retry would wait forever.
 */
async function runWithToken<T>(db: Firestore, update: (tx: Transaction) => Promise<T>): Promise<T> {
  await auth.currentUser?.getIdToken();
  return runTransaction(db, update);
}

/** The night of the given day. Every path that records one uses this id. */
function nightRefOf(db: Firestore, childId: string, dayId: string) {
  return eventRef(db, childId, dayId, recordedIdFor("bedtime"));
}

/**
 * Reads the nights still open on these days, and returns the write that archives the days and
 * ends those nights. In the transaction because the other phone can log a bedtime meanwhile.
 */
async function readDaysToClose(tx: Transaction, db: Firestore, childId: string, dayIds: string[]) {
  const nights = await Promise.all(dayIds.map((id) => tx.get(nightRefOf(db, childId, id))));
  return (wakeTime: TimeMin) => {
    for (const id of dayIds) tx.update(dayRef(db, childId, id), { status: "archived" });
    for (const snap of nights) {
      const night = snap.data();
      if (night?.lifecycle.state === "recorded") tx.update(snap.ref, closedAtWake(night, wakeTime));
    }
  };
}

/**
 * A closing day's forecast bottles that nobody logged. They count as having happened
 * (DOMAIN.md §2). A bottle keeps its id when its time is edited, so an id already on the
 * day is that bottle, and is left alone (R5.14).
 */
async function readPassedForecast(
  tx: Transaction,
  db: Firestore,
  childId: string,
  dayId: string,
  actuals: Event[],
): Promise<Event[]> {
  const day = (await tx.get(dayRef(db, childId, dayId))).data();
  const settings = (await tx.get(settingsRef(db, childId))).data();
  if (!day || !settings) return [];
  const template = day.templateId
    ? (await tx.get(templateRef(db, childId, day.templateId))).data()
    : undefined;
  const projected = projectDay({ day, settings, actuals, ...(template ? { template } : {}) });
  return notHeld(tx, db, childId, dayId, forecastSnapshotDocs(projected, dayId));
}

/** The events whose id is not on the day yet. */
async function notHeld(
  tx: Transaction,
  db: Firestore,
  childId: string,
  dayId: string,
  events: Event[],
): Promise<Event[]> {
  const held = await Promise.all(events.map((e) => tx.get(eventRef(db, childId, dayId, e.id))));
  return events.filter((_, i) => !held[i]!.exists());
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
 * Set the day's wake time and end last night at it: the two are one action (R14.4). Last
 * night's bedtime is on the day before. A bedtime on this day is always tonight's.
 */
export async function editWakeTime(
  db: Firestore,
  childId: string,
  dayId: string,
  newWakeTime: TimeMin,
): Promise<void> {
  const day = await getDay(db, childId, dayId);
  if (!day) throw new Error(`editWakeTime: no day ${dayId}`);
  const eve = addDays(day.date, -1);
  // The day History shows for that date, which can carry an old timestamped id.
  const [shown] = await listArchivedDaysInRange(db, childId, { from: eve, to: eve });
  const nightRef = nightRefOf(db, childId, shown?.id ?? deterministicDayId(childId, eve));
  await runWithToken(db, async (tx) => {
    const night = (await tx.get(nightRef)).data();
    tx.update(dayRef(db, childId, dayId), { wakeTime: newWakeTime });
    if (night) tx.update(nightRef, closedAtWake(night, newWakeTime));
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

async function findActiveDay(db: Firestore, childId: string) {
  const snap = await getDocs(
    query(daysRef(db, childId), where("status", "==", "active"), limit(1)),
  );
  return snap.docs[0] ?? null;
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
  return runWithToken(db, async (tx) => {
    const close = await readDaysToClose(tx, db, childId, closing ? [closing.id] : []);
    close(input.newWakeTime);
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

/**
 * Whether a day of this date can be the open day on a phone dated `today`. One day ahead is
 * a phone in a later time zone. Further ahead is a phone whose date is wrong.
 */
export function isOpenDate(date: string, today: string): boolean {
  return date === today || date === addDays(today, 1);
}

export type RolloverInput = {
  /** Local calendar date, `YYYY-MM-DD`. */
  today: string;
  /** Used when the plan gives no wake time. */
  defaultWakeTime: TimeMin;
  /** Aborted when a newer rollover replaces this one; nothing is written after that. */
  signal?: AbortSignal;
};

/**
 * The only path from yesterday's day to today's: archive every day before today, end its
 * open bedtime, save its passed forecast bottles, and open today from the plan when one qualifies, or plain. A today that is
 * already open is left as it is. Safe to repeat and to race with another phone.
 */
export async function rolloverToToday(
  db: Firestore,
  childId: string,
  { today, defaultWakeTime, signal }: RolloverInput,
): Promise<void> {
  const { docs } = await getDocs(
    query(daysRef(db, childId), where("status", "in", ["active", "planned"])),
  );
  // The later one wins: a phone in a later time zone has already closed the other.
  const [current] = docs
    .filter((d) => d.data().status === "active" && isOpenDate(d.data().date, today))
    .sort((a, b) => b.data().date.localeCompare(a.data().date));
  // A planned day before today never opened, but it can hold that night's events.
  const stale = docs.filter(
    (d) => d.id !== current?.id && (d.data().status === "active" || d.data().date < today),
  );
  if (current && stale.length === 0) return;

  // Only a day the family saw open, and whose date has passed, has a forecast that happened.
  const actualsOfOpened = await Promise.all(
    stale
      .filter((d) => d.data().status === "active" && d.data().date < today)
      .map(async ({ id }) => [id, await listEventsFromServer(db, childId, id)] as const),
  );
  const todayRef = current?.ref ?? dayRef(db, childId, deterministicDayId(childId, today));

  await runWithToken(db, async (tx) => {
    // The query ran outside the transaction, and can come from an old cache.
    const [todaySnap, planSnap, ...staleDays] = await Promise.all([
      tx.get(todayRef),
      tx.get(planRef(db, childId, today)),
      ...stale.map(({ ref }) => tx.get(ref)),
    ]);
    const todayDay = todaySnap.data();
    const plan = planSnap.data();
    const stillStale = staleDays.filter((d) => d.data()?.status !== "archived").map((d) => d.id);
    const promotable = isPromotable(plan) ? plan : undefined;
    // A today that was closed and is opening again can hold extras the family has changed.
    const extras = await notHeld(tx, db, childId, todayRef.id, promotable?.extras ?? []);
    const forecasts = await Promise.all(
      actualsOfOpened
        .filter(([id]) => stillStale.includes(id))
        .map(([id, actuals]) => readPassedForecast(tx, db, childId, id, actuals)),
    );
    const close = await readDaysToClose(tx, db, childId, stillStale);

    if (signal?.aborted) throw new Error("rolloverToToday: superseded");
    const open = todayDay?.status === "active";
    if (!open && (current || stillStale.length < stale.length)) {
      throw new Error("rolloverToToday: the active day changed underneath; retry");
    }

    const wakeTime = (open ? todayDay : promotable)?.wakeTime ?? defaultWakeTime;
    close(wakeTime);
    for (const e of forecasts.flat()) tx.set(eventRef(db, childId, e.dayId, e.id), e);
    if (open) return;
    openDay(
      tx,
      db,
      childId,
      promotable
        ? dayFromPlan({ ...promotable, extras }, wakeTime)
        : { newDate: today, newWakeTime: wakeTime },
    );
  });
}
