"use client";

import { useEffect } from "react";
import type { Event } from "@/v3/schemas";
import { reduceLifecycle } from "@/v3/lifecycle";
import { isInProgress } from "@/v3/lib/effectiveEnd";
import { isRenderSynthetic } from "@/v3/lib/syntheticEvents";
import {
  awakeSince,
  bottleTotals,
  comingUp,
  lastBottle,
  napTotals,
  nextDashboardEvent,
  pumpTotals,
} from "@/v3/components/Dashboard/dashboardStats";
import { useNowMinutes } from "@/hooks/useNowMinutes";
import { useV3TomorrowPlan } from "@/v3/hooks/useV3TomorrowPlan";
import { useDayPageState } from "@/v3/hooks/useDayPageState";
import { isEngineEmittedId, recordedIdForEvent } from "@/v3/lib/eventConventions";
import { promoteFromPlan, startNewDay } from "@/v3/repositories/days";
import { isPromotable } from "@/v3/repositories/tomorrowPlans";
import { deleteEvent, listEvents, reconcileDuplicateEventDocs } from "@/v3/repositories/events";
import { db } from "@/lib/firebase/client";
import { DashboardSkeleton } from "@/v3/components/Dashboard/DashboardSkeleton";
import { RolloverFailed } from "@/v3/components/shared/RolloverFailed";
import { DrawerShell } from "@/v3/components/shared/DrawerShell";
import { AddEventFAB } from "@/v3/components/shared/AddEventFAB";
import { ComingUp } from "@/v3/components/Dashboard/ComingUp";
import { NextEventCard } from "@/v3/components/Dashboard/NextEventCard";
import { Scoreboard } from "@/v3/components/Dashboard/Scoreboard";
import { StateLine } from "@/v3/components/Dashboard/StateLine";
import { StartDayButton } from "@/v3/components/Dashboard/StartDayButton";
import styles from "./page.module.css";
import { useCurrentChild } from "@/v3/context/ChildProvider";
import { currentLocalDate as todayDate, formatHoursMinutes } from "@/v3/ui/time";

export default function DashboardPage() {
  const CHILD_ID = useCurrentChild().id;
  const nowMinutes = useNowMinutes();
  const {
    day,
    dayLoading,
    rolloverError,
    settings,
    settingsLoading,
    actuals,
    saveEvent,
    projected,
    drawer,
    openCreate,
    openEdit,
    close,
    onSave,
    onDelete,
  } = useDayPageState(db, CHILD_ID);
  // Day reconcile now lives in useDayPageState (shared by dashboard + timeline).
  // One-shot orphan cleanup: removes duplicate Firestore event docs sharing (type, eventKey). Idempotent.
  useEffect(() => {
    if (!day?.id) return;
    void reconcileDuplicateEventDocs(db, CHILD_ID, day.id);
  }, [CHILD_ID, day?.id]);
  // Supplies the dev StartDayButton with today's confirmed plan for re-promotion.
  const { plan: todaysPlan } = useV3TomorrowPlan(CHILD_ID, todayDate());
  const hasTomorrowPlan = isPromotable(todaysPlan);

  if (rolloverError) return <RolloverFailed />;

  // Show skeleton until day+settings arrive. `wakeTime === undefined` is the gate
  // (not `!wakeTime`) because wakeTime:0 is valid (midnight).
  if (dayLoading || settingsLoading || !settings || !day || day.wakeTime === undefined) {
    return <DashboardSkeleton />;
  }

  const next = nextDashboardEvent(projected, nowMinutes);
  const later = comingUp(projected, nowMinutes).filter((e) => e.id !== next?.id);
  // Totals read the projection, where a forecast the clock has passed counts as having happened
  // (ADR-0006, DOMAIN §2). Forecast pumps carry no volume, so they add nothing until logged (R9.1).
  const fed = bottleTotals(projected, nowMinutes);
  const pumped = projected.some((e) => e.type === "pump")
    ? pumpTotals(projected, nowMinutes)
    : undefined;
  const naps = napTotals(projected, nowMinutes);
  const last = lastBottle(projected, nowMinutes);
  // Use `projected` (not `actuals`) to surface engine-auto-promoted in-progress naps.
  // Filter out render-synthetic putdown chips — they inherit the parent's lifecycle
  // and would falsely trigger "End nap" before the real nap starts.
  const inProgressNap = projected.find(
    (e) => e.type === "nap" && !isRenderSynthetic(e) && isInProgress(e, settings, nowMinutes),
  );
  // A recorded bedtime has started only once the clock reaches it: `recorded` also covers one
  // saved for later. Read from `projected` so a forecast bedtime the clock has passed counts.
  const bedtimeStarted = projected.find(
    (e) =>
      e.type === "bedtime" &&
      !isRenderSynthetic(e) &&
      e.lifecycle.state === "recorded" &&
      e.startTime <= nowMinutes,
  );
  // A forecast bedtime gives way to a nap that is still running; a logged one does not.
  const inProgressBedtime =
    bedtimeStarted && inProgressNap && isEngineEmittedId(bedtimeStarted.id)
      ? undefined
      : bedtimeStarted;

  // Only rewrite to the deterministic id when the source is an engine projection —
  // never overwrite an actual's original doc id (would orphan legacy docs).
  const handleEndNap = async (event: Event, endTime: number) => {
    if (!day || day.id === "") return;
    // §F59 / ADR-0007: re-key an engine projection to its durable recorded id.
    const id = isEngineEmittedId(event.id) ? recordedIdForEvent(event) : event.id;
    await saveEvent({
      ...event,
      id,
      endTime,
      lifecycle: reduceLifecycle(event.lifecycle, { type: "TIME_EDIT", at: endTime }),
    });
  };
  const handleStartDay = async ({ useTomorrowPlan }: { useTomorrowPlan: boolean }) => {
    // Dev-only: delete all events before replacing the day doc to avoid subcollection collision
    // on the deterministic dayId when rolling over on the same calendar date.
    if (day?.id) {
      const existing = await listEvents(db, CHILD_ID, day.id);
      await Promise.all(existing.map((e) => deleteEvent(db, CHILD_ID, day.id, e.id)));
    }
    if (useTomorrowPlan && isPromotable(todaysPlan)) {
      await promoteFromPlan(db, CHILD_ID, todaysPlan, settings.defaultWakeTime);
      return;
    }
    await startNewDay(db, CHILD_ID, {
      newDate: todayDate(),
      newWakeTime: settings.defaultWakeTime,
    });
  };

  return (
    <>
      <Scoreboard fed={fed} pumped={pumped} />
      <div className={styles.page}>
        <StateLine
          inProgressNap={inProgressNap}
          inProgressBedtime={inProgressBedtime}
          awakeSince={awakeSince(projected, day.wakeTime, nowMinutes)}
          nowMinutes={nowMinutes}
          onEndNap={handleEndNap}
        />
        <NextEventCard
          event={next}
          nowMinutes={nowMinutes}
          owners={settings.owners}
          putdownLeadMinutes={settings.putdownLeadMinutes}
          onRecord={openEdit}
        />
        <ComingUp
          events={later}
          nowMinutes={nowMinutes}
          putdownLeadMinutes={settings.putdownLeadMinutes}
        />
        <p className={styles.soFar}>
          {naps.count} {naps.count === 1 ? "nap" : "naps"}, {formatHoursMinutes(naps.totalMinutes)}
          {last &&
            ` · last bottle ${last.amountOz ?? 0} oz, ${formatHoursMinutes(Math.max(0, nowMinutes - last.startTime))} ago`}
        </p>

        {process.env.NODE_ENV === "development" && (
          <StartDayButton hasTomorrowPlan={hasTomorrowPlan} onStart={handleStartDay} />
        )}
      </div>

      <AddEventFAB
        dayId={day.id}
        actuals={actuals}
        settings={settings}
        nowMinutes={nowMinutes}
        projected={projected}
        onCreate={openCreate}
      />

      <DrawerShell
        drawer={drawer}
        settings={settings}
        day={day}
        nowMinutes={nowMinutes}
        projected={projected}
        onSave={onSave}
        onDelete={onDelete}
        onCancel={close}
      />
    </>
  );
}
