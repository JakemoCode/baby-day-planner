"use client";

import { useMemo, useState } from "react";
import type { Day, Event, OwnerRef, OwnershipTemplate } from "@/v3/schemas";
import { NO_OWNER, isNoOwner } from "@/v3/schemas";
import { useV3Settings } from "@/v3/hooks/useV3Settings";
import { useV3Templates } from "@/v3/hooks/useV3Templates";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { LoadingState } from "@/components/shared/LoadingState";
import { BottomSheet } from "@/components/shared/BottomSheet";
import { EventEditDrawerV3 } from "@/v3/components/shared/EventEditDrawerV3";
import { OwnerPickerV3 } from "@/v3/components/shared/OwnerPickerV3";
import { AddEventFAB } from "@/v3/components/shared/AddEventFAB";
import { TomorrowForm } from "@/v3/components/Tomorrow/TomorrowForm";
import { TomorrowPreview } from "@/v3/components/Tomorrow/TomorrowPreview";
import { UnconfirmedChangesNotice } from "@/v3/components/Tomorrow/UnconfirmedChangesNotice";
import { ActionButton } from "@/v3/components/Dashboard/ActionButton";
import { useDrawer } from "@/v3/hooks/useDrawer";
import { useCurrentLocalDate } from "@/v3/hooks/useCurrentLocalDate";
import {
  useTomorrowPlanState,
  type UseTomorrowPlanStateResult,
} from "@/v3/hooks/useTomorrowPlanState";
import styles from "./page.module.css";
import { useCurrentChild } from "@/v3/context/ChildProvider";
import { ownerOverrideKeyFor } from "@/v3/lib/eventConventions";
import { addDays } from "@/v3/lib/history/series";

// Anchors "now" to noon so drawer constraints land mid-day regardless of wall-clock time.
const TOMORROW_ANCHOR_MINUTES = 12 * 60;

type PlanStatus = UseTomorrowPlanStateResult["status"];

const STATUS_LABEL: Record<PlanStatus, string> = {
  "no-plan": "No plan yet",
  draft: "Draft",
  confirmed: "Confirmed",
  changed: "Changes not confirmed",
};

// The notice at the top of the page says it for `changed`.
const STATUS_HELP: Record<Exclude<PlanStatus, "changed">, string> = {
  "no-plan": "Tomorrow will open on your usual settings.",
  draft: "Tomorrow will open on your usual settings unless you confirm this plan.",
  confirmed:
    "Tomorrow will use this plan. It takes over the first time you open the Dashboard or Timeline tomorrow.",
};

export default function TomorrowPage() {
  const CHILD_ID = useCurrentChild().id;
  const TOMORROW = addDays(useCurrentLocalDate(), 1);
  const { settings, loading: settingsLoading } = useV3Settings(CHILD_ID);
  const { templates, loading: templatesLoading } = useV3Templates(CHILD_ID);

  const [pickedEvent, setPickedEvent] = useState<Event | null>(null);
  const [clearConfirmOpen, setClearConfirmOpen] = useState(false);

  // Settings required before hook setup (reads defaultWakeTime as baseline).
  if (settingsLoading || !settings || templatesLoading) {
    return (
      <div className={styles.page}>
        <LoadingState label="Loading tomorrow" />
      </div>
    );
  }

  return (
    <TomorrowPageInner
      key={TOMORROW}
      childId={CHILD_ID}
      tomorrowDate={TOMORROW}
      settings={settings}
      templates={templates}
      pickedEvent={pickedEvent}
      setPickedEvent={setPickedEvent}
      clearConfirmOpen={clearConfirmOpen}
      setClearConfirmOpen={setClearConfirmOpen}
    />
  );
}

type TomorrowPageInnerProps = {
  childId: string;
  tomorrowDate: string;
  settings: NonNullable<ReturnType<typeof useV3Settings>["settings"]>;
  templates: ReturnType<typeof useV3Templates>["templates"];
  pickedEvent: Event | null;
  setPickedEvent: (e: Event | null) => void;
  clearConfirmOpen: boolean;
  setClearConfirmOpen: (v: boolean) => void;
};

function TomorrowPageInner({
  childId,
  tomorrowDate,
  settings,
  templates,
  pickedEvent,
  setPickedEvent,
  clearConfirmOpen,
  setClearConfirmOpen,
}: TomorrowPageInnerProps) {
  const planState = useTomorrowPlanState(childId, tomorrowDate, settings);
  const [discardOpen, setDiscardOpen] = useState(false);
  const changed = planState.status === "changed";

  const { drawer, openCreate, openEdit, close, onSave, onDelete } = useDrawer({
    saveEvent: (event) => planState.upsertExtra(event),
    deleteOptimistic: (eventId) => planState.removeExtra(eventId),
  });

  const tomorrowDay = useMemo<Day>(() => {
    const day: Day = {
      id: `tomorrow-${tomorrowDate}`,
      childId,
      date: tomorrowDate,
      status: "planned",
      wakeTime: planState.wakeTime,
      suppressedRecurringIds: [],
      suppressedDaycareDay: false,
      suppressedDreamFeed: false,
      suppressedNapKeys: [],
    };
    if (planState.templateId) day.templateId = planState.templateId;
    // Preview Day must carry ownerOverrides so the engine applies them when projecting.
    if (Object.keys(planState.ownerOverrides).length > 0) {
      day.ownerOverrides = planState.ownerOverrides;
    }
    return day;
  }, [planState.wakeTime, planState.templateId, planState.ownerOverrides, childId, tomorrowDate]);

  const selectedTemplate = useMemo<OwnershipTemplate | undefined>(() => {
    if (!planState.templateId) return undefined;
    return templates.find((t) => t.id === planState.templateId);
  }, [planState.templateId, templates]);

  // Chip-tap handler: writes to plan.ownerOverrides. undefined/NO_OWNER → null in the map (un-assigned).
  const handleOwnerOverrideChange = (event: Event, owner: OwnerRef | undefined) => {
    const key = ownerOverrideKeyFor(event); // bottles → positional key (§F66)
    if (owner === undefined || isNoOwner(owner)) {
      planState.setOwnerOverride(key, null);
    } else {
      planState.setOwnerOverride(key, owner);
    }
    setPickedEvent(null);
  };

  const ownerForPicked = (event: Event): OwnerRef => {
    const override = planState.ownerOverrides[ownerOverrideKeyFor(event)];
    if (override !== undefined) return override ?? NO_OWNER;
    return event.owner ?? NO_OWNER;
  };

  // An edit made before the stored plan arrives would start from an empty one.
  if (planState.loading) {
    return (
      <div className={styles.page}>
        <LoadingState label="Loading tomorrow" />
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <UnconfirmedChangesNotice
        changed={changed}
        error={planState.error}
        onConfirm={() => void planState.confirm()}
        onDiscard={() => setDiscardOpen(true)}
      />
      <section className={styles.section}>
        <div className={styles.planHeader}>
          <h2 className={styles.sectionTitle}>Plan</h2>
          <span className={styles.statusPill} data-status={planState.status}>
            {STATUS_LABEL[planState.status]}
          </span>
        </div>
        <TomorrowForm
          value={{
            wakeTime: planState.wakeTime,
            ...(planState.templateId !== undefined ? { templateId: planState.templateId } : {}),
          }}
          templates={templates}
          onChange={planState.setWakeAndTemplate}
        />
        <div className={styles.planActions}>
          {!changed && (
            <ActionButton
              variant="primary"
              onClick={() => void planState.confirm()}
              disabled={planState.status !== "draft"}
            >
              Confirm plan
            </ActionButton>
          )}
          <ActionButton
            variant="danger"
            onClick={() => setClearConfirmOpen(true)}
            disabled={planState.status === "no-plan"}
          >
            Clear plan
          </ActionButton>
          {process.env.NODE_ENV === "development" && (
            <ActionButton
              variant="secondary"
              onClick={() => void planState.promoteNow()}
              disabled={planState.status === "no-plan"}
            >
              Promote now (dev)
            </ActionButton>
          )}
        </div>
        {planState.status !== "changed" && (
          <p className={styles.helperText}>{STATUS_HELP[planState.status]}</p>
        )}
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>{changed ? "Preview with your changes" : "Preview"}</h2>
        <TomorrowPreview
          day={tomorrowDay}
          settings={settings}
          owners={settings.owners}
          {...(selectedTemplate ? { template: selectedTemplate } : {})}
          extras={planState.extras}
          onEventTap={(event) => {
            if (event.type === "extra") {
              openEdit(event);
              return;
            }
            // Non-extras get the owner picker (writes to ownerOverrides); time edits unsupported.
            setPickedEvent(event);
          }}
        />
      </section>

      {pickedEvent && (
        <BottomSheet
          open
          title={`Owner for ${pickedEvent.label}`}
          onCancel={() => setPickedEvent(null)}
        >
          <OwnerPickerV3
            owners={settings.owners}
            value={ownerForPicked(pickedEvent)}
            onChange={(owner) => handleOwnerOverrideChange(pickedEvent, owner)}
            label={pickedEvent.label}
          />
        </BottomSheet>
      )}

      <AddEventFAB
        dayId={tomorrowDay.id}
        actuals={planState.extras}
        settings={settings}
        nowMinutes={TOMORROW_ANCHOR_MINUTES}
        types={["extra"]}
        onCreate={openCreate}
      />

      <EventEditDrawerV3
        key={
          drawer.open && drawer.mode === "edit"
            ? drawer.event.id
            : drawer.open && drawer.mode === "create"
              ? drawer.template.id
              : "closed"
        }
        owners={settings.owners}
        nowMinutes={TOMORROW_ANCHOR_MINUTES}
        bedtimeThreshold={settings.bedtimeThreshold}
        defaultWakeTime={settings.defaultWakeTime}
        napDurationMin={settings.napDurationMin}
        existingEvents={planState.extras}
        open={drawer.open}
        event={drawer.open ? (drawer.mode === "edit" ? drawer.event : drawer.template) : null}
        mode={drawer.open && drawer.mode === "edit" ? "edit" : "create"}
        onSave={onSave}
        onCancel={close}
        onDelete={onDelete}
      />

      <ConfirmDialog
        open={clearConfirmOpen}
        title="Clear this plan?"
        body={
          changed
            ? "The plan you confirmed and your changes to it will both be deleted. Tomorrow will open on your usual settings."
            : "The plan will be deleted. Tomorrow will open on your usual settings."
        }
        confirmLabel="Clear"
        cancelLabel="Cancel"
        onConfirm={() => {
          setClearConfirmOpen(false);
          void planState.clear();
        }}
        onCancel={() => setClearConfirmOpen(false)}
      />

      <ConfirmDialog
        open={discardOpen}
        title="Discard your changes?"
        body="This goes back to the plan you confirmed."
        confirmLabel="Discard"
        cancelLabel="Keep changes"
        onConfirm={() => {
          setDiscardOpen(false);
          void planState.discard();
        }}
        onCancel={() => setDiscardOpen(false)}
      />
    </div>
  );
}
