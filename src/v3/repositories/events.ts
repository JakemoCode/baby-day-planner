/**
 * V3 events repository. Path-compatible with V2
 * (`children/{childId}/days/{dayId}/events/{eventId}`).
 */

import {
  deleteField,
  getDocFromCache,
  getDocs,
  increment,
  onSnapshot,
  orderBy,
  query,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import { annotationTime } from "../lib/annotationTime";
import { isEngineEmittedId } from "../lib/eventConventions";
import { bottleToStore, passedForecastId } from "../lib/fixPast";
import { NoConnectionError } from "../lib/saveRefusal";
import type { Event } from "../schemas";
import { currentLocalMinutes, minutesOnDay } from "../ui/time";
import { saveDay, type Sent } from "./daySave";
import { dayRef, eventRef, eventsRef } from "./refs";

/** Save a new event, or an edit of `source`. Refused if the other phone has deleted `source`. */
export function saveEvent(
  db: Firestore,
  childId: string,
  event: Event,
  source?: Event,
): Promise<void> {
  return saveDay(
    db,
    childId,
    event.dayId,
    { kind: "save", event, ...(source ? { source } : {}) },
    { offline: () => sendEvent(db, childId, event, source) },
  );
}

export function deleteEvent(
  db: Firestore,
  childId: string,
  dayId: string,
  eventId: string,
): Promise<void> {
  return deleteEvents(db, childId, dayId, [eventId]);
}

function deleteEvents(db: Firestore, childId: string, dayId: string, ids: string[]): Promise<void> {
  return saveDay(
    db,
    childId,
    dayId,
    { kind: "delete", ids },
    { offline: () => sendDelete(db, childId, dayId, ids) },
  );
}

/** With no connection the event is sent without the step (BOTTLE_IDENTITY_SCOPE.md §4). */
async function sendEvent(
  db: Firestore,
  childId: string,
  event: Event,
  source: Event | undefined,
): Promise<Sent> {
  const day = await cachedDay(db, childId, event.dayId);
  const now = day ? minutesOnDay(day.date) : currentLocalMinutes();
  const forecast = source && isEngineEmittedId(source.id);
  const editedId = forecast ? passedForecastId(source, now) : source?.id;
  // Only the step can store a passed forecast, so an edit of one has no doc to change.
  if (forecast && editedId && !(await cachedEvent(db, childId, event.dayId, editedId))) {
    throw new NoConnectionError();
  }
  const id = editedId ?? event.id;
  const stored = event.type === "bottle" ? bottleToStore(event, source, now) : event;
  const ref = eventRef(db, childId, event.dayId, id);
  const batch = writeBatch(db);
  // An update fails on a doc the other phone deleted, so it cannot bring one back.
  if (editedId) batch.update(ref, { ...clearedOn(event), ...stored, id });
  else batch.set(ref, stored, { merge: true });
  return sendWithDay(db, childId, event.dayId, batch);
}

/** An update merges, so a bottle's own marks go only when they are named. */
function clearedOn(event: Event) {
  if (event.type !== "bottle") return {};
  const gone = deleteField();
  return {
    amountOz: gone,
    passedForecast: gone,
    reforecast: gone,
    movedFrom: gone,
    realizedForecast: gone,
  };
}

/** Never a bottle: without the step, the forecast could put it back. */
async function sendDelete(
  db: Firestore,
  childId: string,
  dayId: string,
  ids: string[],
): Promise<Sent> {
  const events = await Promise.all(ids.map((id) => cachedEvent(db, childId, dayId, id)));
  if (events.some((e) => !e || e.type === "bottle")) throw new NoConnectionError();
  const batch = writeBatch(db);
  for (const id of ids) batch.delete(eventRef(db, childId, dayId, id));
  return sendWithDay(db, childId, dayId, batch);
}

/** Raises the save counter with the write, so a save under way on the other phone sees it land. */
async function sendWithDay(
  db: Firestore,
  childId: string,
  dayId: string,
  batch: ReturnType<typeof writeBatch>,
): Promise<Sent> {
  if (await cachedDay(db, childId, dayId)) {
    batch.update(dayRef(db, childId, dayId), { saveCount: increment(1) });
  }
  return { sent: batch.commit() };
}

async function cachedDay(db: Firestore, childId: string, dayId: string) {
  const snap = await getDocFromCache(dayRef(db, childId, dayId)).catch(() => undefined);
  return snap?.data();
}

async function cachedEvent(db: Firestore, childId: string, dayId: string, id: string) {
  const snap = await getDocFromCache(eventRef(db, childId, dayId, id)).catch(() => undefined);
  return snap?.data();
}

export async function listEvents(db: Firestore, childId: string, dayId: string): Promise<Event[]> {
  const q = query(eventsRef(db, childId, dayId), orderBy("startTime"));
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data());
}

export function watchEvents(
  db: Firestore,
  childId: string,
  dayId: string,
  cb: (events: Event[]) => void,
): () => void {
  const q = query(eventsRef(db, childId, dayId), orderBy("startTime"));
  return onSnapshot(q, (snap) => {
    cb(snap.docs.map((d) => d.data()));
  });
}

/**
 * Detect and remove duplicate docs sharing `(type, eventKey)`. Keeps the
 * most-recently-annotated; mirrors Pass 0 dedup in renderProjection.ts, bottles
 * exempt (ADR-0007: a bottle's identity is its doc id). Idempotent; returns deleted doc ids.
 */
export async function reconcileDuplicateEventDocs(
  db: Firestore,
  childId: string,
  dayId: string,
): Promise<{ deleted: string[] }> {
  const events = await listEvents(db, childId, dayId);
  const groups = new Map<string, Event[]>();
  for (const e of events) {
    if (!e.eventKey || e.type === "bottle") continue;
    const key = `${e.type}:${e.eventKey}`;
    const list = groups.get(key) ?? [];
    list.push(e);
    groups.set(key, list);
  }
  const deleted: string[] = [];
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const sorted = [...group].sort((a, b) => {
      const aT = annotationTime(a);
      const bT = annotationTime(b);
      if (aT !== bT) return bT - aT; // descending: winner first
      return a.id < b.id ? -1 : 1; // stable tie-break
    });
    deleted.push(...sorted.slice(1).map((loser) => loser.id));
  }
  if (deleted.length > 0) await deleteEvents(db, childId, dayId, deleted);
  return { deleted };
}
