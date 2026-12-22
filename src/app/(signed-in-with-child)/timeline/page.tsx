"use client";

import { useState } from "react";
import type { TimeMin } from "@/v3/schemas";
import { useNowMinutes } from "@/hooks/useNowMinutes";
import { useDayPageState } from "@/v3/hooks/useDayPageState";
import { db } from "@/lib/firebase/client";
import { editWakeTime } from "@/v3/repositories/days";
import { currentLocalDate } from "@/v3/ui/time";
import { LoadingState } from "@/components/shared/LoadingState";
import { RolloverFailed } from "@/v3/components/shared/RolloverFailed";
import { EmptyState } from "@/components/shared/EmptyState";
import { AddEventFAB } from "@/v3/components/shared/AddEventFAB";
import { DrawerShell } from "@/v3/components/shared/DrawerShell";
import { EditWakeTimeDrawer } from "@/v3/components/shared/EditWakeTimeDrawer";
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
  // The day and time as they were on opening. Either can change while the drawer is up.
  const [editingWake, setEditingWake] = useState<{ dayId: string; wakeTime: TimeMin } | null>(null);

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

  const { wakeTime } = day;
  // A phone in a later time zone can have opened tomorrow, where this clock means nothing.
  const isToday = day.date === currentLocalDate();
  const saveWakeTime = async (next: TimeMin) => {
    if (editingWake && next !== editingWake.wakeTime) {
      await editWakeTime(db, CHILD_ID, editingWake.dayId, next);
    }
    setEditingWake(null);
  };

  return (
    <div className={styles.page}>
      <TimelineV3
        events={projected}
        owners={settings.owners}
        colorMode={settings.timelineColorMode}
        {...(isToday ? { nowMinutes } : {})}
        scrollToNowOnMount
        pxPerHour={settings.timelinePxPerHour}
        viewportPaddingMin={12}
        onEventTap={openEdit}
        {...(wakeTime !== undefined
          ? { wake: { time: wakeTime, onEdit: () => setEditingWake({ dayId: day.id, wakeTime }) } }
          : {})}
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

      {editingWake?.dayId === day.id && (
        <EditWakeTimeDrawer
          wakeTime={editingWake.wakeTime}
          onSave={saveWakeTime}
          onCancel={() => setEditingWake(null)}
        />
      )}
    </div>
  );
}
