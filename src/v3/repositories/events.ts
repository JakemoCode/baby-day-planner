/**
 * V3 events repository. Path-compatible with V2
 * (`children/{childId}/days/{dayId}/events/{eventId}`).
 */

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  type Firestore,
} from "firebase/firestore";
import { eventPath, eventsCollectionPath } from "@/lib/firestore/paths";
import { v3EventConverter } from "../firestore/converters";
import { annotationTime } from "../lib/annotationTime";
import type { Event } from "../schemas";

export function eventRef(db: Firestore, childId: string, dayId: string, eventId: string) {
  return doc(db, eventPath(childId, dayId, eventId)).withConverter(v3EventConverter);
}

function eventsRef(db: Firestore, childId: string, dayId: string) {
  return collection(db, eventsCollectionPath(childId, dayId)).withConverter(v3EventConverter);
}

export async function createEvent(db: Firestore, childId: string, event: Event): Promise<void> {
  await setDoc(eventRef(db, childId, event.dayId, event.id), event);
}

export async function updateEvent(
  db: Firestore,
  childId: string,
  dayId: string,
  eventId: string,
  patch: Partial<Event>,
): Promise<void> {
  await updateDoc(eventRef(db, childId, dayId, eventId), patch);
}

export async function deleteEvent(
  db: Firestore,
  childId: string,
  dayId: string,
  eventId: string,
): Promise<void> {
  await deleteDoc(eventRef(db, childId, dayId, eventId));
}

export async function listEvents(db: Firestore, childId: string, dayId: string): Promise<Event[]> {
  const q = query(eventsRef(db, childId, dayId), orderBy("startTime"));
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data());
}

/** Rejects when offline, instead of answering from a cache that can miss the other phone's events. */
export async function listEventsFromServer(
  db: Firestore,
  childId: string,
  dayId: string,
): Promise<Event[]> {
  const snap = await getDocsFromServer(eventsRef(db, childId, dayId));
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
    const losers = sorted.slice(1);
    await Promise.all(losers.map((l) => deleteEvent(db, childId, dayId, l.id)));
    for (const loser of losers) deleted.push(loser.id);
  }
  return { deleted };
}
