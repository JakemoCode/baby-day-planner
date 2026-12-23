import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { disableNetwork, type Firestore } from "firebase/firestore";
import {
  fireEvent,
  render,
  renderWithAuth,
  screen,
  TEST_CHILD,
  userEvent,
  waitFor,
} from "@/test-utils";
import { aDay, aSettings } from "@/v3/__tests__/factories";
import { db } from "@/lib/firebase/client";
import { EventEditDrawerV3 } from "@/v3/components/shared/EventEditDrawerV3";
import { projectDay } from "@/v3/engine/projectDay";
import { ALL_RULES } from "@/v3/engine/rules";
import { saveSettings, watchSettings } from "@/v3/repositories/settings";
import type { Settings } from "@/v3/schemas";
import SettingsPage from "./page";

vi.mock("@/lib/firebase/client", async () => {
  const { initializeApp } = await import("firebase/app");
  const { getFirestore } = await import("firebase/firestore");
  return {
    db: getFirestore(initializeApp({ projectId: "demo-pump-zero" }, "pump-zero")),
  };
});
vi.mock("@/v3/components/Settings/InviteCoParentSection", () => ({
  InviteCoParentSection: () => null,
}));

describe("Settings: a pump duration under half a minute", () => {
  let settings: Settings | null = null;
  let stop: () => void = () => {};

  beforeEach(async () => {
    localStorage.setItem("bdp.settings.accordion.openSlug", "pumps");
    await disableNetwork(db as Firestore);
    void saveSettings(db, TEST_CHILD.id, aSettings({ childId: TEST_CHILD.id }));
    stop = watchSettings(db, TEST_CHILD.id, (s) => {
      settings = s;
    });
    await waitFor(() => expect(settings).not.toBeNull());
  });
  afterEach(() => stop());

  it("leaves a forecast pump the drawer can save", async () => {
    const page = renderWithAuth(<SettingsPage />);
    const input = await screen.findByLabelText<HTMLInputElement>(/^Pump 1 duration/);
    await userEvent.setup({ delay: 20 }).type(input, ".4");
    await waitFor(() => expect(settings?.pumpTimes[0]?.durationMinutes).toBeDefined());
    page.unmount();

    const pump = projectDay(
      {
        day: aDay({ wakeTime: 7 * 60 }),
        settings: settings!,
        actuals: [],
        nowMinutes: 7 * 60,
      },
      { rules: [...ALL_RULES] },
    ).find((e) => e.type === "pump")!;
    const onSave = vi.fn();
    render(
      <EventEditDrawerV3
        open
        mode="edit"
        event={pump}
        owners={settings!.owners}
        nowMinutes={7 * 60}
        bedtimeThreshold={settings!.bedtimeThreshold}
        defaultWakeTime={settings!.defaultWakeTime}
        onSave={onSave}
        onCancel={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(onSave).toHaveBeenCalled());
  });
});
