/**
 * Seam test for DOMAIN §2 and R5.14: a forecast logged at its own time, then corrected, is one feed in
 * History. The REAL useDrawer over the REAL projectDay, then the REAL rolloverToToday.
 */

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { projectDay } from "../engine/projectDay";
import { forecastIntervalMinutes } from "../engine/bottleIntervalRules";
import { renderProjection } from "../ui/renderProjection";
import { useDrawer } from "../hooks/useDrawer";
import { rolloverToToday } from "../repositories/days";
import { aDay, aSettings } from "./factories";
import type { Event } from "../schemas";
import type { Firestore } from "firebase/firestore";

type Ref = { id: string; path: string; withConverter: () => Ref };
type Filter = { field: string; op: string; value: unknown };

const docs = vi.hoisted(() => new Map<string, Record<string, unknown>>());

vi.mock("@/lib/firebase/client", () => ({ db: {}, auth: { currentUser: null } }));
vi.mock("firebase/firestore", async (importOriginal) => {
  const ref = (path: string): Ref => {
    const self: Ref = { id: path.split("/").at(-1)!, path, withConverter: () => self };
    return self;
  };
  const snapOf = (path: string) => ({
    id: path.split("/").at(-1)!,
    ref: ref(path),
    exists: () => docs.has(path),
    data: () => docs.get(path),
  });
  const list = async (q: Ref & { filters?: Filter[] }) => {
    const found = [...docs.keys()]
      .filter((p) => p.slice(0, p.lastIndexOf("/")) === q.path)
      .filter((p) =>
        (q.filters ?? []).every(
          ({ field, op, value }) =>
            op !== "in" || (value as unknown[]).includes(docs.get(p)![field]),
        ),
      )
      .map(snapOf);
    return { docs: found, empty: found.length === 0, size: found.length };
  };
  return {
    ...(await importOriginal<object>()),
    doc: (_db: unknown, path: string) => ref(path),
    collection: (_db: unknown, path: string) => ref(path),
    query: (r: Ref, ...filters: (Filter | undefined)[]) => ({
      ...r,
      filters: filters.filter(Boolean),
    }),
    where: (field: string, op: string, value: unknown) => ({ field, op, value }),
    getDocs: list,
    getDocsFromServer: list,
    runTransaction: async (_db: unknown, run: (tx: unknown) => Promise<unknown>) =>
      run({
        get: async (r: Ref) => snapOf(r.path),
        set: (r: Ref, data: Record<string, unknown>) => void docs.set(r.path, data),
        update: (r: Ref, patch: object) => void docs.set(r.path, { ...docs.get(r.path), ...patch }),
      }),
  };
});

const CHILD = "child_test";
const NOW = 15 * 60 + 30;
const DAY = aDay({ id: "day-1", date: "2026-11-05", wakeTime: 7 * 60 });
// Forecast with nothing logged: 7:10, 10:10, 13:15, 16:30.
const SETTINGS = aSettings({
  bottleChain: { bufferAfterWakeMinutes: 10 },
  defaultBottleIntervalMinutes: 180,
});
const EVENTS = `children/${CHILD}/days/${DAY.id}/events`;

const stored = () =>
  [...docs].filter(([path]) => path.startsWith(`${EVENTS}/`)).map(([, e]) => e as unknown as Event);
const project = (actuals: Event[]) =>
  renderProjection(
    projectDay({ day: DAY, settings: SETTINGS, actuals, nowMinutes: NOW }),
    SETTINGS,
    NOW,
  );

async function saveBottle(from: number, to: number) {
  const source = project(stored()).find((e) => e.type === "bottle" && e.startTime === from)!;
  const { result } = renderHook(() =>
    useDrawer({
      saveEvent: (e) => void docs.set(`${EVENTS}/${e.id}`, { ...e }),
      deleteOptimistic: vi.fn(),
      forecast: {
        projection: project(stored()),
        intervalMinutes: forecastIntervalMinutes(SETTINGS),
        projectWithout: (id) => project(stored().filter((e) => e.id !== id)),
      },
    }),
  );
  act(() => result.current.openEdit(source));
  await act(() =>
    result.current.onSave({
      ...source,
      startTime: to,
      amountOz: 4,
      lifecycle: { state: "completed", committedAt: NOW },
    }),
  );
}

beforeEach(() => {
  docs.clear();
  docs.set(`children/${CHILD}/days/${DAY.id}`, { ...DAY });
  docs.set(`children/${CHILD}/settings/current`, { ...SETTINGS });
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 5, 15, 30));
});
afterEach(() => {
  vi.useRealTimers();
});

it("a forecast logged at 10:10 and corrected to 12:00 is one feed once the day closes", async () => {
  await saveBottle(10 * 60 + 10, 10 * 60 + 10);
  await saveBottle(10 * 60 + 10, 12 * 60);
  expect(stored().map((e) => e.startTime)).toEqual([12 * 60]);

  await rolloverToToday({} as Firestore, CHILD, { today: "2026-11-06", defaultWakeTime: 7 * 60 });

  expect(docs.get(`children/${CHILD}/days/${DAY.id}`)?.status).toBe("archived");
  const morning = stored()
    .map((e) => e.startTime)
    .filter((t) => t > 9 * 60 && t < 13 * 60)
    .sort((a, b) => a - b);
  expect(morning, "the corrected feed is also in History at its old time").toEqual([12 * 60]);
});
