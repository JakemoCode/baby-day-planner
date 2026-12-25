"use client";

import { useCallback, useEffect, useState } from "react";
import { db } from "@/lib/firebase/client";
import {
  deleteEvent as deleteEventRepo,
  saveEvent as saveEventRepo,
  watchEvents,
} from "../repositories/events";
import type { Event } from "../schemas";

export type UseV3EventsResult = {
  events: Event[];
  loading: boolean;
  /** `source` is the event this one edits. */
  saveEvent: (event: Event, source?: Event) => Promise<void>;
  deleteEvent: (eventId: string) => Promise<void>;
};

// Stable empty list, so the gap before a day's first snapshot does not re-run downstream memos.
const NO_EVENTS: Event[] = [];

type Loaded = { subscription: string; events: Event[] };

export function useV3Events(childId: string, dayId: string): UseV3EventsResult {
  // Events carry the subscription they came from. Recorded ids are positional
  // (`rec_bedtime`), so the previous day's list must never stand in for this one's.
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const subscription = `${childId}/${dayId}`;
  const current = loaded?.subscription === subscription ? loaded : null;
  const events = current?.events ?? NO_EVENTS;
  const loading = current === null;

  useEffect(() => {
    // No dayId yet: skip subscription to avoid hitting Firestore with a placeholder id.
    if (!dayId) return;
    return watchEvents(db, childId, dayId, (next) => {
      setLoaded({ subscription, events: next });
    });
  }, [childId, dayId, subscription]);

  // The snapshot shows a save, at once when offline. Nothing is drawn ahead of it: the event alone,
  // without the bottles its save fixes, would move the past for a moment.
  const saveEvent = useCallback(
    (event: Event, source?: Event) => saveEventRepo(db, childId, event, source),
    [childId],
  );

  const deleteEvent = useCallback(
    (eventId: string) => deleteEventRepo(db, childId, dayId, eventId),
    [childId, dayId],
  );

  return { events, loading, saveEvent, deleteEvent };
}
