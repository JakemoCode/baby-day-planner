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
import type {
  Event,
  OwnerRef,
  Settings,
  TimeMin,
  TomorrowPlan,
  TomorrowPlanContent,
} from "../schemas";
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

type Writing = {
  content: TomorrowPlanContent | null;
  /** The stored plan when the write began. */
  over: TomorrowPlan | null;
  answered: boolean;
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
  const { plan, loading } = useV3TomorrowPlan(childId, date);
  // Shown in place of the stored plan until the server has answered and a newer snapshot is in.
  // Either can come first, and the stored plan holds old values until both have.
  const [writing, setWriting] = useState<Writing | null>(null);
  const [error, setError] = useState<string | null>(null);

  const landed = writing?.answered && writing.over !== plan;
  const shown = writing && !landed ? writing.content : plan && shownContent(plan);
  const wakeTime = shown?.wakeTime ?? settings.defaultWakeTime;
  const content: TomorrowPlanContent = { ownerOverrides: {}, extras: [], ...shown, wakeTime };

  const write = async (
    next: TomorrowPlanContent | null,
    send: () => Promise<void>,
    onFailure: { message: string; keepShown: boolean },
  ) => {
    const mine: Writing = { content: next, over: plan, answered: false };
    const replaceMine = (by: Writing | null) =>
      setWriting((current) => (current === mine ? by : current));
    setWriting(mine);
    setError(null);
    try {
      await send();
      replaceMine({ ...mine, answered: true });
    } catch (err) {
      console.error("[useTomorrowPlanState] write failed", err);
      if (!onFailure.keepShown) replaceMine(null);
      setError(onFailure.message);
    }
  };

  const edit = (next: TomorrowPlanContent) =>
    void write(next, () => savePlanEdits(db, childId, date, next), {
      message: "That change was not saved. Try it again.",
      keepShown: true,
    });

  return {
    loading,
    status: !shown ? "no-plan" : plan ? planStatus(plan, shown) : "draft",
    error,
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
        { message: "The plan was not confirmed. Try again.", keepShown: true },
      ),
    discard: () =>
      write(plan && savedContent(plan), () => discardPlanEdits(db, childId, date), {
        message: "Your changes were not discarded. Try again.",
        keepShown: false,
      }),
    clear: () =>
      write(null, () => deleteTomorrowPlan(db, childId, date), {
        message: "The plan was not cleared. Try again.",
        keepShown: false,
      }),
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
