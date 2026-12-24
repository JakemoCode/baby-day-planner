/**
 * One simulated day for the bottle tests. The real drawer hook, the real step (`applyChange`),
 * the real engine and render pass; only the database is a variable. Times are minutes.
 */

import { vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { projectDay } from "../engine/projectDay";
import { forecastIntervalMinutes } from "../engine/bottleIntervalRules";
import { makeDefaultSettings } from "../firestore/settingsDefaults";
import { buildCreateTemplate } from "../components/shared/createEventTemplate";
import { formToEvent } from "../components/shared/formToEvent";
import { useDrawer } from "../hooks/useDrawer";
import { isEngineEmittedId } from "../lib/eventConventions";
import { applyChange, closeDay, type DayChange, type DayState } from "../lib/fixPast";
import { renderProjection } from "../ui/renderProjection";
import { aDay, aRecordedBedtime, aRecordedNap } from "./factories";
import type { Event, Settings } from "../schemas";

export const at = (h: number, m = 0) => h * 60 + m;
export const clock = (t: number) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
export const isForecast = (e: Event) => isEngineEmittedId(e.id);

/** What one phone last heard. An action from an old one is a phone acting on an old screen. */
export type Phone = { state: DayState };

export type OpenDay = {
  now: number;
  wake?: number;
  seeds?: Event[];
  settings?: Partial<Settings>;
};

export function openDay({ now: opened, wake = at(7), seeds = [], settings = {} }: OpenDay) {
  let now = opened;
  const setClock = (t: number) => {
    now = t;
    vi.setSystemTime(new Date(2026, 4, 8, Math.floor(t / 60), t % 60));
  };
  setClock(opened);

  let server: DayState = {
    day: aDay({ wakeTime: wake }),
    stored: seeds,
    settings: { ...makeDefaultSettings("child_test"), ...settings },
  };
  const project = (state: DayState, n = now) =>
    renderProjection(
      projectDay({
        day: state.day,
        settings: state.settings,
        actuals: state.stored,
        nowMinutes: n,
      }),
      state.settings,
      n,
    );
  const bottles = (state = server, n = now) =>
    project(state, n)
      .filter((e) => e.type === "bottle")
      .sort((a, b) => a.startTime - b.startTime);

  const save = (change: DayChange, phone?: Phone) => {
    server = applyChange(server, change, now);
    if (phone) phone.state = server;
  };
  const drawer = async (
    phone: Phone | undefined,
    during: (d: () => ReturnType<typeof useDrawer>) => Promise<void>,
  ) => {
    const { result, unmount } = renderHook(() =>
      useDrawer({
        saveEvent: (event: Event, source?: Event) =>
          save({ kind: "save", event, ...(source ? { source } : {}) }, phone),
        deleteEvent: (id) => save({ kind: "delete", ids: [id] }, phone),
        projection: project(phone?.state ?? server),
      }),
    );
    try {
      await during(() => result.current);
    } finally {
      unmount();
    }
  };
  const form = (e: Event, startTime: number, amountOz = e.amountOz) => ({
    startTime,
    endTime: e.endTime,
    amountOz,
    owner: e.owner,
    label: e.label,
  });
  const find = (which: number | Event, phone?: Phone): Event => {
    if (typeof which !== "number") return which;
    const shown = bottles(phone?.state);
    const found = shown.find((e) => e.startTime === which);
    if (!found)
      throw new Error(`no bottle at ${clock(which)} in ${shown.map((e) => clock(e.startTime))}`);
    return found;
  };

  const day = {
    now: () => now,
    tick: setClock,
    server: () => server,
    restore: (state: DayState) => void (server = state),
    phone: (): Phone => ({ state: server }),
    interval: () => forecastIntervalMinutes(server.settings),

    bottles: (n = now) => bottles(server, n),
    times: (n = now) => bottles(server, n).map((e) => e.startTime),
    past: () =>
      bottles()
        .filter((e) => e.startTime <= now)
        .map((e) => clock(e.startTime))
        .join(" "),
    ahead: () =>
      bottles()
        .filter((e) => e.startTime > now)
        .map((e) => clock(e.startTime))
        .join(" "),
    all: () =>
      bottles()
        .map((e) => clock(e.startTime))
        .join(" "),
    label: (t: number) => find(t).label,
    bedtime: () => project(server).find((e) => e.type === "bedtime")?.startTime,
    history: () =>
      closeDay(server)
        .stored.filter((e) => e.type === "bottle")
        .map((e) => e.startTime)
        .sort((a, b) => a - b),
    historyShown: () => day.history().map(clock).join(" "),
    historyLabels: () =>
      closeDay(server)
        .stored.filter((e) => e.type === "bottle")
        .sort((x, y) => x.startTime - y.startTime)
        .map((e) => `${clock(e.startTime)} ${e.label}`),

    plus: (t: number, phone?: Phone) =>
      drawer(phone, async (d) => {
        const template = buildCreateTemplate({
          type: "bottle",
          dayId: server.day.id,
          actuals: (phone?.state ?? server).stored,
          settings: server.settings,
          nowMinutes: now,
          projected: project(phone?.state ?? server),
        });
        act(() => d().openCreate(template));
        await act(() => d().onSave(formToEvent(form(template, t), template, now, "create")));
      }),
    edit: (which: number | Event, t: number, phone?: Phone, amountOz?: number) =>
      drawer(phone, async (d) => {
        const source = find(which, phone);
        act(() => d().openEdit(source));
        await act(() => d().onSave(formToEvent(form(source, t, amountOz), source, now, "edit")));
      }),
    del: (which: number | Event, phone?: Phone) =>
      drawer(phone, async (d) => {
        const source = find(which, phone);
        act(() => d().openEdit(source));
        await act(() => d().onDelete(source));
      }),
    bed: (start: number) =>
      save({
        kind: "save",
        event: aRecordedBedtime({ id: "recorded_bedtime", start, end: at(31) }),
      }),
    nap: (n: number, start: number, end: number) =>
      save({ kind: "save", event: nap(n, start, end) }),
    startNap: (n: number, start: number) => {
      const { endTime: _open, ...started } = nap(n, start, start + 1);
      save({
        kind: "save",
        event: { ...started, lifecycle: { state: "recorded", annotatedAt: start } },
      });
    },
    skipNap: (n: number) => save({ kind: "skip", field: "suppressedNapKeys", value: `nap_${n}` }),
    wake: (wakeTime: number) => save({ kind: "wake", wakeTime }),
    set: (patch: Partial<Settings>) =>
      save({ kind: "settings", settings: { ...server.settings, ...patch } }),
    /** A save that changes nothing. The step still runs. */
    touch: () => save({ kind: "settings", settings: server.settings }),
    reload: () => void (server = JSON.parse(JSON.stringify(server)) as DayState),
  };
  return day;
}

export type SimulatedDay = ReturnType<typeof openDay>;

export const nap = (n: number, start: number, end: number): Event =>
  aRecordedNap({ id: `recorded_nap_${n}`, eventKey: `nap_${n}`, start, end });

export const bedtimeAt = (start: number): Event =>
  aRecordedBedtime({ id: "recorded_bedtime", start, end: at(31) });

export const everyHours = (minutes: number): Partial<Settings> => ({
  defaultBottleIntervalMinutes: minutes,
  bottleIntervalRules: [],
});
