"use client";

import { useCallback } from "react";
import { db } from "@/lib/firebase/client";
import { saveSettings, watchTypedSettings } from "../repositories/settings";
import type { Settings } from "../schemas";
import { useV3Settings, type UseV3SettingsResult } from "./useV3Settings";

export type UseSettingsFormResult = UseV3SettingsResult & {
  save: (next: Settings) => Promise<void>;
};

/** For the Settings page: shows what was typed before its save has landed. */
export function useSettingsForm(childId: string): UseSettingsFormResult {
  const read = useV3Settings(childId, watchTypedSettings);
  const save = useCallback((next: Settings) => saveSettings(db, childId, next), [childId]);
  return { ...read, save };
}
