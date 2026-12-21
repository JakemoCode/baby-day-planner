/** @vitest-environment jsdom */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderWithAuth, screen, userEvent, waitFor, within } from "@/test-utils";
import type { Day, Event } from "@/v3/schemas";
import { aRecordedBottle, aRecordedNap } from "@/v3/__tests__/factories";
import { clearHistoryCache } from "@/v3/lib/history/loadHistory";
import { addDays } from "@/v3/lib/history/series";
import { currentLocalDate } from "@/v3/ui/time";

const pushMock = vi.fn();
const getFirstArchivedDateMock = vi.fn();
const listArchivedDaysInRangeMock = vi.fn();
const listEventsMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, replace: vi.fn(), back: vi.fn() }),
}));

// Firestore is the only boundary mocked: the loader, summaries and series run for real.
vi.mock("@/v3/repositories/days", () => ({
  getFirstArchivedDate: (...args: unknown[]) => getFirstArchivedDateMock(...args),
  listArchivedDaysInRange: (...args: unknown[]) => listArchivedDaysInRangeMock(...args),
}));
vi.mock("@/v3/repositories/events", () => ({
  listEvents: (...args: unknown[]) => listEventsMock(...args),
}));

vi.mock("@/lib/firebase/client", () => ({ db: {} }));

import HistoryPage from "./page";

const yesterday = addDays(currentLocalDate(), -1);

const day = (date: string): Day => ({
  id: `day-${date}`,
  childId: "child-1",
  date,
  status: "archived",
  wakeTime: 7 * 60,
  suppressedRecurringIds: [],
  suppressedDaycareDay: false,
  suppressedNapKeys: [],
});

function eventsFor(oz: number): Event[] {
  return [
    aRecordedBottle({ amountOz: oz / 2 }),
    aRecordedBottle({ amountOz: oz / 2 }),
    aRecordedNap({ start: 9 * 60, end: 10 * 60 + 30 }),
  ];
}

describe("HistoryPage", () => {
  beforeEach(() => {
    clearHistoryCache();
    pushMock.mockReset();
    getFirstArchivedDateMock.mockReset();
    listArchivedDaysInRangeMock.mockReset();
    listEventsMock.mockReset();
  });

  it("shows the empty state when no archived days exist", async () => {
    getFirstArchivedDateMock.mockResolvedValue(null);
    renderWithAuth(<HistoryPage />);
    expect(await screen.findByText(/no past days yet/i)).toBeVisible();
  });

  it("asks the repository for the last seven days, ending yesterday", async () => {
    getFirstArchivedDateMock.mockResolvedValue("2026-01-01");
    listArchivedDaysInRangeMock.mockResolvedValue([]);
    renderWithAuth(<HistoryPage />);
    await waitFor(() => expect(listArchivedDaysInRangeMock).toHaveBeenCalled());
    expect(listArchivedDaysInRangeMock.mock.calls[0]?.[2]).toEqual({
      from: addDays(yesterday, -6),
      to: yesterday,
    });
  });

  it("shows a tile per field with the week's average from real events", async () => {
    getFirstArchivedDateMock.mockResolvedValue("2026-01-01");
    listArchivedDaysInRangeMock.mockResolvedValue([day(yesterday), day(addDays(yesterday, -1))]);
    listEventsMock.mockImplementation(async (_db: unknown, _child: unknown, dayId: string) =>
      eventsFor(dayId === `day-${yesterday}` ? 26 : 22),
    );
    renderWithAuth(<HistoryPage />);

    const milk = await screen.findByRole("link", { name: /milk/i });
    expect(milk).toHaveTextContent("24 oz");
    expect(milk).toHaveAttribute("href", "/history/trends/milk");
    expect(screen.getByRole("link", { name: /nap time/i })).toHaveTextContent("1h 30m");
    expect(screen.getByRole("link", { name: /wake-up/i })).toHaveTextContent("7:00 AM");
    expect(screen.getByRole("link", { name: /pumped/i })).toHaveTextContent(/no data/i);
    expect(screen.getAllByRole("link")).toHaveLength(6);
  });

  it("lists the week's days newest first, each with its totals", async () => {
    getFirstArchivedDateMock.mockResolvedValue("2026-01-01");
    listArchivedDaysInRangeMock.mockResolvedValue([
      day(addDays(yesterday, -2)),
      day(yesterday),
      day(addDays(yesterday, -1)),
    ]);
    listEventsMock.mockResolvedValue(eventsFor(24));
    renderWithAuth(<HistoryPage />);

    const list = await screen.findByTestId("history-days");
    const cards = within(list).getAllByRole("button");
    expect(cards).toHaveLength(3);
    expect(cards[0]).toHaveTextContent(/2 bottles · 1 nap · 24 oz/);
    await userEvent.click(cards[0]!);
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith(`/history/${yesterday}`));
  });

  it("points further back when the last week has no days but history exists", async () => {
    getFirstArchivedDateMock.mockResolvedValue("2026-01-01");
    listArchivedDaysInRangeMock.mockResolvedValue([]);
    renderWithAuth(<HistoryPage />);
    expect(await screen.findByText(/no days logged in the last 7 days/i)).toBeVisible();
  });

  it("renders an error state when loading fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    getFirstArchivedDateMock.mockRejectedValue(new Error("offline"));
    renderWithAuth(<HistoryPage />);
    expect(await screen.findByText(/couldn.t load history/i)).toBeVisible();
  });
});
