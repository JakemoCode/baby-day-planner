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

// A save's own snapshot can arrive just after the save settles.
const SNAPSHOT_GRACE_MS = 1000;

/** Subscribes to the V3 settings doc. Converter applies `normalizeSettingsDoc` on read. */
export function useV3Settings(childId: string): UseV3SettingsResult {
  const [stored, setStored] = useState<Settings | null>(null);
  const [typed, setTyped] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const latest = useRef<Settings | null>(null);

  useEffect(() => {
    // Stale-callback guard: prevents in-flight snapshot from prior childId.
    let active = true;
    const unsub = watchSettings(db, childId, (s) => {
      if (!active) return;
      setStored(s);
      setLoading(false);
    });
    return () => {
      active = false;
      unsub();
    };
  }, [childId]);

  const save = useCallback(
    async (next: Settings) => {
      latest.current = next;
      setTyped(next);
      const release = () => {
        if (latest.current === next) setTyped(null);
      };
      try {
        await saveSettings(db, childId, next);
      } catch (error) {
        release();
        throw error;
      }
      setTimeout(release, SNAPSHOT_GRACE_MS);
    },
    [childId],
  );

  return { settings: typed ?? stored, loading, save };
}
