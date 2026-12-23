"use client";

import { useState } from "react";
import { db } from "@/lib/firebase/client";
import {
  planStatus,
  savedContent,
  shownContent,
  type TomorrowPlanStatus,
} from "../lib/tomorrowPlan";
import { promoteFromPlan } from "../repositories/days";
import {
  deleteTomorrowPlan,
  discardPlanEdits,
  savePlanEdits,
  saveTomorrowPlan,
} from "../repositories/tomorrowPlans";
import type { Event, OwnerRef, Settings, TimeMin, TomorrowPlanContent } from "../schemas";
import { currentLocalDate, currentLocalMinutes } from "../ui/time";
import { useV3TomorrowPlan } from "./useV3TomorrowPlan";

export type UseTomorrowPlanStateResult = {
  loading: boolean;
  /** `no-plan` also covers a plan being cleared. */
  status: TomorrowPlanStatus | "no-plan";
  /** What the last failed write means for the parent, or null. */
  error: string | null;
  wakeTime: TimeMin;
  templateId: string | undefined;
  extras: Event[];
  ownerOverrides: Record<string, OwnerRef | null>;
  setWakeAndTemplate: (next: { wakeTime: TimeMin; templateId?: string }) => void;
  upsertExtra: (event: Event) => void;
  removeExtra: (eventId: string) => void;
  setOwnerOverride: (eventKey: string, owner: OwnerRef | null) => void;
  /** Make what is shown the plan that applies tomorrow. */
  confirm: () => Promise<void>;
  /** Drop the edits made since the last confirm. */
  discard: () => Promise<void>;
  /** Delete the plan, confirmed or not. */
  clear: () => Promise<void>;
  /** Dev only: open today from what is shown. */
  promoteNow: () => Promise<void>;
};

type Write = {
  content: TomorrowPlanContent | null;
  /** `snapshots` when it was sent. */
  sentAt: number;
  error: string | null;
};

/**
 * State for /tomorrow. The page shows the stored plan, and only a parent's action writes: an edit
 * goes beside a confirmed plan (`pendingEdits`) and never replaces it.
 */
export function useTomorrowPlanState(
  childId: string,
  date: string,
  settings: Settings,
): UseTomorrowPlanStateResult {
  const { plan, loading, snapshots } = useV3TomorrowPlan(childId, date);
  const [lastWrite, setLastWrite] = useState<Write | null>(null);

  // Firestore puts a write in its next local snapshot, sent or not, and takes a refused one out
  // again. That snapshot is a moment late, and a controlled input cannot wait for it.
  const ahead = lastWrite !== null && !lastWrite.error && lastWrite.sentAt === snapshots;
  const shown = ahead ? lastWrite.content : plan && shownContent(plan);
  const wakeTime = shown?.wakeTime ?? settings.defaultWakeTime;
  const content: TomorrowPlanContent = { ownerOverrides: {}, extras: [], ...shown, wakeTime };

  const write = async (
    next: TomorrowPlanContent | null,
    send: () => Promise<void>,
    failure: string,
  ) => {
    const mine: Write = { content: next, sentAt: snapshots, error: null };
    setLastWrite(mine);
    try {
      await send();
    } catch (err) {
      console.error("[useTomorrowPlanState] write failed", err);
      setLastWrite((last) => (last === mine ? { ...mine, error: failure } : last));
    }
  };

  const edit = (next: TomorrowPlanContent) =>
    void write(
      next,
      () => savePlanEdits(db, childId, date, next),
      "Your last change was not saved. Make it again.",
    );

  return {
    loading,
    status: !shown ? "no-plan" : plan ? planStatus(plan, shown) : "draft",
    error: lastWrite?.error ?? null,
    wakeTime,
    templateId: content.startTemplateId,
    extras: content.extras,
    ownerOverrides: content.ownerOverrides,

    setWakeAndTemplate: ({ wakeTime, templateId }) => {
      const { startTemplateId: _replaced, ...rest } = content;
      edit({
        ...rest,
        wakeTime,
        ...(templateId !== undefined ? { startTemplateId: templateId } : {}),
      });
    },
    upsertExtra: (event) =>
      edit({
        ...content,
        extras: content.extras.some((e) => e.id === event.id)
          ? content.extras.map((e) => (e.id === event.id ? event : e))
          : [...content.extras, event],
      }),
    removeExtra: (eventId) =>
      edit({ ...content, extras: content.extras.filter((e) => e.id !== eventId) }),
    setOwnerOverride: (eventKey, owner) =>
      edit({ ...content, ownerOverrides: { ...content.ownerOverrides, [eventKey]: owner } }),

    confirm: () =>
      write(
        content,
        () =>
          saveTomorrowPlan(db, childId, {
            ...content,
            childId,
            date,
            status: "confirmed",
            confirmedAt: currentLocalMinutes(),
          }),
        "The plan was not confirmed. Try again.",
      ),
    discard: () =>
      write(
        plan && savedContent(plan),
        () => discardPlanEdits(db, childId, date),
        "Your changes were not discarded. Try again.",
      ),
    clear: () =>
      write(
        null,
        () => deleteTomorrowPlan(db, childId, date),
        "The plan was not cleared. Try again.",
      ),
    promoteNow: async () => {
      await promoteFromPlan(db, childId, {
        ...content,
        childId,
        date: currentLocalDate(),
        status: "confirmed",
      });
    },
  };
}
