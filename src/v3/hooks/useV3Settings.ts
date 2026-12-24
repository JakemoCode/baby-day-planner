"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { db } from "@/lib/firebase/client";
import { saveSettings, watchSettings } from "../repositories/settings";
import type { Settings } from "../schemas";

export type UseV3SettingsResult = {
  settings: Settings | null;
  loading: boolean;
  /** Shown at once. The form is controlled by `settings`, and the save takes a round trip. */
  save: (next: Settings) => Promise<void>;
};

/** Subscribes to the V3 settings doc. Converter applies `normalizeSettingsDoc` on read. */
export function useV3Settings(childId: string): UseV3SettingsResult {
  const [stored, setStored] = useState<Settings | null>(null);
  const [typed, setTyped] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const latest = useRef<Settings | null>(null);
  // Saves whose snapshot may still be on its way, and whether the latest has landed.
  const own = useRef<string[]>([]);
  const landed = useRef(false);

  useEffect(() => {
    // Stale-callback guard: prevents in-flight snapshot from prior childId.
    let active = true;
    const unsub = watchSettings(db, childId, (s) => {
      if (!active) return;
      setStored(s);
      setLoading(false);
      // The typed value stays until the server shows it, or a change made after it. An older save
      // of ours is neither, and the next edit writes the whole doc from what is shown.
      const mine = own.current.indexOf(JSON.stringify(s));
      const older = mine >= 0 && mine < own.current.length - 1;
      // Each save is shown once. The same values again are the other phone's change.
      own.current = own.current.slice(mine + 1);
      if (!landed.current || older) return;
      own.current = [];
      setTyped(null);
    });
    return () => {
      active = false;
      unsub();
    };
  }, [childId]);

  const save = useCallback(
    async (next: Settings) => {
      latest.current = next;
      own.current.push(JSON.stringify(next));
      landed.current = false;
      setTyped(next);
      try {
        await saveSettings(db, childId, next);
      } catch (error) {
        if (latest.current === next) setTyped(null);
        throw error;
      }
      if (latest.current === next) landed.current = true;
    },
    [childId],
  );

  return { settings: typed ?? stored, loading, save };
}
