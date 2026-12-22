"use client";

import { useEffect, useState } from "react";
import type { Event, TimeMin } from "@/v3/schemas";
import { reduceLifecycle } from "@/v3/lifecycle";
import { isInProgress } from "@/v3/lib/effectiveEnd";
import { isRenderSynthetic } from "@/v3/lib/syntheticEvents";
import { nextBottle, nextSleep, projectedBedtime } from "@/v3/selectors";
import { nextDashboardEvent, pumpTotalOz } from "@/v3/components/Dashboard/dashboardStats";
import { useNowMinutes } from "@/hooks/useNowMinutes";
import { useV3TomorrowPlan } from "@/v3/hooks/useV3TomorrowPlan";
import { useDayPageState } from "@/v3/hooks/useDayPageState";
import { isEngineEmittedId, recordedIdForEvent } from "@/v3/lib/eventConventions";
import { promoteFromPlan, rolloverToToday, startNewDay } from "@/v3/repositories/days";
import { isPromotable } from "@/v3/repositories/tomorrowPlans";
import { forecastSnapshotDocs } from "@/v3/lib/forecastSnapshot";
import { deleteEvent, listEvents, reconcileDuplicateEventDocs } from "@/v3/repositories/events";
import { db } from "@/lib/firebase/client";
import { DashboardSkeleton } from "@/v3/components/Dashboard/DashboardSkeleton";
import { DrawerShell } from "@/v3/components/shared/DrawerShell";
import { ActionButton } from "@/v3/components/Dashboard/ActionButton";
import { NowBanner } from "@/v3/components/Dashboard/NowBanner";
import { ContextualActionButton } from "@/v3/components/Dashboard/ContextualActionButton";
import { NextBottlePanel } from "@/v3/components/Dashboard/NextBottlePanel";
import { NextEventCard } from "@/v3/components/Dashboard/NextEventCard";
import { NextSleepPanel } from "@/v3/components/Dashboard/NextSleepPanel";
import { PumpVolumeCard } from "@/v3/components/Dashboard/PumpVolumeCard";
import { StartDayButton } from "@/v3/components/Dashboard/StartDayButton";
import { WakeConfirmSheet } from "@/v3/components/Dashboard/WakeConfirmSheet";
import styles from "./page.module.css";
import { useCurrentChild } from "@/v3/context/ChildProvider";
import { currentLocalDate as todayDate, formatTimeForDisplay } from "@/v3/ui/time";

type FailedWake = { date: string; wakeTime: TimeMin; confirmedAt: TimeMin };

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
  const [wakeSheetOpen, setWakeSheetOpen] = useState(false);
  const [failedWake, setFailedWake] = useState<FailedWake | null>(null);

  const rolloverAlert = rolloverError && (
    <p role="alert" className={styles.alert}>
      Today has not started because it could not be saved. Trying again.
    </p>
  );

  // Show skeleton until day+settings arrive. `wakeTime === undefined` is the gate
  // (not `!wakeTime`) because wakeTime:0 is valid (midnight).
  if (dayLoading || settingsLoading || !settings || !day || day.wakeTime === undefined) {
    return (
      <>
        {rolloverAlert && <div className={styles.page}>{rolloverAlert}</div>}
        <DashboardSkeleton />
      </>
    );
  }

  const next = nextDashboardEvent(projected, nowMinutes);

  // §F67: the panel announces the next upcoming bottle (any distance out).
  const upcomingBottle = nextBottle(projected, nowMinutes);
  const ns = nextSleep(projected, nowMinutes);
  // Use `projected` (not `actuals`) to surface engine-auto-promoted in-progress naps.
  // Filter out render-synthetic putdown chips — they inherit the parent's lifecycle
  // and would falsely trigger "End nap" before the real nap starts.
  const inProgressNap = projected.find(
    (e) => e.type === "nap" && !isRenderSynthetic(e) && isInProgress(e, settings, nowMinutes),
  );
  // Bedtime in-progress is lifecycle-based, not time-windowed — a recorded bedtime
  // that started at 8 PM appears "in-progress" next morning until the wake CTA fires.
  const inProgressBedtime = actuals.find(
    (e) => e.type === "bedtime" && e.lifecycle.state === "recorded",
  );
  const bedtime = projectedBedtime(projected);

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
  const handleConfirmWake = async (wakeTime: TimeMin, confirmedAt = nowMinutes) => {
    setWakeSheetOpen(false);
    setFailedWake(null);
    const today = todayDate();
    try {
      await rolloverToToday(db, CHILD_ID, {
        today,
        defaultWakeTime: settings.defaultWakeTime,
        confirmedWakeTime: wakeTime,
        nowMinutes: confirmedAt,
        ...(day.templateId ? { templateId: day.templateId } : {}),
        // Used only when this confirm is itself the rollover: projections are ephemeral,
        // and the midnight rollover has none to freeze into history.
        freezeForecast: forecastSnapshotDocs(projected, day.id),
      });
    } catch (err) {
      console.error("[dashboard] wake confirm failed", err);
      setFailedWake({ date: today, wakeTime, confirmedAt });
    }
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
    <div className={styles.page}>
      {rolloverAlert}
      {/* Outlives the bedtime: a retried rollover can close it at the default wake time. */}
      {failedWake?.date === todayDate() && (
        <div className={styles.actions}>
          <p role="alert" className={styles.alert}>
            The {formatTimeForDisplay(failedWake.wakeTime)} wake time did not save.
          </p>
          <div className={styles.actionsRow}>
            <ActionButton
              variant="primary"
              onClick={() => handleConfirmWake(failedWake.wakeTime, failedWake.confirmedAt)}
            >
              Try again
            </ActionButton>
            <ActionButton variant="secondary" onClick={() => setFailedWake(null)}>
              Dismiss
            </ActionButton>
          </div>
        </div>
      )}
      <NowBanner
        {...(inProgressNap ? { inProgressNap } : {})}
        {...(inProgressBedtime ? { inProgressBedtime } : {})}
        owners={settings.owners}
        nowMinutes={nowMinutes}
      />
      <NextEventCard
        event={next}
        nowMinutes={nowMinutes}
        owners={settings.owners}
        putdownLeadMinutes={settings.putdownLeadMinutes}
      />
      <NextBottlePanel
        nextBottle={upcomingBottle}
        events={projected}
        nowMinutes={nowMinutes}
        owners={settings.owners}
      />
      <NextSleepPanel
        nextSleep={ns}
        bedtime={bedtime}
        actuals={actuals}
        nowMinutes={nowMinutes}
        putdownLeadMinutes={settings.putdownLeadMinutes}
        owners={settings.owners}
      />
      {/* `projected` (not `actuals`) so scheduled pumps from pumpTimes (R9.1) show the
          card before any volume is recorded; recorded pumps carry the volume that sums. */}
      {projected.some((e) => e.type === "pump") && (
        <PumpVolumeCard totalOz={pumpTotalOz(projected)} />
      )}

      <div className={styles.actions}>
        <ContextualActionButton
          inProgressNap={inProgressNap}
          inProgressBedtime={inProgressBedtime}
          nowMinutes={nowMinutes}
          onEndNap={handleEndNap}
          onWakeRequest={() => setWakeSheetOpen(true)}
        />
        {process.env.NODE_ENV === "development" && (
          <div className={styles.actionsRow}>
            <StartDayButton hasTomorrowPlan={hasTomorrowPlan} onStart={handleStartDay} />
          </div>
        )}
      </div>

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

      {/* Conditional mount ensures each open gets a fresh nowMinutes initial value. */}
      {wakeSheetOpen && (
        <WakeConfirmSheet
          nowMinutes={nowMinutes}
          onConfirm={(wakeTime) => handleConfirmWake(wakeTime)}
          onCancel={() => setWakeSheetOpen(false)}
        />
      )}
    </div>
  );
}
