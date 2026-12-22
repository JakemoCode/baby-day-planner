/** @vitest-environment jsdom */
/**
 * Seam: period pick -> useHistory -> loadHistory -> summarizeDay -> buildSeries ->
 * chart + table. Only Firestore is mocked. Invariant: the numbers on screen are
 * the recorded events of the days in the picked period, and nothing else.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useSyncExternalStore } from "react";
import { renderWithAuth, screen, userEvent, waitFor, within } from "@/test-utils";
import type { Day, Event } from "@/v3/schemas";
import { aRecordedBedtime, aRecordedBottle, aProjectedBottle } from "./factories";
import { clearHistoryCache } from "@/v3/lib/history/loadHistory";
import { addDays } from "@/v3/lib/history/series";
import { currentLocalDate } from "@/v3/ui/time";

const getFirstArchivedDateMock = vi.fn();
const listArchivedDaysInRangeMock = vi.fn();
const listEventsMock = vi.fn();
const replaceMock = vi.fn();
let search = "";
let metricParam = "milk";
// Stands in for the router: a replace updates the search params and re-renders readers.
const searchListeners = new Set<() => void>();
function setSearch(next: string) {
  search = next;
  searchListeners.forEach((listener) => listener());
}
function subscribeSearch(listener: () => void) {
  searchListeners.add(listener);
  return () => searchListeners.delete(listener);
}

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: replaceMock, back: vi.fn() }),
  useParams: () => ({ metric: metricParam }),
  useSearchParams: () => new URLSearchParams(useSyncExternalStore(subscribeSearch, () => search)),
}));
vi.mock("@/v3/repositories/days", () => ({
  getFirstArchivedDate: (...args: unknown[]) => getFirstArchivedDateMock(...args),
  listArchivedDaysInRange: (...args: unknown[]) => listArchivedDaysInRangeMock(...args),
}));
vi.mock("@/v3/repositories/events", () => ({
  listEvents: (...args: unknown[]) => listEventsMock(...args),
}));
vi.mock("@/lib/firebase/client", () => ({ db: {} }));

import TrendPage from "@/app/(signed-in-with-child)/history/trends/[metric]/page";

const yesterday = addDays(currentLocalDate(), -1);
const FIRST = addDays(yesterday, -19); // 20 days of history

const archived = (date: string): Day => ({
  id: `day-${date}`,
  childId: "child-1",
  date,
  status: "archived",
  wakeTime: 7 * 60,
  suppressedRecurringIds: [],
  suppressedDaycareDay: false,
  suppressedNapKeys: [],
});

/** Every day in the store: 10 oz per day in the last week, 30 oz before that. */
function store(range: { from?: string; to?: string }): Day[] {
  const days: Day[] = [];
  for (let i = 0; i < 20; i++) {
    const date = addDays(yesterday, -i);
    if (range.from && date < range.from) continue;
    if (range.to && date > range.to) continue;
    days.push(archived(date));
  }
  return days;
}

function eventsOf(dayId: string): Event[] {
  const date = dayId.replace("day-", "");
  const recent = date > addDays(yesterday, -7);
  return [
    aRecordedBottle({ amountOz: recent ? 4 : 15 }),
    aRecordedBottle({ amountOz: recent ? 6 : 15 }),
    aProjectedBottle({ amountOz: 99 }),
    aRecordedBedtime({ start: 19 * 60, end: 31 * 60 }),
  ];
}

describe("history trend seam", () => {
  beforeEach(() => {
    clearHistoryCache();
    search = "";
    metricParam = "milk";
    replaceMock.mockReset().mockImplementation((url: string) => setSearch(url.split("?")[1] ?? ""));
    getFirstArchivedDateMock.mockReset().mockResolvedValue(FIRST);
    listArchivedDaysInRangeMock
      .mockReset()
      .mockImplementation(async (_db: unknown, _child: unknown, range: object) => store(range));
    listEventsMock
      .mockReset()
      .mockImplementation(async (_db: unknown, _child: unknown, dayId: string) => eventsOf(dayId));
  });

  it("opens on the last seven days and counts recorded bottles only", async () => {
    renderWithAuth(<TrendPage />);
    expect(await screen.findByRole("heading", { name: "Milk" })).toBeVisible();
    await waitFor(() => expect(screen.getByTestId("trend-hero")).toHaveTextContent("10 oz"));
    expect(screen.getByRole("radio", { name: /last 7 days/i })).toBeChecked();
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(7);
    expect(rows[0]).toHaveTextContent("2 bottles");
  });

  it("widens to the child's whole history when All is picked", async () => {
    renderWithAuth(<TrendPage />);
    await waitFor(() => expect(screen.getByTestId("trend-hero")).toHaveTextContent("10 oz"));

    await userEvent.click(screen.getByRole("radio", { name: /all history/i }));

    expect(replaceMock).toHaveBeenCalledWith("/history/trends/milk?range=all", { scroll: false });
    // 7 days at 10 oz + 13 days at 30 oz = 23 oz average over 20 days.
    await waitFor(() => expect(screen.getByTestId("trend-hero")).toHaveTextContent("23 oz"));
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(20);
    expect(
      within(screen.getByRole("list", { name: /summary/i })).getByText("20 of 20"),
    ).toBeVisible();
    // Of the week already on screen, only yesterday was read again.
    expect(listEventsMock).toHaveBeenCalledTimes(21);
  });

  it("clamps a period longer than the history to the first recorded day", async () => {
    search = "range=90";
    renderWithAuth(<TrendPage />);
    await waitFor(() => expect(screen.getByTestId("trend-hero")).toHaveTextContent("23 oz"));
    expect(listArchivedDaysInRangeMock.mock.calls[0]?.[2]).toEqual({ from: FIRST, to: yesterday });
  });

  it("charts a different field from the same days", async () => {
    metricParam = "nightSleep";
    renderWithAuth(<TrendPage />);
    expect(await screen.findByRole("heading", { name: "Night sleep" })).toBeVisible();
    await waitFor(() => expect(screen.getByTestId("trend-hero")).toHaveTextContent("12h"));
  });

  it("rejects an unknown field", async () => {
    metricParam = "nonsense";
    renderWithAuth(<TrendPage />);
    expect(await screen.findByText(/no such field/i)).toBeVisible();
    expect(listArchivedDaysInRangeMock).not.toHaveBeenCalled();
  });
});
