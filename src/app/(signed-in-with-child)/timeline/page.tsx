"use client";

import type { TimeMin } from "@/v3/schemas";
import { useNowMinutes } from "@/hooks/useNowMinutes";
import { useDayPageState } from "@/v3/hooks/useDayPageState";
import { db } from "@/lib/firebase/client";
import { editWakeTime } from "@/v3/repositories/days";
import { LoadingState } from "@/components/shared/LoadingState";
import { RolloverFailed } from "@/v3/components/shared/RolloverFailed";
import { EmptyState } from "@/components/shared/EmptyState";
import { AddEventFAB } from "@/v3/components/shared/AddEventFAB";
import { DrawerShell } from "@/v3/components/shared/DrawerShell";
import { EditableWakeTime } from "@/v3/components/Dashboard/EditableWakeTime";
import { TimelineV3 } from "@/v3/components/Timeline/TimelineV3";
import styles from "./page.module.css";
import { useCurrentChild } from "@/v3/context/ChildProvider";

export default function TimelinePage() {
  const CHILD_ID = useCurrentChild().id;
  const nowMinutes = useNowMinutes();
  const {
    day,
    dayLoading,
    rolloverError,
    settings,
    settingsLoading,
    actuals,
    projected,
    drawer,
    openCreate,
    openEdit,
    close,
    onSave,
    onDelete,
  } = useDayPageState(db, CHILD_ID);

  if (rolloverError) return <RolloverFailed />;

  if (dayLoading || settingsLoading) {
    return (
      <div className={styles.page}>
        <LoadingState label="Loading timeline" />
      </div>
    );
  }

  if (!day || !settings) {
    return (
      <div className={styles.page}>
        <EmptyState title="No active day" body="Start a new day from the dashboard." />
      </div>
    );
  }

  const handleEditWakeTime = async (next: TimeMin) => {
    if (day.wakeTime === undefined) return;
    await editWakeTime(db, CHILD_ID, day.id, next);
  };

  return (
    <div className={styles.page}>
      {day.wakeTime !== undefined && (
        <div className={styles.wakeTimeContainer}>
          <EditableWakeTime
            wakeTime={day.wakeTime}
            onChange={(t) => void handleEditWakeTime(t)}
            variant="card"
          />
        </div>
      )}

      <TimelineV3
        events={projected}
        owners={settings.owners}
        colorMode={settings.timelineColorMode}
        nowMinutes={nowMinutes}
        scrollToNowOnMount
        pxPerHour={settings.timelinePxPerHour}
        dimPast={settings.timelineDimPast}
        viewportPaddingMin={12}
        onEventTap={openEdit}
      />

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
    </div>
  );
}
