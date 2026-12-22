"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { db } from "@/lib/firebase/client";
import {
  createEvent as createEventRepo,
  deleteEvent as deleteEventRepo,
  updateEvent as updateEventRepo,
  watchEvents,
} from "../repositories/events";
import type { Event } from "../schemas";

export type UseV3EventsResult = {
  events: Event[];
  loading: boolean;
  saveEvent: (event: Event) => Promise<void>;
  deleteOptimistic: (eventId: string) => Promise<void>;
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

  // Ref keeps saveEvent's identity stable across Firestore ticks without re-creating the callback.
  const eventsRef = useRef(events);
  useEffect(() => {
    eventsRef.current = events;
  }, [events]);

  useEffect(() => {
    // No dayId yet: skip subscription to avoid hitting Firestore with a placeholder id.
    if (!dayId) return;
    return watchEvents(db, childId, dayId, (next) => {
      setLoaded({ subscription, events: next });
    });
  }, [childId, dayId, subscription]);

  // Optimistic edits apply only to a list this subscription has delivered; before
  // that the write's own snapshot brings the event in.
  const patchEvents = useCallback(
    (patch: (events: Event[]) => Event[]) =>
      setLoaded((prev) =>
        prev?.subscription === subscription ? { subscription, events: patch(prev.events) } : prev,
      ),
    [subscription],
  );

  const createOptimistic = useCallback(
    async (event: Event) => {
      patchEvents((prev) => [...prev, event].sort((a, b) => a.startTime - b.startTime));
      await createEventRepo(db, childId, event);
    },
    [childId, patchEvents],
  );

  const updateOptimistic = useCallback(
    async (eventId: string, patch: Partial<Event>) => {
      patchEvents((prev) => prev.map((e) => (e.id === eventId ? { ...e, ...patch } : e)));
      await updateEventRepo(db, childId, dayId, eventId, patch);
    },
    [childId, dayId, patchEvents],
  );

  const deleteOptimistic = useCallback(
    async (eventId: string) => {
      patchEvents((prev) => prev.filter((e) => e.id !== eventId));
      await deleteEventRepo(db, childId, dayId, eventId);
    },
    [childId, dayId, patchEvents],
  );

  // Routes create vs update by id presence in local actuals (via ref).
  // Contract: callers must preserve the event's id to route to update; saveEvent does not re-ID.
  // Full-event rewrite on update — stale tabs could clobber drifted server values.
  const saveEvent = useCallback(
    async (event: Event) => {
      const isExisting = eventsRef.current.some((e) => e.id === event.id);
      if (isExisting) {
        await updateOptimistic(event.id, event);
      } else {
        await createOptimistic(event);
      }
    },
    [createOptimistic, updateOptimistic],
  );

  return { events, loading, saveEvent, deleteOptimistic };
}
