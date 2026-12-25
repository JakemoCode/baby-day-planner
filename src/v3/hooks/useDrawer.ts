"use client";

/**
 * Manages drawer state and the projected-event re-save protocol.
 * A projected save is re-keyed by `docIdForSave`: `recorded_${eventKey}` except for bottles
 * (random nap re-IDs caused intermittent wake-window owner bugs).
 */

import { useState } from "react";
import type { Event } from "../schemas";
import { docIdForSave, isEngineEmittedId, ownerOverrideKeyFor } from "../lib/eventConventions";
import { passedForecastId } from "../lib/fixPast";
import { intoFirstProjectedSlot } from "../lib/realizeForecast";
import { withoutDreamFeedLabel } from "../ui/dreamFeedLabel";
import { currentLocalMinutes, minutesOnDay } from "../ui/time";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type DrawerState =
  | { open: false }
  | { open: true; mode: "create"; template: Event }
  | { open: true; mode: "edit"; event: Event };

/**
 * Translates a drawer-delete on a projected event into a per-day suppression write.
 * Multiple matchers can fire; the recorded-doc delete is independent and always runs.
 */
export type DrawerSuppression = {
  matches: (event: Event) => boolean;
  apply: (event: Event) => Promise<void> | void;
};

export type UseDrawerResult = {
  drawer: DrawerState;
  openCreate: (template: Event) => void;
  openEdit: (event: Event) => void;
  close: () => void;
  onSave: (event: Event) => Promise<void>;
  onDelete: (event: Event) => Promise<void>;
};

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

type UseDrawerOptions = {
  /** Write a single event. `source` is the event it edits; absent for a new one. */
  saveEvent: (event: Event, source?: Event) => Promise<void> | void;
  /** Delete by doc id. A passed forecast has the id its first save gives it. */
  deleteEvent: (eventId: string) => Promise<void> | void;
  /**
   * When provided, owner-only edits on projected events route here instead of
   * saveEvent, keeping the cascade free to re-project times.
   */
  setOwnerOverride?: (eventKey: string, owner: Event["owner"]) => Promise<void> | void;
  /** Per-day suppression rules; "delete" on these means "skip today". See {@link DrawerSuppression}. */
  suppressions?: DrawerSuppression[];
  /**
   * Create-mode override (DOMAIN §2 midnight rule). When provided, a NEW event
   * routes here instead of `saveEvent` so it can land on the calendar day its
   * clock time falls on. Edits always use `saveEvent` (they keep their day).
   */
  saveNewEvent?: (event: Event) => Promise<void> | void;
  /** The projection the drawer is opened over. A new nap takes the first forecast slot in it (R3.12). */
  projection?: readonly Event[];
  /** The date of the day on screen, which for up to a minute after midnight is yesterday. */
  dayDate?: string;
};

const NO_PROJECTION: readonly Event[] = [];

export function useDrawer({
  saveEvent,
  deleteEvent,
  setOwnerOverride,
  suppressions = [],
  saveNewEvent,
  projection = NO_PROJECTION,
  dayDate,
}: UseDrawerOptions): UseDrawerResult {
  const [drawer, setDrawer] = useState<DrawerState>({ open: false });

  const openCreate = (template: Event) => {
    setDrawer({ open: true, mode: "create", template });
  };

  const openEdit = (event: Event) => {
    setDrawer({ open: true, mode: "edit", event });
  };

  const close = () => {
    setDrawer({ open: false });
  };

  // A write can land after its drawer was cancelled and another opened. Every open
  // stores a new object, so identity tells them apart even for the same event.
  const closeOwnDrawer = () => {
    setDrawer((current) => (current === drawer ? { open: false } : current));
  };

  const toStore = (shown: Event, source?: Event): Event => {
    const event = withoutDreamFeedLabel(shown);
    if (event.type === "nap" && !source)
      return intoFirstProjectedSlot({ saved: event, projection });
    return event;
  };

  const onSave = async (event: Event) => {
    if (drawer.open && drawer.mode === "edit") {
      const originalId = drawer.event.id;
      const source = drawer.event;
      // Projected (engine-emitted `proj_` id) ⇔ not-yet-persisted. The write seam
      // (v3EventConverter.toFirestore) refuses to persist a `proj_` id, so this is
      // ground-truth, not a heuristic — see §F59 / BOTTLE_SPEC §3.1.
      const isActual = !isEngineEmittedId(originalId);
      // Owner-only edit on a projected event: route to Day.ownerOverrides so the cascade
      // stays free to re-project times. saveEvent would anchor the slot as "recorded".
      if (
        !isActual &&
        setOwnerOverride &&
        source.lifecycle.state === "projected" &&
        isOwnerOnlyEdit(source, event)
      ) {
        // Bottles key the override by chronological position (§F66 / ADR-0007);
        // naps/wake/bedtime key by their stable eventKey.
        await setOwnerOverride(ownerOverrideKeyFor(event), event.owner);
        closeOwnDrawer();
        return;
      }
      const toSave = { ...toStore(event, source), id: docIdForSave(originalId, event) };
      // A nap changed to bedtime is a new event: the nap's doc is already deleted.
      await (event.type === source.type ? saveEvent(toSave, source) : saveEvent(toSave));
    } else {
      await (saveNewEvent ?? saveEvent)(drawer.open ? toStore(event) : event);
    }
    closeOwnDrawer();
  };

  // Returns true only when owner changed AND all other fields are identical.
  // JSON.stringify is safe: OwnerRef is a flat object.
  function isOwnerOnlyEdit(source: Event, edited: Event): boolean {
    if (source.startTime !== edited.startTime) return false;
    if (source.endTime !== edited.endTime) return false;
    if (source.amountOz !== edited.amountOz) return false;
    if (source.label !== edited.label) return false;
    return JSON.stringify(source.owner) !== JSON.stringify(edited.owner);
  }

  const onDelete = async (event: Event) => {
    if (drawer.open && drawer.mode === "edit") {
      const originalId = drawer.event.id;
      const docId = isEngineEmittedId(originalId)
        ? passedForecastId(drawer.event, dayDate ? minutesOnDay(dayDate) : currentLocalMinutes())
        : event.id;
      if (docId !== undefined) await deleteEvent(docId);
      // Run suppressions; both the doc-delete above and these are independent and can both fire.
      for (const s of suppressions) {
        if (s.matches(event)) await s.apply(event);
      }
    }
    closeOwnDrawer();
  };

  return { drawer, openCreate, openEdit, close, onSave, onDelete };
}
