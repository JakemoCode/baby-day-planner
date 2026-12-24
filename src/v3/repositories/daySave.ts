/**
 * The database half of the step in `lib/fixPast.ts`. Every write that can move a bottle goes
 * through `saveDay` (BOTTLE_IDENTITY_SCOPE.md §6): one that skips it is how a zombie returns.
 */

import {
  deleteField,
  getDocsFromServer,
  runTransaction,
  waitForPendingWrites,
  type Firestore,
  type Transaction,
  type UpdateData,
} from "firebase/firestore";
import { auth } from "@/lib/firebase/client";
import { makeDefaultSettings } from "../firestore/settingsDefaults";
import { applyChange, type DayChange, type DayState } from "../lib/fixPast";
import { NoConnectionError } from "../lib/saveRefusal";
import type { Day, TimeMin } from "../schemas";
import { currentLocalDate, currentLocalMinutes, MINUTES_PER_DAY } from "../ui/time";
import { dayRef, eventRef, eventsRef, settingsRef } from "./refs";
import { templateRef } from "./templates";

// The SDK can wait far longer on a connection that is up but dead.
const READ_TIMEOUT_MS = 8000;

/**
 * `runTransaction` that rejects when the login token cannot be refreshed. The SDK's own
 * promise then never settles, so a caller waiting to retry would wait forever.
 */
export async function runWithToken<T>(
  db: Firestore,
  update: (tx: Transaction) => Promise<T>,
): Promise<T> {
  await auth.currentUser?.getIdToken();
  return runTransaction(db, update);
}

export type StoredDay = Omit<DayState, "settings"> & Partial<Pick<DayState, "settings">>;

/**
 * The day as the server has it. The Day doc is read first: a save that lands after that makes
 * this transaction start over, so the events, which it cannot query, are never older than it.
 */
export async function readDay(
  tx: Transaction,
  db: Firestore,
  childId: string,
  dayId: string,
): Promise<StoredDay | undefined> {
  const day = (await tx.get(dayRef(db, childId, dayId))).data();
  if (!day) return undefined;
  const [events, settings, template] = await Promise.all([
    getDocsFromServer(eventsRef(db, childId, dayId)),
    tx.get(settingsRef(db, childId)),
    day.templateId ? tx.get(templateRef(db, childId, day.templateId)) : undefined,
  ]);
  return {
    day,
    stored: events.docs.map((d) => d.data()),
    ...(settings.exists() ? { settings: settings.data() } : {}),
    ...(template?.exists() ? { template: template.data() } : {}),
  };
}

/** Writes what differs between two states of a day. */
export function writeDay(
  tx: Transaction,
  db: Firestore,
  childId: string,
  before: StoredDay,
  after: DayState,
): void {
  const { id } = before.day;
  const was = new Map(before.stored.map((e) => [e.id, e]));
  for (const e of after.stored) {
    if (was.get(e.id) !== e) tx.set(eventRef(db, childId, id, e.id), e);
    was.delete(e.id);
  }
  for (const gone of was.keys()) tx.delete(eventRef(db, childId, id, gone));
  if (after.settings !== before.settings) tx.set(settingsRef(db, childId), after.settings);
  tx.update(dayRef(db, childId, id), changedFields(before.day, after.day));
}

function changedFields(before: Day, after: Day): UpdateData<Day> {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]) as Set<keyof Day>;
  const changed = [...keys].filter((key) => before[key] !== after[key]);
  return Object.fromEntries(changed.map((key) => [key, after[key] ?? deleteField()]));
}

/** The clock on a day. A day that is over has passed whole, and one ahead not at all. */
function nowOn(date: string, clock: { date: string; minutes: TimeMin }): TimeMin {
  if (date === clock.date) return clock.minutes;
  return date < clock.date ? MINUTES_PER_DAY - 1 : -1;
}

export type SaveDayOptions = {
  /** Reads what else this save touches, and returns the writes for it. */
  alongside?: (tx: Transaction) => Promise<() => void>;
  /** What to send, without the step, when there is no connection. Omitted: the save is refused. */
  offline?: () => Promise<Sent>;
};

/** Boxed, because a write made offline settles only once the server has it. */
export type Sent = { sent: Promise<void> };

/** Fix the past, then make the change. */
export function saveDay(
  db: Firestore,
  childId: string,
  day: string | (() => Promise<string | undefined>),
  change: DayChange,
  { alongside, offline }: SaveDayOptions = {},
): Promise<void> {
  const clock = { date: currentLocalDate(), minutes: currentLocalMinutes() };
  const step = async () => {
    const dayId = typeof day === "string" ? day : await reached(day());
    await runWithToken(db, async (tx) => {
      const [before, writeAlongside] = await reached(
        Promise.all([
          dayId === undefined ? undefined : readDay(tx, db, childId, dayId),
          alongside?.(tx),
          waitForPendingWrites(db),
        ]),
      );
      if (before) {
        const settings = before.settings ?? makeDefaultSettings(childId);
        // Without settings no forecast was ever shown, so none has passed.
        const now = before.settings ? nowOn(before.day.date, clock) : -1;
        const state = { ...before, settings };
        writeDay(tx, db, childId, { ...before, settings }, applyChange(state, change, now));
      } else {
        writeWithoutDay(tx, db, childId, change);
      }
      writeAlongside?.();
    });
  };
  return inOrder(db, () => orOffline(step, offline));
}

/** No day is open, or its doc is not there yet, so nothing has been forecast on it. */
function writeWithoutDay(tx: Transaction, db: Firestore, childId: string, change: DayChange) {
  if (change.kind === "settings") tx.set(settingsRef(db, childId), change.settings);
  else if (change.kind === "save") {
    tx.set(eventRef(db, childId, change.event.dayId, change.event.id), change.event);
  } else throw new Error(`${change.kind}: there is no such day`);
}

const latest = new WeakMap<Firestore, Promise<unknown>>();

/** This phone's saves land in the order they were made: settings are written whole. */
async function inOrder(db: Firestore, save: () => Promise<Sent | void>): Promise<void> {
  const result = (latest.get(db) ?? Promise.resolve()).then(save);
  latest.set(
    db,
    result.catch(() => {}),
  );
  await (
    await result
  )?.sent;
}

async function orOffline(
  step: () => Promise<void>,
  offline: (() => Promise<Sent>) | undefined,
): Promise<Sent | void> {
  try {
    if (navigator.onLine === false) throw new NoConnectionError();
    await step();
  } catch (error) {
    if (!isNoConnection(error)) throw error;
    if (!offline) throw new NoConnectionError();
    return offline();
  }
}

function isNoConnection(error: unknown): boolean {
  if (error instanceof NoConnectionError) return true;
  const code = (error as { code?: unknown } | null)?.code;
  return code === "unavailable" || code === "auth/network-request-failed";
}

/** Fails at once when the server is out of reach, instead of after the SDK's five tries. */
async function reached<T>(reads: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooLong = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new NoConnectionError()), READ_TIMEOUT_MS);
  });
  try {
    return await Promise.race([reads, tooLong]);
  } catch (error) {
    throw isNoConnection(error) ? new NoConnectionError() : error;
  } finally {
    clearTimeout(timer);
  }
}
