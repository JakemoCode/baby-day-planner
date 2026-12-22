"use client";

/**
 * Composite hook for active-day data wiring shared by dashboard and timeline.
 */

import { useCallback, useMemo, useState } from "react";
import type { Firestore } from "firebase/firestore";
import type { Day, Event, OwnershipTemplate, Settings } from "../schemas";
import { useV3Day } from "./useV3Day";
import { useV3Settings } from "./useV3Settings";
import { useV3Events } from "./useV3Events";
import { useV3Templates } from "./useV3Templates";
import { useV3Projection } from "./useV3Projection";
import { forecastIntervalMinutes } from "../engine/bottleIntervalRules";
import { projectDay } from "../engine/projectDay";
import { useDrawer, type DrawerState, type UseDrawerResult } from "./useDrawer";
import { useDayDrawerSuppressions } from "./useDayDrawerSuppressions";
import { useReconcileActiveDay } from "./useReconcileActiveDay";
import { useCurrentLocalDate } from "./useCurrentLocalDate";
import { isOpenDate, updateDayOwnerOverride } from "../repositories/days";
import { createEventOnCalendarDay } from "../repositories/eventRouting";
import { currentLocalDate, currentLocalMinutes } from "../ui/time";

export type UseDayPageStateResult = {
  /** Null until today is open: yesterday is never handed to a page (R14.1). */
  day: Day | null;
  dayLoading: boolean;
  /** Set while the rollover to today keeps failing. */
  rolloverError: Error | undefined;
  settings: Settings | null;
  settingsLoading: boolean;
  actuals: Event[];
  saveEvent: (event: Event) => Promise<void>;
  deleteOptimistic: (eventId: string) => Promise<void>;
  template: OwnershipTemplate | undefined;
  projected: Event[];
  drawer: DrawerState;
  openCreate: UseDrawerResult["openCreate"];
  openEdit: UseDrawerResult["openEdit"];
  close: UseDrawerResult["close"];
  onSave: UseDrawerResult["onSave"];
  onDelete: UseDrawerResult["onDelete"];
};

export function useDayPageState(db: Firestore, childId: string): UseDayPageStateResult {
  const { day: activeDay, loading: activeDayLoading } = useV3Day(childId);
  const { settings, loading: settingsLoading } = useV3Settings(childId);

  // Roll the active day over to today on both dashboard AND timeline (this hook is
  // shared by both). `today` is reactive — it advances at midnight and on app focus —
  // so a view left open overnight auto-advances instead of staying pinned to a stale
  // active day (which mixed yesterday's recorded events with today's fresh ones). §F68.
  const today = useCurrentLocalDate();
  // Null until the settings doc arrives; the hook waits rather than rolling over at a placeholder.
  // Ahead of this phone's date is a phone in a later time zone, and it is open.
  const stale = activeDay !== null && activeDay.date < today;
  const { error } = useReconcileActiveDay(childId, today, settings?.defaultWakeTime ?? null, stale);
  const day = stale ? null : activeDay;
  // With settings, the rollover always opens a day, so having none means it is on its way.
  const dayLoading = activeDayLoading || stale || (!day && settings !== null);
  // Another phone can open today while this one waits to retry.
  const rolloverError = day ? undefined : error;
  const { events, saveEvent, deleteOptimistic } = useV3Events(childId, day?.id ?? "");
  // The hook holds the last day's events until this day's first snapshot.
  const actuals = useMemo(() => events.filter((e) => e.dayId === day?.id), [events, day?.id]);
  const { templates } = useV3Templates(childId);
  const drawerSuppressions = useDayDrawerSuppressions(db, childId, day?.id);

  // DOMAIN §2 midnight rule: a new event saved in the minute after midnight, before
  // `today` advances, must land on the new calendar day. Edits keep their own day.
  const saveNewEvent = useCallback(
    async (event: Event) => {
      const nowDate = currentLocalDate();
      if (!day || !settings || isOpenDate(day.date, nowDate)) {
        await saveEvent(event);
        return;
      }
      await createEventOnCalendarDay(db, childId, event, nowDate, settings.defaultWakeTime);
    },
    [db, childId, day, settings, saveEvent],
  );

  const template = useMemo<OwnershipTemplate | undefined>(() => {
    if (!day?.templateId) return undefined;
    return templates.find((t) => t.id === day.templateId);
  }, [day, templates]);

  const projected = useV3Projection({
    day,
    settings,
    actuals,
    ...(template ? { template } : {}),
  });

  // A drawer left open past midnight holds an event of the day it was opened on.
  const [drawerDayId, setDrawerDayId] = useState<string | undefined>(undefined);
  const anyDrawer = useDrawer({
    saveEvent,
    deleteOptimistic,
    ...(day?.id
      ? {
          setOwnerOverride: (eventKey, owner) =>
            updateDayOwnerOverride(db, childId, day.id, eventKey, owner),
        }
      : {}),
    suppressions: drawerSuppressions,
    saveNewEvent,
    ...(day && settings
      ? {
          forecast: {
            projection: projected,
            intervalMinutes: forecastIntervalMinutes(settings),
            projectWithout: (id: string) =>
              projectDay({
                day,
                settings,
                actuals: actuals.filter((a) => a.id !== id),
                nowMinutes: currentLocalMinutes(),
                ...(template ? { template } : {}),
              }),
          },
        }
      : {}),
  });

  const drawer: DrawerState = day && drawerDayId === day.id ? anyDrawer.drawer : { open: false };
  const openCreate = (template: Event) => {
    setDrawerDayId(day?.id);
    anyDrawer.openCreate(template);
  };
  const openEdit = (event: Event) => {
    setDrawerDayId(day?.id);
    anyDrawer.openEdit(event);
  };

  return {
    day,
    dayLoading,
    rolloverError,
    settings,
    settingsLoading,
    actuals,
    saveEvent,
    deleteOptimistic,
    template,
    projected,
    drawer,
    openCreate,
    openEdit,
    close: anyDrawer.close,
    onSave: anyDrawer.onSave,
    onDelete: anyDrawer.onDelete,
  };
}
